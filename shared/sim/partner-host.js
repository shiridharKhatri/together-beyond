import { BTN, MODE, TICK_RATE } from '../constants/game.js';
import { PARTNER, PARTNER_RULES as R } from '../constants/partner.js';
import { findExit, findLedge, findStage, inPair, mark, other, secs, whyNot } from './partner.js';

/** Server side of two-player interactions: who asked what, who agreed, and what ends it. One pair at a time, because there are two players. */
export class PartnerHost {
  constructor(sim) { this.sim = sim; this.pair = null; this.quiet = new Map(); }
  emit(op, by, kind, why = '') { this.sim.events.push({ type: 'partner', tick: this.sim.tick, op, kind, by, with: this.mateOf(by)?.id ?? '', why }); }
  mateOf(id) { for (const p of this.sim.players.values()) if (p.id !== id) return p; return null; }
  ready(p) { return !!p && p.active && !this.sim.cinematic && !p.sim.frozen; }
  set(patch) { this.pair = { kind: '', phase: 'ask', a: '', b: '', lead: '', t0: this.sim.tick, x: 0, y: 0, z: 0, yaw: 0, tx: 0, ty: 0, tz: 0, v: 0, ...this.pair, ...patch }; this.rest = 0; this.push = new Map(); this.free = new Set(); this.best = new Map(); this.stall = new Map(); this.idle = 0; this.strain = 0; this.leaving = ''; }

  // ---------------------------------------------------------------- what players say
  ask(id, kind) {
    const a = this.sim.players.get(id), b = this.mateOf(id), q = this.pair; if (!PARTNER[kind] || !this.ready(a) || !this.ready(b)) return 'busy';
    if (q?.phase === 'ask' && q.b === id) return q.kind === kind ? this.answer(id, true) : 'busy'; // both asked for the same thing: that is a yes
    const why = this.sim.tick < (this.quiet.get(id) ?? 0) ? 'soon' : whyNot(this.sim.world, kind, a.sim, b.sim, q); if (why) { this.emit('refused', id, kind, why); return why; }
    this.pair = null; this.set({ kind, phase: 'ask', a: id, b: b.id }); this.emit('ask', id, kind); return '';
  }
  answer(id, yes) {
    const q = this.pair; if (q?.phase !== 'ask' || q.b !== id) return 'busy'; const a = this.sim.players.get(q.a), b = this.sim.players.get(q.b);
    if (!yes) { this.quiet.set(q.a, this.sim.tick + R.afterNo); this.pair = null; this.emit('no', id, q.kind); return ''; }
    const why = !this.ready(a) || !this.ready(b) ? 'busy' : whyNot(this.sim.world, q.kind, a.sim, b.sim, null) || this.begin(q, a.sim, b.sim); if (why) { this.pair = null; this.emit('refused', id, q.kind, why); return why; }
    for (const p of [a, b]) p.sim.jumpBuf = 0; this.emit('yes', id, q.kind); return '';
  }
  begin(q, a, b) {
    const w = this.sim.world, lead = q.a;
    if (q.kind === 'hands') { this.set({ phase: 'enter', lead }); return ''; }
    if (q.kind === 'catch') { this.set({ phase: 'ready', lead, x: a.x, y: a.y, z: a.z }); return ''; }
    if (q.kind === 'climb') { const l = findLedge(w, a, b); if (!l) return 'ledge'; const { x, y, z, yaw, tx, ty, tz, v } = l; this.set({ phase: 'approach', lead, x, y, z, yaw, tx, ty, tz, v }); return ''; }
    const s = findStage(w, q.kind, a, b); if (!s) return 'room'; this.set({ phase: 'approach', lead, ...s }); return '';
  }
  /** Either of them may stop at any time. Passengers are set down rather than dropped. */
  stop(id) {
    const q = this.pair; if (!inPair(q, id)) return; if (q.phase === 'ask') { if (q.a === id) { this.pair = null; this.emit('withdrawn', id, q.kind); } else this.answer(id, false); return; }
    if (q.kind === 'climb' && q.phase === 'scene') return; // half way up a wall is no place to change your mind
    if (['piggyback', 'carry'].includes(q.kind) && q.phase !== 'approach') this.leaving = id; else this.end('stopped', id);
  }
  end(why, by = this.pair?.a) { const q = this.pair; if (!q) return; this.pair = null; for (const id of [q.a, q.b]) { const p = this.sim.players.get(id); if (p) { p.sim.jumpBuf = 0; p.sim.buttons |= BTN.JUMP | BTN.COOP; } } this.sim.events.push({ type: 'partner', tick: this.sim.tick, op: 'end', kind: q.kind, phase: q.phase, by, with: other(q, by), why }); }
  /** Something bigger happened: a respawn, a cut scene, a lost connection. */
  abort(why) { if (this.pair) this.end(why); }

