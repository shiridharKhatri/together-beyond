import { TICK_RATE } from '@tb/shared/constants/game.js';
import { SIM_FIELDS, createCharacterState } from '@tb/shared/sim/character.js';
import { inPair, stepPlayer } from '@tb/shared/sim/partner.js';
import { encodeInputs, quantize } from '@tb/shared/protocol/messages.js';

// Outstanding frames include both unsent input and data already on the reliable socket.
const MAX_OUTSTANDING = 48;
const copy = (s, into = {}) => { for (const k of SIM_FIELDS) into[k] = s[k]; return into; };

/** Keeps a local estimate of the tick the server will be on when our next input arrives. */
export class TickClock {
  constructor() { this.tick = 0; this.ready = false; this.correction = 0; this.offsets = []; this.pace = 1; }
  /** @param serverTick tick stamped on a message  @param rttMs round trip */
  sync(serverTick, rttMs, queued = 0) {
    // A stalled server leaves our inputs queued, which would be permanent extra lag. Run slightly slow until it has caught up.
    this.pace = queued > 12 ? 0.8 : queued > 4 ? 0.9 : queued < 3 ? 1 : this.pace;
    const target = serverTick + Math.ceil(rttMs / 1000 * TICK_RATE) + 1;
    if (!this.ready || Math.abs(target - this.tick) > 30) { this.tick = target; this.ready = true; this.offsets.length = 0; this.correction = 0; return; }
    this.offsets.push(target - this.tick + (queued > 4 ? -1 : 0)); if (this.offsets.length > 12) this.offsets.shift();
    const avg = this.offsets.reduce((a, b) => a + b, 0) / this.offsets.length;
    if (this.offsets.length >= 8 && Math.abs(avg) > 1.5) { this.correction = Math.sign(avg); this.offsets.length = 0; }
  }
  /** Advance one fixed step. Drift is absorbed a single tick at a time. */
  next() { this.tick += 1 + this.correction; this.correction = 0; return this.tick; }
}

