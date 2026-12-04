// Runs the shipped characters and clips through the real animator, without a renderer.
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BODY_SCALE, CharacterAnimator, gaitBlend } from '../../client/src/engine/animation/CharacterAnimator.js';
import { PoseLibrary } from '../../client/src/engine/animation/PoseLibrary.js';

const assets = path.resolve(import.meta.dirname, '../../client/public/assets'), DT = 1 / 60;
const load = async (f) => { const b = fs.readFileSync(path.join(assets, f)), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({ load: (url, done) => done(new THREE.Texture()) }); return loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
let luna, sol, clips;
beforeAll(async () => { vi.stubGlobal('self', globalThis); clips = await load('animations/animations.glb'); [luna, sol] = await Promise.all([load('characters/luna/luna.glb'), load('characters/sol/sol.glb')]); }, 30000);

function actor(gltf) {
  const root = new THREE.Group(), model = clone(gltf.scene); model.scale.setScalar(BODY_SCALE); root.add(model); const a = new CharacterAnimator(model, clips), s = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, speed: 0, turn: 0, mode: 0, grounded: true, carrying: false, landed: 0, depth: 0 };
  return { a, s, root, step(o = {}, ground = (x, y, z) => ({ y: 0, nx: 0, up: 1, nz: 0 })) { const { vz = s.want ?? 0, ...rest } = o; s.want = vz; Object.assign(s, rest); s.vz += Math.max(-0.85, Math.min(0.85, vz - s.vz)); /* the game's own acceleration */ s.speed = Math.hypot(s.vx, s.vz); s.x += s.vx * DT; s.y += s.vy * DT; s.z += s.vz * DT; root.position.set(s.x, s.y, s.z); root.rotation.y = s.yaw; a.update(DT, s, { ground }); s.landed = 0; root.updateMatrixWorld(true); }, at: (n) => new THREE.Vector3().setFromMatrixPosition(a.bones[n].matrixWorld) };
}

describe('characters', () => {
  it('both models use the shared skeleton, with the same rest pose as the clips', () => {
    for (const g of [luna, sol]) { const bones = {}; g.scene.traverse((o) => { bones[o.name] = o; }); const lib = PoseLibrary.for(clips); for (const [i, n] of lib.names.entries()) { expect(bones[n], n).toBeTruthy(); expect(Math.abs(bones[n].quaternion.dot(new THREE.Quaternion().fromArray(lib.rest, i * 4))), n).toBeGreaterThan(0.9999); } expect(bones.cape_1).toBeTruthy(); }
  });
  it('planted feet do not slide at any speed', () => {
    for (const speed of [1, 2.4, 3.6, 5.4, 7.8]) {
      const p = actor(luna); for (let i = 0; i < 90; i++) p.step({ vz: speed }); let slide = 0, contact = 0, prev = null;
      for (let i = 0; i < 240; i++) { p.step(); const now = ['l', 'r'].map((s) => [p.at(`foot${s}`), p.a.feet.feet[s === 'l' ? 0 : 1].locked]); if (prev) now.forEach(([at, locked], k) => { if (locked && prev[k][1]) { slide += Math.hypot(at.x - prev[k][0].x, at.z - prev[k][0].z); contact++; } }); prev = now; }
      expect(contact, `contacts at ${speed}`).toBeGreaterThan(12); expect(slide / (contact * DT * speed), `slide at ${speed} m/s`).toBeLessThan(0.12);
    }
  });
  it('soles follow a slope instead of sinking into it', () => {
    const p = actor(sol), k = 0.35, n = new THREE.Vector3(0, 1, -k).normalize(), ground = (x, y, z) => ({ y: z * k, nx: n.x, up: n.y, nz: n.z }); for (let i = 0; i < 120; i++) { p.s.y = p.s.z * k; p.step({ vz: 0, yaw: Math.PI / 2 }, ground); }
    for (const s of ['l', 'r']) { const f = p.at(`foot${s}`); expect(Math.abs(f.y - f.z * k - p.a.feet.sole), s).toBeLessThan(0.05); }
  });
  it('never snaps: no bone jumps between frames through starts, jumps, landings, water and gestures', () => {
    const p = actor(sol); for (let i = 0; i < 60; i++) p.step(); const script = [[30, { vz: 5.4 }], [20, { vy: 4, grounded: false }], [20, { vy: -4, grounded: false }], [30, { vy: 0, grounded: true, landed: 9 }], [40, { vz: 3, mode: 2, grounded: false }], [40, { vz: 0, mode: 0, grounded: true }], [40, { vy: 2, mode: 1, grounded: false }], [40, { vy: -2 }], [40, { vy: 0, mode: 0, grounded: true, carrying: true }], [30, { carrying: false, vz: 7.8 }], [30, { vz: 0 }]];
    const names = p.a.lib.names, read = () => names.map((n) => p.a.bones[n].getWorldQuaternion(new THREE.Quaternion())); let last = read(), worst = 0, who = '';
    for (const [i, [frames, o]] of script.entries()) { if (i === 3) p.a.play('wave'); for (let f = 0; f < frames; f++) { p.step(f ? {} : o); const now = read(); now.forEach((q, b) => { const d = q.angleTo(last[b]); const e = /leg|foot|toes/.test(names[b]) ? d * 0.75 : d; /* legs swing fast at a sprint */ if (e > worst) { worst = e; who = `${names[b]} in part ${i} frame ${f}`; } }); last = now; } } expect(worst, who).toBeLessThan(0.75);
  });
  it('the cape hangs outside the body, settles, and reacts the same at 30 and 120 frames per second', () => {
    const run = (dt) => { const p = actor(luna); p.a.phase = p.a.time = 0; let x = 0; for (let t = 0; t < 2.5; t += dt) { const v = t < 1 ? 5.4 : 0; x += v * dt; Object.assign(p.s, { z: x, vz: v, speed: v }); p.root.position.z = x; p.a.update(dt, p.s, { ground: () => ({ y: 0, nx: 0, up: 1, nz: 0 }) }); } p.root.updateMatrixWorld(true); const t = p.at('cape_4'); return t.sub(p.root.position); };
    const a = run(1 / 30), b = run(1 / 120); expect(a.distanceTo(b)).toBeLessThan(0.1); expect(b.z).toBeLessThan(-0.24); expect(b.y).toBeGreaterThan(0);
  });
  it('gaits blend continuously and cadence stays human', () => { let last = 0; for (let v = 0; v < 8.5; v += 0.1) { const g = gaitBlend(v); expect(g.cadence).toBeLessThan(2.75); expect(Math.abs(g.length - last)).toBeLessThan(0.75); last = g.length; } });
  it('both hands reach a carried stone', () => { const p = actor(sol); for (let i = 0; i < 60; i++) p.step({ carrying: true }); const H = CharacterAnimator.HOLD, c = new THREE.Vector3(0, H.up, H.forward); for (const s of ['l', 'r']) expect(Math.abs(p.at(`wrist${s}`).distanceTo(c) - 0.3)).toBeLessThan(0.1); });
});
