import * as THREE from 'three/webgpu';
import { ABILITIES } from '@tb/shared/constants/game.js';
import { hud } from '../../stores/store.js';
import { raceOrder } from '../puzzles/GameViews.js';

const V = new THREE.Vector3(), VERB = { freeze: 'Freeze', crystal: 'Light the crystal', reveal: 'Reveal the runes', slow: 'Slow it down', grow: 'Grow', power: 'Kindle', move: 'Move' };
/** Turns simulation state into the few facts the HUD shows. Runs at 10 Hz; markers are positioned directly on DOM nodes. */
export class HudFeed {
  constructor(game) { this.game = game; this.next = 0; this.until = 0; this.marks = []; this.nodes = {}; }
  reset() { this.until = 0; this.marks.length = 0; hud.set({ memoriesTotal: this.game.world.level.entities.filter((e) => e.type === 'collectible').length }); }
  toast(text, kind = 'info') { const id = performance.now(); hud.set({ toast: { text, kind, id } }); clearTimeout(this.toastT); this.toastT = setTimeout(() => hud.get().toast?.id === id && hud.set({ toast: null }), 3600); }
  memory(text) { hud.set({ memory: text }); clearTimeout(this.memT); this.memT = setTimeout(() => hud.set({ memory: null }), 6500); }
  caption(text, duration) { this.spoken = null; hud.set({ subtitle: { text } }); this.until = performance.now() + duration * 1000 - 300; }
  /** Subtitle for a spoken line. Lasts as long as the voice, and never too short to read. */
  speech(line, seconds) { if (line.aside && this.spoken && !this.spoken.aside && performance.now() < this.until) return; this.spoken = line; hud.set({ subtitle: line }); this.until = performance.now() + Math.max(seconds * 1000 + 350, 700 + line.text.length * 34); }
  say(by, text, aside = false) { const p = this.game.session?.state.players.get(by); if (p) hud.set({ chat: { name: p.name, char: p.char, text, aside, id: performance.now() } }); clearTimeout(this.chatT); this.chatT = setTimeout(() => hud.set({ chat: null }), 4200); }
  mark(by, pos) { const p = this.game.session?.state.players.get(by); this.marks = this.marks.filter((m) => m.by !== by); if (p) this.marks.push({ by, pos, char: p.char, until: performance.now() + 7000 }); hud.set({ marks: this.marks.map((m) => ({ by: m.by, char: m.char })) }); }