/** Client-side prediction for the local character with server reconciliation. */
export class Predictor {
  constructor(world, send, id = '') {
    Object.assign(this, { world, send, id, pair: null, mate: null, mateOffset: [0, 0, 0], matePrev: [0, 0, 0], seq: 0, ackSeq: 0, history: [], outbox: [], sim: createCharacterState(), prev: createCharacterState(), offset: [0, 0, 0], generation: -1, stats: { corrections: 0, lastError: 0, replayed: 0 } }); this.collider = world.createCharacter(); this.mateCollider = world.createCharacter(); this.prevPos = [0, 0, 0];
  }
  reset(values, generation) { SIM_FIELDS.forEach((k, i) => { this.sim[k] = values[i]; }); this.history.length = 0; this.generation = generation; this.offset = [0, 0, 0]; this.prevPos = [this.sim.x, this.sim.y, this.sim.z]; this.teleported = true; }
  /** Being carried or led: the server moves us with the leader, and we draw both of us from the same snapshots. */
  get passive() { const q = this.pair; return inPair(q, this.id) && ['enter', 'hold', 'exit'].includes(q.phase) && q.lead !== this.id; }
  get leadsByHand() { const q = this.pair; return !!q && q.kind === 'hands' && q.phase !== 'ask' && q.lead === this.id; }
  advance(sim, input, tick) { return stepPlayer(this.world, { id: this.id, sim, collider: this.collider }, this.leadsByHand && this.mate ? { sim: this.mate, collider: this.mateCollider } : this.watch ? { sim: this.watch } : null, input, tick, this.pair); }
  step(raw, tick) {
    if (this.seq - this.ackSeq >= MAX_OUTSTANDING) {
      this.flush();
      this.prevPos[0] = this.sim.x; this.prevPos[1] = this.sim.y; this.prevPos[2] = this.sim.z;
      this.sim.jumped = false; this.sim.landed = 0; this.sim.bounced = false;
      return this.sim;
    }
    const input = quantize({ ...raw, seq: ++this.seq, tick }); this.prevPos = [this.sim.x, this.sim.y, this.sim.z]; if (this.mate) this.matePrev = [this.mate.x, this.mate.y, this.mate.z]; this.advance(this.sim, input, tick);
    this.history.push({ input, after: copy(this.sim), mate: this.leadsByHand && this.mate ? copy(this.mate) : null }); this.outbox.push(input); if (this.outbox.length >= 2) this.flush(); return this.sim;
  }
  flush() { if (this.outbox.length) { this.send(encodeInputs(this.outbox)); this.outbox.length = 0; } }
  /** ack = [seq, serverTick, generation, queued, ...SIM_FIELDS, ...(when leading by the hand) the partner's SIM_FIELDS] */
  reconcile(ack) {
    const [seq, , generation] = ack, n = SIM_FIELDS.length, values = ack.slice(4, 4 + n), beside = ack.length >= 4 + n * 2 ? ack.slice(4 + n) : null;
    this.ackSeq = seq;
    if (generation !== this.generation) {
      this.seq = Math.max(seq, Math.min(this.seq, seq + MAX_OUTSTANDING - 1));
      this.outbox.length = 0;
      this.lastAck = null;
      return this.reset(values, generation);
    } // respawned or first snapshot: accept outright
    const last = this.lastAck; this.lastAck = [seq, ...values, ...(beside ?? [])];
    if (last && last[0] === seq && last.every((v, i) => v === this.lastAck[i])) return; // nothing of ours was processed since the previous message
    while (this.history.length && this.history[0].input.seq < seq) this.history.shift();
    const h = this.history[0], S = {}; SIM_FIELDS.forEach((k, i) => { S[k] = values[i]; }); let M = null; if (beside) { M = {}; SIM_FIELDS.forEach((k, i) => { M[k] = beside[i]; }); }
    if (this.passive) { while (this.history.length && this.history[0].input.seq <= seq) this.history.shift(); Object.assign(this.sim, S); this.prevPos = [S.x, S.y, S.z]; this.offset = [0, 0, 0]; this.mate = null; return; }
    if (h?.input.seq === seq) {
      const a = h.after, w = h.mate, e = Math.max(Math.hypot(a.x - S.x, a.y - S.y, a.z - S.z), M ? (w ? Math.hypot(w.x - M.x, w.y - M.y, w.z - M.z) : 9) : 0); this.stats.lastError = e;
      if (e < 0.0015 && a.mode === S.mode && a.frozen === S.frozen && a.carrying === S.carrying && a.ground === S.ground) { this.history.shift(); return; }
      this.history.shift();
    } else if (seq > this.seq || this.history.length) { /* server is ahead of what we remember: replay what is left */ }
    this.stats.corrections++; this.stats.cause = h?.input.seq === seq ? SIM_FIELDS.filter((k) => h.after[k] !== S[k]).join() : `seq ${seq} vs ${h?.input.seq}`; const bx = this.sim.x, by = this.sim.y, bz = this.sim.z; Object.assign(this.sim, S); const was = this.mate && M ? [this.mate.x, this.mate.y, this.mate.z] : null; if (M) this.mate = Object.assign(this.mate ?? createCharacterState(), M); else if (!this.leadsByHand) this.mate = null;
    for (const e of this.history) { this.advance(this.sim, e.input, Math.max(this.sim.tick, e.input.tick)); copy(this.sim, e.after); e.mate = M ? copy(this.mate) : null; this.stats.replayed++; }
    if (M) { const m = this.mate; if (was) { const q = [was[0] - m.x, was[1] - m.y, was[2] - m.z]; if (Math.hypot(...q) < 3) { this.mateOffset = this.mateOffset.map((v, i) => v + q[i]); this.matePrev = this.matePrev.map((v, i) => v - q[i]); } } else { this.matePrev = [m.x, m.y, m.z]; this.mateOffset = [0, 0, 0]; } }
    const d = [bx - this.sim.x, by - this.sim.y, bz - this.sim.z]; if (Math.hypot(...d) < 4) this.offset = this.offset.map((v, i) => v + d[i]); else this.offset = [0, 0, 0]; this.prevPos = [this.prevPos[0] - d[0], this.prevPos[1] - d[1], this.prevPos[2] - d[2]];
  }
  /** Visual state: interpolated between fixed steps, with corrections eased out rather than snapped. */
  view(alpha, dt, out) { const k = Math.exp(-dt * 11); this.offset = this.offset.map((v) => v * k); Object.assign(out, this.sim); ['x', 'y', 'z'].forEach((c, i) => { out[c] = this.prevPos[i] + (this.sim[c] - this.prevPos[i]) * alpha + this.offset[i]; }); return out; }
  /** The partner we are leading by the hand, predicted in step with ourselves. */
  viewMate(alpha, dt, out) { if (!this.mate || !this.leadsByHand) return null; const k = Math.exp(-dt * 11); this.mateOffset = this.mateOffset.map((v) => v * k); Object.assign(out, this.mate); ['x', 'y', 'z'].forEach((c, i) => { out[c] = this.matePrev[i] + (this.mate[c] - this.matePrev[i]) * alpha + this.mateOffset[i]; }); return out; }
}
