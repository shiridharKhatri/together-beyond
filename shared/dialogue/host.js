import { MODE, TICK_RATE } from '../constants/game.js';
import { rng } from '../sim/noise.js';
import { inPair } from '../sim/partner.js';
import { CHATS, LINES, allLines, otherChar, ruleOf } from './lines.js';
import { SECONDS } from './timing.js';

const S = (s) => Math.round(s * TICK_RATE), GAP = S(0.28), QUEUE = S(2.6), length = (id) => S(SECONDS[id] ?? 1.5);

/**
 * Decides who says what, and when. Runs on the server, so both players hear the same words at the same moment.
 *
 * One floor for two speakers. A line may speak if the floor is free or it outranks whoever has it: higher priority cuts in,
 * equal priority waits briefly for its turn, lower priority is dropped. Every trigger has its own rest period, and takes are
 * drawn from a shuffled bag so that none repeats until all have been heard.
 */
export class DialogueHost {
  constructor(sim, seed = 1) {
    this.sim = sim; this.table = allLines(sim.level); this.random = rng(seed * 7 + 3); this.bags = new Map(); this.rest = new Map(); this.queue = []; this.now = null; this.quietSince = 0; this.told = new Set(); this.later = []; this.state = new Map(); this.hinted = 0; this.progress = 0; this.apart = 0; this.missed = false; this.lastHint = null; this.racing = 0; this.still = 0;
  }
  player(char) { for (const p of this.sim.players.values()) if (p.char === char) return p; return null; }
  charOf(id) { return this.sim.players.get(id)?.char ?? null; }
  chance(k) { return this.random() < k; }
  /** A take that has not been used recently. */
  take(trigger, char) { const n = LINES[trigger]?.[char]?.length; if (!n) return null; const key = `${trigger}.${char[0]}`; let bag = this.bags.get(key); if (!bag?.length) { bag = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (n > 1 && bag.at(-1) === this.lastTake?.[key]) bag.unshift(bag.pop()); this.bags.set(key, bag); } const i = bag.pop(); (this.lastTake ??= {})[key] = i; return `${key}${i}`; }

  /** Ask for a line. @returns its id if it will be spoken. */
  say(trigger, char, { after = 0, force = false, odds } = {}) {
    if (!char || !this.player(char)?.active) return null; const rule = ruleOf(trigger), t = this.sim.tick, kind = trigger.replace(/(_.*|\d+)$/, ''); if (after) { this.later.push({ at: t + S(after), trigger, char, force }); return null; }
    if (!force) { if (t < (this.rest.get(kind) ?? 0)) return null; if (!this.chance(odds ?? rule.odds ?? 1)) { this.rest.set(kind, t + S(Math.min(rule.wait, 4))); return null; } } if (!this.admits(rule.p)) return null; const id = this.take(trigger, char); if (!id) return null; this.rest.set(kind, t + S(rule.wait)); this.push([id], rule.p); return id;
  }
  /** A fixed exchange: a story scene, a chat, a memory read aloud. */
  tell(ids, p, { gap } = {}) { if (!this.admits(p)) return false; this.push(ids, p, gap); return true; }
  admits(p) { return !this.now || p > this.now.p || (p === this.now.p && p >= 2 && this.queue.length < 6); }
  push(ids, p, gap = GAP) {
    const t = this.sim.tick; if (this.now && p > this.now.p) { this.queue.length = 0; this.start(ids[0], p, true); ids = ids.slice(1); } else if (p > (this.queue[0]?.p ?? -1)) this.queue = this.queue.filter((q) => q.p >= p); for (const id of ids) this.queue.push({ id, p, gap, until: t + QUEUE + (this.now ? Math.max(0, this.now.end - t) : 0) + this.queue.reduce((n, q) => n + length(q.id) + GAP, 0) }); this.next();
  }
  start(id, p, cut = false) { const t = this.sim.tick, l = this.table.get(id), who = l && this.player(l.who); if (!who) return; this.now = { id, p, end: t + length(id) }; this.quietSince = this.now.end; this.sim.events.push({ type: 'voice', tick: t, id, by: who.id, p, ...(cut && { cut: true }) }); }
  next() { const t = this.sim.tick; if (this.now && t < this.now.end + (this.queue[0]?.gap ?? 0)) return; this.now = null; while (this.queue.length) { const q = this.queue.shift(); if (t <= q.until) return this.start(q.id, q.p); } }
  hush() { this.queue.length = 0; this.later.length = 0; this.now = null; }

