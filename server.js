// Dublaj Odası sunucusu: sayfa, odalar/satırlar (canlı), video yükleme, ses dalgası, Whisper altyazı.
// Çalıştır: node server.js   (Dublaj Başlat.bat ayrıca Cloudflare linkini açar)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');

const PORT = +process.env.PORT || 8787;
const ROOT = __dirname;
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const VID = path.join(DATA, 'videos');
const AUD = path.join(DATA, 'audio');
const STORE = path.join(DATA, 'store.json');
// Python: önce kurulumun yaptığı .venv (Linux), sonra sistemdeki python.
const VENV_PY = path.join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PY = process.env.PYTHON || (fs.existsSync(VENV_PY) ? VENV_PY : (process.platform === 'win32' ? 'python' : 'python3'));
let publicUrl = null; // baslat.js Cloudflare linkini buraya yazar
fs.mkdirSync(VID, { recursive: true });
fs.mkdirSync(AUD, { recursive: true });

/* ---------- store: path -> object ---------- */
let store = new Map();
try { store = new Map(Object.entries(JSON.parse(fs.readFileSync(STORE, 'utf8')))); } catch (e) {}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = STORE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(store)));
    fs.renameSync(tmp, STORE);
  }, 800);
}
const okPath = p => typeof p === 'string' && p.length < 200 && /^rooms(\/[A-Za-z0-9_-]+)*$/.test(p);
const parentOf = p => p.split('/').slice(0, -1).join('/');

/* ---------- websocket ---------- */
const clients = new Map(); // ws -> {peer, presence, subs: Map(subId -> path)}
function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function snapFor(p) {
  const segs = p.split('/').length;
  if (segs % 2 === 0) return { kind: 'doc', id: p.split('/').pop(), data: store.get(p) || null };
  const docs = [];
  for (const [k, v] of store) if (parentOf(k) === p) docs.push({ id: k.split('/').pop(), data: v });
  return { kind: 'col', docs };
}
function changed(p) {
  const targets = new Set([p, parentOf(p)]);
  for (const [ws, c] of clients) for (const [sid, sp] of c.subs) if (targets.has(sp)) send(ws, { op: 'snap', sid, snap: snapFor(sp) });
  save();
}
let peersTimer = null;
function peersChanged() {
  if (peersTimer) return;
  peersTimer = setTimeout(() => {
    peersTimer = null;
    const list = [...clients.values()].map(c => ({ peer: c.peer, presence: c.presence }));
    for (const [ws, c] of clients) send(ws, { op: 'peers', me: c.peer, peers: list });
  }, 60);
}