  /**
   * An objective can list, per character, the steps that make it up. The current one is the first that is not done yet:
   * done when its entity is on, or when the player has climbed to its height. Its focus moves the goal marker and its text
   * replaces the objective's hint, so each player always sees their own next move. `waiting` is shown instead while the
   * thing it needs from the partner is not there yet.
   */
  step(obj, S, me) {
    const list = obj?.steps?.[S.char]; if (!list || !me) return null; const lvl = this.game.world.level, st = S.state.entities, y = (id) => S.helper.posOf(lvl.byId.get(id), S.clock.tick)[1];
    const done = (u) => !!u && ((u.on && st.get(u.on)?.on) || (u.above && me.y >= y(u.above) + (u.plus ?? -0.3)));
    const s = list.find((x) => !done(x.until)) ?? list[list.length - 1]; return { focus: s.focus, text: s.needs && !st.get(s.needs)?.on ? s.waiting : s.text };
  }
  update(dt, now, S, me) {
    if (now > this.until && hud.get().subtitle) hud.set({ subtitle: null });
    const partner = [...S.state.players].find(([id]) => id !== S.me), ps = partner && S.views.get(partner[0])?.state; this.place('partner', ps && [ps.x, ps.y + 2.15, ps.z], me); const lvl = this.game.world.level, obj = lvl.objectives[S.state.objective], step = this.step(obj, S, me), f = step?.focus ?? obj?.focus?.[S.char], fe = f && lvl.byId.get(f); this.hint = step?.text ?? obj?.[S.char] ?? ''; this.place('goal', fe && !S.state.cinematic ? S.helper.posOf(fe, S.clock.tick).map((v, i) => v + (i === 1 ? 2 : 0)) : null, me);
    for (const m of this.marks) { if (now > m.until) m.dead = true; this.place(`mark-${m.by}`, m.dead ? null : m.pos, me); } if (this.marks.some((m) => m.dead)) { this.marks = this.marks.filter((m) => !m.dead); hud.set({ marks: this.marks.map((m) => ({ by: m.by, char: m.char })) }); }
    if (now < this.next) return; this.next = now + 100; const s = S.state, h = S.helper, st = s.entities, prompts = [], aim = this.game.rig.forward; h.tick = S.clock.tick;
    const ab = ABILITIES[S.char], slots = {}; if (!s.cinematic) { for (const slot of ['primary', 'secondary']) { const t = h.findTarget(S.char, slot, me, aim); slots[slot] = t ? { verb: VERB[t.verb], ready: h.cond(t.requires), on: st.get(t.id).on } : null; if (t && !st.get(t.id).on) prompts.push({ action: slot === 'primary' ? 'ability' : 'ability2', text: VERB[t.verb], dim: !h.cond(t.requires) }); } const i = h.findInteract(me, me.carrying); if (me.carrying) prompts.push({ action: 'interact', text: 'Set it down' }); else if (i) prompts.push({ action: 'interact', text: i.type === 'lever' ? 'Pull the lever' : 'Carry the hearthstone' }); const c = h.coopNear(me), near = ps && Math.hypot(ps.x - me.x, ps.z - me.z) < 3.4, q = S.director.now; if (c) prompts.push({ action: 'coop', text: 'Hold together' }); else if (near && !q && !me.carrying && !hud.get().partnerMenu) prompts.push({ action: 'coop', text: 'Together', quiet: true }); }
    const timers = []; for (const e of lvl.entities) if ((e.type === 'target' || e.type === 'reveal') && e.duration) { const x = st.get(e.id); if (x.on && x.until > S.clock.tick && !(e.retireWhen && st.get(e.retireWhen).on)) timers.push({ id: e.id, verb: VERB[e.verb], owner: ['freeze', 'crystal', 'reveal', 'slow'].includes(e.verb) ? 'luna' : 'sol', left: Math.ceil((x.until - S.clock.tick) / 60), total: e.duration }); }
    let mem = 0; for (const e of lvl.entities) if (e.type === 'collectible' && st.get(e.id).on) mem++; const coop = st.get(lvl.entities.find((e) => e.type === 'coop')?.id ?? ''), patch = { objective: obj?.text, hint: this.hint, abilities: { char: S.char, primary: ab.primary.name, secondary: ab.secondary.name, does: [ab.primary.does, ab.secondary.does], slots }, checkpoint: s.checkpoint, memories: mem, coop: coop && !coop.on ? Math.min(1, coop.n / 150) : 0, partner: partner ? { name: partner[1].name, char: partner[1].char, distance: ps ? Math.round(Math.hypot(ps.x - me.x, ps.z - me.z)) : 0 } : null }; const keep = (k, v) => { if (JSON.stringify(hud.get()[k]) !== JSON.stringify(v)) patch[k] = v; }; keep('prompts', prompts); keep('timers', timers); keep('game', this.games(S, lvl, st, me)); if (JSON.stringify(patch.abilities) === JSON.stringify(hud.get().abilities)) delete patch.abilities; if (JSON.stringify(patch.partner) === JSON.stringify(hud.get().partner)) delete patch.partner; hud.set(patch);
  }
  /** The panel for whichever Chapter 2 game is under way or waiting nearby. */
  games(S, lvl, st, me) {
    if (S.state.cinematic) return null;
    const tick = S.clock.tick, left = (until) => Math.max(0, Math.ceil((until - tick) / 60)), partner = S.char === 'luna' ? 'Sol' : 'Luna', i = S.char === 'luna' ? 0 : 1;
    for (const e of lvl.entities) {
      if (!['race', 'herd', 'spirit'].includes(e.type)) continue; const s = st.get(e.id); if (!s || s.on || !S.helper.cond(e.requires)) continue;
      if (e.type === 'race') {
        const o = raceOrder(s), of = e.gates.length, near = Math.hypot(me.x - e.pos[0], me.z - e.pos[2]) < 30;
        if (s.n === 0) { if (near) return { kind: 'race', title: e.solves ?? 'Race', lines: [e.optional ? 'Just for fun: stand in the start ring together' : 'Stand in the start ring together'] }; continue; }
        if (s.n === 1) return { kind: 'race', title: e.solves ?? 'Race', lines: ['Get ready'], big: String(Math.max(1, left(s.t0))) };
        const mine = o[2 + i] ? 'You finished!' : `Gate ${o[i]} of ${of}`, theirs = o[3 - i] ? `${partner} finished` : `${partner}: ${o[1 - i]} of ${of}`;
        return { kind: 'race', title: e.solves ?? 'Race', lines: [mine, theirs], time: left(s.until), big: tick - s.t0 < 50 ? 'Go!' : null };
      }
      if (e.type === 'herd') { if (s.n !== 1) { if (e.ring && Math.hypot(me.x - e.pos[0], me.z - e.pos[2]) < 14) return { kind: 'herd', title: e.solves ?? 'Catch them', lines: [e.optional ? 'Just for fun: stand in the glowing ring together' : 'Stand in the glowing ring together'] }; continue; } const all = lvl.entities.filter((c) => c.type === 'critter' && c.herd === e.id), got = all.filter((c) => st.get(c.id)?.on).length; return { kind: 'herd', title: e.solves ?? 'Catch them', lines: [`Caught ${got} of ${all.length}`], time: left(s.until) }; }
      if (e.type === 'spirit' && Math.hypot(me.x - s.x, me.z - s.z) < 40) return { kind: 'spirit', title: e.solves ?? 'Wind spirit', lines: [s.rate > 0 ? 'It is getting away!' : 'Walk up to it together'] };
    }
    return null;
  }
  /** Project a world point to a DOM marker, clamped to the screen edge with an arrow when off-screen. */
  place(id, pos, me) {
    const n = (this.nodes[id]?.isConnected ? this.nodes[id] : (this.nodes[id] = document.getElementById(`marker-${id}`))); if (!n) return; if (!pos) { n.style.opacity = 0; return; } const cam = this.game.camera, w = innerWidth, h = innerHeight; V.set(...pos).project(cam); const d = Math.hypot(pos[0] - me.x, pos[2] - me.z), behind = V.z > 1; let x = V.x, y = V.y; if (behind) { x = -x; y = -1; } const off = behind || Math.abs(x) > 0.94 || Math.abs(y) > 0.88; if (off) { const k = Math.max(Math.abs(x) / 0.94, Math.abs(y) / 0.86); x /= k; y /= k; }
    let px = (x + 1) / 2 * w, py = (1 - y) / 2 * h; if (off) { const touch = document.querySelector('.touch-hud'); px = Math.min(w - 46, Math.max(46, px)); py = Math.min(h - (touch ? (h > w ? 260 : 150) : 80), Math.max(touch ? 120 : 90, py)); } // edge markers stay clear of the corner buttons
    n.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; const near = id === 'goal' ? 4 : id === 'partner' ? 6 : 1; n.style.opacity = off ? 0.95 : d < near ? 0 : Math.min(0.9, (d - near) / 5); n.dataset.off = off ? '1' : ''; n.style.setProperty('--angle', `${Math.atan2(-y, x).toFixed(2)}rad`); const t = n.querySelector('b'); if (t && n.dataset.d !== String(Math.round(d))) { n.dataset.d = Math.round(d); t.textContent = `${Math.round(d)} m`; }
  }
}
