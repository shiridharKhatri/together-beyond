"""Speak a list of lines with Kokoro. Reads jobs.json, writes one WAV and one mouth track per line. Run by generate-voices.mjs.

Three things are done that plain text-to-speech does not do:
  acting    the predicted melody is shifted and widened per mood before the voice is rendered
  size      a smaller vocal tract: render lower and slower, then play back faster, which leaves pitch and timing untouched
  sounds    laughs, giggles and shouts are built from syllables with their own rhythm and melody
"""
import json, sys, zlib
import numpy as np, soundfile as sf, torch
from kokoro import KModel, KPipeline

SR, FRAME, FPS = 24000, 600, 25
job_file, model_dir, out_dir = sys.argv[1:4]
cfg = json.load(open(job_file)); torch.manual_seed(1); torch.set_grad_enabled(False)
model = KModel(repo_id='hexgrad/Kokoro-82M', config=f'{model_dir}/config.json', model=f'{model_dir}/kokoro-v1_0.pth').eval()
g2p = {}; packs = {}
def style(who):
    if who not in packs:
        v = cfg['voices'][who]; packs[who] = sum(torch.load(f'{model_dir}/voices/{n}.pt', weights_only=True) * w for n, w in v['blend'].items())
    return packs[who]
def phonemes(text, lang):
    if lang not in g2p: g2p[lang] = KPipeline(lang, repo_id='hexgrad/Kokoro-82M', model=False)
    return ' '.join(r.phonemes for r in g2p[lang](text)).strip()

def render(ps, ref, speed, melody, durations=None, energy=1.0):
    """KModel.forward_with_tokens with the melody, loudness and (optionally) the timing in our hands."""
    ids = [model.vocab[p] for p in ps if p in model.vocab]; kept = [p for p in ps if p in model.vocab]; x = torch.LongTensor([[0, *ids, 0]]); n = torch.LongTensor([x.shape[1]]); mask = torch.zeros(1, x.shape[1], dtype=torch.bool); s = ref[:, 128:]
    d_en = model.bert_encoder(model.bert(x, attention_mask=(~mask).int())).transpose(-1, -2); d = model.predictor.text_encoder(d_en, s, n, mask); h, _ = model.predictor.lstm(d)
    dur = torch.round(torch.sigmoid(model.predictor.duration_proj(h)).sum(axis=-1) / speed).clamp(min=1).long().squeeze(0)
    if durations is not None: dur = torch.LongTensor([2, *durations, 3])
    idx = torch.repeat_interleave(torch.arange(x.shape[1]), dur); aln = torch.zeros(1, x.shape[1], len(idx)); aln[0, idx, torch.arange(len(idx))] = 1
    f0, e = model.predictor.F0Ntrain(d.transpose(-1, -2) @ aln, s); f0 = melody(f0, dur); audio = model.decoder(model.text_encoder(x, n, mask) @ aln, f0, e * energy, ref[:, :128]).squeeze().numpy()
    return audio, kept, dur.numpy()

# how open and how round the mouth is for each sound
OPEN = {'A': (.5, .1), 'I': (.75, .05), 'W': (.7, .45), 'Y': (.55, .65), 'O': (.5, .85), 'i': (.3, 0), 'u': (.25, 1), 'ɑ': (.88, .12), 'a': (.85, .1), 'æ': (.78, 0), 'ɛ': (.55, 0), 'ɪ': (.35, 0), 'ʊ': (.3, .8), 'ʌ': (.62, .1), 'ə': (.36, .12), 'ᵊ': (.2, .1), 'ɔ': (.65, .75), 'ɜ': (.42, .4), 'ɚ': (.4, .4),
            'm': (0, 0), 'b': (0, 0), 'p': (0, 0), 'f': (.07, 0), 'v': (.09, 0), 'w': (.14, .95), 'ɹ': (.26, .55), 'l': (.32, .05), 't': (.15, 0), 'd': (.16, 0), 'n': (.16, 0), 's': (.12, 0), 'z': (.13, 0), 'ʃ': (.2, .55), 'ʒ': (.2, .55), 'ʧ': (.18, .5), 'ʤ': (.18, .5), 'k': (.25, .05), 'ɡ': (.26, .05), 'ŋ': (.24, 0), 'θ': (.2, 0), 'ð': (.2, 0), 'h': (.4, .1), 'j': (.2, 0), 'ɾ': (.2, 0), 'ʔ': (.2, 0)}
