import { ABILITIES, BTN, EMOTES, FLOE, INTERACT_RANGE, TICK_RATE } from '../constants/game.js';
import { rng } from './noise.js';
import { moverPos, rawPhase, setRate, waterLevel } from './movers.js';
import { GAME_TYPES, gameState, resetGame, updateGames } from './games.js';

const PERSISTENT = new Set(['lever', 'collectible', 'sequence', 'checkpoint', 'story', 'coop', ...GAME_TYPES]);
const sec = (s) => Math.round(s * TICK_RATE);

/**
 * Data-driven puzzle state. Pure logic: no physics engine, no networking, so it can be unit tested and
 * is only ever advanced by the server. Clients receive the resulting entity states.
 */
export class PuzzleSystem {
  constructor(level, { seed = 1, saved = null, groundY = null, tick = 0 } = {}) {
    Object.assign(this, { level, seed, tick, groundY: groundY ?? ((x, z) => level.terrain.height(x, z)), events: [], floes: Array(FLOE.max).fill(null), checkpoint: 0, objective: 0 });
    this.states = new Map();
    this.logic = level.entities.filter((e) => e.type === 'logic' || e.type === 'waterFull');
    for (const e of level.entities) this.states.set(e.id, this.initial(e));
    for (const e of this.of('sequence')) { // order differs per adventure, so it cannot be looked up
      const r = rng(seed * 31 + e.index), pool = [...e.obelisks], order = [];
      while (order.length < e.length) order.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
      this.states.get(e.id).order = order;
    }
    if (saved) this.restore(saved);
    this.evaluate(tick, []);
    if (saved) for (const e of [...this.of('mover'), ...this.of('water')]) { const st = this.states.get(e.id); if (st.rate > 0 && e.mode !== 'oscillate') { st.phase0 = 1; } }
    this.events.length = 0;
  }

  initial(e) {
    const st = { on: e.type === 'solid' || e.type === 'climb' ? !e.when : false, t0: 0, until: 0, phase0: e.phase ?? 0, rate: 0, tick0: this.tick, n: 0 };
    if (e.type === 'carryable') Object.assign(st, { x: e.pos[0], y: e.pos[1], z: e.pos[2], holder: '' });
    return Object.assign(st, gameState(e));
  }
  of(type) { return (this._by ??= Map.groupBy(this.level.entities, (e) => e.type)).get(type) ?? []; }
  persistent(e) { return PERSISTENT.has(e.type) || e.latch || (e.type === 'target' && !e.duration); }
  save() {
    const solved = this.level.entities.filter((e) => this.persistent(e) && this.states.get(e.id).on).map((e) => e.id);
    return { checkpoint: this.checkpoint, solved };
  }
  restore(s) {
    this.checkpoint = s.checkpoint ?? 0;
    for (const id of s.solved ?? []) { const st = this.states.get(id); if (st) st.on = true; }
    for (const e of this.of('carryable')) if (e.doneWhen && this.cond(e.doneWhen) && e.donePos) Object.assign(this.states.get(e.id), { x: e.donePos[0], z: e.donePos[2] });
  }
  /** Return unfinished puzzle pieces to their starting state. Anything already solved stays solved. */
  reset(tick) {
    for (const e of this.level.entities) {
      if (this.persistent(e) && this.states.get(e.id).on) continue;
      const st = this.states.get(e.id);
      if (e.type === 'carryable') { if (!(e.doneWhen && this.cond(e.doneWhen))) Object.assign(st, { x: e.pos[0], y: e.pos[1], z: e.pos[2], holder: '' }); }
      else if (['target', 'reveal', 'obelisk'].includes(e.type)) Object.assign(st, { on: false, until: 0 });
      else if (e.type === 'sequence') st.n = 0;
      else if (GAME_TYPES.has(e.type)) resetGame(this, e, tick);
    }
    this.floes.fill(null); this.emit('reset', {}, tick);
  }

  cond(ref) {
    if (!ref) return true;
    if (Array.isArray(ref)) return ref.every((r) => this.cond(r));
    return ref[0] === '!' ? !this.states.get(ref.slice(1)).on : this.states.get(ref).on;
  }
  emit(type, data, tick = this.tick) { this.events.push({ type, tick, ...data }); }
  set(e, on, tick, by) {
    const st = this.states.get(e.id);
    if (st.on === on) return false;
    st.on = on; st.t0 = tick; this.emit(on ? 'on' : 'off', { id: e.id, by }, tick); return true;
  }
  posOf(e, tick = this.tick) { return e.mover ? (() => { const m = this.level.byId.get(e.mover), p = moverPos(m, this.states.get(m.id), tick); return [p[0] + (e.offset?.[0] ?? 0), p[1] + (e.offset?.[1] ?? 0), p[2] + (e.offset?.[2] ?? 0)]; })() : e.pos; }

