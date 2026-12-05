// Motions the CC0 packs do not include, written as poses over time and baked to ordinary clips: swimming, climbing,
// wading, dancing and the high five. Units are the source rig's: the character stands 2.16 tall and faces +Z, +X is left.
import * as THREE from 'three';
import { pairClips } from './pair-clips.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TAU = Math.PI * 2, FPS = 30, sin = (x) => Math.sin(x * TAU), cos = (x) => Math.cos(x * TAU), mix = (a, b, t) => a + (b - a) * t, ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
/** Smooth loop through [time, [x, y, z]] keys. */
const loop = (keys) => { const c = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(...k[1])), true), t = [...keys.map((k) => k[0]), 1 + keys[0][0]]; return (x) => { x = ((x - t[0]) % 1 + 1) % 1 + t[0]; let i = 0; while (i < keys.length - 1 && x >= t[i + 1]) i++; return c.getPoint((i + (x - t[i]) / (t[i + 1] - t[i])) / keys.length).toArray(); }; };
/** Eased run through [time, value] keys, held at the ends. */
const run = (keys) => (x) => { let i = 0; while (i < keys.length - 2 && x > keys[i + 1][0]) i++; const [a, b] = [keys[i], keys[i + 1]], k = ease((x - a[0]) / (b[0] - a[0])); return Array.isArray(a[1]) ? a[1].map((v, c) => mix(v, b[1][c], k)) : mix(a[1], b[1], k); };
const mirror = ([x, y, z]) => [-x, y, z];

class Puppet {
  constructor(gltf) {
    this.scene = gltf.scene; this.clips = Object.fromEntries(gltf.animations.map((a) => [a.name, a])); this.b = {}; this.scene.getObjectByName('hips').traverse((o) => { this.b[o.name] = o; });
    this.scene.updateMatrixWorld(true); this.home = Object.entries(this.b).map(([, o]) => [o, o.position.clone(), o.quaternion.clone()]); this.flat = { l: this.b.footl.getWorldQuaternion(new THREE.Quaternion()), r: this.b.footr.getWorldQuaternion(new THREE.Quaternion()) }; this.homeWorld = Object.fromEntries(Object.entries(this.b).map(([n, o]) => [n, o.getWorldQuaternion(new THREE.Quaternion())])); this.mixer = new THREE.AnimationMixer(this.scene);
  }
  rest() { for (const [o, p, q] of this.home) { o.position.copy(p); o.quaternion.copy(q); } this.scene.updateMatrixWorld(true); }
  from(name, t) { this.mixer.stopAllAction(); const a = this.mixer.clipAction(this.clips[name]); a.play(); this.mixer.setTime((((t % 1) + 1) % 1) * this.clips[name].duration); this.scene.updateMatrixWorld(true); }
  world(bone, q) { const p = bone.parent.getWorldQuaternion(new THREE.Quaternion()); bone.quaternion.premultiply(p).premultiply(q).premultiply(p.invert()); bone.updateWorldMatrix(false, true); }
  /** Turn a bone about the character's own axes, in degrees: pitch forward, yaw left, roll right. */
  turn(name, x = 0, y = 0, z = 0) { const d = Math.PI / 180; this.world(this.b[name], new THREE.Quaternion().setFromEuler(new THREE.Euler(x * d, y * d, z * d, 'YXZ'))); }
  move(x, y, z) { const h = this.b.hips; h.position.x += x; h.position.y += y; h.position.z += z; h.updateWorldMatrix(false, true); }
  at(name) { return new THREE.Vector3().setFromMatrixPosition(this.b[name].matrixWorld); }
  swing(name, child, to) { this.world(this.b[name], new THREE.Quaternion().setFromUnitVectors(this.at(child).sub(this.at(name)).normalize(), to.clone().sub(this.at(name)).normalize())); }
  reach(A, B, C, target, pole) {
    const a = this.at(A), u = a.distanceTo(this.at(B)), l = this.at(B).distanceTo(this.at(C)), t = new THREE.Vector3(...target), ax = t.clone().sub(a), d = Math.min((u + l) * 0.995, Math.max(Math.abs(u - l) + 0.01, ax.length())); ax.normalize(); const bend = new THREE.Vector3(...pole); bend.addScaledVector(ax, -bend.dot(ax)).normalize(); const k = (u * u - l * l + d * d) / (2 * d);
    this.swing(A, B, a.clone().addScaledVector(ax, k).addScaledVector(bend, Math.sqrt(Math.max(0, u * u - k * k)))); this.swing(B, C, a.clone().addScaledVector(ax, d));
  }
  /** Give a bone an orientation relative to standing straight, in the character's frame. */
  face(name, q) { const b = this.b[name]; b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q).multiply(this.homeWorld[name])); b.updateWorldMatrix(false, true); }
  arm(s, target, pole) { const x = s === 'l' ? 1 : -1; this.reach(`upperarm${s}`, `lowerarm${s}`, `wrist${s}`, target, pole ?? [x * 0.8, -0.8, -0.5]); }
  /** Ankle target, with the sole pitched toe-down by `pitch` degrees. */
  leg(s, target, pitch = 0, pole = [0, 0.1, 1]) { this.reach(`upperleg${s}`, `lowerleg${s}`, `foot${s}`, target, pole); const f = this.b[`foot${s}`]; f.quaternion.copy(f.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch * Math.PI / 180)).multiply(this.flat[s])); f.updateWorldMatrix(false, true); }
}

