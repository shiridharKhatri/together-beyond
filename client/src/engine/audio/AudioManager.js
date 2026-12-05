import { settings } from '../../stores/settings.js';

const BASE = '/assets/audio/';
const VARIANTS = { grass: 4, stone: 4, wood: 4, water: 3 };
export const FOOT = { terrain: 'grass', grass: 'grass', stone: 'stone', ice: 'stone', wood: 'wood', water: 'water', mud: 'water' };

/** Web Audio graph: master -> six buses. Voices are pooled by a hard cap, positional, and rate-limited per sound. */
export class AudioManager {
  constructor() { this.buffers = new Map(); this.voices = 0; this.last = new Map(); this.loops = new Map(); this.music = null; this.unsub = settings.subscribe(() => this.applyVolumes()); }
  /** Browsers only allow sound after a gesture; call this from one. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; this.ctx = new C(); this.master = this.ctx.createGain(); const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; this.master.connect(comp).connect(this.ctx.destination);
    this.bus = {}; for (const b of ['music', 'ambience', 'effects', 'ui', 'voice']) { this.bus[b] = this.ctx.createGain(); if (b === 'music' || b === 'ambience') { const d = (this.ducks ??= {})[b] = this.ctx.createGain(); this.bus[b].connect(d).connect(this.master); } else this.bus[b].connect(this.master); } this.applyVolumes(); if (this.wanted) { const w = this.wanted; this.wanted = null; this.playMusic(w); }
    document.addEventListener('visibilitychange', () => { if (this.ctx) this.master.gain.setTargetAtTime(document.hidden ? 0 : settings.get().audio.master, this.ctx.currentTime, 0.2); });
  }
  applyVolumes() { if (!this.ctx) return; const a = settings.get().audio, t = this.ctx.currentTime; this.master.gain.setTargetAtTime(a.master, t, 0.05); for (const b in this.bus) this.bus[b].gain.setTargetAtTime(b === 'voice' && settings.get().voiceMuted ? 0 : a[b], t, 0.05); }
  /** Lower music and ambience a little while someone is talking. */
  duck(on) { if (!this.ctx || this.ducked === on) return; this.ducked = on; const t = this.ctx.currentTime; this.ducks.music.gain.setTargetAtTime(on ? 0.5 : 1, t, on ? 0.12 : 0.6); this.ducks.ambience.gain.setTargetAtTime(on ? 0.68 : 1, t, on ? 0.12 : 0.6); }
  /** A stone room, built from decaying noise the first time someone speaks in a cave. */
  echo() { if (this.room) return this.room; const c = this.ctx, n = Math.round(c.sampleRate * 1.5), b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let low = 0; for (let i = 0; i < n; i++) { const t = i / n; low += ((Math.random() * 2 - 1) - low) * (0.5 - t * 0.35); d[i] = low * (1 - t) ** 3.2 * (i < 400 ? i / 400 : 1); } } this.room = c.createConvolver(); this.room.buffer = b; this.room.connect(this.bus.voice); return this.room; }
  load(path) { if (!this.buffers.has(path)) this.buffers.set(path, fetch(BASE + path + '.mp3').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)).catch((e) => { console.warn('sound missing', path, e); return null; })); return this.buffers.get(path); }
  listener(camera) { if (!this.ctx) return; const l = this.ctx.listener, p = camera.position, e = camera.matrixWorld.elements; if (l.positionX) { const t = this.ctx.currentTime, s = (a, v) => a.setTargetAtTime(v, t, 0.02); s(l.positionX, p.x); s(l.positionY, p.y); s(l.positionZ, p.z); s(l.forwardX, -e[8]); s(l.forwardY, -e[9]); s(l.forwardZ, -e[10]); s(l.upX, e[4]); s(l.upY, e[5]); s(l.upZ, e[6]); } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); } }
  panner(pos, { ref = 3, max = 60, roll = 1.2 } = {}) { const n = this.ctx.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = ref; n.maxDistance = max; n.rolloffFactor = roll; if (n.positionX) { n.positionX.value = pos[0]; n.positionY.value = pos[1]; n.positionZ.value = pos[2]; } else n.setPosition(...pos); return n; }
  async play(path, { pos = null, volume = 1, rate = 1, jitter = 0.06, bus = path.startsWith('ui/') ? 'ui' : 'effects', gap = 0.04 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.voices >= 28) return; const now = this.ctx.currentTime; if (now - (this.last.get(path) ?? -9) < gap) return; this.last.set(path, now); const b = await this.load(path); if (!b) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter); g.gain.value = volume; let out = s.connect(g); if (pos) out = out.connect(this.panner(pos)); out.connect(this.bus[bus]); this.voices++; s.onended = () => { this.voices--; out.disconnect(); g.disconnect(); }; s.start();
  }
  footstep(surface, pos, speed, volume = 1) { const k = FOOT[surface] ?? 'grass'; this.play(`footsteps/${k}${Math.floor(Math.random() * VARIANTS[k])}`, { pos, volume: volume * Math.min(0.75, 0.2 + speed * 0.07), jitter: 0.12, gap: 0.12 }); }
  ui(name) { this.unlock(); this.play(`ui/${name}`, { jitter: 0, volume: 0.6 }); }
  /** Named loop whose volume can be changed every frame without restarting it. */
  async loop(id, path, { pos = null, volume = 0, bus = 'ambience', ref = 6, max = 90, roll = 1.4 } = {}) {
    if (!this.ctx) return; const l = this.loops.get(id); if (l) {
      if (pos && l.pan?.positionX) {
        l.pan.positionX.value = pos[0]; l.pan.positionY.value = pos[1]; l.pan.positionZ.value = pos[2];
      }
      if (Math.abs(l.volume - volume) > 0.01) { l.volume = volume; l.g?.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.7); } return; } if (volume <= 0) return; const e = { volume }; this.loops.set(id, e); const b = await this.load(path); if (!b || this.loops.get(id) !== e) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; e.g = this.ctx.createGain(); e.g.gain.value = 0; e.g.gain.setTargetAtTime(e.volume, this.ctx.currentTime, 0.9); e.s = s; let out = s.connect(e.g); if (pos) { e.pan = this.panner(pos, { ref, max, roll }); out = out.connect(e.pan); } out.connect(this.bus[bus]); s.start(0, Math.random() * b.duration);
  }
  stopLoops() { for (const l of this.loops.values()) { l.g?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); l.s?.stop(this.ctx.currentTime + 1.5); } this.loops.clear(); }
  /** Cross-fades to a looping track. `at` starts it that many seconds in, or waits if negative (kept in step however long the file takes to load). */
  async playMusic(name, fade = 2.5, at = 0) {
    if (!this.ctx) { this.wanted = name; return; } if (this.track === name) return; this.track = name; const t = this.ctx.currentTime; if (this.music) { const m = this.music; m.g.gain.setTargetAtTime(0, t, fade / 3); m.s.stop(t + fade * 2); this.music = null; } if (!name) return;
    const b = await this.load(`music/${name}`); if (!b || this.track !== name) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, this.ctx.currentTime, fade / 3); s.connect(g).connect(this.bus.music); const now = this.ctx.currentTime, off = at + now - t; if (off < 0) s.start(now - off); else s.start(0, off % b.duration); this.music = { s, g, name, began: now - off }; // a negative `at` waits; began is when the loop's first beat was or will be
  }
  dispose() { this.unsub(); this.ctx?.close(); this.ctx = null; }
}
export const audio = new AudioManager();