  /** The thing `char` would affect by pressing this ability button, or null. Also used by the client for prompts. */
  findTarget(char, slot, s, aim, tick = this.tick, reach = 1) {
    const ab = ABILITIES[char][slot]; let best = null, bestScore = 1e9;
    for (const e of this.level.entities) {
      if (!(e.type === 'target' || e.type === 'obelisk' || e.type === 'reveal') || !ab.verbs.includes(e.verb)) continue;
      if (e.retireWhen && this.cond(e.retireWhen)) continue;
      const p = this.posOf(e, tick), dx = p[0] - s.x, dy = p[1] - s.y - 1, dz = p[2] - s.z, d = Math.hypot(dx, dz);
      if (Math.hypot(d, dy * 0.6) > (e.range ?? ab.range) * reach) continue;
      const dot = d < 1.5 ? 1 : (dx * aim[0] + dz * aim[1]) / d;
      if (dot < -0.1) continue;
      const score = d * (2.2 - 1.5 * dot);
      if (score < bestScore && (reach > 1 || !this.canSee || this.canSee(s, p, !!e.mover))) { bestScore = score; best = e; }
    }
    return best;
  }
  findInteract(s, carrying) {
    let best = null, bd = INTERACT_RANGE;
    for (const e of this.of('lever')) { const d = Math.hypot(e.pos[0] - s.x, e.pos[2] - s.z); if (!this.states.get(e.id).on && d < bd && Math.abs(e.pos[1] - s.y) < 2) { bd = d; best = e; } }
    if (!best && !carrying) for (const e of this.of('carryable')) { const st = this.states.get(e.id), d = Math.hypot(st.x - s.x, st.z - s.z); if (!st.holder && d < bd && Math.abs(st.y - s.y) < 1.6) { bd = d; best = e; } }
    return best;
  }
  coopNear(s) { return this.of('coop').find((e) => !this.states.get(e.id).on && this.cond(e.requires) && Math.hypot(e.pos[0] - s.x, e.pos[2] - s.z) < e.radius); }

  cast(p, slot, tick) {
    const ab = ABILITIES[p.char][slot], cd = (p.cooldowns ??= {});
    if (p.sim.carrying || tick < (cd[slot] ?? 0)) return;
    cd[slot] = tick + sec(ab.cooldown);
    const e = this.findTarget(p.char, slot, p.sim, p.aim, tick);
    if (!e) {
      if (p.char === 'luna' && slot === 'primary' && this.makeFloe(p, tick)) return;
      const far = this.findTarget(p.char, slot, p.sim, p.aim, tick, 4);
      return this.emit('cast', { by: p.id, char: p.char, slot, ok: false, far: far?.id }, tick);
    }
    const ok = this.cond(e.requires);
    this.emit('cast', { by: p.id, char: p.char, slot, id: e.id, ok }, tick);
    if (!ok) return this.emit('refused', { id: e.id, by: p.id }, tick);
    if (e.type === 'obelisk') return this.press(e, p, tick);
    this.set(e, true, tick, p.id);
    this.states.get(e.id).until = e.duration ? tick + sec(e.duration) : 0;
    if (e.lift !== undefined) this.emit('lift', { id: e.id, y: e.lift }, tick);
  }
  makeFloe(p, tick) {
    for (const reach of [3.6, 2.4, FLOE.reach]) {
      const x = p.sim.x + p.aim[0] * reach, z = p.sim.z + p.aim[1] * reach;
      for (const w of this.of('water')) if (w.freezable && Math.abs(x - w.pos[0]) < w.half[0] && Math.abs(z - w.pos[2]) < w.half[2]) {
        const y = waterLevel(w, this.states.get(w.id), tick);
        if (this.level.terrain.height(x, z) > y - 0.25 || Math.abs(y - p.sim.y) > 3) continue;
        let i = this.floes.findIndex((f) => !f);
        if (i < 0) i = this.floes.reduce((b, f, k) => (f.until < this.floes[b].until ? k : b), 0);
        this.floes[i] = { x, y: y + 0.02, z, until: tick + sec(FLOE.life) };
        this.emit('cast', { by: p.id, char: p.char, slot: 'primary', floe: i, pos: [x, y, z], ok: true }, tick); return true;
      }
    }
    return false;
  }
  press(e, p, tick) {
    const seq = this.of('sequence').find((q) => q.obelisks.includes(e.id)), st = this.states.get(seq.id);
    if (st.on) return;
    if (st.order[st.n] === e.id) { st.n++; this.set(e, true, tick, p.id); this.emit('rune', { id: e.id, n: st.n }, tick); if (st.n >= seq.length) this.set(seq, true, tick, p.id); }
    else if (!this.states.get(e.id).on) { st.n = 0; for (const o of seq.obelisks) this.set(this.level.byId.get(o), false, tick); this.emit('wrong', { id: seq.id }, tick); }
  }

