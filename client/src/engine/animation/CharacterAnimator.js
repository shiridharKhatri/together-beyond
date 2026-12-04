import * as THREE from 'three/webgpu';
import { MODE } from '@tb/shared/constants/game.js';

// Ground speed (m/s) at which each clip's feet stop sliding.
const NATURAL = { walk: 1.55, run: 4.3, sprint: 6.9, carry: 1.5, swim: 2.2 };
const ONCE = { jumpStart: 0.1, land: 0.08, cast: 0.1, interact: 0.12, pickup: 0.12, climbUp: 0.1, wake: 0, call: 0.15, yes: 0.15, sitEnter: 0.2, plant: 0.15, throw: 0.12 };

/** Pure locomotion state from simulation values. Shared by local and remote characters, and unit tested. */
export function locomotionState({ mode, grounded, speed, vy, carrying, airTime = 1 }) {
  if (mode === MODE.CLIMB) return 'climb';
  if (mode === MODE.SWIM) return speed > 0.5 ? 'swim' : 'swimIdle';
  if (!grounded && airTime > 0.07) return vy > 1 ? 'jumpLoop' : 'fall';
  if (carrying) return speed > 0.25 ? 'carry' : 'carryIdle';
  return speed < 0.18 ? 'idle' : speed < 3.2 ? 'walk' : speed < 6.6 ? 'run' : 'sprint';
}

export class CharacterAnimator {
  constructor(root, library) {
    this.mixer = new THREE.AnimationMixer(root); this.actions = {}; this.bones = {}; root.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    const q = new THREE.Quaternion();
    const rest = new Map();
    for (const [name, target] of Object.entries(this.bones)) {
      const source = library.scene.getObjectByName(name);
      if (!source) continue;
      const world = (node) => node.getWorldQuaternion(new THREE.Quaternion());
      rest.set(name, {
        before: world(target.parent).invert().multiply(world(source.parent)),
        after: world(source).invert().multiply(world(target)),
        source, target
      });
    }
    for (const clip of library.animations) {
      const c = clip.clone();
      c.tracks = c.tracks.filter(track => {
        const [name, property] = track.name.split('.');
        const bind = rest.get(name);
        if (!bind || (name === 'root' && property === 'position')) return false;
        const { source, target, before, after } = bind;
        if (property === 'quaternion') {
          for (let i = 0; i < track.values.length; i += 4) {
            q.fromArray(track.values, i).premultiply(before).multiply(after).normalize().toArray(track.values, i);
          }
        } else if (name === 'pelvis' && property === 'position') {
          const scale = target.position.length() / source.position.length();
          const v = new THREE.Vector3();
          for (let i = 0; i < track.values.length; i += 3) {
            v.fromArray(track.values, i).sub(source.position).multiplyScalar(scale).applyQuaternion(before).add(target.position).toArray(track.values, i);
          }
        }
        return true;
      });
      this.actions[c.name] = this.mixer.clipAction(c);
    }
    this.overlay = new Map();
    this.legs = ['l', 'r'].map(side => ({
      hip: this.bones[`thigh_${side}`], knee: this.bones[`calf_${side}`],
      ankle: this.bones[`foot_${side}`], lift: 0
    })).filter(leg => leg.hip && leg.knee && leg.ankle);
    this.ik = Array.from({length: 8}, () => new THREE.Vector3());
    this.rotation = new THREE.Quaternion();
    this.parentRotation = new THREE.Quaternion();
    for (const leg of this.legs) leg.sole = leg.ankle.getWorldPosition(this.ik[0]).y;
    for (const n of Object.keys(ONCE)) if (this.actions[n]) { this.actions[n].setLoop(THREE.LoopOnce); this.actions[n].clampWhenFinished = true; }
    this.actions.carryIdle = this.mixer.clipAction(this.actions.carry.getClip().clone()); this.actions.climb = this.mixer.clipAction(this.actions.swim.getClip().clone());
    this.current = null; this.oneShot = null; this.gesture = null; this.airTime = 0; this.pitch = 0; this.lean = 0; this.play('idle', 0); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
  }
  play(name, fade = 0.18) {
    const next = this.actions[name]; if (!next || this.current === next) return; next.reset(); next.enabled = true; next.setEffectiveWeight(1);
    const sync = ['walk', 'run', 'sprint'].includes(name) && ['walk', 'run', 'sprint'].includes(this.name); if (sync) next.time = this.current.time / this.current.getClip().duration * next.getClip().duration; // keep feet in phase across gaits
    next.play(); if (this.current) { if (fade) next.crossFadeFrom(this.current, fade, false); else this.current.stop(); } this.current = next; this.name = name;
  }
  /** Full-body one-shot. Movement interrupts it unless `hold`. */
  once(name, { speed = 1, cut = 1, hold = false } = {}) { const a = this.actions[name]; if (!a) return; this.current = this.current === a ? null : this.current; this.play(name, ONCE[name] ?? 0.12); a.timeScale = speed; this.oneShot = { name, left: a.getClip().duration / speed * cut, hold }; }
  loop(name) { this.oneShot = { name, left: Infinity, hold: false }; this.play(name, 0.25); this.actions[name].timeScale = 1; }
  /** Procedural arm gesture layered over locomotion: wave, highfive, channel. */
  gestureStart(kind, duration) { this.gesture = { kind, t: 0, duration }; }

