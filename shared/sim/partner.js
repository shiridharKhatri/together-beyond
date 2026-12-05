import { BTN, DT, MODE, MOVE, TICK_RATE } from '../constants/game.js';
import { LOADS, PARTNER, PARTNER_RULES as R } from '../constants/partner.js';
import { DANCE_PATH } from '../level-data/dance-path.js';
import { inValley, stepCharacter } from './character.js';

/*
 * Two people doing something together.
 *
 * `pair` is plain data: the server owns it, clients mirror it, and everything here is a pure function of it, so both
 * clients can predict and draw the same moment. Phases:
 *   ask       waiting for an answer; nobody is restricted
 *   approach  both walk to their marks
 *   scene     a choreographed moment (hug, dance, climbing help, ...)
 *   ready     the catcher braces; the other is free to jump
 *   enter / hold / exit   mounting, being carried along, getting down
 * `a` asked, `b` answered. `lead` drives a travelling pair. (x, y, z, yaw) is the stage, (tx, ty, tz) a second point.
 */
export const PAIR_FIELDS = ['kind', 'phase', 'a', 'b', 'lead', 't0', 'x', 'y', 'z', 'yaw', 'tx', 'ty', 'tz', 'v'];
export const other = (pair, id) => (id === pair.a ? pair.b : pair.a);
export const inPair = (pair, id) => !!pair && (pair.a === id || pair.b === id);
const secs = (s) => Math.round(s * TICK_RATE), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const spot = (p, side, along, face = 0) => { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); return { x: p.x + s * along + c * side, y: p.y, z: p.z + c * along - s * side, yaw: p.yaw + face }; }; // `side` is to the left when looking along the stage

/** Where `id` belongs at `t` seconds into the moment, on the stage. Scenes only; heights are added by the ground. */
export function mark(pair, id, t = 0) {
  const k = PARTNER[pair.kind], first = id === pair.a, sign = first ? -1 : 1;
  switch (pair.kind) {
    case 'dance': return dancePoint(pair, first, t);
    case 'sit': return spot(pair, sign * k.dist / 2, 0);
    case 'piggyback': return first ? spot(pair, 0, k.dist / 2) : spot(pair, 0, -k.dist / 2);
    case 'carry': return first ? spot(pair, 0, -k.dist / 2) : spot(pair, 0, k.dist / 2, Math.PI / 2);
    case 'climb': return climbMark(pair, first);
    case 'hands': return spot(pair, 0, sign * 0.5, first ? 0 : Math.PI);
    default: { const near = k.close ? ease((t - k.from) / (k.to - k.from)) - ease((t - k.back) / 0.45) : 0, d = k.dist + ((k.close ?? k.dist) - k.dist) * near; return spot(pair, 0, sign * d / 2, first ? 0 : Math.PI); }
  }
}
/** Salsa steps, from two motion-captured dancers. Looped with a cross-fade baked in. */
function dancePoint(pair, first, t) {
  const p = DANCE_PATH, n = p.frames, f = Math.max(0, t) * p.fps, i = Math.floor(f) % n, j = (i + 1) % n, k = f - Math.floor(f), o = first ? 0 : 3, A = p.data[i], B = p.data[j];
  return spot({ ...pair }, A[o] + (B[o] - A[o]) * k, A[o + 1] + (B[o + 1] - A[o + 1]) * k, A[o + 2] + turnTo(A[o + 2], B[o + 2]) * k);
}
// Climbing help. (x, z) is the foot of the wall and yaw looks at it; (tx, ty, tz) is where the climber ends up. v 0: boosted from below. v 1 or 2: pulled up from above, with the helper's right or left hand.
const climbMark = (p, helper) => (p.v ? (helper ? { ...spot(p, p.v === 1 ? -0.66 : 0.66, 0.33, Math.PI), y: p.ty } : spot(p, 0, -0.5)) : helper ? spot(p, 0.86, -0.48, -Math.PI / 2) : spot(p, 0, -0.62));
/** The climber's path: step into the hands (or take the hand), rise along the wall, over the lip, stand. */
export function climbPath(p, t) {
  const from = climbMark(p, false), rise = p.ty - p.y, low = Math.max(0, rise - 1.1) / rise, lift = p.v ? ease((t - 0.3) / 0.32) * low + ease((t - 0.8) / 0.6) * (1 - low) : ease((t - 0.3) / 0.35) * (0.5 / rise) + ease((t - 0.72) / 0.5) * (1 - 0.5 / rise), over = ease((t - (p.v ? 1.15 : 1.02)) / 0.55), hop = Math.sin(Math.min(1, over) * Math.PI) * 0.12;
  return { x: from.x + (p.tx - from.x) * over, y: p.y + rise * lift + hop, z: from.z + (p.tz - from.z) * over, yaw: p.yaw };
}

