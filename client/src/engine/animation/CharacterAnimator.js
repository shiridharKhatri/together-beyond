import * as THREE from 'three/webgpu';
import { MODE } from '@tb/shared/constants/game.js';
import { Inertializer, PoseLibrary } from './PoseLibrary.js';
import { FootPlanter, reach, rotateWorld } from './LimbIK.js';
import { SpringBones } from './SpringBones.js';

const { clamp, damp, smoothstep, lerp } = THREE.MathUtils;

/** Size of the source rig in the game: 2.16 units of character become 1.73 m. */
export const BODY_SCALE = 0.8;
// Metres covered by one full cycle (two steps) while the planted foot stands still. Measured from the clips' stance phases.
const STRIDE = { walk: 0.72, run: 1.74, sprint: 3.3, wade: 0.95 };
// Where the left foot lands in each cycle, so that blended gaits agree on which foot is down.
const PHASE = { walk: 0, run: 0.03, sprint: 0.01, wade: 0 };
const CHAINS = [
  { name: 'cape', stiffness: 95, damping: 7.5, gravity: 9, follow: 0.62, radius: 0.05, limit: 0.8 },
  { name: 'hat', stiffness: 620, damping: 26, gravity: 2, follow: 0.8, collide: false, limit: 0.3 },
  { name: 'hairL', stiffness: 330, damping: 17, gravity: 6, follow: 0.75, limit: 0.5 }, { name: 'hairR', stiffness: 330, damping: 17, gravity: 6, follow: 0.75, limit: 0.5 }, { name: 'hairB', stiffness: 300, damping: 17, gravity: 6, follow: 0.75, limit: 0.5 },
  { name: 'tuft', stiffness: 800, damping: 20, gravity: 0, follow: 0.8, collide: false, limit: 0.4 },
];
const COLLIDERS = [{ bone: 'hips', offset: [0, 0.02, -0.03], r: 0.35 }, { bone: 'spine', offset: [0, 0.1, -0.02], r: 0.34 }, { bone: 'chest', offset: [0, 0.06, 0.02], r: 0.27 }, { bone: 'lowerlegl', offset: [0, 0, 0], r: 0.14 }, { bone: 'lowerlegr', offset: [0, 0, 0], r: 0.14 }];
// part: which bones a clip drives while walking. stay: needs the character to stand still. from/to: portion of the clip used.
const ACTIONS = {
  idleLook: { stay: true, in: 0.4, out: 0.4 }, land: { from: 0.2, to: 0.85, in: 0.03, out: 0.22, stay: true }, interact: { in: 0.12, out: 0.25 }, pickup: { to: 0.6, in: 0.1, out: 0.2 }, spell: { in: 0.06, out: 0.2 }, hush: { in: 0.1, out: 0.3 }, grow: { in: 0.08, out: 0.25 }, kindle: { in: 0.05, out: 0.2 },
  sitUp: { in: 0.06, out: 0.25, stay: true }, laughing: { in: 0.14, out: 0.3 }, wave: { in: 0.18, out: 0.28 }, cheer: { in: 0.14, out: 0.25 }, dance: { in: 0.25, out: 0.2, loop: true, stay: true }, sitDown: { in: 0.15, out: 0.15, stay: true, next: 'sit' }, sit: { in: 0.02, out: 0.3, loop: true, stay: true }, wake: { from: 0.1, in: 0.01, out: 0.25, stay: true }, flinch: { in: 0.05, out: 0.2 },
};

/** Pure locomotion state from simulation values. Shared by local and remote characters, and unit tested. */
export function locomotionState({ mode, grounded, speed, vy, carrying, airTime = 1, depth = 0 }) {
  if (mode === MODE.CLIMB) return 'climb';
  if (mode === MODE.SWIM) return speed > 0.5 ? 'swim' : 'swimIdle';
  if (!grounded && airTime > 0.07) return vy > 1 ? 'jumpLoop' : 'fall';
  if (carrying) return speed > 0.25 ? 'carry' : 'carryIdle';
  if (depth > 0.3 && speed > 0.18) return 'wade';
  return speed < 0.18 ? 'idle' : speed < 3.2 ? 'walk' : speed < 6.6 ? 'run' : 'sprint';
}
/** Share of each gait at a ground speed, and the distance one cycle covers. Exported for tests. */
export function gaitBlend(speed, out = {}) {
  out.move = smoothstep(speed, 0.04, 0.55); out.run = smoothstep(speed, 1.1, 3.7); out.sprint = smoothstep(speed, 3.4, 7.2);
  out.length = lerp(lerp(STRIDE.walk, STRIDE.run, out.run), STRIDE.sprint, out.sprint); out.cadence = clamp(speed / out.length, 0, 2.7); out.stretch = out.cadence > 0.01 ? clamp(speed / (out.cadence * out.length), 1, 1.4) : 1; return out;
}