  update(dt, s) {
    this.airTime = s.grounded || s.mode ? 0 : this.airTime + dt; const st = locomotionState({ ...s, airTime: this.airTime });
    if (s.jumped) this.once('jumpStart', { speed: 1.9, cut: 0.6, hold: true });
    if (s.landed > 7 && s.speed < 2) this.once('land', { speed: 1.5, cut: 0.55 });
    if (this.oneShot) { this.oneShot.left -= dt; const moving = s.speed > 0.6 || (!s.grounded && this.oneShot.name !== 'jumpStart') || s.mode; if (this.oneShot.left <= 0 || (moving && !this.oneShot.hold) || (this.oneShot.name === 'jumpStart' && s.grounded && this.oneShot.left < 0.15)) this.oneShot = null; }
    if (!this.oneShot) {
      this.play(st === 'fall' ? 'jumpLoop' : st, st === 'fall' ? 0.3 : st === 'idle' ? 0.22 : 0.15); const a = this.current;
      if (st === 'carryIdle') a.timeScale = 0; else if (st === 'climb') a.timeScale = Math.sign(s.vy || 0) * Math.min(1.2, Math.hypot(s.vy, s.speed) / 2.2); else if (NATURAL[st]) a.timeScale = THREE.MathUtils.clamp(s.speed / NATURAL[st], 0.6, 1.8); else a.timeScale = 1;
    }
    // The mixer may skip an unchanged track. Always undo the previous additive pose first.
    for (const [bone, pose] of this.overlay) bone.quaternion.copy(pose);
    this.overlay.clear();
    this.mixer.update(dt);
    // stand the swim cycle upright to read as hand-over-hand climbing
    this.pitch += ((st === 'climb' ? -1.32 : 0) - this.pitch) * Math.min(1, dt * 12); this.lean += (THREE.MathUtils.clamp(s.turn ?? 0, -1, 1) * Math.min(1, s.speed / 6) * 0.065 - this.lean) * Math.min(1, dt * 8);
    if (Math.abs(this.pitch) > 0.01) this.bend('pelvis', this.pitch, 0, 0, true);
    if (Math.abs(this.lean) > 0.003) this.bend('spine_01', 0, 0, this.lean);
    if (st === 'carry' || st === 'carryIdle') { this.bend('spine_02', 0.2, 0, 0, true); this.bend('neck_01', 0.22, 0, 0, true); } // the clip strains backwards; stand over the load instead
    if (this.gesture) this.applyGesture(dt);
  }
  /** Where a carried thing sits, in the character's own frame: clear of the chest, between the hands. */
  static HOLD = { up: 1.06, forward: 0.56, half: 0.25 };
  /** Two-bone reach for both arms onto the sides of whatever is being carried. */
  holdOn(root, dt, holding) {
    this.grip = THREE.MathUtils.damp(this.grip ?? 0, holding ? 1 : 0, 12, dt); if (this.grip < 0.02) return; root.updateWorldMatrix(true, true);
    const [a, b, c, target, axis, pole, joint, current] = this.ik, H = CharacterAnimator.HOLD;
    for (const [side, x] of [['l', 1], ['r', -1]]) {
      const upper = this.bones[`upperarm_${side}`], lower = this.bones[`lowerarm_${side}`], hand = this.bones[`hand_${side}`]; if (!upper || !lower || !hand) continue;
      upper.getWorldPosition(a); lower.getWorldPosition(b); hand.getWorldPosition(c); target.set(x * H.half, H.up - 0.13, H.forward - 0.07).applyMatrix4(root.matrixWorld).sub(c).multiplyScalar(this.grip).add(c);
      const u = a.distanceTo(b), l = b.distanceTo(c), d = THREE.MathUtils.clamp(axis.subVectors(target, a).length(), Math.abs(u - l) + 0.01, u + l - 0.01); axis.normalize(); target.copy(a).addScaledVector(axis, d);
      pole.set(x * 0.8, -1, -0.35).transformDirection(root.matrixWorld); pole.addScaledVector(axis, -pole.dot(axis)).normalize(); // elbows down and out
      const along = (u * u - l * l + d * d) / (2 * d); joint.copy(a).addScaledVector(axis, along).addScaledVector(pole, Math.sqrt(Math.max(0, u * u - along * along)));
      this.rotateSegment(upper, current.subVectors(b, a), joint.sub(a)); upper.updateWorldMatrix(false, true); lower.getWorldPosition(b); hand.getWorldPosition(c); this.rotateSegment(lower, current.subVectors(c, b), target.sub(b));
    }
  }
  savePose(bone) {
    if (!this.overlay.has(bone)) {
      bone.userData.basePose ??= new THREE.Quaternion();
      this.overlay.set(bone, bone.userData.basePose.copy(bone.quaternion));
    }
  }
  // Fit the low foot of the authored gait to the collision triangles. The knee
  // stays in its authored bend plane and both segment lengths remain constant.
  placeFeet(dt, terrain, state) {
    const [hip, knee, ankle, end, axis, bend, targetKnee, current] = this.ik;
    for (const leg of this.legs) {
      if (!terrain || !state.grounded || state.mode !== MODE.WALK || state.surface !== 'terrain') {
        leg.lift = 0; continue;
      }
      leg.hip.getWorldPosition(hip); leg.knee.getWorldPosition(knee); leg.ankle.getWorldPosition(ankle);
      const clearance = ankle.y - state.y - leg.sole;
      const weight = THREE.MathUtils.clamp(1 - Math.max(0, clearance) / 0.15, 0, 1);
      const floor = terrain.height(ankle.x, ankle.z);
      const offset = THREE.MathUtils.clamp(floor - state.y, -0.12, 0.16) * weight;
      leg.lift = THREE.MathUtils.damp(leg.lift, offset, 24, dt);
      if (Math.abs(leg.lift) < 0.003) continue;
      const upper = hip.distanceTo(knee), lower = knee.distanceTo(ankle);
      end.copy(ankle); end.y += leg.lift;
      axis.subVectors(end, hip);
      const d = THREE.MathUtils.clamp(axis.length(), Math.abs(upper-lower)+0.001, upper+lower-0.001);
      axis.normalize();
      bend.subVectors(knee, hip); bend.addScaledVector(axis, -bend.dot(axis));
      if (bend.lengthSq() < 0.000001) continue;
      const along = (upper*upper - lower*lower + d*d) / (2*d);
      targetKnee.copy(hip).addScaledVector(axis, along).addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, upper*upper - along*along)));
      this.rotateSegment(leg.hip, current.subVectors(knee, hip), targetKnee.sub(hip));
      leg.knee.getWorldPosition(knee); leg.ankle.getWorldPosition(ankle);
      this.rotateSegment(leg.knee, current.subVectors(ankle, knee), end.sub(knee));
    }
  }
  rotateSegment(bone, from, to) {
    this.savePose(bone);
    const local = bone.parent.getWorldQuaternion(this.parentRotation);
    this.rotation.setFromUnitVectors(from.normalize(), to.normalize()).multiply(local);
    bone.quaternion.premultiply(this.rotation.premultiply(local.invert()));
  }
  bend(bone, x, y, z, pre = false) { const b = this.bones[bone]; if (!b) return; this.savePose(b); this.q.setFromEuler(this.e.set(x, y, z)); if (pre) { const w = b.parent.getWorldQuaternion(new THREE.Quaternion()), r = this.mixer.getRoot().getWorldQuaternion(new THREE.Quaternion()), k = r.clone().invert().multiply(w); this.q.premultiply(k.clone().invert()).multiply(k); b.quaternion.premultiply(this.q); } else b.quaternion.multiply(this.q); }
  applyGesture(dt) {
    const g = this.gesture; g.t += dt; const k = Math.min(1, g.t / 0.18) * Math.min(1, Math.max(0, (g.duration - g.t) / 0.25)); if (g.t >= g.duration) { this.gesture = null; return; }
    this.aim('upperarm_r', 'lowerarm_r', g.kind === 'channel' ? [0.15, 0.25, 1] : g.kind === 'highfive' ? [-0.25, 1, 0.75] : [-0.75, 0.9, 0.15], k); const wave = g.kind === 'wave' ? Math.sin(g.t * 11) * 0.5 : 0; this.aim('lowerarm_r', 'hand_r', g.kind === 'channel' ? [0.05, 0.3, 1] : g.kind === 'highfive' ? [-0.05, 1, 0.5] : [-0.25 + wave, 1, 0.1], k);
  }
  /** Rotate `bone` so that it points at `child` along a direction given in character space (x left, y up, z forward). */
  aim(bone, child, dir, k) {
    const b = this.bones[bone], c = this.bones[child]; if (!b || !c) return; this.savePose(b); b.updateWorldMatrix(true, true); const p = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld), q = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld).sub(p).normalize(), root = this.mixer.getRoot().getWorldQuaternion(new THREE.Quaternion()), want = new THREE.Vector3(...dir).normalize().applyQuaternion(root), r = new THREE.Quaternion().setFromUnitVectors(q, want); r.slerp(new THREE.Quaternion(), 1 - k); const parent = b.parent.getWorldQuaternion(new THREE.Quaternion()), local = parent.clone().invert().multiply(r).multiply(parent); b.quaternion.premultiply(local);
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