  // ---------------------------------------------------------------- every tick
  update(tick) {
    const q = this.pair; if (!q) return; const a = this.sim.players.get(q.a), b = this.sim.players.get(q.b); if (!a?.active || !b?.active) return this.abort('gone'); const A = a.sim, B = b.sim, t = (tick - q.t0) / TICK_RATE, k = PARTNER[q.kind], d = Math.hypot(A.x - B.x, A.z - B.z);
    switch (q.phase) {
      case 'ask': if (tick - q.t0 > R.askTicks) this.lapse('expired'); else if (d > (q.kind === 'catch' ? R.catchReach + 3 : R.forget)) this.lapse('apart'); return;
      case 'approach': {
        const there = (p) => { const m = mark(q, p.id), s = p.sim, d = Math.hypot(m.x - s.x, m.z - s.z), best = this.best.get(p.id) ?? 9; if (d < best - 0.005) { this.best.set(p.id, d); this.stall.set(p.id, 0); } else this.stall.set(p.id, (this.stall.get(p.id) ?? 0) + 1); return (d < 0.06 || (d < 0.25 && this.stall.get(p.id) > 30)) && /* close enough when something small is in the way */ Math.sin(m.yaw) * s.fx + Math.cos(m.yaw) * s.fz > 0.985 && s.grounded; };
        if (this.cancelled(a, t, 0.5) || this.cancelled(b, t, 0.5)) return this.end('stopped'); if (tick - q.t0 > R.approachTicks) return this.end('room'); this.rest = there(a) && there(b) ? this.rest + 1 : 0; if (this.rest < 5) return;
        if (k.type === 'travel') this.set({ phase: 'enter', t0: tick + R.settleTicks, tx: B.x, ty: B.y, tz: B.z }); else this.set({ phase: 'scene', t0: tick + R.settleTicks }); this.emit('start', q.a, q.kind); return;
      }
      case 'scene': if (q.kind !== 'climb' && (this.cancelled(a, t, 0.5) || this.cancelled(b, t, 0.5) || d > 4)) return this.end('stopped'); if (!k.loop && t >= k.duration) { if (q.kind === 'climb') { B.vx = B.vy = B.vz = 0; } this.end('done'); } return;
      case 'ready': {
        if (this.cancelled(a, t, 0.4) || t > 45 || d > R.catchReach + 5) return this.end(t > 45 ? 'expired' : 'stopped'); const dy = B.y - A.y;
        if (!B.grounded && B.mode === MODE.WALK && d < 1.15 && dy > -0.15 && dy < 1.45 && B.vy < 2.5) { const L = Math.hypot(B.vx, B.vz) || 1; if (d > 0.4) { A.fx = (B.x - A.x) / d; A.fz = (B.z - A.z) / d; } else { A.fx = -B.vx / L; A.fz = -B.vz / L; } this.set({ kind: 'carry', phase: 'enter', t0: tick, tx: B.x, ty: B.y, tz: B.z, v: 1 }); this.emit('caught', q.a, 'catch'); } return;
      }
      case 'enter': if (t >= (q.v ? PARTNER.catch.enter : k.enter)) { this.set({ phase: 'hold', t0: tick }); if (q.kind === 'hands') this.emit('start', q.a, 'hands'); } return;
      case 'hold': return q.kind === 'hands' ? this.walkTogether(q, a, b, d, tick) : this.ride(q, a, b, tick);
      case 'exit': if (t >= k.exit) this.end('done'); return;
    }
  }
  lapse(why) { const q = this.pair; this.pair = null; this.emit(why, q.a, q.kind); }
  /** Jumping stops a moment at once. Walking away does too, but only a fresh push: a key still held from before the yes is not a change of mind. */
  cancelled(p, t, after) { if (p.push < 0.2) this.free.add(p.id); if (t < after) return false; if (p.raw & BTN.JUMP) return true; const n = p.push > 0.45 && this.free.has(p.id) ? (this.push.get(p.id) ?? 0) + 1 : 0; this.push.set(p.id, n); return n > 9; }
  walkTogether(q, a, b, d, tick) {
    const lead = q.lead === a.id ? a : b, f = lead === a ? b : a, dy = Math.abs(a.sim.y - b.sim.y);
    if (a.sim.mode || b.sim.mode) return this.end(a.sim.mode === MODE.SWIM || b.sim.mode === MODE.SWIM ? 'water' : 'stopped'); if (a.sim.carrying || b.sim.carrying) return this.end('hands');
    this.strain = d > R.letGo || dy > 1.3 ? this.strain + 1 : 0; if (this.strain > 8 || d > 3) return this.end('apart'); if (f.raw & BTN.JUMP) return this.end('stopped', f.id);
    const idle = lead.push < 0.1 && Math.hypot(lead.sim.vx, lead.sim.vz) < 0.3; this.idle = idle && f.push > 0.3 ? this.idle + 1 : 0; if (this.idle > 10) { this.set({ lead: f.id }); this.quietLead = tick; } // whoever wants to walk takes the lead
  }
  ride(q, a, b, tick) {
    const lead = a, s = lead.sim; if (b.raw & BTN.JUMP) this.leaving = b.id;
    if (s.mode) { b.sim.mode = s.mode; return this.end('water'); } // into deep water together, then each swims
    if (this.leaving && s.grounded) { const e = findExit(this.sim.world, q.kind, s); s.vx = s.vz = 0; this.set({ phase: 'exit', t0: tick, tx: e.x, ty: e.y, tz: e.z }); }
  }
}