const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), base = new THREE.Quaternion(), free = new THREE.Quaternion(), v = new THREE.Vector3(), pole = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/**
 * Turns simulated motion into a pose: a speed-driven gait blend, air, water and climbing poses, masked gestures on top,
 * then balance, gaze, planted feet, carrying hands, and finally cape and hair.
 */
export class CharacterAnimator {
  constructor(root, library) {
    const lib = this.lib = PoseLibrary.for(library); this.root = root; this.bones = {}; root.traverse((o) => { if (o.isBone || lib.index[o.name] !== undefined || /_(\d|end)$/.test(o.name)) this.bones[o.name] = o; }); this.targets = lib.names.map((n) => this.bones[n]);
    this.pose = lib.create(); this.a = lib.create(); this.b = lib.create(); this.inertia = new Inertializer(lib); const arms = Object.fromEntries(lib.names.filter((n) => /arm|wrist|hand/.test(n)).map((n) => [n, 1]));
    this.upper = lib.mask({ spine: 0.45, chest: 0.85, head: 0.9, ...arms }); this.lower = this.upper.map((w) => 1 - w); this.armsOnly = lib.mask({ chest: 0.35, ...arms });
    this.feet = new FootPlanter(this.bones, BODY_SCALE); this.springs = new SpringBones(this.bones, CHAINS, COLLIDERS, BODY_SCALE); this.gait = {}; this.phase = Math.random(); this.time = Math.random() * 10; this.state = 'idle'; this.group = null; this.action = null; this.airTime = 0; this.carry = 0; this.wade = 0; this.still = 0; this.legs = 1; this.squash = 0; this.squashV = 0; this.lean = 0; this.bank = 0; this.gaze = { yaw: 0, pitch: 0, eye: [0, 0] }; this.last = new THREE.Vector3(NaN, 0, 0); this.lastSpeed = 0; this.swimming = 0; this.fidget = 5 + Math.random() * 6; this.wind = new THREE.Vector3(); this.shared = null; this.sharedWeight = 0; this.sharedLegs = 0; this.c = lib.create();
  }
  /** Play a gesture or one-shot. While walking, only the upper body joins in. */
  play(name, { speed = 1, seconds = 0 } = {}) {
    const clip = this.lib.clips[name], def = ACTIONS[name] ?? { in: 0.2, out: 0.2, loop: true, stay: true }; if (!clip) return; const from = def.from ?? 0, to = def.to ?? 1; if (this.action && this.action.weight > 0.3) this.cut = true;
    this.action = { name, def, t: from, to, rate: speed / clip.duration, left: def.loop ? seconds || Infinity : ((to - from) * clip.duration) / speed, weight: 0 };
  }
  stop() { if (this.action) this.action.left = Math.min(this.action.left, this.action.def.out); }

