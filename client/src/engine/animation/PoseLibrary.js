import * as THREE from 'three/webgpu';

const FPS = 30;
const SOFTEN = { run: 1, sprint: 3 }; // passes of smoothing: these two snap their legs through within a single frame of the source, which reads as a glitch at 60 Hz
const cache = new WeakMap();

/**
 * Every clip resampled to evenly spaced poses, so the animator can blend any number of them by hand: phase matched
 * gaits, masked layers and inertial transitions, none of which AnimationMixer offers.
 * A pose is a Float32Array: one quaternion per bone, then the hips position.
 */
export class PoseLibrary {
  static for(gltf) { if (!cache.has(gltf)) cache.set(gltf, new PoseLibrary(gltf)); return cache.get(gltf); }

  constructor(gltf) {
    this.names = []; const nodes = [];
    gltf.scene.getObjectByName('hips').traverse((o) => { this.names.push(o.name); nodes.push(o); });
    this.index = Object.fromEntries(this.names.map((n, i) => [n, i])); this.size = nodes.length * 4 + 3; this.hips = nodes.length * 4; this.clips = {};
    const read = (out, at) => { nodes.forEach((n, i) => n.quaternion.toArray(out, at + i * 4)); nodes[0].position.toArray(out, at + this.hips); };
    this.rest = new Float32Array(this.size); read(this.rest, 0);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      const frames = Math.max(2, Math.round(clip.duration * FPS) + 1), data = new Float32Array(frames * this.size), action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; action.play();
      for (let f = 0; f < frames; f++) { mixer.setTime(clip.duration * Math.min(0.9999, f / (frames - 1))); read(data, f * this.size); }
      for (let pass = 0; pass < (SOFTEN[clip.name] ?? 0); pass++) soften(data, frames, this.size, this.hips);
      mixer.stopAllAction(); mixer.uncacheAction(clip); this.clips[clip.name] = { name: clip.name, duration: clip.duration, frames, data };
    }
  }
  create() { return this.rest.slice(); }

  /** Clip pose at `t` in 0..1 of its length. Looping clips repeat their first frame at the end, so no wrap is needed. */
  sample(name, t, out) {
    const c = this.clips[name], n = this.size, x = Math.min(1, Math.max(0, t)) * (c.frames - 1), f = Math.min(c.frames - 2, Math.floor(x)), k = x - f, a = f * n, b = a + n, d = c.data;
    for (let i = 0; i < this.hips; i += 4) nlerp(out, i, d, a + i, d, b + i, k);
    for (let i = this.hips; i < n; i++) out[i] = d[a + i] + (d[b + i] - d[a + i]) * k;
    return out;
  }
  /** out = mix(a, b, w), with `mask` giving each bone its share. */
  blend(out, a, b, w, mask = null) {
    for (let i = 0, j = 0; i < this.hips; i += 4, j++) nlerp(out, i, a, i, b, i, mask ? w * mask[j] : w);
    const k = mask ? w * mask[0] : w; for (let i = this.hips; i < this.size; i++) out[i] = a[i] + (b[i] - a[i]) * k;
    return out;
  }
  mask(weights, fallback = 0) { const m = new Float32Array(this.names.length).fill(fallback); for (const [n, w] of Object.entries(weights)) m[this.index[n]] = w; return m; }
}

/** One circular [1 2 1] / 4 pass over a looping clip. */
function soften(data, frames, size, hips) {
  const src = data.slice(), n = frames - 1, side = new Float32Array(4);
  for (let f = 0; f <= n; f++) {
    const o = f * size, a = ((f - 1 + n) % n) * size, b = ((f + 1) % n) * size, c = (f % n) * size;
    for (let i = 0; i < hips; i += 4) { nlerp(side, 0, src, a + i, src, b + i, 0.5); nlerp(data, o + i, src, c + i, side, 0, 0.5); }
    for (let i = hips; i < size; i++) data[o + i] = src[c + i] * 0.5 + (src[a + i] + src[b + i]) * 0.25;
  }
}