/* ---------- uploads ---------- */
const uploads = new Map(); // id -> {file, size, got, name}
const safeId = s => /^[a-z0-9]{6,40}$/.test(s || '');
function videoFile(id) {
  const f = fs.readdirSync(VID).find(n => n.startsWith(id + '.') && !n.endsWith('.peaks.json') && !n.endsWith('.part'));
  return f ? path.join(VID, f) : null;
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

/* ---------- python jobs (peaks, whisper), one at a time ---------- */
const jobs = new Map();
const queue = [];
let running = false;
function runNext() {
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift();
  job.state = 'running';
  const p = spawn(PY, [path.join(ROOT, 'tools', 'ses.py'), ...job.args], { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', HF_HUB_DISABLE_SYMLINKS_WARNING: '1' }) });
  let out = '', err = '';
  p.stdout.on('data', d => {
    out += d;
    let i;
    while ((i = out.indexOf('\n')) >= 0) {
      const line = out.slice(0, i).trim(); out = out.slice(i + 1);
      if (line.startsWith('P ')) job.pct = +line.slice(2) || 0;
      else if (line.startsWith('J ')) { try { job.result = JSON.parse(line.slice(2)); } catch (e) {} }
      else if (line.startsWith('M ')) job.msg = line.slice(2);
    }
  });
  p.stderr.on('data', d => { err = (err + d).slice(-2000); });
  p.on('close', code => {
    job.state = code === 0 ? 'done' : 'error';
    if (code !== 0) { job.error = err.split('\n').filter(Boolean).slice(-2).join(' ') || 'hata'; console.log('[iş hatası]', job.args[0], err.slice(-600)); }
    running = false; runNext();
  });
}
function addJob(args) {
  const id = crypto.randomBytes(6).toString('hex');
  const job = { id, args, state: 'queued', pct: 0 };
  jobs.set(id, job); queue.push(job); runNext();
  return job;
}

function serveFile(req, res, f, type) {
  const size = fs.statSync(f).size;
  const r = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
  if (r) {
    let a = r[1] === '' ? size - (+r[2]) : +r[1];
    let b = r[1] !== '' && r[2] !== '' ? +r[2] : size - 1;
    b = Math.min(b, size - 1, a + 8 * 1024 * 1024 - 1);
    if (a >= size || a < 0) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  return fs.createReadStream(f).pipe(res);
}

/* ---------- http ---------- */
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  try {
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return fs.createReadStream(path.join(ROOT, 'public', 'index.html')).pipe(res);
    }
    if (req.method === 'POST' && p === '/upload/start') {
      const id = crypto.randomBytes(8).toString('hex');
      const name = (u.searchParams.get('name') || 'video').slice(0, 120);
      let ext = (path.extname(name).toLowerCase().match(/^\.[a-z0-9]{1,5}$/) || ['.mp4'])[0];
      const file = path.join(VID, id + ext + '.part');
      fs.writeFileSync(file, '');
      uploads.set(id, { file, final: path.join(VID, id + ext), size: +u.searchParams.get('size') || 0, got: 0, name });
      return json(res, 200, { id });
    }
    let m;
    // Ses kayıtları (bir satırın dublajı): tek parça, en fazla 40 MB.
    if (req.method === 'POST' && p === '/audio') {
      const ext = { 'webm': '.webm', 'ogg': '.ogg', 'mp4': '.m4a' }[u.searchParams.get('ext')] || '.webm';
      const id = crypto.randomBytes(8).toString('hex');
      const f = path.join(AUD, id + ext), tmp = f + '.part';
      const ws = fs.createWriteStream(tmp); let n = 0, bad = false;
      req.on('data', d => { n += d.length; if (n > 40e6 && !bad) { bad = true; req.unpipe(ws); ws.end(); json(res, 413, { error: 'çok büyük' }); } });
      req.pipe(ws);
      ws.on('finish', () => { if (bad) return fs.rmSync(tmp, { force: true }); fs.renameSync(tmp, f); json(res, 200, { id, url: '/a/' + id }); });
      return;
    }
    if (req.method === 'GET' && (m = p.match(/^\/a\/([a-z0-9]+)$/))) {
      const name = safeId(m[1]) && fs.readdirSync(AUD).find(n => n.startsWith(m[1] + '.') && !n.endsWith('.part'));
      if (!name) { res.writeHead(404); return res.end(); }
      const type = { '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' }[path.extname(name)] || 'audio/webm';
      return serveFile(req, res, path.join(AUD, name), type);
    }
    if (req.method === 'PUT' && (m = p.match(/^\/upload\/([a-z0-9]+)$/))) {
      const up = uploads.get(m[1]);
      if (!up) return json(res, 404, { error: 'yok' });
      const off = +u.searchParams.get('off');
      if (off !== up.got) return json(res, 409, { got: up.got });
      const ws = fs.createWriteStream(up.file, { flags: 'a' });
      let n = 0;
      req.on('data', d => { n += d.length; });
      req.pipe(ws);
      ws.on('finish', () => { up.got += n; json(res, 200, { got: up.got }); });
      ws.on('error', e => json(res, 500, { error: String(e.message) }));
      return;
    }
    if (req.method === 'POST' && (m = p.match(/^\/upload\/([a-z0-9]+)\/done$/))) {
      const up = uploads.get(m[1]);
      if (!up) return json(res, 404, { error: 'yok' });
      fs.renameSync(up.file, up.final);
      uploads.delete(m[1]);
      return json(res, 200, { id: m[1], url: '/v/' + m[1] });
    }
    if (req.method === 'GET' && (m = p.match(/^\/v\/([a-z0-9]+)$/))) {
      const f = safeId(m[1]) && videoFile(m[1]);
      if (!f) { res.writeHead(404); return res.end(); }
      const type = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' }[path.extname(f).toLowerCase()] || 'application/octet-stream';
      return serveFile(req, res, f, type);
    }
    // Ses dalgası (peaks) ve 16 kHz PCM: videoyu çözen ilk tarayıcı gönderir.
    if ((m = p.match(/^\/(peaks|pcm)\/([a-z0-9]+)$/)) && safeId(m[2])) {
      const f = path.join(VID, m[2] + (m[1] === 'peaks' ? '.peaks.json' : '.pcm'));
      if (req.method === 'GET') {
        if (!fs.existsSync(f)) return json(res, 404, { error: 'yok' });
        if (m[1] === 'pcm') return json(res, 200, { ok: true });
        res.writeHead(200, { 'Content-Type': 'application/json' }); return fs.createReadStream(f).pipe(res);
      }
      if (req.method === 'PUT') {
        if (!videoFile(m[2])) return json(res, 404, { error: 'video yok' });
        const limit = m[1] === 'peaks' ? 20e6 : 95e6;
        const tmp = f + '.part'; const ws = fs.createWriteStream(tmp); let n = 0, bad = false;
        req.on('data', d => { n += d.length; if (n > limit && !bad) { bad = true; req.unpipe(ws); ws.end(); json(res, 413, { error: 'çok büyük' }); } });
        req.pipe(ws);
        ws.on('finish', () => { if (bad) return fs.rmSync(tmp, { force: true }); fs.renameSync(tmp, f); json(res, 200, { ok: true }); });
        return;
      }
    }
    if (req.method === 'POST' && p === '/whisper') {
      const vid = u.searchParams.get('vid'), task = u.searchParams.get('task') === 'transcribe' ? 'transcribe' : 'translate';
      const pcm = safeId(vid) && path.join(VID, vid + '.pcm');
      if (!pcm || !fs.existsSync(pcm)) return json(res, 409, { error: 'Ses henüz hazır değil, biraz bekle' });
      const model = u.searchParams.get('model') === 'medium' ? 'medium' : 'small';
      const job = addJob(['whisper', pcm, task, model]);
      return json(res, 200, { job: job.id });
    }
    if (req.method === 'GET' && (m = p.match(/^\/job\/([a-f0-9]+)$/))) {
      const j = jobs.get(m[1]);
      if (!j) return json(res, 404, { error: 'yok' });
      const ahead = j.state === 'queued' ? queue.indexOf(j) + (running ? 1 : 0) : 0;
      return json(res, 200, { state: j.state, pct: j.pct, msg: j.msg, error: j.error, ahead, result: j.state === 'done' ? j.result : undefined });
    }
    if (req.method === 'GET' && p === '/info') return json(res, 200, { publicUrl });
    res.writeHead(404); res.end();
  } catch (e) {
    console.log('[http hata]', e);
    try { json(res, 500, { error: 'sunucu hatası' }); } catch (_) {}
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });
wss.on('connection', ws => {
  const c = { peer: crypto.randomBytes(6).toString('hex'), presence: {}, subs: new Map() };
  clients.set(ws, c);
  send(ws, { op: 'hello', peer: c.peer });
  peersChanged();
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const reply = (ok, error) => m.rid && send(ws, { op: 'ack', rid: m.rid, ok, error });
    switch (m.op) {
      case 'sub': if (!okPath(m.path)) return; c.subs.set(m.sid, m.path); send(ws, { op: 'snap', sid: m.sid, snap: snapFor(m.path) }); break;
      case 'unsub': c.subs.delete(m.sid); break;
      case 'set': case 'update': {
        if (!okPath(m.path) || m.path.split('/').length % 2 || !m.data || typeof m.data !== 'object') return reply(false, 'geçersiz');
        if (JSON.stringify(m.data).length > 20000) return reply(false, 'çok büyük');
        if (m.op === 'update' && !store.has(m.path)) return reply(false, 'yok');
        store.set(m.path, m.op === 'set' ? m.data : Object.assign({}, store.get(m.path), m.data));
        changed(m.path); reply(true); break;
      }
      case 'del': {
        if (!okPath(m.path)) return reply(false, 'geçersiz');
        for (const k of [...store.keys()]) if (k === m.path || k.startsWith(m.path + '/')) { store.delete(k); changed(k); }
        reply(true); break;
      }
      case 'pres': {
        if (!m.data || typeof m.data !== 'object' || JSON.stringify(m.data).length > 4000) return;
        const next = Object.assign({}, c.presence);
        for (const [k, v] of Object.entries(m.data)) { if (v === null) delete next[k]; else next[k] = v; }
        c.presence = next; peersChanged(); break;
      }
    }
  });
  ws.on('close', () => { clients.delete(ws); peersChanged(); });
});
setInterval(() => { for (const ws of clients.keys()) if (ws.readyState === 1) ws.ping(); }, 25000);

server.listen(PORT, () => console.log(`Dublaj Odası hazır: http://localhost:${PORT}`));

module.exports = { setPublicUrl: u => { publicUrl = u; } };