  /**
   * @param s {x, y, z, yaw, vx, vy, vz, speed, turn, mode, grounded, carrying, jumped, landed, depth}
   * @param o {ground(x, y, z), look: Vector3 | null, detail: boolean, shared: half of a paired motion, see together()}
   */
  update(dt, s, o) {
    this.airTime = s.grounded || s.mode ? 0 : this.airTime + dt; const st = this.state = locomotionState({ ...s, airTime: this.airTime }), lib = this.lib, pose = this.pose; this.time += dt; this.step = false;
    const group = s.mode === MODE.CLIMB ? 'climb' : s.mode === MODE.SWIM ? 'swim' : st === 'jumpLoop' || st === 'fall' ? 'air' : 'ground', changed = group !== this.group; const was = this.group; this.group = group;
    this[group](dt, s, pose);
    this.carry = damp(this.carry, s.carrying ? 1 : 0, 11, dt); if (this.carry > 0.01) lib.blend(pose, pose, lib.sample('holding', (this.time * 0.8) % 1, this.a), this.carry, this.armsOnly);
    this.act(dt, s, pose); this.together(dt, s, pose, o.shared);
    if (was && this.hadShared !== !!o.shared) this.cut = true; this.hadShared = !!o.shared; if (o.shared && changed && this.sharedLegs > 0.9) this.cut = true;
    if (was && (changed || this.cut)) this.inertia.start(pose, o.shared || !changed ? 0.26 : changed ? (group === 'air' ? 0.16 : group === 'ground' && was === 'air' ? 0.14 : 0.3) : 0.2); this.cut = false; this.inertia.apply(pose, dt);
    for (let i = 0; i < this.targets.length; i++) this.targets[i]?.quaternion.fromArray(pose, i * 4); this.bones.hips.position.fromArray(pose, lib.hips);
    this.balance(dt, s); this.look(dt, s, o.shared?.gaze === false ? null : o.look, o.shared?.gaze === false); this.root.updateWorldMatrix(true, true);

    if (Number.isNaN(this.last.x) || this.last.distanceToSquared(v.set(s.x, s.y, s.z)) > 4) { this.last.set(s.x, s.y, s.z); this.feet.reset(); this.springs.reset(); }
    const dx = s.x - this.last.x - s.vx * dt, dz = s.z - this.last.z - s.vz * dt; this.last.set(s.x, s.y, s.z); // travel not explained by walking: a moving platform, or a network correction
    if (o.detail !== false) {
      const seated = /sit|wake/.test(this.action?.name ?? '') ? this.action.weight : 0;
      this.feet.update(dt, { y: s.y, yaw: s.yaw, grounded: group === 'ground' && seated < 0.4 && !o.shared?.loose, ground: o.ground, stride: group === 'ground' ? this.gait.stretch ?? 1 : 1, pin: s.speed < 8.5, dx: Math.abs(dx) < 0.3 ? dx : 0, dz: Math.abs(dz) < 0.3 ? dz : 0 });
      if (this.carry > 0.02) this.hold();
      const t = this.time; this.wind.set(Math.sin(t * 1.3) + Math.sin(t * 2.9) * 0.5, 0, Math.cos(t * 1.1) + Math.sin(t * 2.3) * 0.5).multiplyScalar(this.swimming > 0.5 ? 0.2 : 1.1); this.springs.update(dt, v.set(s.x, s.y, s.z), s.y, this.wind, s.yaw);
    }
  }

  // ---- base poses -------------------------------------------------------------------------------------------------
  ground(dt, s, out) {
    const lib = this.lib; this.pace = damp(this.pace ?? s.speed, s.speed, 22, dt); const g = gaitBlend(this.pace, this.gait); g.move = this.moving = damp(this.moving ?? 0, g.move, 14, dt); const before = this.phase; this.wade = damp(this.wade, smoothstep(s.depth ?? 0, 0.22, 0.6) * (1 - g.sprint * 0.6), 6, dt); const length = lerp(g.length, STRIDE.wade, this.wade * (1 - g.sprint));
    g.cadence = Math.min(2.7, s.speed / length); g.stretch = g.cadence > 0.01 ? clamp(s.speed / (g.cadence * length), 1, 1.35) : 1; this.phase = (this.phase + g.cadence * dt) % 1;
    for (const c of [0.08, 0.58]) if (g.move > 0.4 && (before < c || before > this.phase + 0.5) && this.phase >= c && this.phase < c + 0.4) this.step = true; // a foot just landed
    lib.sample('idle', (this.time / 1.9) % 1, out); if (g.move < 0.001) return; const at = (n) => lib.sample(n, (this.phase + PHASE[n]) % 1, this.b), a = this.a;
    if (g.run < 0.999) lib.sample('walk', this.phase, a); if (g.run > 0.001) g.run > 0.999 ? lib.sample('run', (this.phase + PHASE.run) % 1, a) : lib.blend(a, a, at('run'), g.run); if (g.sprint > 0.001) lib.blend(a, a, at('sprint'), g.sprint); if (this.wade > 0.01) lib.blend(a, a, at('wade'), this.wade);
    lib.blend(out, out, a, g.move);
  }
  air(dt, s, out) { const lib = this.lib; lib.sample('jumpLoop', (this.time / 1.07) % 1, out); lib.blend(out, out, lib.sample('jumpStart', 0.86, this.a), smoothstep(s.vy, 1.5, 7.5)); const fall = smoothstep(-s.vy, 5, 15); if (fall > 0.01) lib.blend(out, out, lib.sample('cheer', 0.3 + 0.1 * Math.sin(this.time * 17), this.a), fall * 0.75, this.upper); this.phase = 0.05; }
  swim(dt, s, out) { this.swimming = damp(this.swimming, smoothstep(s.speed, 0.3, 1.6), 5, dt); this.phase = (this.phase + dt * lerp(0.5, 0.95, Math.min(1, s.speed / 3.4))) % 1; const lib = this.lib; lib.sample('swimIdle', this.phase, out); lib.blend(out, out, lib.sample('swim', this.phase, this.a), this.swimming); }
  climb(dt, s, out) { const side = Math.hypot(s.vx, s.vz) > 1.4 ? 0.6 : 0; this.phase = (((this.phase + dt * (s.vy / (0.84 * BODY_SCALE) * 0.62 + side)) % 1) + 1) % 1; this.lib.sample('climb', this.phase, out); }