// ---------------------------------------------------------------- stepping
const IDLE = { mx: 0, mz: 0, buttons: 0 }, drive = { vx: 0, vz: 0, fx: 0, fz: 1 }, driven = { drive, turn: 0.2 }, still = (s) => { s.vx = s.vy = s.vz = 0; };
/** Walk a character onto a moving or fixed mark with its feet on the ground and its collider in the world. */
function walkTo(pw, p, m, tick, pace, arrive = false) {
  const s = p.sim, dx = m.x - s.x, dz = m.z - s.z, d = Math.hypot(dx, dz), v = arrive ? Math.min(pace, d * 7 + (d > 0.02 ? 0.12 : 0)) : Math.min(pace, d * 14), away = arrive && d > 0.5;
  drive.vx = d > 1e-4 ? dx / d * v : 0; drive.vz = d > 1e-4 ? dz / d * v : 0; drive.fx = away ? dx / d : Math.sin(m.yaw); drive.fz = away ? dz / d : Math.cos(m.yaw); stepCharacter(pw, p.collider, s, IDLE, tick, driven); return d;
}
const place = (s, q, tick) => { s.vx = (q.x - s.x) / DT; s.vy = (q.y - s.y) / DT; s.vz = (q.z - s.z) / DT; s.x = q.x; s.y = q.y; s.z = q.z; s.fx = Math.sin(q.yaw); s.fz = Math.cos(q.yaw); s.tick = tick; s.mode = MODE.WALK; s.grounded = true; s.ground = -1; s.coyote = 0; s.jumped = false; s.landed = 0; s.bounced = false; };

/**
 * One tick for player `me`. `mate` may be null when only `me` is being simulated (a client that does not lead).
 * `me` and `mate` are {id, sim, collider}.
 */
