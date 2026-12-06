// How Chapter 2's games look: race gates, snow hares, the wind spirit and the snowdrifts that close each pass.
// Mixed into EntityViews, so `this` is the EntityViews instance and these follow its make_<type> contract.
import * as THREE from 'three/webgpu';
import { rng } from '@tb/shared/sim/noise.js';
import { emitter } from '../../engine/weather/Particles.js';
import { LightSource } from '../../engine/rendering/LightPool.js';
import { beacon, blockGeometry, glow } from './pieces.js';

const ease = (k) => k * k * (3 - 2 * k), slot = (c) => (c === 'luna' ? 0 : 1);
/** Race progress arrives as an array on the server and as "a,b,c,d" in the synchronised state. */
export const raceOrder = (st) => (typeof st.order === 'string' ? (st.order ? st.order.split(',').map(Number) : [0, 0, 0, 0]) : st.order ?? [0, 0, 0, 0]);
let snowMat = null;
const snow = () => (snowMat ??= Object.assign(new THREE.MeshStandardNodeMaterial({ name: 'snowbank', color: '#e4ebf3', roughness: 0.75 }), { userData: { shared: true } }));

export const GAME_VIEWS = {
  /** The start ring on the ground, and an arch of light at every gate. The gate you need next burns brightest. */
  make_race(e) {
    const root = new THREE.Group(), ring = beacon('#ff9d4d', e.radius); ring.position.set(e.pos[0], e.pos[1] + 0.25, e.pos[2]); root.add(ring);
    const seen = new Map(); e.gates.forEach((g, i) => { const k = `${g[0].toFixed(1)}|${g[2].toFixed(1)}`; if (!seen.has(k)) seen.set(k, { g, first: i }); });
    const unique = [...seen.values()], gates = unique.map(({ g }, i) => {
      const r = Math.min(2.2, (g[3] ?? 2.6) * 0.85), m = glow('#ffb347', { base: '#b8581c', idle: 0.35, power: 2.6, rough: 0.5 }), a = this.mesh(new THREE.TorusGeometry(r, 0.11, 8, 40, Math.PI), m, false), grp = new THREE.Group();
      const next = unique[(i + 1) % unique.length].g, yaw = Math.atan2(next[0] - g[0], next[2] - g[2]); grp.position.set(g[0], g[1], g[2]); grp.rotation.y = yaw; a.rotation.y = Math.PI / 2;
      for (const s of [-1, 1]) { const p = this.mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.5, 6), this.mats.wood); p.position.set(0, 0.25, s * r); grp.add(p); }
      grp.add(a); root.add(grp); return { m, grp };
    });
    return { group: root, rate: 1, update: (k, st, { mine, time }) => {
      const o = raceOrder(st), running = st.n === 2, mineNext = (o[slot(mine)] ?? 0) % unique.length, done = !!o[2 + slot(mine)];
      ring.userData.u.value = st.n === 1 ? 0.9 + Math.sin(time * 8) * 0.3 : st.n === 0 && !st.on ? 0.55 : 0.1;
      gates.forEach(({ m, grp }, i) => { const next = running && !done && i === mineNext; m.userData.u.value = st.on ? 0.15 : next ? 1.3 + Math.sin(time * 6) * 0.25 : running ? 0.12 : 0.35; grp.scale.setScalar(next ? 1 + Math.sin(time * 5) * 0.04 : 1); });
    } };
  },
  /** A small glowing snow hare that hops when it runs and sparkles away when caught. */
  make_critter(e) {
    if (e.style === 'moth') return this.moth(e);
    const g = new THREE.Group(), body = glow('#ffd98a', { base: '#f3e6cf', idle: 0.35, power: 1.6, rough: 0.7 }), eye = new THREE.MeshBasicNodeMaterial({ color: '#1c2430' });
    const b = this.mesh(new THREE.SphereGeometry(0.22, 12, 10).scale(0.9, 0.8, 1.25), body), h = this.mesh(new THREE.SphereGeometry(0.15, 12, 10), body), t = this.mesh(new THREE.SphereGeometry(0.07, 8, 6), body);
    h.position.set(0, 0.2, 0.22); t.position.set(0, 0.08, -0.27); b.position.y = 0.17; g.add(b, h, t);
    for (const s of [-1, 1]) { const ear = this.mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 8), body); ear.position.set(s * 0.06, 0.38, 0.17); ear.rotation.set(-0.35, 0, s * 0.18); const ey = this.mesh(new THREE.SphereGeometry(0.022, 6, 5), eye, false); ey.position.set(s * 0.07, 0.24, 0.34); g.add(ear, ey); }
    const sp = emitter({ count: 12, size: 0.06, life: 1.1, area: [0.2, 0.15, 0.2], velocity: [0, 0.4, 0], spread: 0.2, color: '#ffd27a', opacity: 0.95, additive: true, noise: false, seed: e.index }); g.add(sp); g.scale.setScalar(1.35); const size = 1.35;
    const at = new THREE.Vector3(), last = new THREE.Vector3(); let first = true, hop = 0, yaw = 0;
    return { group: g, rate: 2.5, update: (k, st, { dt, time }) => {
      at.set(st.x, st.y, st.z); if (first) { g.position.copy(at); last.copy(at); first = false; }
      g.position.lerp(at, 1 - Math.exp(-dt * 12)); const v = g.position.distanceTo(last) / Math.max(dt, 1e-3); if (v > 0.3) { yaw = Math.atan2(g.position.x - last.x, g.position.z - last.z); hop += dt * (6 + v * 1.6); } last.copy(g.position);
      g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 12);
      const air = v > 0.3 ? Math.abs(Math.sin(hop * Math.PI)) * 0.22 : Math.sin(time * 2 + e.index) * 0.01; b.position.y = 0.17 + air; h.position.y = 0.2 + air; t.position.y = 0.08 + air;
      body.userData.u.value = 0.25 + k * 1.2; g.scale.setScalar(size * Math.max(0.01, 1 - ease(k))); g.visible = k < 0.99;
    } };
  },
  /** An optional hunt waits in a glowing ring on the ground. */
  make_herd(e) { if (!e.ring) return null; const g = new THREE.Group(), b = beacon('#ffcf7a', e.ring); g.position.set(e.pos[0], e.pos[1] + 0.25, e.pos[2]); g.add(b); return { group: g, rate: 1, update: (k, st, { time }) => { b.userData.u.value = st.n === 1 || st.on ? 0 : 0.5 + Math.sin(time * 3) * 0.15; } }; },
  /** A glow moth: a warm light on fluttering wings, hovering at head height. */
  moth(e) {
    const g = new THREE.Group(), m = glow('#ffcf7a', { base: '#fff0cf', idle: 1, power: 2.4, rough: 0.4 }), body = this.mesh(new THREE.SphereGeometry(0.12, 10, 8), m, false), wings = [-1, 1].map((s) => { const w = this.mesh(new THREE.CircleGeometry(0.22, 12).scale(1, 0.7, 1), m, false); w.position.x = s * 0.18; g.add(w); return { w, s }; }), at = new THREE.Vector3(); let first = true;
    const sp = emitter({ count: 10, size: 0.08, life: 1, area: [0.1, 0.1, 0.1], velocity: [0, -0.2, 0], spread: 0.15, color: '#ffd27a', opacity: 0.9, additive: true, noise: false, seed: e.index }); g.add(body, sp);
    return { group: g, rate: 2.5, update: (k, st, { dt, time }) => { at.set(st.x, st.y + 1.3 + Math.sin(time * 2.3 + e.index) * 0.25, st.z); if (first) { g.position.copy(at); first = false; } g.position.lerp(at, 1 - Math.exp(-dt * 8)); for (const { w, s } of wings) w.rotation.y = s * (0.4 + Math.sin(time * 22 + e.index) * 0.6); m.userData.u.value = 0.6 + k; g.scale.setScalar(Math.max(0.01, 1 - ease(k))); g.visible = k < 0.99; } };
  },
  /** The wind spirit: a bright swirling wisp with orbiting motes and a trail of snow. */
  make_spirit(e) {
    const g = new THREE.Group(), core = glow('#5fe6ff', { base: '#bff3ff', idle: 1.1, power: 3, rough: 0.2 }), c = this.mesh(new THREE.IcosahedronGeometry(0.5, 3), core, false), light = new LightSource('#8fe9ff', 0, 12);
    const motes = Array.from({ length: 4 }, (_, i) => { const m = this.mesh(new THREE.SphereGeometry(0.08, 8, 6), core, false); g.add(m); return { m, r: 0.55 + i * 0.12, s: 2.2 + i * 0.7, p: i * 1.6 }; });
    const trail = emitter({ count: 70, size: 0.22, life: 1.4, area: [0.25, 0.25, 0.25], velocity: [0, 0.2, 0], spread: 0.5, color: '#8fe9ff', opacity: 0.9, additive: true, noise: true, seed: e.index + 9 });
    g.add(c, trail, light); const at = new THREE.Vector3(); let first = true;
    return { group: g, rate: 1.2, update: (k, st, { dt, time }) => {
      at.set(st.x, st.y, st.z); if (first) { g.position.copy(at); first = false; } g.position.lerp(at, 1 - Math.exp(-dt * 9));
      const fly = st.rate > 0 ? 1 : 0; c.position.y = Math.sin(time * 2.4) * 0.15; c.rotation.set(time * 0.9, time * 1.3, 0); c.scale.setScalar(1 + Math.sin(time * 7) * 0.06 + fly * 0.15);
      motes.forEach((o) => { const a = time * o.s + o.p; o.m.position.set(Math.cos(a) * o.r, Math.sin(a * 1.7) * 0.3 + c.position.y, Math.sin(a) * o.r); });
      core.userData.u.value = 0.7 + fly * 0.6 + (k ? 0.8 : 0); light.intensity = 6 + fly * 6; g.visible = k < 0.999; if (k) g.scale.setScalar(Math.max(0.01, 1 - ease(k) * 0.9));
    } };
  },
  /** A rolling snowball: turns as it travels, so it reads as rolling rather than sliding. */
  snowball(e, g) { const H = e.half, b = this.mesh(new THREE.IcosahedronGeometry(H[0] * 1.05, 3), snow()), last = new THREE.Vector3(); let first = true; g.add(b); return (st, dt) => { if (first) { last.copy(g.position); first = false; } const d = g.position.x - last.x + (g.position.z - last.z); b.rotation.z -= (g.position.x - last.x) / H[0]; b.rotation.x += (g.position.z - last.z) / H[0]; last.copy(g.position); return d; }; },
  /** A heavy log on chains, swinging across a bridge. */
  log(e, g) { const H = e.half, along = H[2] >= H[0], len = Math.max(H[0], H[2]) * 2, l = this.mesh(new THREE.CylinderGeometry(H[1], H[1] * 1.08, len, 10).rotateX(along ? Math.PI / 2 : 0).rotateZ(along ? 0 : Math.PI / 2), this.mats.wood); g.add(l); for (const s of [-1, 1]) { const c = this.mesh(new THREE.CylinderGeometry(0.04, 0.04, 6, 4), this.mats.bronze, false); c.position.set(along ? 0 : s * len * 0.35, 3 + H[1], along ? s * len * 0.35 : 0); g.add(c); } return () => 0; },
  /** A drift of snow that fills a pass, and slumps away when the game before it is won. */
  snowbank(e) {
    const g = this.at(e), H = e.half, r = rng(e.index), parts = []; g.position.y = this.level.terrain.height(e.pos[0], e.pos[2]) - 0.3;
    for (let i = 0; i < 9; i++) { const w = 1.6 + r() * 1.4, h = H[1] * (0.7 + r() * 0.5), m = this.mesh(blockGeometry([w, h, H[2] * (0.9 + r() * 0.5)], { seed: e.index * 9 + i, rough: 0.35 }), snow()); m.position.set(-H[0] + (i + 0.5) / 9 * H[0] * 2, h * 0.9, (r() - 0.5) * 0.6); g.add(m); parts.push(m); }
    return { group: g, rate: 0.6, update: (k) => { g.visible = k > 0.01; for (const m of parts) m.scale.y = Math.max(0.02, ease(k)); } };
  },
};
