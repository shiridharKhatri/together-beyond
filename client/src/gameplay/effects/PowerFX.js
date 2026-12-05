import * as THREE from 'three/webgpu';

/**
 * How each of the four powers looks. They used to share one gesture, one colour and one burst, which made Sol's two
 * (and Luna's two) impossible to tell apart. Now each has its own gesture, colour, movement and light:
 *   Frostlight  sharp, fast, falling ice crystals          Stillness  slow lilac rings that hang in the air
 *   Greenheart  green leaves that spiral upwards           Kindle     quick orange embers and a bright flash
 * hand: from the caster's hands. trail: the path to the target. hit: on the target. miss: when nothing was there.
 */
export const POWERS = {
  Frostlight: { clip: 'spell', speed: 1.15, rim: '#bfe4ff', light: '#cfe9ff', mood: 'focus',
    hand: { color: '#e4f5ff', speed: 2.6, up: 0.2, gravity: 4, size: 0.08, life: 0.55 }, trail: { color: '#bfe4ff', speed: 0.9, up: 0, gravity: 3, size: 0.09, life: 0.45 }, hit: { color: '#9fd8ff', speed: 6, up: 0.5, gravity: 7, size: 0.16, life: 0.9 }, miss: { color: '#d6efff', speed: 1.6, up: 0.1, gravity: 5, size: 0.07, life: 0.5 }, travel: 0.18 },
  Stillness: { clip: 'hush', speed: 1, rim: '#d4c2ff', light: '#c9b6ff', mood: 'calm',
    hand: { color: '#c3a8ff', speed: 0.9, up: 0, gravity: 0, size: 0.3, life: 1.3, flat: 1 }, trail: { color: '#ae8fff', speed: 0.35, up: 0, gravity: -0.15, size: 0.26, life: 1.1, flat: 1 }, hit: { color: '#9f7dff', speed: 2.2, up: 0, gravity: 0, size: 0.5, life: 1.8, flat: 1, swirl: 1.2 }, miss: { color: '#bb9eff', speed: 0.7, up: 0, gravity: 0, size: 0.26, life: 1.1, flat: 1 }, travel: 0.45 },
  Greenheart: { clip: 'grow', speed: 1.1, rim: '#a8f08a', light: '#9be37a', mood: 'happy',
    hand: { color: '#8fe06a', speed: 1.2, up: 1.4, gravity: -0.8, size: 0.13, life: 1.1, swirl: 5 }, trail: { color: '#b4ef7c', speed: 0.5, up: 1, gravity: -0.6, size: 0.12, life: 0.9, swirl: 4 }, hit: { color: '#6fd44d', speed: 2.6, up: 1.8, gravity: -1.2, size: 0.22, life: 1.8, swirl: 7 }, miss: { color: '#9be37a', speed: 0.9, up: 1.6, gravity: -0.5, size: 0.1, life: 0.9, swirl: 5 }, travel: 0.35, low: true },
  Kindle: { clip: 'kindle', speed: 1.2, rim: '#ffc37a', light: '#ffb25a', mood: 'focus',
    hand: { color: '#ffcf6e', speed: 3.4, up: 0.8, gravity: -1.5, size: 0.11, life: 0.5 }, trail: { color: '#ff9a3c', speed: 1.4, up: 0.6, gravity: -1, size: 0.12, life: 0.45 }, hit: { color: '#ffb347', speed: 7, up: 0.9, gravity: -2, size: 0.18, life: 0.8 }, flash: { color: '#fff1c4', speed: 0.4, up: 0, gravity: 0, size: 1.1, life: 0.3 }, miss: { color: '#ffb35a', speed: 2.4, up: 0.7, gravity: -1.4, size: 0.09, life: 0.45 }, travel: 0.12 },
};
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();

/** Sends a power from the hands to its target, as a short-lived string of bursts along an arc. */
export class PowerFX {
  constructor(bursts) { this.bursts = bursts; this.flights = []; }
  cast(name, from, to, ok) {
    const s = POWERS[name]; if (!s) return; this.bursts.fire(from, s.hand); if (!ok || !to) { this.bursts.fire(from, s.miss); return; }
    this.flights.push({ s, from: from.clone(), to: to.clone(), t: 0, sent: 0 });
  }
  update(dt) {
    for (const f of this.flights) {
      f.t += dt; const k = Math.min(1, f.t / f.s.travel), steps = Math.floor(k * 5); C.addVectors(f.from, f.to).multiplyScalar(0.5); C.y += Math.min(1.6, f.from.distanceTo(f.to) * 0.25) * (f.s.low ? 0.4 : 1);
      while (f.sent < steps) { f.sent++; const u = f.sent / 5; A.lerpVectors(f.from, C, u); B.lerpVectors(C, f.to, u); this.bursts.fire(A.lerp(B, u), f.s.trail); }
      if (k >= 1 && !f.done) { f.done = true; this.bursts.fire(f.to, f.s.hit); if (f.s.flash) this.bursts.fire(f.to, f.s.flash); }
    }
    this.flights = this.flights.filter((f) => !f.done);
  }
}