  // ---------------------------------------------------------------- what just happened
  hear(e) {
    const c = this.charOf(e.by), o = c && otherChar[c], t = this.sim.tick, level = this.sim.level;
    switch (e.type) {
      case 'cast': { if (!e.ok) { if (e.far) this.say('castFar', c); break; } const verb = e.floe !== undefined ? 'freeze' : level.byId.get(e.id)?.verb; if (LINES[verb] && this.say(verb, c)) this.say('admire', o, { after: 1.6 }); break; }
      case 'refused': this.say('refused', c); break; case 'wrong': this.say('wrong', this.chance(0.5) ? 'luna' : 'sol'); break; case 'rune': this.say('rune', this.chance(0.5) ? 'luna' : 'sol'); break; case 'interact': this.say('lever', c); this.moved(); break;
      case 'pickup': this.say('pickup', c); this.moved(); break; case 'drop': this.say('drop', c); break; case 'checkpoint': this.say('checkpoint', this.chance(0.5) ? 'luna' : 'sol', { after: 1 }); this.moved(); break;
      case 'solved': if (e.id !== 'complete') { const a = this.chance(0.5) ? 'luna' : 'sol'; this.say('solved', a, { after: 0.5, force: true }); this.say('solvedReply', otherChar[a], { after: 0.9, force: true }); } this.moved(); break;
      case 'collect': { const who = this.charOf(e.by) ?? this.nearest(e.id); if (who) { const first = this.take('memory', who); this.tell([first, `read.${e.id}.${who[0]}`], 3, { gap: S(0.7) }); } break; }
      case 'thaw': { const near = [...this.sim.players.values()].some((p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < 4); if (near) this.say('thaw', this.chance(0.5) ? 'luna' : 'sol'); break; }
      case 'respawn': if (e.cause !== 'restart') { this.say('respawn', c, { after: 0.7 }); this.say('respawnOther', o, { after: 1 }); } break;
      case 'emote': this.say({ wave: 'wave', cheer: 'cheer', laugh: 'laugh', dance: 'danceAlone', sit: 'sitDown' }[e.name], c); break;
      case 'story': if (this.sim.cinematic && this.sim.cinematic.id !== level.byId.get(e.id).cinematic) { (this.held ??= []).push(e); break; } /* another scene is playing: wait for it */ this.queue.length = this.later.length = 0; this.tell(level.byId.get(e.id).lines.map((_, i) => `story.${e.id}.${i}`), 5, { gap: S(0.45) }); this.moved(); break;
      case 'partner': this.partner(e, c, o, t); break; case 'cinematicEnd': { this.quietSince = t; const held = this.held?.splice(0) ?? []; for (const h of held) this.hear(h); break; } case 'objective': this.moved(); break;
    }
  }
  moved() { this.progress = this.sim.tick; this.still = 0; }
  nearest(id) { const p = this.sim.level.byId.get(id)?.pos; let best = null, d = 1e9; for (const q of this.sim.players.values()) { const r = Math.hypot(q.sim.x - p[0], q.sim.z - p[2]); if (r < d) { d = r; best = q.char; } } return best; }
  partner(e, c, o, t) {
    const a = this.charOf(this.sim.partner.pair?.a) ?? c, b = otherChar[a];
    if (e.op === 'ask') this.say(`ask_${e.kind}`, c, { force: true }); else if (e.op === 'yes') this.say('yes', c, { force: true }); else if (e.op === 'no') { this.say('no', c, { force: true }); this.say('letdown', o, { after: 0.4, force: true }); }
    else if (e.op === 'caught') { this.say('caught', a, { force: true }); this.say('caughtMe', b, { after: 0.4, force: true }); }
    else if (e.op === 'start') {
      const s = { hug: [['hug', this.chance(0.5) ? a : b, 1.5]], kiss: [['kissed', b, 1.9], ['kissing', a, 2.1]], highfive: [['highfive', a, 0.62], ['highfive', b, 0.64]], celebrate: [['celebrate', a, 0.6], ['celebrate', b, 0.7]], sit: [['sitDown', a, 1.3], ['sitDown', b, 1.5]], dance: [['dance', a, 2.2]], climb: [['boosting', a, 0.6]], hands: [['hands', this.chance(0.5) ? a : b, 2]], piggyback: [['carrying', a, 1.6], ['carried', b, 2.6]], carry: [['carrying', a, 1.8], ['carried', b, 2.8]] }[e.kind] ?? []; for (const [k, who, at] of s) this.say(k, who, { after: at, force: ruleOf(k).p >= 3 }); this.moment = { kind: e.kind, at: t, chats: 0, next: t + S(e.kind === 'sit' ? 7 : 13) };
    } else if (e.op === 'end') { if (e.kind === 'climb' && e.why === 'done') this.say('thanks', otherChar[c], { after: 0.3 }); if (e.phase === 'exit') this.say('setDown', this.chance(0.6) ? a : b, { after: 0.1 }); this.later = this.later.filter((l) => !['hug', 'kissed', 'kissing', 'dance', 'hands', 'carrying', 'carried', 'boosting', 'sitDown'].includes(l.trigger)); this.moment = null; }
  }
  /** The quick messages and map marks, spoken as well as written. */
  quick(id, n) { return this.say(`say${n}`, this.charOf(id), { force: true }); }
  mark(id) { return this.say('mark', this.charOf(id)); }

  // ---------------------------------------------------------------- every tick
  update(tick) {
    const list = [...this.sim.players.values()].filter((p) => p.active), due = this.later.filter((l) => l.at <= tick); if (due.length) { this.later = this.later.filter((l) => l.at > tick); for (const l of due) this.say(l.trigger, l.char, { force: l.force }); } this.next(); if (this.sim.cinematic) { this.progress++; return; }
    for (const p of list) this.watch(p, tick); if (list.length < 2 || tick % 15) return; const [a, b] = list, d = Math.hypot(a.sim.x - b.sim.x, a.sim.z - b.sim.z), met = this.sim.puzzles.states.get('storyMeet')?.on !== false, fast = (p) => Math.hypot(p.sim.vx, p.sim.vz) > 6.4, quiet = !this.now && tick - this.quietSince > S(6), resting = list.every((p) => Math.hypot(p.sim.vx, p.sim.vz) < 0.4);
    this.racing = fast(a) && fast(b) && d < 12 ? this.racing + 1 : 0; if (this.racing === 8) this.say('sprint', this.chance(0.5) ? 'luna' : 'sol'); this.still = resting ? this.still + 0.25 : 0;
    if (met) { this.apart = d > 42 ? this.apart + 0.25 : 0; if (this.apart > 25 && this.say('lonely', this.chance(0.5) ? 'luna' : 'sol')) { this.apart = 0; this.missed = true; } if (this.missed && d < 7) { this.missed = false; this.say('reunited', this.chance(0.5) ? 'luna' : 'sol'); } } if (!quiet) return;
    if (this.moment && tick > this.moment.next) { const m = this.moment; if (m.kind === 'sit' || m.kind === 'hands') { m.next = tick + S(this.chat((c) => c[m.kind]) ? 26 : 60); return; } if (m.kind === 'dance') { this.say('dance', this.chance(0.5) ? 'luna' : 'sol'); m.next = tick + S(9); return; } if (['piggyback', 'carry'].includes(m.kind)) { const lead = this.charOf(this.sim.partner.pair?.a); if (lead) this.say(this.chance(0.5) ? 'carrying' : 'carried', lead); m.next = tick + S(16); return; } }
    if (d < 20) { for (const [id, c] of Object.entries(CHATS)) if (c.at && !this.told.has(id)) { const z = this.zone(c.at); if (z && list.every((p) => Math.hypot(p.sim.x - z[0], p.sim.z - z[2]) < 17 && Math.abs(p.sim.y - z[1]) < 9)) { this.told.add(id); this.tell(c.lines.map((_, i) => `chat.${id}.${i}`), 1); return; } } }
    const stuck = tick - this.progress, hint = `hint${this.sim.puzzles.objective}`; if (stuck > S(100) && tick > this.hinted && LINES[hint]) { const who = this.lastHint ? otherChar[this.lastHint] : this.chance(0.5) ? 'luna' : 'sol'; if (this.say(hint, who, { force: true })) { this.lastHint = who; this.hinted = tick + S(95); return; } }
    if (this.still > 22 && tick - this.quietSince > S(18)) { if (d > 14 || !this.chance(0.45) || !this.chat((c) => c.any)) this.say('idle', this.chance(0.5) ? 'luna' : 'sol'); this.still = 4; }
  }
  zone(id) { return (this.sim.level.json ?? this.sim.level).zones?.find((z) => z.id === id)?.origin; }
  /** One small conversation that has not been had yet. Once all have been had, start over. */
  chat(fits) { let left = Object.entries(CHATS).filter(([id, c]) => fits(c) && !this.told.has(id)); if (!left.length) { for (const [id, c] of Object.entries(CHATS)) if (fits(c)) this.told.delete(id); left = Object.entries(CHATS).filter(([, c]) => fits(c)); this.repeat = true; return false; } const [id, c] = left[Math.floor(this.random() * left.length)]; if (!this.tell(c.lines.map((_, i) => `chat.${id}.${i}`), 1)) return false; this.told.add(id); return true; }
  watch(p, tick) {
    const s = p.sim, m = this.state.get(p.id) ?? {}, tied = inPair(this.sim.partner.pair, p.id) && this.sim.partner.pair.phase !== 'ask'; this.state.set(p.id, m);
    if (p.bounced) this.say('bounce', p.char); if (!tied) { if (s.mode === MODE.SWIM && m.mode !== MODE.SWIM) { this.say('swimIn', p.char); m.swam = tick; } if (s.mode === MODE.WALK && m.mode === MODE.SWIM && s.grounded === false) m.leftWater = tick; if (m.leftWater && s.grounded && tick - m.leftWater < S(2)) { m.leftWater = 0; if (tick - m.swam > S(2)) this.say('swimOut', p.char); } if (s.mode === MODE.CLIMB && m.mode !== MODE.CLIMB) { m.climbFrom = s.y; this.say('climbStart', p.char); } if (m.mode === MODE.CLIMB && s.mode === MODE.WALK) m.topped = s.y - m.climbFrom > 3 ? tick : 0; if (m.topped && s.grounded && tick - m.topped < S(1.5)) { m.topped = 0; this.say('climbTop', p.char); } }
    const falling = !s.grounded && s.mode === MODE.WALK && s.vy < -14.5; if (falling && !m.falling) this.say('falling', p.char); m.falling = falling; m.mode = s.mode;
  }
}
