// Two-person motions. Each clip is one half of a pair, written in that character's own frame with the partner at a known
// place; runtime IK closes the last centimetres. The salsa and the hand swing are retargeted from CMU motion capture.
// Units are the source rig's (1 unit = 0.8 m in the game). +Z forward, +X left.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { readMotion, readSkeleton } from './mocap.mjs';
import { ROOT } from './util.mjs';

const TAU = Math.PI * 2, sin = Math.sin, mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, ramp = (a, b, v) => ease((v - a) / (b - a)), mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), pulse = (a, b, c, d, v) => ramp(a, b, v) * (1 - ramp(c, d, v));
const plant = (p, w = 0.17, z = 0, pitch = 0) => { for (const [s, x] of [['l', 1], ['r', -1]]) p.leg(s, [x * w, 0.15 + (pitch ? 0.05 * pitch / 25 : 0), -0.02 + z], pitch); };
const wrist = (p, s) => p.at(`wrist${s}`).toArray();
/** Bring an arm part of the way from wherever it is to a target. */
const arm = (p, s, to, k = 1, pole) => p.arm(s, mix3(wrist(p, s), to, k), pole);

/** Arms open, step in, wrap, sway, a pat or two, let go. Both lean to their own right, so cheeks meet instead of noses. */
const hug = (p, T) => {
  const open = pulse(0.05, 0.45, 0.75, 1.05, T) + pulse(3.15, 3.4, 3.5, 3.85, T) * 0.6, w = pulse(0.6, 1.1, 3.1, 3.5, T), squeeze = pulse(1.4, 1.75, 2.2, 2.6, T), sway = sin((T - 1) * 2.4) * w, aside = pulse(0.3, 0.75, 3.5, 3.88, T); p.from('idle', T / 1.9); // lean aside before coming close, and stay aside until apart
  p.move(-aside * 0.05 + sway * 0.012, squeeze * 0.035, w * 0.02); p.turn('hips', w * 2, 0, aside * 3 + sway * 1.2); p.turn('spine', w * 3, 0, aside * 8 + sway * 0.6); p.turn('chest', w * 4 - open * 5, aside * 4, aside * 11 + sway); p.turn('head', -open * 4 + w * 2, w * 6, aside * 17 - sway * 1.5);
  for (const [s, x] of [['l', 1], ['r', -1]]) { if (open) arm(p, s, [x * 0.58, 1.06, 0.3], clamp(open)); if (w) arm(p, s, s === 'r' ? [-0.28, 0.99 + Math.max(0, sin(T * 8.5)) * 0.05 * pulse(1.7, 2, 2.7, 3, T), 0.46] : [0.3, 0.84, 0.44], w, [x, -0.25, -0.1]); } plant(p, 0.17, 0, squeeze * 20);
};
/** The one who kisses: take both hands, up on tiptoe, a quick peck on the cheek, back down, pleased. */
const kissA = (p, T) => {
  const hold = pulse(0.3, 0.9, 2.3, 2.75, T), go = pulse(0.85, 1.2, 1.6, 1.95, T), glad = pulse(2, 2.3, 2.9, 3.25, T); p.from('idle', T / 1.9); p.move(0, go * 0.05 + glad * 0.02 * Math.abs(sin(T * 9)), go * 0.06); p.turn('hips', go * 3); p.turn('spine', go * 3); p.turn('chest', go * 4 - glad * 4, -hold * 3); p.turn('head', go * 2 - glad * 5, glad * sin(T * 5) * 8, go * 7);
  for (const [s, x] of [['l', 1], ['r', -1]]) if (hold) arm(p, s, [x * 0.2, 0.8, 0.46], hold); plant(p, 0.17, 0, go * 26);
};
/** The one who is kissed: offers a cheek, freezes, melts, and touches the spot afterwards. */
const kissB = (p, T) => {
  const hold = pulse(0.3, 0.9, 1.85, 2.2, T), turn = pulse(0.75, 1.1, 1.75, 2.1, T), melt = pulse(1.25, 1.45, 2.9, 3.25, T), touch = pulse(2, 2.35, 2.9, 3.25, T); p.from('idle', T / 1.9); p.move(0, melt * 0.015 + touch * 0.03 * Math.abs(sin(T * 8)), 0); p.turn('hips', 0, 0, melt * sin(T * 4) * 2); p.turn('chest', -melt * 3, turn * 6, -turn * 3); p.turn('head', turn * 2 - touch * 6, turn * 56 + touch * 14, -turn * 6 + touch * 10);
  for (const [s, x] of [['l', 1], ['r', -1]]) if (hold) arm(p, s, [x * 0.2, 0.8, 0.46], hold); if (touch) { arm(p, 'r', [-0.36, 1.36, 0.36], touch, [-1, -0.8, 0]); arm(p, 'l', [0.12, 0.84, 0.36], touch); } plant(p, 0.17 - melt * 0.03, 0, touch * 10 * Math.abs(sin(T * 8)));
};
/** Crouch, leap, both hands meet at the top, land, then a little victory shuffle. */
const celebrate = (p, T) => {
  const crouch = pulse(0.05, 0.32, 0.36, 0.48, T) + pulse(0.92, 1, 1.02, 1.3, T) * 0.8, air = clamp((T - 0.42) / 0.5), up = air > 0 && air < 1 ? sin(air * Math.PI) : 0, reach = pulse(0.36, 0.58, 0.76, 1, T), party = pulse(1.1, 1.4, 2.4, 2.75, T), beat = (T - 1.1) * 6.2; p.from('idle', T / 1.9);
  p.move(party * sin(beat) * 0.05, up * 0.44 - crouch * 0.13 + party * Math.abs(sin(beat)) * 0.05, 0); p.turn('hips', crouch * 3 + up * 3, party * sin(beat) * 12, party * sin(beat) * 7); p.turn('chest', crouch * 2 + up * 5, -party * sin(beat) * 18, -party * sin(beat) * 6); p.turn('head', -crouch * 4 - up * 10, 0, party * sin(beat) * 7);
  for (const [s, x, o] of [['l', 1, 0], ['r', -1, Math.PI]]) { if (crouch) arm(p, s, [x * 0.4, 0.75, -0.26], crouch * (1 - reach)); if (reach) arm(p, s, [x * 0.2, 1.22 + up * 0.46, 0.5], reach, [x, -0.5, -0.3]); if (party) arm(p, s, [x * (0.4 + 0.05 * sin(beat + o)), 1.34 + 0.17 * sin(beat * 2 + o), 0.22], party, [x, -0.4, -0.4]); const h = p.at(`upperleg${s}`); p.leg(s, [x * (0.18 + up * 0.05), 0.15 + up * 0.5 + party * Math.max(0, sin(beat + o)) * 0.07, -0.02 - up * 0.09], up * 34 + party * Math.max(0, sin(beat + o)) * 14); }
};
/** Side by side on the ground, leaning together. `x` is the side the partner sits on. */
const sitBy = (x) => (p, T) => {
  const u = T / 6, look = pulse(0.18, 0.28, 0.45, 0.56, u), b = sin(u * TAU * 2); p.from('sit', (T / 4) % 1 * 0.98); p.turn('spine', -2, 0, -x * (3 + b * 0.5)); p.turn('chest', 2 + b, x * 4, -x * 3); p.turn('head', -4 - look * 2, x * (3 + look * 26), -x * (7 - look * 8)); const inner = x > 0 ? 'l' : 'r'; arm(p, inner, [x * 0.5, 0.36, 0.2], 1, [x * 0.5, 0.2, -1]); for (const [s, o] of [['l', 0], ['r', 0.5]]) p.turn(`foot${s}`, -8 * Math.max(0, sin((u * 3 + o) * TAU)), 0, 0);
};
// ---- carrying. Rider placement in game units lives in client/src/gameplay/characters/PairDirector.js (SEAT).
const backLead = (p, T) => { p.from('idle', T / 1.9); p.turn('hips', 7); p.turn('spine', 6); p.turn('chest', 5 + sin(T / 1.9 * TAU)); p.turn('head', -15); for (const [s, x] of [['l', 1], ['r', -1]]) arm(p, s, [x * 0.42, 0.74, -0.24], 1, [x, 0.1, -0.7]); plant(p, 0.2); };
const backRide = (p, T) => { const b = sin(T / 1.9 * TAU); p.rest(); p.turn('hips', 9 + b * 0.8); p.turn('spine', 3); p.turn('chest', 4); p.turn('head', -10 + b, sin(T / 3.8 * TAU) * 10, sin(T / 3.8 * TAU) * 3); for (const [s, x] of [['l', 1], ['r', -1]]) { p.arm(s, [x * 0.24, 0.8, 0.43], [x, -0.1, -0.5]); p.leg(s, [x * 0.43, 0.3 + x * b * 0.012, 0.25], 22, [x * 0.8, 0.5, 0.7]); } };
const squat = (p, k, lean = 1) => { p.from('idle', 0.3); p.move(0, -k * 0.15, -k * 0.05); p.turn('hips', k * 22 * lean); p.turn('chest', k * 6); p.turn('head', -k * 20); };
const mountA = (p, T) => { const k = pulse(0, 0.25, 0.6, 1, T), stay = ramp(0.25, 0.9, T); squat(p, k); p.turn('hips', stay * 7); p.turn('spine', stay * 6); p.turn('chest', stay * 5); p.turn('head', -stay * 15); for (const [s, x] of [['l', 1], ['r', -1]]) arm(p, s, [x * 0.42, 0.74 - k * 0.1, -0.24], ramp(0.05, 0.3, T), [x, 0.1, -0.7]); plant(p, 0.2); };
const mountB = (p, T) => { const dip = pulse(0, 0.17, 0.2, 0.32, T), on = ramp(0.25, 0.62, T); p.from('idle', 0.3); p.move(0, -dip * 0.13, 0); p.turn('hips', dip * 18 + on * 9); p.turn('spine', on * 3); p.turn('chest', on * 4); p.turn('head', -dip * 14 - on * 10); for (const [s, x] of [['l', 1], ['r', -1]]) { arm(p, s, [x * 0.24, mix(1.25, 0.8, ramp(0.35, 0.7, T)), 0.43], ramp(0.06, 0.3, T), [x, -0.1, -0.5]); p.leg(s, mix3([x * 0.17, 0.15, -0.02], [x * 0.43, 0.3, 0.25], on), on * 22, [x * 0.8 * on, 0.1 + 0.4 * on, 1 - 0.3 * on]); } };
const carryLead = (p, T) => { const b = sin(T / 1.9 * TAU); p.from('idle', T / 1.9); p.turn('hips', -4); p.turn('spine', -5); p.turn('chest', -4 + b, 0, 0); p.turn('head', 10, -14, 4); p.arm('r', [-0.31, 0.76, 0.4], [-0.8, -0.8, -0.2]); p.arm('l', [0.31, 0.74, 0.4], [0.8, -0.8, -0.2]); plant(p, 0.2); };
/** In the carrier's arms: facing the carrier's left, reclined, knees over one arm, near hand on the carrier's shoulder. */
const carryRide = (p, T) => { const b = sin(T / 1.9 * TAU), kick = sin(T * 3.3); p.rest(); p.turn('hips', -38 + b, 4); p.turn('spine', 5); p.turn('chest', 7, 8); p.turn('head', 16, 26 + sin(T / 3.8 * TAU) * 8, 4); for (const [s, x] of [['l', 1], ['r', -1]]) { const h = p.at(`upperleg${s}`); p.reach(`upperleg${s}`, `lowerleg${s}`, `foot${s}`, [h.x * 0.8, h.y - 0.04 + x * kick * 0.02, h.z + 0.3], [0, 1, 0.2]); p.turn(`foot${s}`, -30 + x * kick * 8); } p.arm('l', [0.45, 1.06, -0.2], [0.6, -0.8, -0.2]); p.arm('r', [-0.02, 0.8, 0.14], [-1, -0.4, 0]); };
const scoopA = (p, T) => { const k = pulse(0, 0.35, 0.5, 1, T), on = ramp(0.2, 0.55, T); squat(p, k, 0.1); p.turn('hips', -on * 4); p.turn('chest', -on * 6); p.turn('head', on * 10, -on * 14); arm(p, 'r', [-0.31, 0.76 - k * 0.2, 0.42], on, [-0.8, -0.8, -0.2]); arm(p, 'l', [0.31, 0.74 - k * 0.3, 0.42], on, [0.8, -0.8, -0.2]); plant(p, 0.2); };
const scoopB = (p, T) => { const on = ramp(0.25, 0.7, T), kick = sin(T * 3.3); p.from('idle', 0.3); p.move(0, sin(on * Math.PI) * 0.02, 0); p.turn('hips', -38 * on, 4 * on); p.turn('spine', 5 * on); p.turn('chest', 7 * on, 8 * on); p.turn('head', 16 * on, 26 * on); for (const [s, x] of [['l', 1], ['r', -1]]) { const h = p.at(`upperleg${s}`), up = [h.x * 0.8, h.y - 0.04 + x * kick * 0.02 * on, h.z + 0.3]; p.reach(`upperleg${s}`, `lowerleg${s}`, `foot${s}`, mix3([x * 0.17, 0.15, -0.02], up, on), [0, 0.1 + 0.9 * on, 1 - 0.8 * on]); p.turn(`foot${s}`, -30 * on); } arm(p, 'l', [0.45, 1.06, -0.2], ramp(0.1, 0.5, T), [0.6, -0.8, -0.2]); arm(p, 'r', [-0.02, 0.8, 0.14], on, [-1, -0.4, 0]); };
/** Arms wide, knees soft, weight shifting: waiting for someone to jump. */
const brace = (p, T) => { const b = sin(T / 1.4 * TAU); p.from('idle', T / 1.9); p.move(b * 0.03, -0.08 + Math.abs(b) * 0.015, 0); p.turn('hips', 8, 0, b * 3); p.turn('chest', -2); p.turn('head', -22, 0, -b * 3); for (const [s, x] of [['l', 1], ['r', -1]]) p.arm(s, [x * 0.5, 1.02 + x * b * 0.03, 0.36], [x, -0.8, -0.2]); plant(p, 0.25); };
const caughtA = (p, T) => { const k = pulse(0, 0.12, 0.16, 0.5, T); carryLead(p, T); p.move(0, -k * 0.16, 0); p.turn('hips', k * 14); p.turn('head', -k * 8); plant(p, 0.22); };
// ---- helping someone up
const boostA = (p, T) => { // beside the wall, hands cupped for a foot, then a heave
  const down = pulse(0, 0.25, 0.6, 1, T), cup = pulse(0.02, 0.25, 1.05, 1.35, T), heave = ramp(0.6, 1, T), look = pulse(0.9, 1.15, 1.9, 2.2, T); p.from('idle', T / 1.9); p.move(0, -down * 0.17, 0); p.turn('hips', down * 12); p.turn('chest', down * 4 - look * 6); p.turn('head', -down * 18 - look * 22); for (const [s, x] of [['l', 1], ['r', -1]]) { arm(p, s, [x * 0.07, mix(0.46, 1.12, heave), 0.42], cup, [x, -0.5, -0.3]); } arm(p, 'r', [-0.36, 1.5, 0.1], pulse(1.5, 1.75, 2, 2.2, T), [-1, -0.3, -0.3]); plant(p, 0.24);
};
const boostB = (p, T) => { // foot into the hands, push off, hands on the edge, knee over, stand
  const foot = pulse(0.02, 0.28, 0.75, 0.95, T), rise = pulse(0.35, 0.7, 1.15, 1.4, T), push = pulse(1.08, 1.3, 1.55, 1.95, T), tuck = pulse(1, 1.3, 1.5, 1.85, T); p.from('idle', T / 1.9); p.move(0, -pulse(0.02, 0.2, 0.3, 0.5, T) * 0.06 - tuck * 0.06, 0); p.turn('hips', foot * 6 + tuck * 24); p.turn('chest', -rise * 6 + tuck * 8); p.turn('head', -rise * 20 - tuck * 22);
  for (const [s, x] of [['l', 1], ['r', -1]]) { if (rise) arm(p, s, [x * 0.26, 1.48, 0.3], rise, [x, -0.4, -0.3]); if (push) arm(p, s, [x * 0.32, 0.72, 0.36], push, [x, 0.2, -0.8]); } p.leg('l', mix3([0.17, 0.15, -0.02], [0.2, 0.46, 0.16], Math.max(foot, tuck * 0.9)), foot * -6 + tuck * 20); p.leg('r', mix3([-0.17, 0.15, -0.02], [-0.18, 0.26, -0.06], Math.max(rise * 0.8, tuck)), rise * 40);
};
const pullA = (h) => (p, T) => { // kneel at the edge, reach down, haul, stand up together
  const near = h > 0 ? 'r' : 'l', off = h > 0 ? 'l' : 'r', down = pulse(0, 0.35, 1.1, 1.8, T), reach = pulse(0.1, 0.45, 1.25, 1.6, T), haul = ramp(0.8, 1.4, T); p.from('idle', T / 1.9); p.move(0, -down * 0.2, -down * 0.04 - haul * down * 0.05); p.turn('hips', down * (34 - haul * 20), -h * down * 10); p.turn('chest', down * 12, h * down * 10); p.turn('head', -down * 18); arm(p, near, [-h * 0.4, mix(0.28, 1, haul), 0.4], reach, [-h * 0.9, 0.2, -0.4]); arm(p, off, [h * 0.42, 0.5, 0.1], down, [h, 0.2, -0.6]); p.leg(off, [h * 0.24, 0.15, 0.1 * down]); p.leg(near, [-h * 0.2, 0.15, -0.02 - down * 0.2], down * 30);
};
const pullB = (h) => (p, T) => { // up on the toes for the hand, feet walk the wall, over the lip
  const near = h > 0 ? 'r' : 'l', off = h > 0 ? 'l' : 'r', reach = pulse(0.15, 0.5, 1.25, 1.55, T), climb = pulse(0.6, 0.85, 1.2, 1.5, T), over = pulse(1.15, 1.4, 1.55, 1.95, T), walk = sin(T * 13); p.from('idle', T / 1.9); p.move(0, reach * 0.02, 0); p.turn('hips', -climb * 6 + over * 26); p.turn('chest', over * 6); p.turn('head', -reach * 24 - over * 10); arm(p, near, [-h * 0.3, 1.54, 0.2], reach, [-h * 0.8, -0.4, -0.3]); arm(p, off, mix3([h * 0.3, 1.2, 0.36], [h * 0.32, 0.74, 0.36], over), Math.max(climb, over), [h, 0, -0.6]); for (const [s, x] of [['l', 1], ['r', -1]]) p.leg(s, mix3([x * 0.17, 0.15, -0.02], [x * 0.19, 0.3 + x * walk * 0.1 * climb, 0.16], Math.max(climb, over)), -climb * 14 + over * 20 + reach * (1 - climb) * 18);
};