export function nlerp(out, o, a, i, b, j, k) {
  const s = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] < 0 ? -k : k, r = 1 - k;
  const x = a[i] * r + b[j] * s, y = a[i + 1] * r + b[j + 1] * s, z = a[i + 2] * r + b[j + 2] * s, w = a[i + 3] * r + b[j + 3] * s, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
}

/**
 * Inertial transitions: when the source of a pose changes abruptly, keep the difference to what was on screen and let it
 * decay. Only the new animation is ever evaluated, so reactions are instant and limbs never freeze halfway between clips.
 */
export class Inertializer {
  constructor(lib) { this.lib = lib; this.offset = new Float32Array(lib.size); this.spin = new Float32Array(lib.names.length * 3 + 3); this.last = lib.create(); this.prev = lib.create(); this.dt = 1 / 60; this.reset(); }
  reset() { this.offset.fill(0); for (let i = 3; i < this.lib.hips; i += 4) this.offset[i] = 1; this.spin.fill(0); this.left = 0; }
  /** Call with the first pose of the new source, before apply(). */
  start(pose, time = 0.22) {
    const { offset: o, last: a, prev: p, lib } = this, inv = 1 / Math.max(1e-3, this.dt);
    for (let i = 0, j = 0; i < lib.hips; i += 4, j += 3) { mulInv(o, i, a, i, pose, i); mulInv(T, 0, a, i, p, i); const s = T[3] < 0 ? -2 : 2; for (let c = 0; c < 3; c++) this.spin[j + c] = Math.max(-9, Math.min(9, T[c] * s * inv)); }
    const v = this.spin.length - 3; for (let c = 0; c < 3; c++) { o[lib.hips + c] = a[lib.hips + c] - pose[lib.hips + c]; this.spin[v + c] = (a[lib.hips + c] - p[lib.hips + c]) * inv; }
    this.time = this.left = time;
  }
  apply(pose, dt) {
    const { offset: o, lib } = this; this.dt = dt; const swap = this.prev; this.prev = this.last; this.last = swap;
    if (this.left > 0) {
      const before = this.left / this.time; this.left = Math.max(0, this.left - dt); const now = this.left / this.time, k = before > 0 ? (now * now * (3 - 2 * now)) / Math.max(1e-5, before * before * (3 - 2 * before)) : 0, carry = now * now * dt; // momentum fades out with the offset
      for (let i = 0, j = 0; i < lib.hips; i += 4, j += 3) {
        const x = this.spin[j] * carry * 0.5, y = this.spin[j + 1] * carry * 0.5, z = this.spin[j + 2] * carry * 0.5, a = o[i], b = o[i + 1], c = o[i + 2], d = o[i + 3];
        T[0] = a + x * d + y * c - z * b; T[1] = b + y * d + z * a - x * c; T[2] = c + z * d + x * b - y * a; T[3] = d - x * a - y * b - z * c; nlerp(o, i, I, 0, T, 0, k); mul(pose, i, o, i, pose, i);
      }
      const v = this.spin.length - 3; for (let c = 0; c < 3; c++) { o[lib.hips + c] = (o[lib.hips + c] + this.spin[v + c] * carry) * k; pose[lib.hips + c] += o[lib.hips + c]; }
    }
    this.last.set(pose);
  }
}
const T = new Float32Array(4), I = new Float32Array([0, 0, 0, 1]);
function mul(out, o, a, i, b, j) { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3]; out[o] = ax * bw + aw * bx + ay * bz - az * by; out[o + 1] = ay * bw + aw * by + az * bx - ax * bz; out[o + 2] = az * bw + aw * bz + ax * by - ay * bx; out[o + 3] = aw * bw - ax * bx - ay * by - az * bz; }
/** out = a * inverse(b) */
function mulInv(out, o, a, i, b, j) { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[j], by = -b[j + 1], bz = -b[j + 2], bw = b[j + 3]; out[o] = ax * bw + aw * bx + ay * bz - az * by; out[o + 1] = ay * bw + aw * by + az * bx - ax * bz; out[o + 2] = az * bw + aw * bz + ax * by - ay * bx; out[o + 3] = aw * bw - ax * bx - ay * by - az * bz; }
