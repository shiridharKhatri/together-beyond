import * as THREE from 'three/webgpu';

const head = new THREE.Vector3(), goal = new THREE.Vector3(), v = new THREE.Vector3(), centre = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Quaternion(), rest = new THREE.Vector3(), M = new THREE.Matrix4(), step = 1 / 90;

/**
 * Secondary motion for capes, hair and hats, after the idea used by VRM spring bones: each joint swings its tail towards
 * the animated pose, with inertia, gravity and simple body colliders. Integrated with a damped spring and short substeps,
 * so it behaves the same at 30 and 120 frames per second.
 */
export class SpringBones {
  constructor(bones, chains, colliders, scale) {
    this.scale = scale; this.joints = []; this.colliders = colliders.map((c) => ({ bone: bones[c.bone], offset: new THREE.Vector3(...c.offset), r: c.r * scale, at: new THREE.Vector3() })).filter((c) => c.bone);
    for (const { name, stiffness, damping, gravity, follow = 0.55, radius = 0.03, collide = true, limit = 1 } of chains) for (let i = 1; bones[`${name}_${i}`]; i++) {
      const bone = bones[`${name}_${i}`], tail = bones[`${name}_${i + 1}`] ?? bones[`${name}_end`]; if (!tail) continue;
      this.joints.push({ bone, axis: tail.position.clone().normalize(), length: tail.position.length() * scale, home: bone.quaternion.clone(), at: new THREE.Vector3(), v: new THREE.Vector3(), stiffness: stiffness / (1 + (i - 1) * 0.45), damping, gravity, follow, radius: radius * scale, collide, cos: Math.cos(limit), sin: Math.sin(limit) });
    }
    this.fresh = true; this.last = new THREE.Vector3();
  }
  reset() { this.fresh = true; }
  /** @param origin the character's world position. @param floor ground height. @param wind world-space push. @param yaw heading, so that a quick turn carries the cloth round instead of dragging it through the body. */
  update(dt, origin, floor, wind, yaw) {
    if (dt <= 0) return; if (this.fresh || origin.distanceToSquared(this.last) > 4) { this.settle(); this.last.copy(origin); this.yaw = yaw; this.fresh = false; return; }
    const n = Math.min(5, Math.ceil(dt / step)), h = Math.min(dt, 0.055) / n; v.subVectors(origin, this.last); this.last.copy(origin); const mx = v.x, my = v.y, mz = v.z; let spin = yaw - this.yaw; spin = Math.atan2(Math.sin(spin), Math.cos(spin)) * 0.8; this.yaw = yaw; const cos = Math.cos(spin), sin = Math.sin(spin);
    for (const c of this.colliders) c.at.copy(c.offset).applyMatrix4(c.bone.matrixWorld);
    for (const j of this.joints) {
      const f = j.follow; j.at.x += mx * f; j.at.y += my * f; j.at.z += mz * f; // share the body's travel, or a sprint would stretch everything out straight
      if (spin) { const x = j.at.x - origin.x, z = j.at.z - origin.z, a = j.v.x; j.at.x = origin.x + x * cos + z * sin; j.at.z = origin.z - x * sin + z * cos; j.v.x = a * cos + j.v.z * sin; j.v.z = -a * sin + j.v.z * cos; }
      j.bone.parent.updateWorldMatrix(false, false); j.bone.updateMatrix(); head.setFromMatrixPosition(M.multiplyMatrices(j.bone.parent.matrixWorld, j.bone.matrix)); j.bone.parent.getWorldQuaternion(p); rest.copy(j.axis).applyQuaternion(j.home).applyQuaternion(p); goal.copy(head).addScaledVector(rest, j.length);
      for (let i = 0; i < n; i++) {
        j.v.x += (j.stiffness * (goal.x - j.at.x) - j.damping * j.v.x + wind.x) * h; j.v.y += (j.stiffness * (goal.y - j.at.y) - j.damping * j.v.y - j.gravity + wind.y) * h; j.v.z += (j.stiffness * (goal.z - j.at.z) - j.damping * j.v.z + wind.z) * h;
        const x = j.at.x, y = j.at.y, z = j.at.z; j.at.addScaledVector(j.v, h); this.constrain(j, floor); j.v.set((j.at.x - x) / h, (j.at.y - y) / h, (j.at.z - z) / h); if (j.v.lengthSq() > 150) j.v.setLength(12);
      }
      v.subVectors(j.at, head).normalize(); q.setFromUnitVectors(rest, v); j.bone.quaternion.copy(j.home).premultiply(p).premultiply(q).premultiply(p.invert()); j.bone.updateWorldMatrix(false, false);
    }
  }
  constrain(j, floor) {
    if (j.collide) for (const c of this.colliders) { const r = c.r + j.radius; v.subVectors(j.at, c.at); const d = v.lengthSq(); if (d < r * r && d > 1e-8) j.at.copy(c.at).addScaledVector(v, r / Math.sqrt(d)); }
    if (j.at.y < floor + 0.04) j.at.y = floor + 0.04; v.subVectors(j.at, head); const l = v.length(); if (l < 1e-6) return; v.divideScalar(l);
    const c = v.dot(rest); if (c < j.cos) { v.addScaledVector(rest, -c); const s = v.length(); if (s > 1e-5) v.multiplyScalar(j.sin / s).addScaledVector(rest, j.cos); else v.copy(rest); } // cloth folds only so far
    j.at.copy(head).addScaledVector(v, j.length);
  }
  settle() { for (const j of this.joints) { j.bone.quaternion.copy(j.home); j.bone.updateWorldMatrix(true, false); j.at.copy(j.axis).multiplyScalar(j.length / this.scale).applyMatrix4(j.bone.matrixWorld); j.v.set(0, 0, 0); } }
}