// ---------------------------------------------------------------- CMU Graphics Lab motion capture
const MOCAP = path.join(ROOT, 'assets-source/cmu-mocap'), SALSA = { take: '01', from: 1212, frames: 537, fps: 60 }, STEP = 0.5 /* chibi legs are half as long */, Y = new THREE.Vector3(0, 1, 0);
const heading = (q) => { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function salsa() {
  const take = [60, 61].map((s) => readMotion(readSkeleton(path.join(MOCAP, `${s}.asf`)), path.join(MOCAP, `${s}_${SALSA.take}.amc`)).slice(SALSA.from, SALSA.from + SALSA.frames + 1)), n = Math.round(SALSA.frames / 2), duration = SALSA.frames / SALSA.fps;
  const at = (who, i, j) => take[who][Math.min(SALSA.frames, i * 2)][j], flat = (v) => new THREE.Vector3(v.x, 0, v.z), mid = (i) => flat(at(0, i, 'root')).add(flat(at(1, i, 'root'))).multiplyScalar(0.5), dir0 = flat(at(1, 0, 'root')).sub(flat(at(0, 0, 'root'))), yaw0 = Math.atan2(dir0.x, dir0.z), m0 = mid(0), floor = [0, 1].map((w) => Math.min(...take[w].map((f) => Math.min(f.ltibia.y, f.rtibia.y))));
  const raw = Array.from({ length: n + 1 }, (_, i) => { const m = mid(i).sub(m0).applyAxisAngle(Y, -yaw0).multiplyScalar(STEP / 0.8 * 0.8), d = flat(at(1, i, 'root')).sub(flat(at(0, i, 'root'))), a = Math.atan2(d.x, d.z) - yaw0, gap = 0.97 + (d.length() - 0.47) * 0.24; return [-1, 1].flatMap((s, w) => [m.x + Math.sin(a) * s * gap / 2, m.z + Math.cos(a) * s * gap / 2, heading(at(w, i, 'turn').root) - yaw0]); });
  for (const c of [2, 5]) for (let i = 1; i <= n; i++) raw[i][c] = raw[i - 1][c] + wrap(raw[i][c] - raw[i - 1][c]);
  const close = 24, turns = [2, 5].map((c) => Math.round((raw[n][c] - raw[0][c]) / TAU) * TAU), roots = raw.map((r, i) => r.map((v, c) => v + (raw[0][c] + (c === 2 ? turns[0] : c === 5 ? turns[1] : 0) - raw[n][c]) * ramp(n - close, n, i)));
  const touch = (i, p, q) => ramp(0.36, 0.2, at(0, i, p).distanceTo(at(1, i, q))), contact = Array.from({ length: n + 1 }, (_, i) => [touch(i, 'lhand', 'rhand'), touch(i, 'rhand', 'lhand')]);
  const pose = (who) => (p, T) => {
    const f = clamp(T / duration) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, yaw = wrap(0) + mix(raw[i][who * 3 + 2], raw[i + 1][who * 3 + 2], k) + yaw0, un = new THREE.Quaternion().setFromAxisAngle(Y, -yaw), one = (i) => { const j = (b) => at(who, i, b), r = flat(j('root')), loc = (v) => v.clone().sub(r).applyQuaternion(un); return { hip: j('root').y, turn: ['root', 'thorax', 'head'].map((b) => un.clone().multiply(j('turn')[b])), arms: ['l', 'r'].map((s) => [j(`${s}humerus`).clone().sub(j(`${s}clavicle`)).applyQuaternion(un).normalize(), j(`${s}radius`).clone().sub(j(`${s}humerus`)).applyQuaternion(un).normalize()]), feet: ['l', 'r'].map((s) => loc(j(`${s}tibia`)).setY(j(`${s}tibia`).y - floor[who])) }; };
    const blend = (A, B, t) => ({ hip: mix(A.hip, B.hip, t), turn: A.turn.map((q, c) => q.clone().slerp(B.turn[c], t)), arms: A.arms.map((a, s) => a.map((v, c) => v.clone().lerp(B.arms[s][c], t).normalize())), feet: A.feet.map((v, s) => v.clone().lerp(B.feet[s], t)) });
    let s = blend(one(i), one(i + 1), k); const end = ramp(n - close, n, f); if (end > 0) { const back = raw[0][who * 3 + 2] + yaw0, un0 = new THREE.Quaternion().setFromAxisAngle(Y, -back), r = flat(at(who, 0, 'root')), j = (b) => at(who, 0, b); s = blend(s, { hip: j('root').y, turn: ['root', 'thorax', 'head'].map((b) => un0.clone().multiply(j('turn')[b])), arms: ['l', 'r'].map((q) => [j(`${q}humerus`).clone().sub(j(`${q}clavicle`)).applyQuaternion(un0).normalize(), j(`${q}radius`).clone().sub(j(`${q}humerus`)).applyQuaternion(un0).normalize()]), feet: ['l', 'r'].map((q) => j(`${q}tibia`).clone().sub(r).applyQuaternion(un0).setY(j(`${q}tibia`).y - floor[who])) }, end); }
    p.rest(); p.move(0, (s.hip - 0.98) * 0.45 - 0.035, 0); const part = (q, w) => new THREE.Quaternion().slerp(q, w); for (const [b, q, w] of [['hips', s.turn[0], 0.85], ['chest', s.turn[1], 0.9], ['head', s.turn[2], 0.75]]) p.face(b, part(q, w));
    ['l', 'r'].forEach((side, c) => { const x = c ? -1 : 1; for (const [A, B, v] of [[`upperarm${side}`, `lowerarm${side}`, s.arms[c][0]], [`lowerarm${side}`, `wrist${side}`, s.arms[c][1]]]) p.swing(A, B, p.at(A).add(v)); const q = s.feet[c]; p.leg(side, [q.x * STEP / 0.8 * 0.9 + x * 0.085, 0.15 + Math.max(0, q.y) * 0.5, q.z * STEP / 0.8 * 0.9 - 0.02], clamp(q.y * 3) * 26); });
  };
  return { duration, pose, roots, contact, n };
}
/** Where joined hands travel over one stride, from a couple walking hand in hand: [forward, up] in arm lengths, starting as the left foot lands. */
function handSwing() {
  const A = readMotion(readSkeleton(path.join(MOCAP, '22.asf')), path.join(MOCAP, '22_08.amc')), from = 66, to = 214, N = 24, arm = 0.56, out = []; for (let i = 0; i < N; i++) { const f = A[Math.round(from + (to - from) * i / N)]; out.push([-(f.rhand.z - f.root.z) / arm, (f.rhand.y - f.root.y) / arm]); }
  const mean = [0, 1].map((c) => out.reduce((a, v) => a + v[c], 0) / N), low = Math.min(...out.map((v) => v[1])); return out.map((v, i) => { const a = out[(i + N - 1) % N], b = out[(i + 1) % N]; return [((a[0] + v[0] * 2 + b[0]) / 4 - mean[0]), (a[1] + v[1] * 2 + b[1]) / 4 - low].map((x) => +x.toFixed(3)); });
}

export function pairClips() {
  const s = salsa(), fps = 15, frames = Math.round(s.duration * fps), data = Array.from({ length: frames }, (_, i) => { const f = i / frames * s.n, a = Math.floor(f), k = f - a; return [...s.roots[a].map((v, c) => mix(v, s.roots[a + 1][c], k)), ...s.contact[a].map((v, c) => mix(v, s.contact[a + 1][c], k))].map((v) => +v.toFixed(4)); });
  fs.writeFileSync(path.join(ROOT, 'shared/level-data/dance-path.js'), `// Generated by scripts/lib/pair-clips.mjs from CMU motion capture takes 60_01/61_01 (salsa) and 22_08 (walking hand in hand).\n// Each dance row: A x, z, yaw, B x, z, yaw on the stage, then how firmly A's left and right hands hold B's.\nexport const DANCE_PATH = { fps: ${frames / s.duration}, frames: ${frames}, duration: ${s.duration}, data: [\n${data.map((r) => `  [${r}]`).join(',\n')},\n] };\nexport const HAND_SWING = ${JSON.stringify(handSwing())};\n`);
  return {
    hug: [3.9, hug], kissA: [3.3, kissA], kissB: [3.3, kissB], celebrate: [2.8, celebrate], sitA: [6, sitBy(1)], sitB: [6, sitBy(-1)], danceA: [s.duration, s.pose(0)], danceB: [s.duration, s.pose(1)],
    backLead: [1.9, backLead], backRide: [3.8, backRide], mountA: [1.05, mountA], mountB: [1.05, mountB], carryLead: [1.9, carryLead], carryRide: [3.8, carryRide], scoopA: [1.1, scoopA], scoopB: [1.1, scoopB], brace: [1.4, brace], caughtA: [0.5, caughtA],
    boostA: [2.2, boostA], boostB: [2.2, boostB], pullA: [2.2, pullA(1)], pullB: [2.2, pullB(1)], pullLeftA: [2.2, pullA(-1)], pullLeftB: [2.2, pullB(-1)],
  };
}
