import { TICK_RATE } from '../constants/game.js';
import { noise2 } from './noise.js';

/**
 * The games of Chapter 2, run by the server inside PuzzleSystem.evaluate. Each keeps its progress in its entity's
 * state, so it is saved, synchronised and drawn like every other puzzle piece:
 *
 *   race    Both stand in the start ring, a countdown, then each passes the gates in order. Done when both finish
 *           inside the time. `n` is the phase (0 waiting, 1 countdown, 2 running), `t0` the start, `until` the
 *           deadline, `order` = [luna gates, sol gates, luna finish tick, sol finish tick].
 *   herd    Critters scatter when someone comes close and are caught by touch. Done when all are caught in time.
 *   critter One animal of a herd. Its position is its state; `on` once caught.
 *   spirit  Flies on to its next resting stone when one player comes near, but freezes when both close in together
 *           and is caught when both reach it. Done when caught at its last stone.
 */
const sec = (s) => Math.round(s * TICK_RATE), slot = (char) => (char === 'luna' ? 0 : 1);
export const GAME_TYPES = new Set(['race', 'herd', 'spirit']);

export function gameState(e) {
  if (e.type === 'race') return { order: [0, 0, 0, 0] };
  if (e.type === 'critter' || e.type === 'spirit') return { x: e.pos[0], y: e.pos[1], z: e.pos[2], holder: '' };
  return null;
}

export function resetGame(sys, e, tick) {
  const st = sys.states.get(e.id); if (st.on) return;
  if (e.type === 'race') Object.assign(st, { n: 0, t0: 0, until: 0, order: [0, 0, 0, 0] });
  if (e.type === 'herd') { Object.assign(st, { n: 0, until: 0 }); for (const c of critters(sys, e)) Object.assign(sys.states.get(c.id), { on: false, x: c.pos[0], y: c.pos[1], z: c.pos[2] }); }
  if (e.type === 'spirit') Object.assign(st, { n: 0, rate: 0, x: e.pos[0], y: e.pos[1], z: e.pos[2] });
}

const critters = (sys, herd) => (herd._critters ??= sys.of('critter').filter((c) => c.herd === herd.id));

export function updateGames(sys, tick, live) {
  for (const e of sys.of('race')) race(sys, e, sys.states.get(e.id), tick, live);
  for (const e of sys.of('herd')) herd(sys, e, sys.states.get(e.id), tick, live);
  for (const e of sys.of('spirit')) spirit(sys, e, sys.states.get(e.id), tick, live);
}

