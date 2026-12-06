import { audio } from '../../engine/audio/AudioManager.js';
import { TICK_RATE } from '@tb/shared/constants/game.js';

/** Chooses ambience and music from where the player is and what they are doing. */
export class Soundscape {
  constructor(level) { this.level = level; const at = (id) => level.byId.get(id)?.pos; this.points = [at('river') && ['river', 'ambience/river', [...at('river')], 0.9], level.id === 'forgotten-forest' && ['brook', 'ambience/river', [0, 3.6, 173], 0.35], ...(level.json.waterfalls ?? []).map((f, i) => [`gorgeFall${i}`, 'ambience/waterfall', [f.pos[0], f.pos[1] - f.height * 0.65, f.pos[2] + f.bow], 0.65]), at('curtain') && ['curtain', 'ambience/waterfall', [...at('curtain')], 1], ...(level.json.ambience ?? []).map((a, i) => [`amb${i}`, `ambience/${a.sound}`, level.place(a.zone, a.pos), a.volume ?? 0.8])].filter(Boolean); /* chapter 1's named waters, plus any chapter's own list */ this.track = null; this.puzzleUntil = 0; }
  update(camera, s, tick, cave, me, pair = null) {
    if (!audio.ctx) return; audio.loop('forest', 'ambience/forest', { volume: 0.55 * (1 - cave) }); audio.loop('wind', 'ambience/wind', { volume: (0.12 + Math.max(0, me.y - 10) * 0.008) * (1 - cave) }); audio.loop('cave', 'ambience/cave', { volume: 0.6 * cave });
    for (const [id, path, pos, vol] of this.points) { const d = Math.hypot(pos[2] - me.z, (id === 'river' || id === 'brook' ? 0 : pos[0] - me.x)); const p = id === 'river' || id === 'brook' ? [me.x, pos[1], pos[2]] : pos; if (d < 70 || audio.loops.has(id)) audio.loop(id, path, { pos: p, volume: d < 70 ? vol : 0, ref: 7 }); } const g = s.entities.get('gorgeMachine')?.on || s.entities.get('lift')?.rate > 0; audio.loop('machine', 'effects/machine', { volume: g ? 0.4 : 0, bus: 'effects', pos: g ? [me.x, me.y, me.z - 6] : null });
    const working = s.entities.get('runeWall')?.on || s.entities.get('gorgeMachine')?.on || s.entities.get('basinMachine')?.on || (s.objective >= 8 && s.objective < 11); if (working) this.puzzleUntil = tick + 1200; const dancing = pair?.kind === 'dance' && pair.phase === 'scene', want = s.cinematic ? null : dancing ? 'dance' : tick < this.puzzleUntil ? 'puzzle' : 'explore';
    if (want && want !== this.track) { const from = this.track; this.track = want; audio.playMusic(want, want === 'dance' ? 0.9 : from === 'dance' ? 2 : 4, dancing ? (tick - pair.t0) / TICK_RATE : 0); } // the dance track is two loops of the dance, so starting it from the dance's own clock keeps the steps on the beat if (!want) this.track = null;
  }
  stop() { if (audio.ctx) audio.stopLoops(); this.track = null; }
}