  act(dt, s, pose) {
    const still = s.speed < 0.5 && s.grounded && !s.mode; this.still = still && !this.action && !s.carrying ? this.still + dt : 0; if (this.still > this.fidget && !this.shared) { this.still = 0; this.fidget = 7 + Math.random() * 9; this.play('idleLook', { speed: 0.8 }); }
    if (s.landed && !this.shared) { this.squashV -= Math.min(3.4, s.landed * 0.24); if (s.landed > 7.5 && s.speed < 2) this.play('land', { speed: 1.25 }); }
    const a = this.action; if (!a) return; if (a.def.stay && !still && a.left > 0.12) a.left = 0.12; a.left -= dt; a.t += dt * a.rate; if (a.t > a.to) a.t = a.def.loop ? a.t % 1 : a.to;
    const goal = a.left <= 0 && !a.def.next ? 0 : 1, ramp = dt / (goal ? a.def.in : a.def.out); if (a.left <= 0 && a.def.next && still) { const w = a.weight; this.play(a.def.next); this.cut = true; this.action.weight = w; return this.act(0, s, pose); }
    a.weight = clamp(a.weight + (goal ? ramp : -ramp), 0, 1); if (!goal && a.weight <= 0) { this.action = null; return; }
    this.legs = damp(this.legs, still ? 1 : 0, 14, dt); const w = a.weight * a.weight * (3 - 2 * a.weight), lib = this.lib; lib.sample(a.name, a.t, this.a); lib.blend(pose, pose, this.a, w, this.upper); if (this.legs > 0.01) lib.blend(pose, pose, this.a, w * this.legs, this.lower);
  }

  /** One half of a paired motion, timed from outside so that both halves stay together. @param q {clip, u: 0..1, legs: 0 follow the gait | 1 from the clip | undefined decide by speed, loose: no foot contact} */
  together(dt, s, pose, q) {
    if (q?.clip !== this.shared?.clip && this.shared && (q || this.sharedWeight > 0.4)) this.cut = true; if (q) this.shared = { ...q }; this.sharedWeight = q ? 1 : 0; if (!q) { this.shared = null; this.sharedLegs = 0; return; }
    const lib = this.lib, legs = q.legs ?? (s.speed < 0.35 ? 1 : 0); this.sharedLegs = this.sharedClip === q.clip ? damp(this.sharedLegs, legs, 12, dt) : legs; this.sharedClip = q.clip; lib.sample(q.clip, clamp(q.u, 0, 1), this.c); if (q.from) lib.blend(this.c, lib.sample(q.from, 0.999, this.a), this.c, q.mix);
    lib.blend(pose, pose, this.c, 1, this.upper); if (this.sharedLegs > 0.005) lib.blend(pose, pose, this.c, this.sharedLegs, this.lower); if (this.action && this.action.left > this.action.def.out) this.action.left = this.action.def.out;
  }
  /** Reach a wrist towards a world position, keeping the elbow natural. */
  grasp(side, at, k) {
    if (k < 0.01) return; const upper = this.bones[`upperarm${side}`], lower = this.bones[`lowerarm${side}`], w = this.bones[`wrist${side}`], x = side === 'l' ? 1 : -1; base.copy(upper.quaternion); free.copy(lower.quaternion); reach(upper, lower, w, at, pole.set(x * 0.7, -0.75, -0.35).transformDirection(this.root.parent.matrixWorld));
    if (k < 0.999) { upper.quaternion.slerpQuaternions(base, upper.quaternion, k); lower.quaternion.slerpQuaternions(free, lower.quaternion, k); upper.updateWorldMatrix(false, true); }
  }
  at(bone, out) { return out.setFromMatrixPosition(this.bones[bone].matrixWorld); }