function race(sys, e, st, tick, live) {
  if (st.on || !sys.cond(e.requires)) return;
  const inStart = (p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < e.radius && Math.abs(p.sim.y - e.pos[1]) < 3;
  const ready = live.length >= 2 && live.every(inStart);
  if (st.n === 0) { if (ready) { Object.assign(st, { n: 1, t0: tick + sec(3), until: 0, order: [0, 0, 0, 0] }); sys.emit('raceCountdown', { id: e.id, go: st.t0 }, tick); } return; }
  if (st.n === 1) {
    if (!ready) { st.n = 0; st.t0 = 0; sys.emit('raceCancel', { id: e.id }, tick); return; }
    if (tick >= st.t0) { st.n = 2; st.until = tick + sec(e.time); sys.emit('raceGo', { id: e.id }, tick); }
    return;
  }
  const o = st.order;
  for (const p of live) {
    const i = slot(p.char); if (o[2 + i]) continue;
    const g = e.gates[o[i]]; if (!g) continue;
    if (Math.hypot(p.sim.x - g[0], p.sim.z - g[2]) < (g[3] ?? 2.6) && Math.abs(p.sim.y - g[1]) < 4) {
      o[i]++; sys.emit('raceGate', { id: e.id, by: p.id, n: o[i], of: e.gates.length }, tick);
      if (o[i] === e.gates.length) { o[2 + i] = tick; sys.emit('raceFinish', { id: e.id, by: p.id, char: p.char, first: !o[3 - i], time: (tick - st.t0) / TICK_RATE }, tick); }
    }
  }
  st.order = [...o]; // a new array, so the change is noticed and sent
  if (o[2] && o[3]) {
    const winner = o[2] === o[3] ? '' : o[2] < o[3] ? 'luna' : 'sol';
    sys.emit('raceDone', { id: e.id, winner, by: Math.abs(o[2] - o[3]) / TICK_RATE }, tick);
    if (sys.set(e, true, tick) && e.solves) sys.emit('solved', { id: e.id, name: e.solves }, tick);
  } else if (tick >= st.until) { Object.assign(st, { n: 0, t0: 0, until: 0, order: [0, 0, 0, 0] }); sys.emit('raceFail', { id: e.id }, tick); }
}

function herd(sys, e, st, tick, live) {
  if (st.on || !sys.cond(e.requires)) return;
  const list = critters(sys, e), inside = (x, z) => Math.abs(x - e.pos[0]) < e.half[0] && Math.abs(z - e.pos[2]) < e.half[1];
  const begin = e.ring ? live.length >= 2 && live.every((p) => Math.hypot(p.sim.x - e.pos[0], p.sim.z - e.pos[2]) < e.ring) : live.some((p) => inside(p.sim.x, p.sim.z)); // an optional hunt waits for both in its ring
  if (st.n === 0) { if (begin) { st.n = 1; st.until = tick + sec(e.time); sys.emit('herdStart', { id: e.id, count: list.length }, tick); } return; }
  const dt = 1 / TICK_RATE; let left = 0;
  for (const c of list) {
    const s = sys.states.get(c.id); if (s.on) continue; left++;
    let near = null, nd = 1e9; for (const p of live) { const d = Math.hypot(p.sim.x - s.x, p.sim.z - s.z); if (d < nd && Math.abs(p.sim.y - s.y) < 2.5) { nd = d; near = p; } }
    if (near && nd < (e.catch ?? 0.95)) { sys.set(c, true, tick, near.id); sys.emit('catch', { id: c.id, herd: e.id, by: near.id, left: left - 1 }, tick); left--; continue; }
    // wander on a smooth seeded path, and bolt away from whoever is closest
    const k = c.index * 7.13, a = noise2(tick * 0.004 + k, k, 31) * Math.PI * 2; let vx = Math.cos(a) * 1.1, vz = Math.sin(a) * 1.1;
    if (near && nd < (e.flee ?? 5.5)) { const f = (e.speed ?? 5.6) * (1 - nd / (e.flee ?? 5.5) * 0.45); vx = (s.x - near.sim.x) / nd * f; vz = (s.z - near.sim.z) / nd * f; }
    let x = s.x + vx * dt, z = s.z + vz * dt;
    if (!inside(x, s.z)) x = s.x - vx * dt * 0.5; if (!inside(s.x, z)) z = s.z - vz * dt * 0.5; // the hollow's edges turn them back: that is how you corner one
    s.x = x; s.z = z; s.y = sys.groundY(x, z, s.y + 1);
  }
  if (left === 0) { if (sys.set(e, true, tick) && e.solves) sys.emit('solved', { id: e.id, name: e.solves }, tick); }
  else if (tick >= st.until) { resetGame(sys, e, tick); sys.emit('herdFail', { id: e.id }, tick); }
}

function spirit(sys, e, st, tick, live) {
  if (st.on || !sys.cond(e.requires)) return;
  const path = e.points, rests = e.rests ?? path.map((_, i) => i), dt = 1 / TICK_RATE;
  const near = (p, r) => Math.hypot(p.sim.x - st.x, p.sim.z - st.z) < r && Math.abs(p.sim.y - st.y) < 4;
  if (st.rate > 0) { // flying along the path to the next resting stone
    let budget = (e.speed ?? 8) * dt;
    while (budget > 0 && st.n < path.length - 1) {
      const b = path[st.n + 1], d = Math.hypot(b[0] - st.x, b[1] - st.y, b[2] - st.z);
      if (d <= budget) { st.x = b[0]; st.y = b[1]; st.z = b[2]; st.n++; budget -= d; if (rests.includes(st.n)) { st.rate = 0; sys.emit('spiritRest', { id: e.id, n: st.n }, tick); break; } }
      else { st.x += (b[0] - st.x) / d * budget; st.y += (b[1] - st.y) / d * budget; st.z += (b[2] - st.z) / d * budget; budget = 0; }
    }
    return;
  }
  const close = live.filter((p) => near(p, e.startle ?? 6)), cornered = live.length >= 2 && close.length >= 2;
  if (cornered && live.every((p) => near(p, e.reach ?? 2.6))) { if (sys.set(e, true, tick, close[0].id)) { sys.emit('spiritCaught', { id: e.id }, tick); if (e.solves) sys.emit('solved', { id: e.id, name: e.solves }, tick); } return; }
  if (close.length === 1 && !cornered && st.n < path.length - 1) { st.rate = 1; sys.emit('spiritFlee', { id: e.id, n: st.n }, tick); }
}