const stroke = loop([[0, [0.16, 1.22, 0.86]], [0.22, [0.5, 1.12, 0.74]], [0.42, [0.62, 0.98, 0.3]], [0.6, [0.2, 0.98, 0.3]], [0.78, [0.13, 1.14, 0.62]]]);
const CLIPS = {
  // breaststroke arms over a flutter kick, chin at the surface (y 1.4)
  swim: [1.15, (p, t) => { const surge = sin(t + 0.12); p.rest(); p.move(0, 0.56 + surge * 0.03, -0.34 + surge * 0.03); p.turn('hips', 66 + surge * 4, 0, sin(t) * 3); p.turn('spine', -5); p.turn('chest', -14 - surge * 4); p.turn('head', -46 + surge * 3); const a = stroke(t); p.arm('l', a, [0.9, 0.3, -0.2]); p.arm('r', mirror(a), [-0.9, 0.3, -0.2]); for (const [s, x, o] of [['l', 1, 0], ['r', -1, 0.5]]) { const k = sin(t * 3 + o), h = p.at(`upperleg${s}`); p.reach(`upperleg${s}`, `lowerleg${s}`, `foot${s}`, [h.x + x * 0.02, h.y - 0.05 + k * 0.13, h.z - 0.34], [0, -1, 0.2]); p.turn(`foot${s}`, 8 - k * 18); } }],
  swimIdle: [1.9, (p, t) => { p.rest(); p.move(0, 0.1 + sin(t * 2) * 0.03, 0); p.turn('hips', 9, sin(t) * 6); p.turn('chest', -4, -sin(t) * 6); p.turn('head', -8); for (const [s, x, o] of [['l', 1, 0], ['r', -1, 0.5]]) { p.arm(s, [x * (0.6 + cos(t * 2) * 0.1), 1.12 + sin(t * 2 + 0.2) * 0.07, 0.22 + sin(t * 2) * 0.16], [x * 0.5, -0.4, -1]); const h = p.at(`upperleg${s}`); p.leg(s, [h.x + x * 0.04, h.y - 0.29 + Math.max(0, sin(t * 2 + o)) * 0.12, h.z + cos(t * 2 + o) * 0.15], 28); } }],
  // hand over hand against a wall at z 0.4; one cycle climbs 0.84
  climb: [1, (p, t) => { p.rest(); p.move(sin(t + 0.05) * 0.035, 0.02 + cos(t * 2) * 0.015, -0.07); p.turn('hips', 2, sin(t + 0.05) * 9, sin(t) * 5); p.turn('chest', -5, -sin(t + 0.05) * 14, -sin(t) * 3); p.turn('head', -13, sin(t + 0.05) * 8); for (const [s, x, o] of [['l', 1, 0], ['r', -1, 0.5]]) { const u = (t + o) % 1, grip = u < 0.5, k = grip ? u / 0.5 : ease((u - 0.5) / 0.5), away = grip ? 0 : Math.sin(k * Math.PI); p.arm(s, [x * (0.27 + away * 0.07), grip ? mix(1.52, 1.1, k) : mix(1.1, 1.52, k), 0.31 - away * 0.14], [x, -0.7, -0.4]); const v = (t + o + 0.5) % 1, g = v < 0.5, j = g ? v / 0.5 : ease((v - 0.5) / 0.5), off = g ? 0 : Math.sin(j * Math.PI); p.leg(s, [x * (0.2 + off * 0.05), g ? mix(0.44, 0.2, j) : mix(0.2, 0.44, j), 0.13 - off * 0.1], -14, [x * 0.8, 0.4, 0.6]); } }],
  // a walk that lifts its knees and keeps its sleeves out of the water
  wade: [1.07, (p, t) => { p.from('walk', t); p.turn('spine', 5, -sin(t) * 7); p.turn('head', -3, sin(t) * 5); for (const [s, x] of [['l', 1], ['r', -1]]) { const f = p.at(`foot${s}`), up = Math.max(0, f.y - 0.17); p.leg(s, [f.x + x * 0.02, Math.min(0.31, f.y + up * 0.35), f.z * 1.15 + Math.min(0.12, up)], up * 45, [0, 0.6, 1]); p.arm(s, [x * (0.6 + up * 0.2), 1.2 + x * sin(t) * 0.07, 0.12 - x * sin(t) * 0.18], [x * 0.2, -0.5, -1]); } }],
  // four beats: two hops to the left with the arm up, two to the right, hips swinging against the shoulders
  dance: [1.9, (p, t) => { const beat = t * 4, b = beat % 1, side = t < 0.5 ? 1 : -1, sway = Math.sin(t * TAU) * 1.15, hop = Math.sin(b * Math.PI) ** 0.8; p.rest(); p.move(Math.max(-1, Math.min(1, sway)) * 0.1, -0.07 + hop * 0.09, 0); p.turn('hips', 2, sway * 14, -sway * 9); p.turn('spine', 2, -sway * 8, sway * 7); p.turn('chest', -2, -sway * 12, sway * 8 + Math.sin(b * TAU) * 2); p.turn('head', -3 + hop * 5, sway * 10, -sway * 9); const lift = (Math.sin(t * TAU) + 1) / 2; for (const [s, x] of [['l', 1], ['r', -1]]) { const k = ease(x > 0 ? lift : 1 - lift), pump = Math.sin(b * Math.PI) * 0.09; p.arm(s, [x * mix(0.34, 0.5, k), mix(0.86, 1.52, k) + pump * (k - 0.3), mix(0.3, 0.12, k)], [x, mix(-0.7, -0.2, k), -0.5]); const free = side !== x; p.leg(s, [x * (free ? 0.24 : 0.19) + (free ? -side * 0.02 : 0), 0.15 + (free ? hop * 0.12 : 0), free ? hop * 0.07 : -0.01], free ? hop * 24 : 0); } }],
  // a belly laugh: lean back, then fold forward with shaking shoulders and a hand on the tummy
  laughing: [1.7, (p, t) => { const k = ease(t / 0.15) * (1 - ease((t - 0.82) / 0.18)), back = ease(t / 0.2) * (1 - ease((t - 0.25) / 0.2)), fold = k * (1 - back), b = sin(t * 8.5); p.from('idle', t); p.move(0, -fold * 0.04 + Math.abs(b) * 0.018 * k, 0); p.turn('hips', fold * 7); p.turn('spine', fold * 6 - back * 5); p.turn('chest', fold * 9 - back * 10 + b * 2.6 * k, sin(t * 2) * 5 * k); p.turn('head', -back * 16 + fold * 3 - b * 3 * k, 0, sin(t * 2.5) * 6 * k); p.arm('r', mix3(p.at('wristr').toArray(), [-0.08, 0.72, 0.36], k), [-1, -0.2, -0.2]); p.arm('l', mix3(p.at('wristl').toArray(), [0.34, 0.86 + b * 0.03, 0.3], k), [1, -0.3, -0.3]); plant(p); }],
  // wind up, slap, hold, settle; `offer` is the raised hand waiting for a partner
  highfive: [0.95, (p, t) => { p.from('idle', t); const r = run([[0, 0], [0.22, -0.35], [0.4, 1], [0.62, 0.92], [1, 0]])(t), w = Math.max(0, r), back = Math.max(0, -r); p.move(0, w * 0.03 - back * 0.05, w * 0.06 - back * 0.03); p.turn('hips', w * 4, w * 10 - back * 14); p.turn('chest', w * 5 - back * 6, w * 20 - back * 18); p.turn('head', -w * 12, -w * 24 + back * 22); const down = p.at('wristr').toArray(), up = run([[0, down], [0.22, [-0.5, 1.4, -0.05]], [0.4, [-0.34, 1.6, 0.42]], [0.62, [-0.35, 1.57, 0.4]], [1, down]])(t); p.arm('r', up, [-1, -0.5, -0.3]); p.arm('l', mix3(p.at('wristl').toArray(), [0.42, 0.72, -0.16], Math.abs(r))); plant(p); }],
  // gather at the hip, then push the spell out with both palms
  spell: [0.95, (p, t) => { p.from('idle', t); const g = run([[0, 0], [0.16, 1], [0.32, 0], [1, 0]])(t), w = run([[0.14, 0], [0.32, 1], [0.66, 0.94], [1, 0]])(t), kick = run([[0.28, 0], [0.36, 1], [0.6, 0]])(t); p.move(0, -g * 0.07 + w * 0.02, -g * 0.05 + w * 0.05); p.turn('hips', g * 5 + w * 3, -g * 22 + w * 6); p.turn('chest', -kick * 6, -g * 18 + w * 4); p.turn('head', -w * 4, g * 30 - w * 8); const l = p.at('wristl').toArray(), r = p.at('wristr').toArray(); p.arm('l', run([[0, l], [0.16, [0.02, 0.82, 0.34]], [0.32, [0.17, 1.2, 0.52]], [0.66, [0.19, 1.22, 0.5]], [1, l]])(t)); p.arm('r', run([[0, r], [0.16, [-0.22, 0.7, 0.28]], [0.32, [-0.15, 1.2, 0.54]], [0.66, [-0.17, 1.22, 0.52]], [1, r]])(t)); for (const s of ['l', 'r']) p.turn(`hand${s}`, -w * 60); plant(p); }],
  offer: [1.2, (p, t) => { p.from('idle', t); const b = sin(t * 2) * 0.02; p.move(0, 0.015 + b, 0.03); p.turn('hips', 2, 8); p.turn('chest', 0, 14); p.turn('head', -10, -20, 4); p.arm('r', [-0.44 + b, 1.58 + b, 0.3], [-1, -0.5, -0.3]); plant(p); }],
};
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const plant = (p) => { for (const [s, x] of [['l', 1], ['r', -1]]) p.leg(s, [x * 0.17, 0.15, -0.02]); };

