import * as THREE from 'three/webgpu';
import { LINES, allLines, ruleOf, sceneLine, storyPack } from '@tb/shared/dialogue/lines.js';
import { voice } from '../../engine/audio/VoicePlayer.js';
import { settings } from '../../stores/settings.js';

const V = new THREE.Vector3(), SOUND = { laugh: 'laughs', giggle: 'giggles', chuckle: 'chuckles', gasp: 'gasps', yelp: 'yelps', squeal: 'squeals', hup: 'hup', hah: 'hah', hyah: 'hyah' }, caption = (t) => (t.startsWith('(') ? `[${SOUND[t.slice(1, -1)] ?? t.slice(1, -1)}]` : t), LEVEL = { all: 0, important: 2, story: 5 };

/** Gives the server's words a body: the right mouth, the right face, the right place in the world, and a subtitle. */
export class Dialogue {
  constructor(game) { this.game = game; this.speaking = new Map(); this.rest = new Map(); this.last = new Map(); this.mouth = [0, 0]; }
  /** The lines of whichever chapter is loaded now. */
  get lines() { const l = this.game.world.level; if (this.for !== l) { this.for = l; this.table = allLines(l); } return this.table; }
  begin() { voice.warm(['body', storyPack(this.game.world.level), 'puzzle', 'partner', 'talk']); }
  end() { voice.stopAll(); this.speaking.clear(); }
  viewOf(char) { const S = this.game.session; if (S) for (const v of S.views.values()) if (v.char === char) return v; return null; }
  /** A line chosen by the server. Both players get the same one. */
  hear(e) { const l = this.lines.get(e.id); if (!l || e.p < LEVEL[settings.get().chatter ?? 'all']) return; if (e.cut) for (const w of [...this.speaking.keys()]) if (w !== l.who) this.hush(w); this.say(l, e.p); }
  say(l, p) {
    const view = this.viewOf(l.who), S = this.game.session, me = S && S.char === l.who, cave = this.game.world.atmosphere?.cave ?? 0, at = () => { const v = this.viewOf(l.who); if (!v) return null; v.head(V); return [V.x, V.y, V.z]; };
    const h = voice.speak(l.id, l.who, { at: view ? at : null, near: me ? 0.45 : p >= 5 ? 0.5 : p >= 3 ? 0.22 : 0.08, volume: p <= 1 ? 0.82 : 1, cave }); h.line = l; this.speaking.set(l.who, h); const funny = /^\((laugh|giggle|chuckle)/.test(l.text); if (view) { view.voice = h; h.grin = funny ? 0.5 : 0; if (funny) view.feel('joy', h.seconds + 0.7); else if (l.mood === 'excited') view.feel(h.seconds > 0.9 ? 'joy' : 'happy', h.seconds + 0.3); else if (l.mood !== 'calm') view.feel(l.mood === 'warm' ? 'happy' : l.mood === 'soft' ? 'calm' : l.mood === 'tease' || l.mood === 'proud' ? 'happy' : l.mood === 'excited' ? 'happy' : l.mood, h.seconds + 0.25); }
    const player = S && [...S.state.players.values()].find((x) => x.char === l.who); this.game.hudFeed.speech({ who: l.who, name: l.who === 'luna' ? 'Luna' : 'Sol', text: caption(l.text), player: player?.name, aside: p <= 1 }, h.seconds); return h;
  }
  hush(who) { voice.stop(who); this.speaking.delete(who); const v = this.viewOf(who); if (v) v.voice = null; }
  /** Grunts and giggles that must come with the movement itself are chosen on the spot instead of waiting for the server. */
  effort(trigger, char) {
    const now = performance.now() / 1000, rule = ruleOf(trigger), key = `${trigger}.${char}`; if (rule.p < LEVEL[settings.get().chatter ?? 'all'] || now < (this.rest.get(key) ?? 0) || Math.random() > (rule.odds ?? 1)) return; const busy = this.speaking.get(char); if (busy && !busy.done && this.priority(busy) >= rule.p) return; const n = LINES[trigger][char].length; let i = Math.floor(Math.random() * n); if (i === this.last.get(key)) i = (i + 1) % n; this.last.set(key, i); this.rest.set(key, now + rule.wait); this.say(this.lines.get(`${trigger}.${char[0]}${i}`), rule.p);
  }
  priority(h) { const t = h.id.split('.')[0]; return ruleOf(t === 'read' ? 'memory' : t).p; }
  /** A narrated caption in a cut scene: no place in the world, just close to the ear. */
  narrate(scene, shot) { const l = this.lines.get(sceneLine(this.game.world.level, scene, shot)); if (!l) return; for (const w of [...this.speaking.keys()]) this.hush(w); voice.speak(l.id, 'narrator', { volume: 1.05 }); }
  stopNarration() { voice.stop('narrator', 0.25); }
  update() { voice.update(); for (const [w, h] of this.speaking) if (h.done) { this.speaking.delete(w); const v = this.viewOf(w); if (v?.voice === h) v.voice = null; } }
}
