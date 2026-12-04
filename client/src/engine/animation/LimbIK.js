import * as THREE from 'three/webgpu';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), axis = new THREE.Vector3(), bend = new THREE.Vector3(), joint = new THREE.Vector3(), from = new THREE.Vector3(), goal = new THREE.Vector3();
const q = new THREE.Quaternion(), p = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3();

/** Apply a world-space rotation to a bone, leaving its position alone. */
export function rotateWorld(bone, rotation) { bone.parent.getWorldQuaternion(p); bone.quaternion.premultiply(p).premultiply(rotation).premultiply(p.invert()); }
function swing(bone, current, wanted) { rotateWorld(bone, q.setFromUnitVectors(current.normalize(), wanted.normalize())); bone.updateWorldMatrix(false, true); }

/** Two-bone reach. `pole` says which way the joint bends; as a `hint` it only decides when the limb is straight, which otherwise keeps its present bend plane. World matrices must be current. */
export function reach(upper, lower, end, target, pole, hint = false) {
  a.setFromMatrixPosition(upper.matrixWorld); b.setFromMatrixPosition(lower.matrixWorld); c.setFromMatrixPosition(end.matrixWorld);
  const u = a.distanceTo(b), l = b.distanceTo(c); axis.subVectors(target, a); const d = THREE.MathUtils.clamp(axis.length(), Math.abs(u - l) + 0.002, (u + l) * 0.998); axis.normalize();
  if (hint) { from.subVectors(c, a).normalize(); bend.subVectors(b, a); bend.addScaledVector(from, -bend.dot(from)).addScaledVector(pole, u * 0.4); } else bend.copy(pole); bend.addScaledVector(axis, -bend.dot(axis)); if (bend.lengthSq() < 1e-8) return; bend.normalize();
  const along = (u * u - l * l + d * d) / (2 * d); joint.copy(a).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, u * u - along * along))); goal.copy(a).addScaledVector(axis, d);
  swing(upper, from.subVectors(b, a), joint.sub(a)); b.setFromMatrixPosition(lower.matrixWorld); c.setFromMatrixPosition(end.matrixWorld); swing(lower, from.subVectors(c, b), goal.sub(b));
}

/**
 * Plants feet: follows uneven ground, tilts soles to the slope, lowers the hips so the downhill leg can reach, and pins a
 * foot to the spot it landed on until the gait lifts it again.
 */
export class FootPlanter {
  constructor(bones, scale) {
    this.hips = bones.hips; this.scale = scale; this.drop = 0; this.on = 0; this.sole = 0.15 * scale; this.knee = new THREE.Vector3();
    this.feet = ['l', 'r'].map((s) => ({ hip: bones[`upperleg${s}`], knee: bones[`lowerleg${s}`], ankle: bones[`foot${s}`], lift: 0, locked: false, lock: new THREE.Vector3(), slip: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), at: new THREE.Vector3(), slide: 0 }));
    const f = this.feet[0]; this.reach = (f.knee.position.length() + f.ankle.position.length()) * scale * 1.0;
  }
  reset() { this.drop = 0; for (const f of this.feet) { f.locked = false; f.lift = 0; f.slip.set(0, 0, 0); f.normal.copy(UP); } }
  /**
   * @param o {y, yaw, grounded, ground(x, y, z) => hit | null, stride, pin 0..1, dx, dz} `dx, dz`: how far the floor itself moved since the last frame
   */
  update(dt, o) {
    this.on = THREE.MathUtils.damp(this.on, o.grounded ? 1 : 0, o.grounded ? 16 : 30, dt); if (this.on < 0.02) { this.reset(); return; }
    const S = this.scale, sin = Math.sin(o.yaw), cos = Math.cos(o.yaw); let low = 0;
    for (const f of this.feet) {
      f.at.setFromMatrixPosition(f.ankle.matrixWorld); f.up = f.at.y - o.y - this.sole; // height above the flat floor the clip was made for
      if (o.stride !== 1) { b.setFromMatrixPosition(f.hip.matrixWorld); const along = (f.at.x - b.x) * sin + (f.at.z - b.z) * cos, more = along * (o.stride - 1); f.at.x += sin * more; f.at.z += cos * more; }
      f.x = f.at.x; f.z = f.at.z;
      if (f.locked) {
        f.lock.x += o.dx; f.lock.z += o.dz; const far = Math.hypot(f.lock.x - f.x, f.lock.z - f.z);
        b.setFromMatrixPosition(f.hip.matrixWorld); const span = Math.hypot(f.lock.x - b.x, f.at.y - b.y, f.lock.z - b.z);
        if (f.up > 0.05 * S || far > 0.17 * S || span > this.reach || !o.pin) { f.locked = false; f.slip.set(f.lock.x - f.x, 0, f.lock.z - f.z); f.step = far; }
      } else if (o.pin && f.up < 0.035 * S && f.slip.lengthSq() < 0.0016) { f.locked = true; f.lock.set(f.x + f.slip.x, 0, f.z + f.slip.z); f.slip.set(0, 0, 0); }
      if (f.locked) { f.at.x = f.lock.x; f.at.z = f.lock.z; } else { const k = Math.exp(-dt * 13); f.slip.multiplyScalar(k); f.at.x += f.slip.x; f.at.z += f.slip.z; }
      const hop = f.locked ? 0 : Math.min(0.09, f.slip.length() * 0.6), hit = o.ground(f.at.x, o.y, f.at.z); // a foot that has to catch up takes a little step instead of skating
      const want = hit ? THREE.MathUtils.clamp(hit.y - o.y, -0.2, 0.3) : 0; f.lift = THREE.MathUtils.damp(f.lift, want, 20, dt); normal.set(hit?.nx ?? 0, hit?.up ?? 1, hit?.nz ?? 0); if (normal.y < 0.75) normal.copy(UP); f.normal.lerp(normal, 1 - Math.exp(-dt * 14)).normalize(); f.at.y += f.lift + hop; low = Math.min(low, f.lift);
    }
    this.drop = THREE.MathUtils.damp(this.drop, low * 0.9, 12, dt);
    if (Math.abs(this.drop * this.on) > 0.0005) { this.hips.position.y += this.drop * this.on / S; this.hips.updateWorldMatrix(false, true); }
    this.knee.set(sin, 0.15, cos);
    for (const f of this.feet) {
      a.setFromMatrixPosition(f.ankle.matrixWorld); f.at.lerpVectors(a, f.at, this.on); f.ankle.getWorldQuaternion(f.turn ??= new THREE.Quaternion());
      if (a.distanceToSquared(f.at) > 1e-7) reach(f.hip, f.knee, f.ankle, (f.goal ??= new THREE.Vector3()).copy(f.at), this.knee, true);
      const flat = this.on * THREE.MathUtils.clamp(1 - f.up / (0.16 * S), 0, 1); q.setFromUnitVectors(UP, f.normal); f.turn.premultiply(q.slerp(ONE, 1 - flat)); f.ankle.parent.getWorldQuaternion(p); f.ankle.quaternion.copy(p.invert()).multiply(f.turn); f.ankle.updateWorldMatrix(false, true);
    }
  }
}
const ONE = new THREE.Quaternion();