/** Bake every authored clip into `doc`, which already holds the shared skeleton and the downloaded clips. */
export async function authorClips(doc, io) {
  globalThis.self ??= globalThis; const bin = await io.writeBinary(doc), gltf = await new GLTFLoader().parseAsync(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), ''), puppet = new Puppet(gltf), nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName().replace(/\./g, ''), n])), buffer = doc.getRoot().listBuffers()[0];
  const pairs = Object.fromEntries(Object.entries(pairClips()).map(([n, [d, f]]) => [n, [d, (p, t) => f(p, t * d)]])); // these are written in seconds
  for (const [name, [duration, pose]] of Object.entries({ ...CLIPS, ...pairs })) {
    const frames = Math.round(duration * FPS) + 1, times = Float32Array.from({ length: frames }, (_, i) => i / (frames - 1) * duration), bones = Object.entries(puppet.b), out = bones.map(() => new Float32Array(frames * 4)), hips = new Float32Array(frames * 3);
    for (let f = 0; f < frames; f++) { pose(puppet, f / (frames - 1)); bones.forEach(([, o], i) => { const q = o.quaternion, d = f ? q.x * out[i][f * 4 - 4] + q.y * out[i][f * 4 - 3] + q.z * out[i][f * 4 - 2] + q.w * out[i][f * 4 - 1] : 1, s = d < 0 ? -1 : 1; out[i].set([q.x * s, q.y * s, q.z * s, q.w * s], f * 4); }); puppet.b.hips.position.toArray(hips, f * 3); }
    const anim = doc.createAnimation(name), input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer), add = (node, path, type, array) => { const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)).setInterpolation('LINEAR'); anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s)); };
    bones.forEach(([n], i) => add(nodes.get(n), 'rotation', 'VEC4', out[i])); add(nodes.get('hips'), 'translation', 'VEC3', hips);
  }
}
