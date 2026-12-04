import * as THREE from 'three/webgpu';
import { settings } from '../../stores/settings.js';

const V = new THREE.Vector3(), D = new THREE.Vector3();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** Third-person orbit camera: smoothed follow, collision, gentle puzzle framing, and cinematic takeover with blending. */
export class CameraRig {
  constructor(camera) { Object.assign(this, { camera, yaw: 0, pitch: 0.24, zoom: 1, dist: 5.4, focus: new THREE.Vector3(), ready: false, blend: 1, from: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, shake: 0, idle: 0, fov: 55 }); }
  get forward() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  snap(x, y, z, yaw) { this.focus.set(x, y + 1.5, z); if (yaw !== undefined) this.yaw = yaw; this.pitch = 0.2; this.ready = true; this.dist = 5; }
  look(dx, dy) { this.yaw -= dx; this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -0.75, 1.25); if (Math.abs(dx) + Math.abs(dy) > 1e-4) this.idle = 0; }
  kick(v) { if (!settings.get().reducedMotion) this.shake = Math.max(this.shake, v); }

  follow(dt, t, probe, { moving = 0, frame = null } = {}) {
    const s = settings.get(), c = this.camera; this.zoom = THREE.MathUtils.clamp(this.zoom, 0.55, 1.6); this.idle += dt;
    // Vertical follow is softer than horizontal, so jumps do not pump the whole view.
    this.focus.x = damp(this.focus.x, t.x, 22, dt); this.focus.z = damp(this.focus.z, t.z, 22, dt); this.focus.y = damp(this.focus.y, t.y + 1.5, Math.abs(t.y + 1.5 - this.focus.y) > 2.5 ? 14 : 8, dt);
    if (this.focus.distanceToSquared(V.set(t.x, t.y + 1.5, t.z)) > 400) this.snap(t.x, t.y, t.z);
    if (frame && this.idle > 1.6 && !s.reducedMotion) { const want = Math.atan2(this.focus.x - frame[0], this.focus.z - frame[2]); let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 1.7) this.yaw += d * (1 - Math.exp(-dt * 0.7)) * Math.min(1, this.idle - 1.6); }
    const cp = Math.cos(this.pitch), dir = D.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp), want = 5.4 * s.cameraDistance * this.zoom * (1 + moving * 0.07), side = 0.36;
    const ox = this.focus.x + Math.cos(this.yaw) * side, oz = this.focus.z - Math.sin(this.yaw) * side, hit = probe ? Math.max(0.7, probe([ox, this.focus.y, oz], [dir.x, dir.y, dir.z], want) - 0.12) : want;
    this.dist = hit < this.dist ? damp(this.dist, hit, 34, dt) : damp(this.dist, hit, 3.4, dt); V.set(ox, this.focus.y, oz).addScaledVector(dir, this.dist); this.shake = Math.max(0, this.shake - dt * 1.8);
    if (this.shake) { const k = this.shake * this.shake * 0.16, n = performance.now() * 0.03; V.x += Math.sin(n * 1.7) * k; V.y += Math.sin(n * 2.3) * k; } c.position.copy(V); c.lookAt(ox, this.focus.y + 0.05, oz); this.setFov(dt, 55 + (s.reducedMotion ? 0 : moving * 4)); this.applyBlend(dt);
  }
  /** Drive the camera from a cinematic shot: k is 0..1 through the shot. */
  cinematic(dt, shot, k, cut) { const e = k * k * (3 - 2 * k), m = settings.get().reducedMotion ? 0.5 : e, c = this.camera; c.position.set(...shot.from).lerp(V.set(...shot.to), m); D.set(...shot.look).lerp(V.set(...(shot.lookTo ?? shot.look)), m); c.lookAt(D); this.setFov(dt, shot.fov ?? 42, cut ? 1e3 : 3); if (!cut) this.applyBlend(dt); else this.blend = 1; }
  startBlend() { this.from.p.copy(this.camera.position); this.from.q.copy(this.camera.quaternion); this.blend = settings.get().reducedMotion ? 1 : 0; }
  applyBlend(dt) { if (this.blend >= 1) return; this.blend = Math.min(1, this.blend + dt / 1.1); const e = this.blend * this.blend * (3 - 2 * this.blend), c = this.camera; V.copy(c.position); const q = c.quaternion.clone(); c.position.copy(this.from.p).lerp(V, e); c.quaternion.copy(this.from.q).slerp(q, e); }
  setFov(dt, f, k = 4) { this.fov = damp(this.fov, f, k, dt); if (Math.abs(this.camera.fov - this.fov) > 0.02) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); } }
}
