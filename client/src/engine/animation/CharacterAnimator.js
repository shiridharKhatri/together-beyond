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
  constructor(root, clips) {
    this.mixer = new THREE.AnimationMixer(root); this.actions = {}; this.bones = {}; root.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    const pelvis = this.bones.pelvis, rest = pelvis?.position.length() ?? 1;
    for (const clip of clips) { // pelvis travel was authored for the mannequin; rescale it to this body's hip height
      const c = clip.clone(); c.tracks = c.tracks.filter((t) => this.bones[t.name.split('.')[0]]); const t = c.tracks.find((x) => x.name === 'pelvis.position');
      if (t) { const base = CharacterAnimator.hip ??= Math.hypot(...clips.find((x) => x.name === 'idle').tracks.find((x) => x.name === 'pelvis.position').values.slice(0, 3)); t.values = t.values.map((v) => v * rest / base); }
      this.actions[c.name] = this.mixer.clipAction(c);
    }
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
      this.play(st === 'climb' ? 'climb' : st, st === 'fall' ? 0.3 : st === 'idle' ? 0.22 : 0.15); const a = this.current;
      if (st === 'carryIdle') a.timeScale = 0; else if (st === 'climb') a.timeScale = Math.sign(s.vy || 0) * Math.min(1.2, Math.hypot(s.vy, s.speed) / 2.2); else if (NATURAL[st]) a.timeScale = THREE.MathUtils.clamp(s.speed / NATURAL[st], 0.6, 1.8); else a.timeScale = 1;
    }
    this.mixer.update(dt);
    // stand the swim cycle upright to read as hand-over-hand climbing
    this.pitch += ((st === 'climb' ? -1.32 : 0) - this.pitch) * Math.min(1, dt * 12); this.lean += (THREE.MathUtils.clamp(s.turn ?? 0, -1, 1) * Math.min(1, s.speed / 6) * 0.16 - this.lean) * Math.min(1, dt * 8);
    if (Math.abs(this.pitch) > 0.01) this.bend('pelvis', this.pitch, 0, 0, true);
    if (Math.abs(this.lean) > 0.003) this.bend('spine_01', 0, 0, this.lean);
    if (this.gesture) this.applyGesture(dt);
  }
  bend(bone, x, y, z, pre = false) { const b = this.bones[bone]; if (!b) return; this.q.setFromEuler(this.e.set(x, y, z)); if (pre) { const w = b.parent.getWorldQuaternion(new THREE.Quaternion()), r = this.mixer.getRoot().getWorldQuaternion(new THREE.Quaternion()), k = r.clone().invert().multiply(w); this.q.premultiply(k.clone().invert()).multiply(k); b.quaternion.premultiply(this.q); } else b.quaternion.multiply(this.q); }
  applyGesture(dt) {
    const g = this.gesture; g.t += dt; const k = Math.min(1, g.t / 0.18) * Math.min(1, Math.max(0, (g.duration - g.t) / 0.25)); if (g.t >= g.duration) { this.gesture = null; return; }
    this.aim('upperarm_r', 'lowerarm_r', g.kind === 'channel' ? [0.15, 0.25, 1] : g.kind === 'highfive' ? [-0.25, 1, 0.75] : [-0.75, 0.9, 0.15], k); const wave = g.kind === 'wave' ? Math.sin(g.t * 11) * 0.5 : 0; this.aim('lowerarm_r', 'hand_r', g.kind === 'channel' ? [0.05, 0.3, 1] : g.kind === 'highfive' ? [-0.05, 1, 0.5] : [-0.25 + wave, 1, 0.1], k);
  }
  /** Rotate `bone` so that it points at `child` along a direction given in character space (x left, y up, z forward). */
  aim(bone, child, dir, k) {
    const b = this.bones[bone], c = this.bones[child]; if (!b || !c) return; b.updateWorldMatrix(true, true); const p = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld), q = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld).sub(p).normalize(), root = this.mixer.getRoot().getWorldQuaternion(new THREE.Quaternion()), want = new THREE.Vector3(...dir).normalize().applyQuaternion(root), r = new THREE.Quaternion().setFromUnitVectors(q, want); r.slerp(new THREE.Quaternion(), 1 - k); const parent = b.parent.getWorldQuaternion(new THREE.Quaternion()), local = parent.clone().invert().multiply(r).multiply(parent); b.quaternion.premultiply(local);
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
