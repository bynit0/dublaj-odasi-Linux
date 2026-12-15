// Sunucuyu ve Cloudflare linkini başlatır. Pencere açık kaldıkça site çalışır.
// Yeni link ~1-2 dk sonra internette görünür. Erken açılırsa bilgisayar "bulunamadı"yı
// hatırlar; bu yüzden linki ancak Cloudflare'in kendi DNS sunucusu cevap verince gösteririz.
const fs = require('fs');
const dns = require('dns');
const { spawn, execSync } = require('child_process');
const server = require('./server');

const PORT = +process.env.PORT || 8787;
const LOCAL = 'http://localhost:' + PORT;
const path = require('path');
const WIN = process.platform === 'win32';
const inPath = n => { try { execSync((WIN ? 'where ' : 'command -v ') + n, { stdio: 'ignore', shell: WIN ? undefined : '/bin/sh' }); return true; } catch (e) { return false; } };
const candidates = WIN
  ? ['cloudflared', 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe']
  : [path.join(__dirname, 'cloudflared'), 'cloudflared'];
const exe = candidates.find(c => c === 'cloudflared' ? inPath(c) : fs.existsSync(c));
const open = u => {
  if (process.env.NO_OPEN) return;
  try {
    if (WIN) spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' });
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], { detached: true, stdio: 'ignore' }).on('error', () => {});
  } catch (e) {}
};
function copy(text) {
  if (process.env.NO_OPEN) return;
  const tries = WIN ? [['clip', []]] : process.platform === 'darwin' ? [['pbcopy', []]] : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]];
  for (const [c, a] of tries) { try { execSync([c, ...a].join(' '), { input: text, stdio: ['pipe', 'ignore', 'ignore'] }); return true; } catch (e) {} }
  return false;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Cloudflare'in trycloudflare.com için yetkili DNS sunucusuna doğrudan sor (önbellek yok).
async function waitForDns(host) {
  const r = new dns.promises.Resolver();
  try {
    const ns = await dns.promises.resolveNs('trycloudflare.com');
    const ips = (await Promise.all(ns.map(n => dns.promises.resolve4(n).catch(() => [])))).flat();
    if (ips.length) r.setServers(ips);
  } catch (e) { r.setServers(['1.1.1.1']); }
  const t0 = Date.now();
  while (Date.now() - t0 < 4 * 60 * 1000) {
    try { const a = await r.resolve4(host); if (a.length) return true; } catch (e) {}
    process.stdout.write('.');
    await sleep(4000);
  }
  return false;
}

console.log('Site bu bilgisayarda hazır: ' + LOCAL);
open(LOCAL);

if (!exe) {
  console.log('\ncloudflared bulunamadı; arkadaşların için internet linki yok.');
} else {
  console.log('İnternet linki hazırlanıyor (1-2 dakika sürer, bu sırada sen odayı kurabilirsin)');
  const cf = spawn(exe, ['tunnel', '--no-autoupdate', '--url', LOCAL], { windowsHide: true });
  let found = false;
  const look = async d => {
    const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!m || found) return;
    found = true;
    const url = m[0];
    const ok = await waitForDns(new URL(url).host);
    await sleep(3000);
    if (WIN) try { execSync('ipconfig /flushdns', { stdio: 'ignore' }); } catch (e) {}
    server.setPublicUrl(url);
    const copied = copy(url);
    console.log('\n\n================================================');
    console.log('  ARKADAŞLARIN İÇİN LİNK:  ' + url);
    console.log((copied ? '  (kopyalandı)' : '  (seç ve kopyala)') + (ok ? '' : '  -- henüz görünmüyor olabilir, açılmazsa 1 dk sonra yenilesinler'));
    console.log('  Daha kolayı: odada "Davet linkini kopyala" düğmesi bu linki odayla birlikte verir.');
    console.log('================================================');
    console.log('Sen bu bilgisayarda ' + LOCAL + ' adresini kullan.');
    console.log('Bu pencere açık kaldıkça site çalışır. Kapatınca biter.\n');
  };
  cf.stdout.on('data', look);
  cf.stderr.on('data', look);
  cf.on('close', code => console.log('Cloudflare bağlantısı kapandı (' + code + '). Pencereyi kapatıp yeniden başlat.'));
  process.on('SIGINT', () => { try { cf.kill(); } catch (e) {} process.exit(0); });
  process.on('exit', () => { try { cf.kill(); } catch (e) {} });
}