def mouth(kept, dur, skip, audio, scale):
    """Open and round, 25 times a second, from the exact length the model gave every sound."""
    seq = [None, *kept, None]; t = np.concatenate([[0], np.cumsum(dur)]) * FRAME / SR / scale - skip; length = len(audio) / SR; n = int(np.ceil(length * FPS)) + 1; fine = np.zeros((n * 4, 2)); last = (0, 0)
    for k, p in enumerate(seq):
        v = OPEN.get(p); a, b = int(max(0, t[k]) * FPS * 4), int(max(0, t[k + 1]) * FPS * 4)
        if v is None: v = last if p and p in 'ˈˌː' else (0, 0)
        else: last = v
        if p and p in 'ˈˌ': continue
        fine[a:b + 1] = v
    audio = np.concatenate([audio, np.zeros(SR // 5)]); kernel = np.array([1, 2, 3, 3, 2, 1]) / 12; fine = np.stack([np.convolve(fine[:, c], kernel, 'same') for c in (0, 1)], 1); rms = np.array([np.sqrt(np.mean(audio[int(i * SR / FPS / 4):int((i + 4) * SR / FPS / 4)] ** 2) + 1e-12) for i in range(n * 4)]); loud = np.clip(rms / (np.percentile(rms[rms > 0.004], 85) + 1e-9) * 1.35, 0, 1) ** 0.6
    fine[:, 0] *= loud * 1.35;  # a little larger than life, to read from a few metres away
    return np.round(np.clip(fine[2::4][:n] * 15, 0, 15)).astype(int).tolist()

def finish(a, scale):
    """Resample for size, trim silence, level to a common speech loudness, and round off peaks."""
    if scale != 1: a = np.interp(np.arange(0, len(a) - 1, scale), np.arange(len(a)), a) if scale < 1 else resample(a, scale)
    e = np.sqrt(np.convolve(a ** 2, np.ones(240) / 240, 'same')); on = np.where(e > max(0.004, e.max() * 0.02))[0]; s, t = max(0, on[0] - 600), min(len(a), on[-1] + 2200); a = a[s:t].copy()
    fade = min(len(a) // 4, 240); a[:fade] *= np.linspace(0, 1, fade); out = min(len(a) // 3, 1200); a[-out:] *= np.linspace(1, 0, out) ** 1.5
    e = np.sqrt(np.convolve(a ** 2, np.ones(2400) / 2400, 'same')); speech = np.sqrt(np.mean(a[e > e.max() * 0.2] ** 2)); a *= 0.12 / speech; a = np.where(np.abs(a) > 0.6, np.sign(a) * (0.6 + 0.35 * np.tanh((np.abs(a) - 0.6) / 0.35)), a); return a, s / SR
def resample(a, scale):
    """Band-limited playback at `scale` times the speed."""
    spec = np.fft.rfft(np.concatenate([a, np.zeros(4096)])); cut = int(len(spec) / scale); spec[cut:] = 0; a = np.fft.irfft(spec)[:len(a)]; x = np.arange(0, len(a) - 3, scale); i = x.astype(int); f = x - i; i = np.clip(i, 1, len(a) - 3); p0, p1, p2, p3 = a[i - 1], a[i], a[i + 1], a[i + 2]
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))

CARRIER = 'Well, here we are then. '
def speak(j):
    v, m = cfg['voices'][j['who']], cfg['moods'].get(j['mood'], {}); size = 2 ** (v['size'] / 12); shift = v['pitch'] + m.get('pitch', 0); wide = v['range'] * m.get('range', 1); speed = v['speed'] * m.get('speed', 1) * j.get('speed', 1) / size
    ps = phonemes(j['say'], v['lang']); lead = phonemes(CARRIER, v['lang']) + ' ' if len(ps) < 22 else ''; full = lead + ps; ref = style(j['who'])[min(len(full), 509) - 1]
    def melody(f0, dur):
        on = f0 > 30; med = f0[on].median() if on.any() else torch.tensor(float(v['base'])); g = f0.clone(); g[on] = torch.exp(torch.log(med) + (torch.log(f0[on]) - torch.log(med)) * wide) * 2 ** (shift / 12) / size; return g
    a, kept, dur = render(full, ref, speed, melody, energy=1 + (m.get('energy', 1) - 1) * 0.5); cut = 0
    if lead:  # very short lines come out mumbled, so they are said after a throwaway sentence, which is cut off
        k = len([p for p in lead if p in model.vocab]); cut = int((dur[:k + 1].sum() - 1.2) * FRAME); a = a[cut:]
    b, skip = finish(a, size); return b, mouth(kept, dur, skip + cut / SR / size, b, size)

def syllables(kind, seed, who):
    r = np.random.RandomState(seed); j = lambda x, k=.06: x * (1 + r.uniform(-k, k)); out = []
    if kind == 'laugh': n = r.randint(5, 7); v = 'ɑ' if who == 'sol' else 'ʌ'; out = [(('h', 3), (v, 4 if i < n - 1 else 6), j(1.42 - i * .085), j(1.46 - i * .1)) for i in range(n)]
    if kind == 'giggle': n = r.randint(6, 8); out = [(('h', 2), ('i' if i % 3 else 'ɪ', 3 if i < n - 1 else 5), j(1.5 - abs(i - 1.5) * .06), j(1.62 - i * .055)) for i in range(n)]
    if kind == 'chuckle': out = [(('h', 3), ('ʌ', 4 if i < 3 else 6), j(1.02 - i * .05), j(1.0 - i * .06)) for i in range(4)]
    if kind == 'hup': out = [(('h', 2), ('ʌ', 5), j(1.25), j(1.05)), (('p', 3), None, 1, 1)]
    if kind == 'hah': out = [(('h', 3), ('ɑ', 7), j(1.4), j(1.0))]
    if kind == 'hyah': out = [(('h', 2), ('j', 3), 1.3, 1.5), (('ɑ', 8), None, j(1.6), j(1.05))]
    if kind == 'yelp': out = [(('w', 3), ('A', 11), j(1.25), j(2.0))]
    if kind == 'squeal': out = [(('w', 4), ('i', 20), j(1.35), j(2.1))]
    if kind == 'gasp': out = [(('h', 14), ('ʌ', 3), 1.1, 1.1)]
    return out
def sound(j):
    kind, v = j['say'].strip('()'), cfg['voices'][j['who']]; size = 2 ** (v['size'] / 12); ps, durs, tune = [], [], []
    for a, b, f1, f2 in syllables(kind, zlib.crc32(j['id'].encode()) % 10000, j['who']):
        span = a[1] + (b[1] if b else 0); ps.append(a[0]); durs.append(round(a[1] * size))
        if b: ps += ['ˈ', b[0]] if kind != 'giggle' else [b[0]]; durs += ([1] if kind != 'giggle' else []) + [round(b[1] * size)]
        tune.append((sum([durs[-1], durs[-2] if b else 0, durs[-3] if b and kind != 'giggle' else 0]), f1, f2))
    base = v['base'] * 2 ** (v['pitch'] / 12) / size
    def melody(f0, dur):
        g = torch.full_like(f0, base); at = 4
        for n, f1, f2 in tune: k = n * 2; g[..., at:at + k] = base * torch.linspace(f1, f2, g[..., at:at + k].shape[-1]); at += k
        return g * (1 + 0.012 * torch.sin(torch.arange(g.shape[-1]) * 0.9))
    a, kept, dur = render(''.join(ps), style(j['who'])[40], 1, melody, durs, 1.1 if kind != 'chuckle' else .9)
    if len(tune) > 2:  # the model lets a run of syllables die away; a real laugh keeps bouncing, then trails off
        at, gain = 2 * FRAME, np.ones(len(a)); peak = max(np.sqrt(np.mean(a[2 * FRAME + sum(t[0] for t in tune[:i]) * FRAME:][:t[0] * FRAME] ** 2)) for i, t in enumerate(tune))
        for i, t in enumerate(tune): seg = a[at:at + t[0] * FRAME]; gain[at:at + t[0] * FRAME] = min(7, peak * (1 - .5 * i / (len(tune) - 1)) / (np.sqrt(np.mean(seg ** 2)) + 1e-6)); at += t[0] * FRAME
        a = a * np.convolve(gain, np.ones(600) / 600, 'same')
    if kind == 'gasp': a = a[::-1].copy(); kept = kept[::-1]; dur = dur[::-1]
    b, skip = finish(a, size); return (b * (.7 if kind in ('gasp', 'chuckle') else 1)), mouth(kept, dur, skip, b, size)

done = {}
for n, j in enumerate(cfg['jobs']):
    a, lips = (sound if j['say'].startswith('(') else speak)(j); sf.write(f"{out_dir}/{j['id']}.wav", a.astype(np.float32), SR, subtype='PCM_16'); json.dump({'seconds': round(len(a) / SR, 3), 'mouth': lips}, open(f"{out_dir}/{j['id']}.json", 'w'))
    if n % 40 == 39 or n == len(cfg['jobs']) - 1: print(f"  {n + 1}/{len(cfg['jobs'])}", flush=True)
