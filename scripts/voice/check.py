"""Listen back with a speech recogniser and measure each take. Prints JSON: {id: {heard, score, f0, ...}}."""
import difflib, json, re, sys
import numpy as np, soundfile as sf
from faster_whisper import WhisperModel
jobs = json.load(open(sys.argv[1]))['jobs']; d = sys.argv[2]; model = WhisperModel('small.en', device='cpu', compute_type='int8', download_root=sys.argv[3]); out = {}
plain = lambda s: re.sub(r'[^a-z ]', '', s.lower().replace('-', ' ')).split()
def f0(x, sr):
    r = []; N = 1024
    for i in range(0, len(x) - N, 240):
        w = x[i:i + N] * np.hanning(N)
        if np.sqrt(np.mean(w ** 2)) < .015: continue
        a = np.correlate(w, w, 'full')[N - 1:]; a = a / a[0]; lo, hi = sr // 700, sr // 80; k = lo + int(a[lo:hi].argmax())
        if a[k] > .4: r.append(sr / k)
    return r
for j in jobs:
    x, sr = sf.read(f"{d}/{j['id']}.wav"); p = f0(x, sr); o = dict(seconds=round(len(x) / sr, 2), peak=round(float(np.abs(x).max()), 3), f0=round(float(np.median(p))) if p else 0, spread=round(float(12 * np.log2(np.percentile(p, 90) / np.percentile(p, 10))), 1) if len(p) > 5 else 0)
    if not j['say'].startswith('('):
        seg, _ = model.transcribe(np.pad(x, (4800, 4800)).astype(np.float32)[::1] if sr == 16000 else np.interp(np.arange(0, len(x) + 9600, 1.5), np.arange(len(x) + 9600), np.pad(x, (4800, 4800))).astype(np.float32), beam_size=5, language='en', initial_prompt='Luna and Sol.'); o['heard'] = ' '.join(s.text.strip() for s in seg); a, b = plain(j['say']), plain(o['heard']); o['score'] = round(max(difflib.SequenceMatcher(None, ''.join(a), ''.join(b)).ratio(), difflib.SequenceMatcher(None, a, b).ratio()), 2)
    out[j['id']] = o
json.dump(out, open(sys.argv[4], 'w'), indent=1)
