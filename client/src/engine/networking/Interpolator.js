import { moverPos } from '@tb/shared/sim/movers.js';

const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fz'], A = [0, 0, 0];
/** Remote player: buffers snapshots and renders slightly in the past. Positions on platforms are kept platform-relative. */
export class Interpolator {
  constructor(level, states) { Object.assign(this, { level, states, buf: [], delay: 110, movers: level.entities.filter((e) => e.type === 'mover') }); }
  push(p, tick, now) {
    const previous = this.buf.at(-1);
    if (previous && previous.gen === p.gen && tick <= previous.tick && previous.tick - tick < 120) return; // a much lower tick is a new session, not a late packet
    if (previous && tick < previous.tick) this.buf.length = 0;
    // Derive spacing from simulation ticks. Network delivery can bunch several patches together.
    const elapsed = previous ? (tick - previous.tick) * 1000 / 60 : 0;
    const expected = previous ? previous.t + elapsed : now;
    // Small drift is absorbed gently. After a pause (a partner reconnecting, a stalled tab) the two clocks no longer agree at all: start over from now.
    const drift = now - expected, t = previous?.gen === p.gen && elapsed > 0 && elapsed < 300 && Math.abs(drift) < 160 ? expected + Math.max(-4, Math.min(4, drift * 0.12)) : now;
    const s = { t, tick, mode: p.mode, grounded: p.grounded, ground: p.ground, carrying: p.carrying, gen: p.gen, surface: p.surface }; for (const k of FIELDS) s[k] = p[k];
    if (p.ground >= 0) { const m = this.movers[p.ground]; moverPos(m, this.states.get(m.id), tick, A); s.rx = p.x - A[0]; s.ry = p.y - A[1]; s.rz = p.z - A[2]; }
    const last = this.buf.at(-1); if (last && last.gen !== s.gen) this.buf.length = 0; // respawn: do not slide across the map
    this.buf.push(s); if (this.buf.length > 30) this.buf.shift(); if (last) { const gap = now - last.t; this.delay += (Math.min(220, Math.max(90, gap * 1.9)) - this.delay) * 0.03; }
  }
  sample(now, tick, out) {
    const b = this.buf; if (!b.length) return null; const t = now - this.delay; let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--;
    const n = b[i], p = b[i - 1] ?? n, k = n === p ? 1 : Math.max(0, Math.min(1, (t - p.t) / (n.t - p.t))); for (const f of FIELDS) out[f] = p[f] + (n[f] - p[f]) * k;
    if (t > n.t) { const e = Math.min(0.12, (t - n.t) / 1000); out.x += n.vx * e; out.z += n.vz * e; } // brief extrapolation through a gap
    if (n.ground >= 0 && p.ground === n.ground) { const m = this.movers[n.ground]; moverPos(m, this.states.get(m.id), tick, A); out.x = A[0] + p.rx + (n.rx - p.rx) * k; out.y = A[1] + p.ry + (n.ry - p.ry) * k; out.z = A[2] + p.rz + (n.rz - p.rz) * k; }
    out.tick = Math.min(n.tick + 8, p.tick + (n.tick - p.tick) * (n === p ? 1 : k) + Math.max(0, t - n.t) * 0.06); out.jumped = !n.grounded && out.wasGrounded && n.vy > 4; out.landed = n.grounded && !out.wasGrounded ? Math.max(0, -(out.lastVy ?? 0)) : 0; out.wasGrounded = n.grounded; out.lastVy = n.vy; out.mode = n.mode; out.grounded = n.grounded; out.carrying = n.carrying; out.surface = n.surface; out.ground = n.ground; return out;
  }
}
