import * as THREE from 'three/webgpu';

/** Describes a local light without costing anything. LightPool lends a real light to the few that matter most. */
export class LightSource extends THREE.Object3D { constructor(color, intensity = 0, distance = 8) { super(); this.isLightSource = true; this.color = new THREE.Color(color); this.intensity = intensity; this.distance = distance; } }
const P = new THREE.Vector3();
/** Fixed number of real point lights, so per-pixel cost and shader variants never change. */
export class LightPool {
  constructor(scene, size) { this.scene = scene; this.lights = Array.from({ length: size }, () => { const l = new THREE.PointLight(0xffffff, 0, 10, 1.7); l.userData.src = null; scene.add(l); return l; }); this.sources = []; }
  collect() { this.sources.length = 0; this.scene.traverse((o) => o.isLightSource && this.sources.push(o)); }
  update(dt, focus) {
    for (const s of this.sources) { s.getWorldPosition(P); const d = P.distanceTo(focus); s.score = s.intensity > 0.05 && s.parent && d < 42 ? s.intensity * s.distance / (6 + d * d) : 0; }
    const want = this.sources.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, this.lights.length), free = []; for (const l of this.lights) { if (want.includes(l.userData.src)) continue; l.intensity *= Math.exp(-dt * 9); if (l.intensity < 0.15) free.push(l); }
    for (const s of want) if (!this.lights.some((l) => l.userData.src === s)) { const l = free.pop(); if (l) { l.userData.src = s; l.intensity = 0; l.color.copy(s.color); l.distance = s.distance; } }
    for (const l of this.lights) { const s = l.userData.src; if (!want.includes(s)) continue; s.getWorldPosition(l.position); l.intensity += (s.intensity - l.intensity) * (1 - Math.exp(-dt * 8)); }
  }
}
