"""Composes the music for dancing together: an original, light salsa loop, rendered from code.

Usage: python3 scripts/compose-dance-music.py [out.wav]   (npm run music:dance also encodes the MP3)

The loop is exactly two passes of the motion-captured dance (2 x 8.95 s = 12 bars of 4/4 at about 161 bpm), so the
steps keep landing on the same beats however long the couple dances. Everything is synthesised here (no samples):
son clave 2-3, conga tumbao, shaker, cowbell, an anticipated bass tumbao, a piano montuno, and a marimba then flute
tune over I-IV-V-IV in C. Deterministic: the same file comes out every time.
"""
import sys, wave
import numpy as np

SR = 44100
DANCE = 8.95                       # shared/level-data/dance-path.js duration
BARS, BEATS = 12, 4
LOOP = DANCE * 2
BEAT = LOOP / (BARS * BEATS)       # about 0.3729 s, 160.9 bpm
E8 = BEAT / 2                      # an eighth note
N = int(round(LOOP * SR))
rng = np.random.default_rng(7)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def t_of(n): return np.arange(n) / SR
def env(n, a, d):                  # quick attack, exponential decay (seconds)
    t = t_of(n); return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)

L = np.zeros((2, N + SR * 3))      # stereo bed with room for tails, folded back to the start at the end
REV = np.zeros_like(L)

def put(sig, at, pan=0.0, gain=1.0, rev=0.0):
    i = int(round(at * SR)); s = sig * gain
    if i < 0: s, i = s[-i:], 0
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    j = min(len(s), L.shape[1] - i); L[0, i:i + j] += s[:j] * l; L[1, i:i + j] += s[:j] * r
    if rev: REV[0, i:i + j] += s[:j] * l * rev; REV[1, i:i + j] += s[:j] * r * rev

def lowpass(x, cut):
    a = np.exp(-2 * np.pi * cut / SR); y = np.empty_like(x); acc = 0.0
    for k, v in enumerate(x): acc = (1 - a) * v + a * acc; y[k] = acc
    return y

def bandnoise(n, lo, hi):
    x = rng.standard_normal(n); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); X[(f < lo) | (f > hi)] = 0; return np.fft.irfft(X, n)

# ---------------------------------------------------------------- instruments
def clave():
    n = int(0.09 * SR); t = t_of(n); return (np.sin(2 * np.pi * 2490 * t) + 0.5 * np.sin(2 * np.pi * 1730 * t)) * env(n, 0.0005, 0.018)
def conga(kind):
    n = int(0.32 * SR); t = t_of(n)
    if kind == 'slap': return 0.9 * bandnoise(n, 900, 5000) * env(n, 0.0005, 0.02) + 0.5 * np.sin(2 * np.pi * 380 * t) * env(n, 0.001, 0.04)
    if kind == 'mute': return 0.35 * np.sin(2 * np.pi * 300 * t) * env(n, 0.001, 0.03)
    f0 = 330 if kind == 'open' else 248; f = f0 * (1 + 0.25 * np.exp(-t / 0.012))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.001, 0.13) + 0.15 * bandnoise(n, 400, 3000) * env(n, 0.0005, 0.012)
def shaker():
    n = int(0.08 * SR); return bandnoise(n, 5000, 14000) * env(n, 0.012, 0.025)
def cowbell():
    n = int(0.25 * SR); t = t_of(n); sq = lambda f: np.sign(np.sin(2 * np.pi * f * t)); return lowpass(0.5 * sq(587) + 0.5 * sq(845), 3500) * env(n, 0.0007, 0.06)
def bass(m, dur):
    n = int((dur + 0.15) * SR); t = t_of(n); f = hz(m)
    body = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) + 0.12 * np.sin(2 * np.pi * 3 * f * t)
    g = np.minimum(1, t / 0.004) * np.exp(-t / 0.9) * np.clip((dur + 0.12 - t) / 0.12, 0, 1); return lowpass(body * g, 900)
def piano(m, dur):
    n = int((dur + 0.6) * SR); t = t_of(n); f = hz(m); x = np.zeros(n)
    for h in range(1, 9):
        fh = f * h * np.sqrt(1 + 0.0004 * h * h)
        if fh > 9000: break
        x += np.sin(2 * np.pi * fh * t + h) * (0.9 / h ** 1.3) * np.exp(-t * (1.4 + 0.9 * h))
    off = np.clip((dur + 0.08 - t) / 0.08, 0.25, 1); return x * np.minimum(1, t / 0.002) * off + 0.08 * bandnoise(n, 1500, 6000) * env(n, 0.0005, 0.004)
def marimba(m, dur):
    n = int((dur + 0.5) * SR); t = t_of(n); f = hz(m)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.45) + 0.28 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t / 0.06) + 0.08 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / 0.02)) * np.minimum(1, t / 0.0015)
def flute(m, dur):
    n = int((dur + 0.12) * SR); t = t_of(n); vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.25); ph = 2 * np.pi * np.cumsum(hz(m) * vib) / SR
    x = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.07 * np.sin(3 * ph); g = np.minimum(1, t / 0.035) * np.clip((dur + 0.08 - t) / 0.1, 0, 1)
    return x * g + 0.05 * lowpass(rng.standard_normal(n), 3000) * g