export function stepPlayer(pw, me, mate, input, tick, pair) {
  if (!inPair(pair, me.id) || pair.phase === 'ask') return stepCharacter(pw, me.collider, me.sim, input, tick);
  const s = stepTied(pw, me, mate, input, tick, pair); s.buttons = input.buttons; return s; // whatever is still held when the moment ends is not a fresh press
}
function stepTied(pw, me, mate, input, tick, pair) {
  const s = me.sim, t = (tick - pair.t0) / TICK_RATE, first = me.id === pair.a;
  switch (pair.phase) {
    case 'approach': walkTo(pw, me, mark(pair, me.id), tick, 2.5, true); return s;
    case 'scene':
      if (pair.kind === 'climb' && !first && t > 0) { place(s, climbPath(pair, t), tick); return s; }
      walkTo(pw, me, mark(pair, me.id, t), tick, pair.kind === 'dance' ? 3.6 : 2.6); return s;
    case 'ready': {
      if (first) { const o = mate?.sim, yaw = o ? Math.atan2(o.x - s.x, o.z - s.z) : Math.atan2(s.fx, s.fz); walkTo(pw, me, { x: pair.x, z: pair.z, yaw }, tick, 1.5, true); return s; }
      // In the air the jumper is guided into the open arms, unless they steer away on purpose.
      const dx = pair.x - s.x, dz = pair.z - s.z, d = Math.hypot(dx, dz), guided = !s.grounded && s.coyote === 0 && s.mode === MODE.WALK && d < R.catchReach + 1 && (input.mx * dx + input.mz * dz) / (d || 1) > -0.3;
      stepCharacter(pw, me.collider, s, guided ? { ...input, mx: 0, mz: 0 } : input, tick);
      if (guided && d > 0.05) { const h = Math.max(0.05, s.y - pair.y - 0.6), fall = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * MOVE.fallGravity * h))) / MOVE.fallGravity, v = Math.min(7.5, Math.max(0, d - 0.3) / Math.max(0.12, fall)); s.vx += (dx / d * v - s.vx) * 0.18; s.vz += (dz / d * v - s.vz) * 0.18; } return s;
    }
    case 'enter': case 'hold': case 'exit': return me.id === pair.lead ? stepLead(pw, me, mate, input, tick, pair, t) : s; // the passenger moves with the leader's step
  }
  return s;
}
function stepLead(pw, me, mate, input, tick, pair, t) {
  const load = LOADS[pair.kind], s = me.sim, locked = pair.phase !== 'hold' && pair.kind !== 'hands'; let o = load;
  if (pair.kind === 'hands' && mate) { const d = Math.hypot(mate.sim.x - s.x, mate.sim.z - s.z), k = clamp(1 - (d - 1.18) / 0.45, 0.2, 1); if (k < 1) o = { ...load, walk: load.walk * k, run: load.run * k, sprint: load.sprint * k }; } // wait for a partner who is falling behind
  stepCharacter(pw, me.collider, s, locked ? IDLE : input, tick, o);
  if (!mate?.collider) return s; const m = mate.sim; // a client that only watches the partner moves itself alone
  if (pair.kind === 'hands') stepBeside(pw, me, mate, input, tick); else {
    const k = pair.phase === 'enter' ? ease((t - 0.2) / 0.5) : pair.phase === 'exit' ? 1 - ease((t - 0.1) / (PARTNER[pair.kind].exit - 0.15)) : 1, ox = pair.tx, oy = pair.ty, oz = pair.tz; // (tx, ty, tz): where the passenger stands before or after, relative to nothing
    const q = k >= 1 ? s : { x: ox + (s.x - ox) * k, y: oy + (s.y - oy) * k, z: oz + (s.z - oz) * k };
    m.vx = s.vx; m.vy = s.vy; m.vz = s.vz; m.x = q.x; m.y = q.y; m.z = q.z; m.fx = s.fx; m.fz = s.fz; m.grounded = s.grounded; m.ground = s.ground; m.surface = s.surface; m.mode = MODE.WALK; m.tick = tick; m.jumped = m.bounced = false; m.landed = 0;
  }
  return s;
}
const ANGLES = [90, 118, 146, 172].map((d) => d * Math.PI / 180);
/** The partner's place: at the leader's side, or falling in behind where the way is narrow. They walk there themselves. */
export function besideSlot(pw, s, m) {
  const yaw = Math.atan2(s.fx, s.fz), side = (m.x - s.x) * s.fz - (m.z - s.z) * s.fx < 0 ? -1 : 1; let out = null;
  for (const a of ANGLES) {
    const q = yaw + side * a, dx = Math.sin(q), dz = Math.cos(q), x = s.x + dx * R.side, z = s.z + dz * R.side; out = { x, z }; const g = pw.groundBelow(x, s.y + 0.7, z, 1.5);
    const mx = x - m.x, mz = z - m.z, l = Math.hypot(mx, mz); if (g?.up > 0.66 && pw.clearWay(s.x, s.y + 0.85, s.z, dx, dz, R.side + 0.12) && (l < 0.06 || pw.clearWay(m.x, m.y + 0.85, m.z, mx / l, mz / l, l + 0.1))) break;
  }
  return out;
}
function stepBeside(pw, me, mate, input, tick) {
  const s = me.sim, m = mate.sim, q = besideSlot(pw, s, m), ex = q.x - m.x, ez = q.z - m.z, e = Math.hypot(ex, ez), pace = Math.hypot(s.vx, s.vz), reachable = Math.min(4.2, e * 8), still = pace < 0.05 && e < 0.05, v = still || e < 1e-5 ? 0 : reachable;
  let vx = s.vx + (v ? ex / e * v : 0), vz = s.vz + (v ? ez / e * v : 0); const ax = m.x - s.x, az = m.z - s.z, near = Math.hypot(ax, az); if (near < 0.8 && near > 1e-3) { const push = (0.8 - near) * 14, side = ax * s.fz - az * s.fx < 0 ? -1 : 1; vx += (ax / near + s.fz * side * 0.5) * push; vz += (az / near - s.fx * side * 0.5) * push; } // step around each other, never through
  const l = Math.hypot(vx, vz), cap = 6.6; if (l > cap) { vx *= cap / l; vz *= cap / l; } if (still) vx = vz = 0;
  const run = l > 0.8 && pace > 0.5, blend = clamp(e * 1.2 - 0.25, 0, 1); drive.vx = vx; drive.vz = vz; drive.fx = run ? s.fx + (vx / l - s.fx) * blend : l > 1 ? vx / l : s.fx; drive.fz = run ? s.fz + (vz / l - s.fz) * blend : l > 1 ? vz / l : s.fz; if (Math.hypot(drive.fx, drive.fz) < 0.05) { drive.fx = s.fx; drive.fz = s.fz; }
  const leap = s.jumped || !m.grounded ? input.buttons & BTN.JUMP : 0; if (s.jumped) m.buttons = 0; stepCharacter(pw, mate.collider, m, { mx: 0, mz: 0, buttons: s.jumped ? BTN.JUMP : leap }, tick, driven); // take off together and hold the jump as long
}