  // ---- procedural layers ------------------------------------------------------------------------------------------
  /** Rotate a bone about the character's own axes (radians). */
  tilt(name, x, y, z, yaw) { const b = this.bones[name]; base.setFromAxisAngle(UP, yaw); q.setFromEuler(e.set(x, y, z)).premultiply(base).multiply(base.invert()); rotateWorld(b, q); }
  balance(dt, s) {
    const accel = dt > 0 ? clamp((s.speed - this.lastSpeed) / dt, -40, 40) : 0; this.lastSpeed = s.speed; const walk = this.group === 'ground' ? 1 : this.group === 'air' ? 0.5 : 0;
    this.lean = damp(this.lean, walk * (clamp(accel * 0.011, -0.3, 0.26) + s.speed * 0.006), 9, dt); this.bank = damp(this.bank, walk * clamp(s.turn * 0.09, -0.2, 0.2) * Math.min(1, s.speed / 4), 9, dt);
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = Math.min(dt, 0.06) / n; for (let i = 0; i < n; i++) { this.squashV += (-210 * this.squash - 19 * this.squashV) * h; this.squash += this.squashV * h; } const dip = this.group === 'ground' ? clamp(this.squash, -0.16, 0.05) : 0; this.bones.hips.position.y += dip;
    if (Math.abs(this.lean) + Math.abs(this.bank) > 0.003) this.tilt('hips', this.lean, 0, -this.bank, s.yaw); if (dip < -0.01 || this.carry > 0.02) this.tilt('spine', -dip * 1.6 - this.carry * 0.1, 0, 0, s.yaw);
  }
  /** Turn chest, head and eyes towards something, as far as is comfortable. */
  look(dt, s, at, choreographed = false) {
    const g = this.gaze; let yaw = 0, pitch = 0, eye = 0; const busy = this.action && this.action.weight > 0.5 ? 0.35 : 1;
    if (at) { const dx = at.x - s.x, dz = at.z - s.z, flat = Math.hypot(dx, dz); if (flat > 0.35) { let d = Math.atan2(dx, dz) - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 2) { eye = 1; yaw = clamp(d, -1.15, 1.15); pitch = clamp(-Math.atan2(at.y - s.y - 1.25, flat), -0.5, 0.45); } } }
    else if (!choreographed && this.group === 'ground' && s.speed > 1) yaw = clamp(s.turn * 0.12, -0.5, 0.5); // look into the turn
    const k = s.mode === MODE.SWIM ? 0.5 : busy; g.yaw = damp(g.yaw, yaw * k, 7, dt); g.pitch = damp(g.pitch, pitch * k, 7, dt); g.eye[0] = clamp((yaw - g.yaw * 0.85) * 1.7, -1, 1) * (eye || 0.6); g.eye[1] = clamp(-(pitch - g.pitch * 0.85) * 1.7, -1, 1) * eye;
    const sp = this.talking = damp(this.talking ?? 0, this.speech ?? 0, 14, dt), slow = this.chat = damp(this.chat ?? 0, (this.speech ?? 0) > 0.03 ? 1 : 0, 3, dt); if (slow > 0.02) { const t = this.time; this.tilt('head', -sp * 0.1 + Math.sin(t * 3.1) * 0.035 * slow, Math.sin(t * 1.7) * 0.06 * slow, Math.sin(t * 2.3) * 0.05 * slow, s.yaw); this.tilt('chest', -sp * 0.025, 0, 0, s.yaw); } // nod along with one's own words
    if (Math.abs(g.yaw) + Math.abs(g.pitch) > 0.01) { this.tilt('chest', g.pitch * 0.12, g.yaw * 0.22, 0, s.yaw); this.tilt('head', g.pitch * 0.75, g.yaw * 0.6, 0, s.yaw); }
  }
  /** Where a carried thing sits in the character's own frame (metres): against the belly, clear of the chin. */
  static HOLD = { up: 0.68, forward: 0.52, grip: [0.215, 0.69, 0.36] };
  hold() {
    const [x, y, z] = CharacterAnimator.HOLD.grip, root = this.root.parent;
    for (const [s, k] of [['l', 1], ['r', -1]]) {
      const upper = this.bones[`upperarm${s}`], lower = this.bones[`lowerarm${s}`]; base.copy(upper.quaternion); free.copy(lower.quaternion);
      reach(upper, lower, this.bones[`wrist${s}`], v.set(x * k, y, z).applyMatrix4(root.matrixWorld), pole.set(k, -0.75, -0.3).transformDirection(root.matrixWorld));
      if (this.carry < 0.995) { upper.quaternion.slerpQuaternions(base, upper.quaternion, this.carry); lower.quaternion.slerpQuaternions(free, lower.quaternion, this.carry); upper.updateWorldMatrix(false, true); } // fade the whole arm, not the target, so letting go never pops
    }
  }
}