# ---------------------------------------------------------------- the tune
C, F, G = (48, [60, 64, 67]), (53, [60, 65, 69]), (55, [59, 62, 67])   # bass root, piano voicing
def chord_at(eighth): return [C, F, G, F][(eighth // 4) % 4]          # I-IV-V-IV, two beats each, over two bars
def at(bar, eighth): return (bar * 8 + eighth) * E8
def jitter(): return rng.normal(0, 0.003)

for bar in range(BARS):
    two = bar % 2; sec = bar // 4                                     # 0: groove, 1: marimba tune, 2: flute tune and bell
    for e in [(2, 4), (0, 3, 6)][two]: put(clave(), at(bar, e), 0.35, 0.45)            # son clave 2-3
    for e, k in [(0, 'mute'), (1, 'mute'), (2, 'slap'), (3, 'mute'), (4, 'mute'), (5, 'mute'), (6, 'open'), (7, 'open')]:
        put(conga(k), at(bar, e) + jitter(), -0.3, 0.5 * (0.8 + 0.2 * rng.random()))   # tumbao
    if bar % 4 == 3: put(conga('low'), at(bar, 7), -0.45, 0.45)
    for e in range(8): put(shaker(), at(bar, e) + jitter(), 0.55, 0.18 * (1.2 if e % 2 == 0 else 0.8))
    if sec >= 1:
        for b in range(4): put(cowbell(), at(bar, 2 * b) + jitter(), 0.2, 0.14 if sec == 1 else 0.2)
    # bass tumbao: "and" of 2 and beat 4, each anticipating the next chord
    k = bar * 8; put(bass(chord_at(k + 4)[0] - 12, 3 * E8), at(bar, 3), 0, 0.2); put(bass(chord_at(k + 8)[0] - 12, 2.2 * E8), at(bar, 6), 0, 0.2)
    # piano montuno: broken chords in octaves, pushing into each change by an eighth
    for e in [0, 1, 3, 4, 6, 7] if two == 0 else [0, 2, 3, 4, 5, 7]:
        g = k + e; ch = chord_at(g + 1 if g % 4 == 3 else g)[1]; i = (g + bar) % 3; note = ch[i] + (12 if e % 3 == 0 else 0)
        for m in (note, note + 12): put(piano(m, 0.9 * E8), at(bar, e) + jitter(), 0.15, 0.16 if sec == 0 else 0.12, 0.25)

TUNE = [  # (bar, eighth, midi, eighths) over four bars; the flute plays it again with a new last bar
    (0, 0, 76, 2), (0, 2, 79, 1), (0, 3, 81, 2), (0, 5, 79, 1), (0, 6, 76, 2),
    (1, 0, 74, 1), (1, 1, 76, 1), (1, 2, 77, 2), (1, 4, 76, 1), (1, 5, 74, 1), (1, 6, 71, 2),
    (2, 0, 72, 2), (2, 2, 76, 1), (2, 3, 79, 2), (2, 5, 84, 1), (2, 6, 81, 2),
    (3, 0, 81, 1), (3, 1, 79, 1), (3, 2, 77, 2), (3, 4, 74, 1), (3, 5, 76, 1), (3, 6, 72, 2)]
ENDING = [(3, 0, 79, 1), (3, 1, 81, 1), (3, 2, 79, 1), (3, 3, 77, 1), (3, 4, 76, 2), (3, 6, 72, 2)]
for bar, e, m, d in TUNE: put(marimba(m, d * E8), at(4 + bar, e) + jitter(), -0.15, 0.22, 0.35)
for bar, e, m, d in [x for x in TUNE if x[0] < 3] + ENDING: put(flute(m, d * E8 * 0.92), at(8 + bar, e) + jitter(), 0.1, 0.19, 0.45)
for bar in range(8, 12):   # short horn-like stabs on the pushes
    for e in (3, 6): ch = chord_at(bar * 8 + e + 1)[1]; [put(lowpass(np.sign(np.sin(2 * np.pi * hz(m + 12) * t_of(int(0.16 * SR)))) * env(int(0.16 * SR), 0.004, 0.05), 2400), at(bar, e), -0.5 + 0.5 * j, 0.07, 0.3) for j, m in enumerate(ch)]

# ---------------------------------------------------------------- room, loop, level
ir_n = int(1.4 * SR); tt = t_of(ir_n); ir = np.stack([rng.standard_normal(ir_n) * np.exp(-tt / 0.32) for _ in range(2)]); ir[:, :int(0.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
def conv(a, b): n = len(a) + len(b) - 1; s = 1 << (n - 1).bit_length(); return np.fft.irfft(np.fft.rfft(a, s) * np.fft.rfft(b, s), s)[:len(a)]
mix = L + 0.32 * np.stack([conv(REV[0], ir[0]), conv(REV[1], ir[1])])
mix = np.stack([x - lowpass(x, 38) for x in mix])                                          # nothing below the bass
out = mix[:, :N].copy(); tail = mix[:, N:]; out[:, :tail.shape[1]] += tail[:, :N]           # what rings past the end sounds at the start, so the loop is seamless
out -= out.mean(axis=1, keepdims=True); out /= np.abs(out).max() / 0.85
out = np.tanh(out * 1.15) / np.tanh(1.15)                                                   # gentle glue
pcm = (np.clip(out.T, -1, 1) * 32767 * 0.89).astype('<i2')
path = sys.argv[1] if len(sys.argv) > 1 else 'dance.wav'
with wave.open(path, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print(f'{path}: {LOOP:.2f} s, {60 / BEAT:.1f} bpm, {BARS} bars')
