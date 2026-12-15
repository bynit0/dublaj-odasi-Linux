# Whisper altyazı işi. Ses, tarayıcının çözdüğü 16 kHz mono int16 PCM dosyasıdır
# (PyAV bu bilgisayarda Windows uygulama denetimince engelli, o yüzden kullanılmıyor).
# Kullanım: python ses.py whisper <pcm> <translate|transcribe> <small|medium>
# Çıktı satırları: "M mesaj", "P yüzde", sonda "J [segmentler]".
import sys, types, json
sys.modules.setdefault('av', types.ModuleType('av'))  # faster_whisper import'u av ister; kullanmıyoruz
import numpy as np


def out(s):
    print(s, flush=True)


def load_model(name):
    from faster_whisper import WhisperModel
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            m = WhisperModel(name, device='cuda', compute_type='float16')
            # cuBLAS/cuDNN eksikse ilk çağrıda patlar: küçük bir deneme yap
            list(m.transcribe(np.zeros(16000, dtype=np.float32), beam_size=1)[0])
            out('M Ekran kartı kullanılıyor')
            return m
    except Exception as e:
        out('M Ekran kartı olmadı, işlemci kullanılıyor')
    return WhisperModel(name, device='cpu', compute_type='int8')


def whisper(pcm_path, task, model_name):
    audio = np.fromfile(pcm_path, dtype=np.int16).astype(np.float32) / 32768.0
    total = len(audio) / 16000
    out('M Model yükleniyor')
    out('P 1')
    model = load_model(model_name)
    out('M Dinleniyor')
    segs, info = model.transcribe(audio, task=task, vad_filter=True, beam_size=5, word_timestamps=True,
                                  vad_parameters={'min_silence_duration_ms': 400})
    # Her replik ayrı satır olsun: cümle sonunda veya 0,6 sn+ duraklamada böl.
    res, cur = [], []

    def flush():
        if cur:
            t = ''.join(w.word for w in cur).strip()
            if t:
                res.append({'s': round(cur[0].start, 2), 'e': round(cur[-1].end, 2), 'tx': t})
            cur.clear()

    for s in segs:
        for w in (s.words or []):
            if cur:
                gap = w.start - cur[-1].end
                prev = cur[-1].word.strip()
                long_ = w.end - cur[0].start > 9
                if gap > 0.6 or long_ or (prev[-1:] in '.?!' and w.end - cur[0].start > 1.2):
                    flush()
            cur.append(w)
        out('P %d' % min(99, int(s.end / max(total, 1) * 100)))
    flush()
    out('M Dil: %s' % info.language)
    out('J ' + json.dumps({'lang': info.language, 'segs': res}, ensure_ascii=False))


if __name__ == '__main__':
    if sys.argv[1] == 'whisper':
        whisper(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else 'small')
    elif sys.argv[1] == 'warm':
        load_model(sys.argv[2] if len(sys.argv) > 2 else 'small')
        out('M hazır')