  /** @param players [{id, char, sim, aim:[x,z], pressed, held, active}] */
  update(tick, players) {
    this.tick = tick;
    for (const p of players) if (p.active !== false) {
      if (p.pressed & BTN.ABILITY) this.cast(p, 'primary', tick);
      if (p.pressed & BTN.ABILITY2) this.cast(p, 'secondary', tick);
      if (p.pressed & BTN.INTERACT) this.interact(p, tick);
    }
    this.evaluate(tick, players);
  }
  interact(p, tick) {
    const e = this.findInteract(p.sim, p.sim.carrying);
    if (e?.type === 'lever') { if (this.cond(e.requires)) { this.set(e, true, tick, p.id); this.emit('interact', { by: p.id, id: e.id }, tick); } else this.emit('refused', { id: e.id, by: p.id }, tick); return; }
    if (p.sim.carrying) return this.drop(p, tick);
    if (e) { this.states.get(e.id).holder = p.id; p.sim.carrying = true; this.emit('pickup', { by: p.id, id: e.id }, tick); }
  }
  drop(p, tick = this.tick) {
    for (const e of this.of('carryable')) {
      const st = this.states.get(e.id); if (st.holder !== p.id) continue;
      st.x = p.sim.x + p.sim.fx * 0.75; st.z = p.sim.z + p.sim.fz * 0.75; st.y = this.groundY(st.x, st.z, p.sim.y + 1); st.holder = ''; p.sim.carrying = false;
      this.emit('drop', { by: p.id, id: e.id }, tick);
    }
  }