// ---------------------------------------------------------------- what is possible here
/** Why `a` cannot do this with `b` right now, or ''. Cheap enough for the menu to ask for every entry. */
export function whyNot(pw, kind, a, b, pair = null) {
  const d = Math.hypot(a.x - b.x, a.z - b.z), dy = b.y - a.y, k = PARTNER[kind]; if (!k) return 'busy';
  if (pair && pair.phase !== 'ask') return 'busy'; if (a.frozen || b.frozen) return 'busy'; if (a.carrying || b.carrying) return 'hands'; if (a.mode === MODE.SWIM || b.mode === MODE.SWIM) return 'water'; if (a.mode || b.mode || !a.grounded || !b.grounded) return 'ground';
  if (kind === 'catch') return d > R.catchReach ? 'far' : dy < 0.9 || dy > R.catchMax ? 'above' : a.ground >= 0 ? 'platform' : '';
  if (kind === 'climb') return d > R.near ? 'far' : a.ground >= 0 || b.ground >= 0 ? 'platform' : findLedge(pw, a, b) ? '' : 'ledge';
  if (d > R.near) return 'far'; if (Math.abs(dy) > 0.9) return 'level'; if (kind === 'hands') return '';
  if (a.ground >= 0 || b.ground >= 0) return 'platform';
  if (kind === 'piggyback' && !(pw.headroom(a.x, a.y, a.z, LOADS.piggyback.height))) return 'height';
  return findStage(pw, kind, a, b) ? '' : 'room';
}
const flat = (pw, x, y, z) => { const g = pw.groundBelow(x, y + 0.6, z, 1.2); return g && g.up > 0.8 ? y + 0.6 - g.distance : null; };
/** Level, empty ground near the two of them with room for both. Prefers where they already stand. */
const BODY = MOVE.radius + MOVE.offset + 0.01;
export function findStage(pw, kind, a, b, trace = null) {
  const no = (why) => { if (trace) trace[why] = (trace[why] ?? 0) + 1; };
  const k = PARTNER[kind], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2, d = Math.hypot(b.x - a.x, b.z - a.z), along = k.beside ? Math.atan2(a.fx, a.fz) : d > 0.15 ? Math.atan2(b.x - a.x, b.z - a.z) : Math.atan2(a.fx, a.fz), tries = kind === 'dance' ? [0] : [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.4, -2.4, 3.14];
  if (k.beside && (b.x - a.x) * a.fz - (b.z - a.z) * a.fx < 0) tries.reverse();
  for (const [ox, oz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.9, 0.9], [-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.4, 1.4], [-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4]]) for (const r of tries) {
    const x = mx + ox, z = mz + oz, y = flat(pw, x, my, z); if (y === null) { no('centre'); continue; } const stage = { kind, a: 'a', b: 'b', x, y, z, yaw: along + r }, A = mark(stage, 'a'), B = mark(stage, 'b'), ya = flat(pw, A.x, y, A.z), yb = flat(pw, B.x, y, B.z);
    if (!inValley(pw.level, A.x, A.z, 0.08) || !inValley(pw.level, B.x, B.z, 0.08)) { no('edge'); continue; }
    if (ya === null || yb === null || Math.abs(ya - yb) > 0.16 || Math.abs(ya - y) > 0.2 || pw.waterAt(x, y + 0.25, z, pw.lastTick)) { no('uneven'); continue; }
    if (!pw.headroom(A.x, ya, A.z, MOVE.height, BODY) || !pw.headroom(B.x, yb, B.z, MOVE.height, BODY)) { no('headroom'); continue; } // as wide as the real body and its skin, or the walk-in stops short
    const reach = (p, m) => { const l = Math.hypot(m.x - p.x, m.z - p.z); return l < 0.1 || pw.clearWay(p.x, p.y + 0.8, p.z, (m.x - p.x) / l, (m.z - p.z) / l, l); }; if (!reach(a, A) || !reach(b, B)) { no('reach'); continue; }
    if (k.room) { let ok = true; for (let i = 0; i < 8 && ok; i++) { const q = i / 8 * Math.PI * 2, gx = x + Math.sin(q) * k.room, gz = z + Math.cos(q) * k.room, g = flat(pw, gx, y, gz); ok = g !== null && Math.abs(g - y) < 0.34 && pw.clearWay(x, y + 0.8, z, Math.sin(q), Math.cos(q), k.room + 0.25); } if (!ok) { no('room'); continue; } }
    return { x, y: (ya + yb) / 2, z, yaw: along + r };
  }
  return null;
}
/** A ledge one of them can be helped onto: boosted from below when level, pulled up when the helper is already there. */
export function findLedge(pw, a, b) {
  const above = a.y - b.y, v = above > R.climbMin ? 1 : 0; if (!v && Math.abs(above) > 0.5) return null; const low = b, dirs = [], toward = v ? Math.atan2(a.x - b.x, a.z - b.z) : Math.atan2(a.fx, a.fz); for (const o of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, ...(v ? [] : [1.75, -1.75, 2.1, -2.1, 2.45, -2.45, 2.8, -2.8, 3.14])]) dirs.push(toward + o);
  const px = Math.cos(toward), pz = -Math.sin(toward);
  for (const origin of v ? [0, 0.5, -0.5, 0.95, -0.95].map((o) => ({ x: b.x + px * o, z: b.z + pz * o })) : [{ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, a, b]) for (const yaw of dirs) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), wall = pw.wallAhead(origin.x, low.y + 0.7, origin.z, dx, dz, 2.5); if (wall === null) continue;
    const fx = origin.x + dx * wall, fz = origin.z + dz * wall, tx = fx + dx * 0.62, tz = fz + dz * 0.62, top = pw.groundBelow(tx, low.y + R.climbMax + 0.1, tz, R.climbMax - R.climbMin + 0.15); if (!top || top.up < 0.85 || top.distance < 0.03 || top.info?.mover !== undefined || top.info?.fixture || top.info?.entity) continue;
    const ty = low.y + R.climbMax + 0.1 - top.distance; let broad = 0; for (let i = 0; i < 8; i++) { const q = i / 8 * Math.PI * 2, g = pw.groundBelow(tx + Math.sin(q) * 0.36, ty + 0.4, tz + Math.cos(q) * 0.36, 0.65); if (g?.up > 0.75) broad++; } if (broad < 7) continue; // room to stand, not a post or a pebble
    const p = { kind: 'climb', a: 'a', b: 'b', x: fx, y: low.y, z: fz, yaw, tx, ty, tz, v }; if (v && Math.abs(ty - a.y) > 0.35) continue;
    for (const side of v ? [1, 2] : [0]) {
      p.v = side; p.y = low.y; const A = mark(p, 'a'), B = mark(p, 'b'); if (!inValley(pw.level, A.x, A.z, 0.08) || !inValley(pw.level, B.x, B.z, 0.08) || !inValley(pw.level, tx, tz, 0.08)) continue; const gb = flat(pw, B.x, low.y, B.z), ga = flat(pw, A.x, v ? ty : low.y, A.z); if (gb === null || ga === null || Math.abs(gb - low.y) > 0.4 || Math.abs(ga - (v ? ty : low.y)) > 0.3) continue;
      if (!pw.headroom(tx, ty, tz, MOVE.height) || !pw.headroom(A.x, ga, A.z, MOVE.height) || !pw.headroom(B.x, gb, B.z, MOVE.height)) continue;
      p.y = gb; let ok = true; for (let t = 0.3; t < 1.75 && ok; t += 0.08) { const q = climbPath(p, t); ok = pw.headroom(q.x, q.y + 0.05, q.z, MOVE.height - 0.1, MOVE.radius - 0.06); } if (ok) return p; // nothing in the way of the whole path, including invisible barriers
    }
  }
  return null;
}
/** Somewhere to set a passenger down: in front or behind first, then around the leader. Falls back to the leader's own spot. */
export function findExit(pw, kind, s) {
  const yaw = Math.atan2(s.fx, s.fz); for (const o of kind === 'carry' ? [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI] : [Math.PI, 2.4, -2.4, 1.6, -1.6, 0.8, -0.8, 0]) { const dx = Math.sin(yaw + o), dz = Math.cos(yaw + o), x = s.x + dx * 0.85, z = s.z + dz * 0.85, y = flat(pw, x, s.y, z); if (y !== null && inValley(pw.level, x, z, 0.05) && Math.abs(y - s.y) < 0.4 && pw.headroom(x, y, z, MOVE.height) && pw.clearWay(s.x, s.y + 0.8, s.z, dx, dz, 0.85)) return { x, y, z }; }
  return { x: s.x, y: s.y, z: s.z };
}
export { secs };
