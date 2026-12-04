import * as THREE from 'three/webgpu';
import { cameraPosition, dot, max, normalWorld, normalize, oneMinus, positionWorld, pow, texture, uniform, vec3 } from 'three/tsl';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { LightSource } from '../../engine/rendering/LightPool.js';
import { CharacterAnimator } from '../../engine/animation/CharacterAnimator.js';

export const HUE = { luna: { light: '#a9c4ff', core: '#6f8df0', ui: '#a8c0f5' }, sol: { light: '#ffc56e', core: '#e8873a', ui: '#f2b15e' } };

const V = new THREE.Vector3();

/** A rendered traveller: skinned model, animation, ability glow and footstep timing. Knows nothing about networking. */
export class CharacterView {
  constructor(char, gltf, anims) {
    this.char = char; this.root = new THREE.Group(); this.root.name = char; this.model = clone(gltf.scene); this.root.add(this.model); this.glow = uniform(0); this.yaw = 0; this.stride = 0; this.turn = 0;
    const rim = uniform(new THREE.Color(HUE[char].light));
    this.model.traverse((o) => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const s = o.material, m = new THREE.MeshStandardNodeMaterial({ name: s.name, color: s.color, map: s.map, normalMap: s.normalMap, roughness: s.roughness, metalness: s.metalness, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap, side: s.side }); m.normalScale.copy(s.normalScale);
      const fres = pow(oneMinus(max(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0)), 3); m.emissiveNode = vec3(rim).mul(fres.mul(this.glow.mul(1.6).add(0.17))); if (/Regular|Superhero/.test(s.name) && s.map) m.emissiveNode = m.emissiveNode.add(texture(s.map).rgb.mul(0.085)); o.material = m;
    });
    const box = new THREE.Box3().setFromObject(this.model); this.height = box.max.y - box.min.y; this.animator = new CharacterAnimator(this.model, anims);
    this.light = new LightSource(HUE[char].light, 0, 7); this.light.position.set(0, 1.3, 0.4); this.root.add(this.light); this.steps = [];
  }
  /** @param s {x,y,z,fx,fz,vx,vy,vz,mode,grounded,carrying,jumped,landed,surface} interpolated state */
  update(dt, s, { cave = 0, terrain = null } = {}) {
    const goal = Math.atan2(s.fx, s.fz); let d = goal - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const step = d * (1 - Math.exp(-dt * 18)); this.yaw += step; this.turn += ((dt > 0 ? step / dt : 0) * 0.2 - this.turn) * Math.min(1, dt * 10);
    this.root.position.set(s.x, s.y, s.z); this.root.rotation.y = this.yaw; const speed = Math.hypot(s.vx, s.vz); this.animator.update(dt, { mode: s.mode, grounded: s.grounded, carrying: s.carrying, vy: s.vy, speed, jumped: s.jumped, landed: s.landed, turn: this.turn });
    this.animator.placeFeet(dt, terrain, s);
    this.settle(dt, s); this.animator.holdOn(this.root, dt, s.carrying);
    this.glow.value += (0 - this.glow.value) * Math.min(1, dt * 2.2); this.light.intensity = this.glow.value * 9 + cave * 5; this.footstep = false;
    if (s.grounded && speed > 0.6) { this.stride += speed * dt; const len = speed < 3.2 ? 0.78 : speed < 6.6 ? 1.35 : 1.75; if (this.stride > len) { this.stride = 0; this.footstep = true; } } else if (s.mode === 2 && speed > 0.5) { this.stride += dt; if (this.stride > 0.9) { this.stride = 0; this.footstep = true; } } else this.stride = 0.4;
  }
  /** Swim and climb clips are authored around their own origin. Lift the body so the head sits at the waterline, or at climbing height. */
  settle(dt, s) {
    let goal = 0; const head = this.animator.bones.Head ?? this.animator.bones.head;
    if (s.mode && head) { this.root.updateWorldMatrix(true, true); const y = head.getWorldPosition(V).y - s.y - this.model.position.y; goal = THREE.MathUtils.clamp((s.mode === 2 ? 1.16 : 1.5) - y, -0.2, 1.3); }
    this.model.position.y = THREE.MathUtils.damp(this.model.position.y, goal, s.mode ? 7 : 14, dt);
  }
  /** World position for a carried object. Follows the body exactly, so it can never drift through the chest. */
  carryPoint(out = new THREE.Vector3()) { const H = CharacterAnimator.HOLD; this.root.updateWorldMatrix(true, false); return out.set(0, H.up, H.forward).applyMatrix4(this.root.matrixWorld); }
  cast() { this.glow.value = 1; this.animator.once('cast', { speed: 1.5, cut: 0.7 }); this.animator.gestureStart('channel', 0.75); }
  hand(out = new THREE.Vector3()) { return (this.animator.bones.hand_r ?? this.root).getWorldPosition(out); }
  emote(name) { if (name === 'wave') this.animator.gestureStart('wave', 2.1); else if (name === 'dance') this.animator.loop('dance'); else if (name === 'sit') this.animator.loop('sit'); else if (name === 'cheer') { this.animator.once('yes'); this.animator.gestureStart('highfive', 1.4); } }
  dispose() { this.animator.dispose(); this.root.removeFromParent(); this.root.traverse((o) => { if (o.isMesh) o.material.dispose(); o.skeleton?.dispose(); }); }
}
