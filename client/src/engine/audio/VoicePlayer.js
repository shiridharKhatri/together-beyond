import { audio } from './AudioManager.js';
import { settings } from '../../stores/settings.js';

const BASE = '/assets/audio/voice/', KEEP = 48, CODE = (s, i) => (s.charCodeAt(i) - 65) / 15;

/**
 * Plays recorded lines from the two characters' mouths. Takes are fetched in packs, decoded one at a time when needed and
 * forgotten again. Each speaker has one voice: a new line from the same speaker replaces the old one with a short fade.
 * Timing never depends on sound: with voices muted, faces and subtitles still run.
 */
export class VoicePlayer {
  constructor() { this.packs = new Map(); this.decoded = new Map(); this.active = new Map(); this.index = null; }
  async prepare() { this.index ??= fetch(`${BASE}index.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((t) => (this.table = t)).catch((e) => { console.warn('voices unavailable', e); this.index = null; return null; }); await this.index; }
  /** Fetch packs the player is likely to need soon, without holding anything up. */
  async warm(groups) { await this.prepare(); for (const g of groups) { await this.pack(g); await new Promise((r) => { setTimeout(r, 250); }); } }
  pack(g) { if (!this.packs.has(g)) this.packs.set(g, fetch(`${BASE}${g}.pack`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).catch((e) => { console.warn('voice pack missing', g, e); this.packs.delete(g); return null; })); return this.packs.get(g); }
  async take(id) {
    const hit = this.decoded.get(id); if (hit) { this.decoded.delete(id); this.decoded.set(id, hit); return hit; } await this.prepare(); const e = this.table?.[id]; if (!e || !audio.ctx) return null; const p = this.pack(e[0]).then((buf) => buf && audio.ctx.decodeAudioData(buf.slice(e[1], e[1] + e[2]))).catch(() => null); this.decoded.set(id, p); if (this.decoded.size > KEEP) this.decoded.delete(this.decoded.keys().next().value); return p;
  }
  seconds(id) { return this.table?.[id]?.[3] ?? 1.5; }
  /**
   * @param who speaker key, one voice each. @param o {at: () => [x, y, z] | null for a voice with no place, near: 0..1 share heard regardless of distance, volume, cave}
   * @returns a handle with {id, who, seconds, elapsed(), mouth(), done}
   */
  speak(id, who, { at = null, near = 0, volume = 1, cave = 0 } = {}) {
    this.stop(who, 0.07); const player = this, h = { id, who, at, began: performance.now(), seconds: this.seconds(id), track: this.table?.[id]?.[4] ?? '', get elapsed() { return (performance.now() - h.began) / 1000; }, get done() { return h.over || h.elapsed > h.seconds; }, mouth(out) { const f = h.elapsed * 25, i = Math.floor(f) * 2, k = f - Math.floor(f), n = h.track.length; if (i + 3 >= n) { out[0] = out[1] = 0; return out; } for (const c of [0, 1]) out[c] = CODE(h.track, i + c) * (1 - k) + CODE(h.track, i + 2 + c) * k; return out; } }; this.active.set(who, h);
    const s = settings.get(); if (audio.ctx?.state === 'running' && !s.voiceMuted && s.audio.voice > 0) this.take(id).then((b) => {
      if (!b || h.over || player.active.get(who) !== h) return; const late = h.elapsed; if (late > b.duration * 0.6) return; const c = audio.ctx, src = c.createBufferSource(), g = c.createGain(); src.buffer = b; h.seconds = b.duration; h.src = src; h.g = g; g.gain.value = volume; src.connect(g); const p = at?.();
      if (p) { const pan = h.pan = audio.panner(p, { ref: 5, max: 80, roll: 1.15 }), place = c.createGain(); place.gain.value = 1 - near; g.connect(pan).connect(place).connect(audio.bus.voice); if (near > 0) { const flat = c.createGain(); flat.gain.value = near; g.connect(flat).connect(audio.bus.voice); } } else g.connect(audio.bus.voice);
      if (cave > 0.05) { const wet = c.createGain(); wet.gain.value = cave * 0.4; g.connect(wet).connect(audio.echo()); } src.onended = () => { g.disconnect(); if (player.active.get(who) === h) { player.active.delete(who); player.duck(); } }; if (late < 0.12) { h.began = performance.now(); src.start(); } else src.start(0, late); // a late pack joins the line where it already is, in step with the subtitle and the other player
    }); this.duck(); return h;
  }
  stop(who, fade = 0.12) { const h = this.active.get(who); if (!h) return; h.over = true; this.active.delete(who); if (h.src) { const t = audio.ctx.currentTime; h.g.gain.setTargetAtTime(0, t, fade / 3); try { h.src.stop(t + fade * 2); } catch { /* already finished */ } } this.duck(); }
  stopAll() { for (const w of [...this.active.keys()]) this.stop(w); }
  /** Music and forest step back while anyone speaks. */
  duck() { audio.duck(this.active.size > 0 && !settings.get().voiceMuted); }
  update() { for (const [w, h] of this.active) { const p = h.pan && h.at?.(); if (p && h.pan.positionX) { const t = audio.ctx.currentTime; h.pan.positionX.setTargetAtTime(p[0], t, 0.03); h.pan.positionY.setTargetAtTime(p[1], t, 0.03); h.pan.positionZ.setTargetAtTime(p[2], t, 0.03); } if (h.done && !h.src) { this.active.delete(w); this.duck(); } } }
}
export const voice = new VoicePlayer();