  evaluate(tick, players) {
    const S = this.states, live = players.filter((p) => p.active !== false);
    // timers
    for (const t of ['target', 'reveal']) for (const e of this.of(t)) {
      const st = S.get(e.id);
      if (st.on && st.until && tick >= st.until && !(e.holdWhen && this.cond(e.holdWhen))) { st.until = 0; this.set(e, false, tick); }
    }
    this.floes.forEach((f, i) => { if (f && tick >= f.until) { this.floes[i] = null; this.emit('thaw', { floe: i, pos: [f.x, f.y, f.z] }, tick); } });
    // carryables follow their holder, and come home if lost
    for (const e of this.of('carryable')) {
      const st = S.get(e.id);
      if (st.holder) { const p = players.find((q) => q.id === st.holder); if (!p) st.holder = ''; else { st.x = p.sim.x + p.sim.fx * 0.5; st.y = p.sim.y + 0.95; st.z = p.sim.z + p.sim.fz * 0.5; } }
      else if (st.y < e.pos[1] - 4 || Math.hypot(st.x - e.pos[0], st.z - e.pos[2]) > (e.leash ?? 40)) Object.assign(st, { x: e.pos[0], y: e.pos[1], z: e.pos[2] });
    }
    for (const e of this.of('plate')) {
      const margin = S.get(e.id).on ? 0.18 : 0.08;
      const on = (p) => Math.hypot(p.x - e.pos[0], p.z - e.pos[2]) <= e.radius + margin && Math.abs(p.y - e.pos[1]) < 0.35;
      this.set(e, live.some((p) => on(p.sim)) || this.of('carryable').some((c) => { const s = S.get(c.id); return !s.holder && on(s); }), tick);
    }
    for (const e of this.of('occupancy')) {
      const c = this.posOf(e, tick);
      const n = live.filter((p) => Math.abs(p.sim.x - c[0]) < e.half[0] && Math.abs(p.sim.z - c[2]) < e.half[2] && Math.abs(p.sim.y - c[1]) < e.half[1]).length;
      this.set(e, n >= e.count, tick);
    }
    for (const e of this.of('coop')) {
      const st = S.get(e.id); if (st.on) continue;
      const near = live.filter((p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < e.radius && p.held & BTN.COOP);
      st.n = this.cond(e.requires) && near.length >= 2 && near[0].char !== near[1].char ? st.n + 1 : Math.max(0, st.n - 3);
      if (st.n >= sec(e.hold)) this.set(e, true, tick);
    }
    updateGames(this, tick, live);
    for (const e of this.logic) {
      const st = S.get(e.id);
      if (e.type === 'waterFull') { this.set(e, S.get(e.water).rate >= 0 && rawPhase(S.get(e.water), tick) >= 0.96, tick); continue; }
      if (e.latch && st.on) continue;
      const v = e.op === 'any' ? e.in.some((r) => this.cond(r)) : e.in.every((r) => this.cond(r));
      if (this.set(e, v, tick) && v && e.solves) this.emit('solved', { id: e.id, name: e.solves }, tick);
    }
    for (const t of ['solid', 'climb']) for (const e of this.of(t)) if (e.when) this.set(e, this.cond(e.when), tick);
    for (const e of this.of('mover')) this.driveMover(e, S.get(e.id), tick, live);
    for (const e of this.of('water')) if (e.levels) setRate(e, S.get(e.id), tick, (this.cond(e.when) ? 1 : -1) / e.duration);
    // world touches
    for (const e of this.of('collectible')) if (!S.get(e.id).on) { const p = live.find((q) => Math.hypot(q.sim.x - e.pos[0], q.sim.y + 0.8 - e.pos[1], q.sim.z - e.pos[2]) < 1.5); if (p) { this.set(e, true, tick, p.id); this.emit('collect', { id: e.id, by: p.id }, tick); } }
    for (const e of this.of('story')) if (!S.get(e.id).on && this.cond(e.requires)) { const need = e.both ? 2 : 1; if (live.filter((p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < e.radius).length >= need) { this.set(e, true, tick); this.emit('story', { id: e.id }, tick); } }
    for (const e of this.level.checkpoints) if (e.order > this.checkpoint && this.cond(e.requires) && live.length >= 2 && live.every((p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < e.radius && Math.abs(p.sim.y - e.pos[1]) < 5)) {
      this.checkpoint = e.order; this.set(e, true, tick); this.emit('checkpoint', { id: e.id, order: e.order }, tick);
    }
    const o = this.level.objectives; let i = 0; while (i < o.length - 1 && this.cond(o[i].done)) i++;
    if (i !== this.objective) { this.objective = i; this.emit('objective', { index: i }, tick); }
  }
  driveMover(e, st, tick, live) {
    if (e.mode === 'oscillate') {
      const powered = this.cond(e.power), base = 1 / e.period;
      let rate = powered ? (e.slow && this.cond(e.slow) ? base / (e.slowFactor ?? 5) : base) : st.rate;
      if (!powered && st.rate) { const p = rawPhase(st, tick), n = rawPhase(st, tick + 1); if (Math.floor(p) !== Math.floor(n) || Math.abs(p - Math.round(p)) < 0.004) { setRate(e, st, tick, 0); st.phase0 = Math.round(p) % 2; return; } }
      setRate(e, st, tick, rate);
    } else {
      let dir = this.cond(e.when) ? 1 : -1;
      if (dir < 0 && e.safe) { // never close a gate on somebody
        const p = e.a;
        if (live.some((q) => Math.abs(q.sim.x - p[0]) < e.half[0] + 0.6 && Math.abs(q.sim.z - p[2]) < e.half[2] + 0.8 && Math.abs(q.sim.y - p[1]) < e.half[1] + 1.8)) dir = st.rate > 0 ? 1 : 0;
      }
      if (st.rate === 0 && dir < 0 && st.phase0 === 0) return;
      setRate(e, st, tick, dir / e.duration);
    }
  }
  /** Is this position lethal? Returns the hazard entity. */
  hazardAt(s, tick) {
    for (const e of this.of('hazard')) { const p = this.posOf(e, tick); if (Math.abs(s.x - p[0]) < e.half[0] && Math.abs(s.y - p[1]) < e.half[1] && Math.abs(s.z - p[2]) < e.half[2]) return e; } // a hazard can ride a mover: a swinging log, a rolling snowball
    for (const e of this.of('water')) if (e.hazard && Math.abs(s.x - e.pos[0]) < e.half[0] && Math.abs(s.z - e.pos[2]) < e.half[2]) { const l = waterLevel(e, this.states.get(e.id), tick); if (s.y < l - 0.7 && s.y > l - e.depth) return e; }
    return s.y < this.level.json.terrain.killY ? { id: 'void' } : null;
  }
  spawnPoint(char) { const c = this.level.checkpoints[this.checkpoint]; return c.spawn[char === 'luna' ? 0 : 1]; }
  drainEvents() { const e = this.events; this.events = []; return e; }
}
export { EMOTES };
