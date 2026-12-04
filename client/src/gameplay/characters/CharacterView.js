import * as THREE from 'three/webgpu';
import { cameraPosition, dot, max, normalWorld, normalize, oneMinus, positionWorld, pow, texture, uniform, vec3 } from 'three/tsl';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MODE } from '@tb/shared/constants/game.js';
import { LightSource } from '../../engine/rendering/LightPool.js';
import { BODY_SCALE, CharacterAnimator } from '../../engine/animation/CharacterAnimator.js';
import { FaceRig } from './FaceRig.js';

export const HUE = { luna: { light: '#a9c4ff', core: '#6f8df0', ui: '#a8c0f5' }, sol: { light: '#ffc56e', core: '#e8873a', ui: '#f2b15e' } };

const FLAT = { y: 0, nx: 0, up: 1, nz: 0 };

/** A rendered traveller: skinned model, face, animation, ability glow and footstep timing. Knows nothing about networking. */
export class CharacterView {
  constructor(char, gltf, anims) {
    this.char = char; this.root = new THREE.Group(); this.root.name = char; this.model = clone(gltf.scene); this.model.scale.setScalar(BODY_SCALE); this.root.add(this.model); this.glow = uniform(0); this.yaw = 0; this.turn = 0; this.face = new FaceRig(char); this.lookAt = null; this.focus = null; this.motion = {};
    const rim = uniform(new THREE.Color(HUE[char].light));
    this.model.traverse((o) => {
      if (!o.isMesh) return; o.frustumCulled = false; const s = o.material; if (/face/.test(s.name)) { o.material = this.face.material; o.renderOrder = 1; o.receiveShadow = true; return; }
      o.castShadow = o.receiveShadow = true; const m = new THREE.MeshStandardNodeMaterial({ name: s.name, color: s.color, map: s.map, roughness: s.roughness, metalness: 0 }), fres = pow(oneMinus(max(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0)), 3);
      m.emissiveNode = vec3(rim).mul(fres.mul(this.glow.mul(1.6).add(0.17))).add(s.map ? texture(s.map).rgb.mul(0.07) : 0); o.material = m;
    });
    this.height = 1.73; this.animator = new CharacterAnimator(this.model, anims);
    this.light = new LightSource(HUE[char].light, 0, 7); this.light.position.set(0, 1.3, 0.4); this.root.add(this.light);
  }
  /**
   * @param s {x,y,z,fx,fz,vx,vy,vz,mode,grounded,carrying,jumped,landed,surface} interpolated state
   * @param o {cave, depth, detail, look: point worth looking at, ground(x, y, z) => {y, nx, up, nz} | null}
   */
  update(dt, s, { cave = 0, depth = 0, detail = true, look = null, ground = null } = {}) {
    const moving = s.vx * s.vx + s.vz * s.vz > 0.25 || s.mode || !s.grounded, pal = this.pal; if (pal && ((pal.left -= dt) <= 0 || moving)) this.pal = null;
    const near = this.pal && Math.hypot(this.pal.x = pal.view.root.position.x - s.x, this.pal.z = pal.view.root.position.z - s.z), goal = near > 0.2 ? Math.atan2(pal.x, pal.z) : Math.atan2(s.fx, s.fz); let d = goal - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const step = d * (1 - Math.exp(-dt * 18)); this.yaw += step; this.turn += ((dt > 0 ? step / dt : 0) - this.turn) * Math.min(1, dt * 10);
    const speed = Math.hypot(s.vx, s.vz), m = this.motion, up = s.y - (this.lastY ?? s.y), sudden = s.grounded && this.wasGrounded && Math.abs(up) < 0.6 ? Math.abs(up) - speed * dt * 0.95 - 0.004 : 0;
    this.lastY = s.y; this.wasGrounded = s.grounded; this.rise = (this.rise ?? 0) * Math.exp(-dt * 15) - (sudden > 0 ? Math.sign(up) * sudden : 0); const y = s.y + THREE.MathUtils.clamp(this.rise, -0.4, 0.4); // glide over stair edges; the feet still land on each step
    // a high five is worth a small step towards each other; only the picture moves, never the simulation
    const step2 = near && pal.meet ? THREE.MathUtils.clamp((Math.hypot(pal.view.lastX - s.x, pal.view.lastZ - s.z) - 1.15) / 2, -0.25, 0.55) : 0, ease = 1 - Math.exp(-dt * 11), n = this.nudge ??= { x: 0, z: 0 }; n.x += ((step2 ? pal.x / near * step2 : 0) - n.x) * ease; n.z += ((step2 ? pal.z / near * step2 : 0) - n.z) * ease; this.lastX = s.x; this.lastZ = s.z;
    this.root.position.set(s.x + n.x, y, s.z + n.z); this.root.rotation.y = this.yaw;
    m.x = s.x + n.x; m.y = y; m.z = s.z + n.z; m.vx = s.vx; m.vy = s.vy; m.vz = s.vz; m.yaw = this.yaw; m.speed = speed; m.turn = this.turn; m.mode = s.mode; m.grounded = s.grounded; m.carrying = s.carrying; m.jumped = s.jumped; m.landed = s.landed; m.depth = depth;
    const touch = pal?.meet && this.pal ? (this.touch ??= new THREE.Vector3()).set(s.x + n.x + pal.x / 2, y / 2 + pal.view.root.position.y / 2 + 1.3, s.z + n.z + pal.z / 2) : null;
    if (this.focus && (this.focus.left -= dt) <= 0) this.focus = null;
    this.animator.update(dt, m, { ground: ground ?? ((x, y) => { FLAT.y = y; return FLAT; }), look: this.focus?.at ?? look, detail, touch }); this.express(dt, s, speed);
    this.glow.value += (0 - this.glow.value) * Math.min(1, dt * 2.2); this.light.intensity = this.glow.value * 9 + cave * 5;
    this.footstep = this.animator.step; if (s.mode === MODE.SWIM && speed > 0.5) { const p = this.animator.phase; if (p < (this.stroke ?? p)) this.footstep = true; this.stroke = p; }
  }
  express(dt, s, speed) {
    const st = this.animator.state, act = this.animator.action?.name; let mood = 'calm';
    if (st === 'fall') mood = s.vy < -11 ? 'scared' : 'wow'; else if (st === 'jumpLoop') mood = 'happy'; else if (st === 'climb' || (s.carrying && speed > 0.3)) mood = 'effort'; else if (act === 'dance' || act === 'cheer') mood = 'joy'; else if (act === 'wave' || act === 'offer' || st === 'sprint') mood = 'happy'; else if (act === 'sit') mood = 'sleepy';
    if (s.landed > 13) this.feel('effort', 0.5); this.face.update(dt, mood, this.animator.gaze.eye);
  }
  feel(mood, seconds) { this.face.feel(mood, seconds); }
  /** Look at a world position for a while. */
  glance(at, seconds = 1.5) { this.focus = { at: at.clone(), left: seconds }; }
  /** World position for a carried object. Follows the body exactly, so it can never drift through the chest. */
  carryPoint(out = new THREE.Vector3()) { const H = CharacterAnimator.HOLD; this.root.updateWorldMatrix(true, false); return out.set(0, H.up, H.forward).applyMatrix4(this.root.matrixWorld); }
  cast(at = null, ok = true) { this.glow.value = 1; this.animator.play('spell', { speed: 1.15 }); if (at) this.glance(at, 1.2); this.feel(ok ? 'focus' : 'sad', ok ? 0.7 : 1.1); }
  hand(out = new THREE.Vector3()) { return (this.animator.bones.handr ?? this.root).getWorldPosition(out); }
  highfive(partner) { this.animator.play('highfive'); this.feel('joy', 1.4); if (partner) this.pal = { view: partner, left: 0.95, meet: true, x: 0, z: 1 }; }
  offer(partner) { this.animator.play('offer', { seconds: 1.8 }); if (partner) this.pal = { view: partner, left: 2, meet: false, x: 0, z: 1 }; }
  emote(name, partner = null) { const a = this.animator; if (name === 'wave') { a.play('wave'); if (partner) this.pal = { view: partner, left: 2.4, meet: false, x: 0, z: 1 }; } else if (name === 'dance') a.play('dance'); else if (name === 'sit') a.play('sitDown'); else if (name === 'cheer') { a.play('cheer'); this.feel('joy', 1.8); } }
  dispose() { this.face.dispose(); this.root.removeFromParent(); this.root.traverse((o) => { if (o.isMesh) o.material.dispose(); o.skeleton?.dispose(); }); }
}
