import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, clamp, float, length, max, min, mix, oneMinus, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { rgb, smoothstep } from '../../engine/rendering/shared-nodes.js';

// open: eyelids. happy: lower lid pushed up by the cheeks. smile: -1..1. mouth: how far open. round: 0 grin, 1 "oh".
// brow: height. angle: positive worries, negative frowns. wide: pupil size. blush: cheek colour.
const CALM = { open: 0.94, happy: 0.12, smile: 0.55, mouth: 0, round: 0, brow: 0, angle: 0.05, wide: 1, blush: 0.5 };
export const MOODS = {
  calm: CALM,
  happy: { ...CALM, happy: 0.55, smile: 1, mouth: 0.5, brow: 0.35, blush: 0.9 },
  joy: { ...CALM, open: 0, happy: 1, smile: 1, mouth: 0.95, brow: 0.6, blush: 1 },
  focus: { ...CALM, open: 0.8, smile: 0.1, brow: -0.3, angle: -0.55, wide: 0.92, blush: 0.4 },
  effort: { ...CALM, open: 0.74, happy: 0.35, smile: -0.25, mouth: 0.12, brow: -0.2, angle: -0.35, blush: 0.85 },
  wow: { ...CALM, open: 1.08, happy: 0, smile: 0.5, mouth: 0.6, round: 0.75, brow: 0.85, wide: 1.12 },
  scared: { ...CALM, open: 1.12, happy: 0, smile: -0.5, mouth: 0.75, round: 0.5, brow: 0.7, angle: 0.7, wide: 0.72, blush: 0.25 },
  sad: { ...CALM, open: 0.72, smile: -0.8, brow: 0.15, angle: 0.85, wide: 1.08, blush: 0.35 },
  love: { ...CALM, open: 0, happy: 1, smile: 0.9, mouth: 0, brow: 0.45, angle: 0.15, blush: 1.15 },
  shy: { ...CALM, open: 0.82, happy: 0.35, smile: 0.7, brow: 0.5, angle: 0.4, wide: 1.1, blush: 1.2 },
  pucker: { ...CALM, open: 0, happy: 0.2, smile: 0.1, mouth: 0.1, round: 1, brow: 0.3, blush: 1 },
  sleepy: { ...CALM, open: 0.42, smile: 0.25, brow: -0.1, angle: 0.2 },
};
const LOOKS = {
  luna: { iris: ['#2b2f8f', '#8fa2ff'], lash: '#272041', brow: '#8378b4', blush: '#f0899a', lashes: 1 },
  sol: { iris: ['#6b3410', '#f0a63a'], lash: '#3a1c12', brow: '#b1471d', blush: '#f08062', lashes: 0 },
};
const KEYS = Object.keys(CALM);

/** Eyes, brows, mouth and cheeks, drawn on patches that follow the curve of the head. One small material, no textures. */
export class FaceRig {
  constructor(char) {
    this.u = Object.fromEntries([...KEYS, 'x', 'y'].map((k) => [k, uniform(CALM[k] ?? 0)])); this.mood = 'calm'; this.held = null; this.blink = 1.5 + Math.random() * 3; this.lid = 0; this.dart = [0, 0]; this.dartIn = 1; this.material = faceMaterial(LOOKS[char], this.u);
  }
  /** Move the mouth with speech: how open and how round, 0..1 each. Null when silent. */
  talk(shape) { this.speech = shape; }
  feel(mood, seconds = 1.5) { this.held = { mood, left: seconds }; }
  /** @param base mood from what the body is doing. @param look where the eyes point, -1..1 each way. */
  update(dt, base, look) {
    if (this.held && (this.held.left -= dt) <= 0) this.held = null; const goal = MOODS[this.held?.mood ?? base] ?? CALM, k = 1 - Math.exp(-dt * 13);
    if ((this.blink -= dt) < 0) { this.blink = Math.random() < 0.18 ? 0.28 : 2.2 + Math.random() * 3.6; this.lid = 1; } this.lid = Math.max(0, this.lid - dt / 0.17); const shut = Math.sin(Math.min(1, this.lid) * Math.PI);
    if ((this.dartIn -= dt) < 0) { this.dartIn = 0.7 + Math.random() * 2.4; const still = Math.random() < 0.45 ? 0 : 1; this.dart = [(Math.random() - 0.5) * 0.45 * still, (Math.random() - 0.5) * 0.22 * still]; }
    for (const n of KEYS) this.u[n].value += (goal[n] - this.u[n].value) * k; const say = this.speech; if (say) { const q = 1 - Math.exp(-dt * 42); this.lips ??= { o: 0, r: 0 }; this.lips.o += (say[0] - this.lips.o) * q; this.lips.r += (say[1] - this.lips.r) * q; this.u.mouth.value = Math.max(say[2] ?? 0, this.lips.o ** 0.8 * 1.3); this.u.round.value = this.lips.r; this.u.smile.value = goal.smile * (0.35 + 0.65 * (1 - this.lips.r)); } else this.lips = null; this.shut = (this.shut ?? 1) + (goal.open - (this.shut ?? 1)) * k; this.u.open.value = this.shut * (1 - shut);
    const e = 1 - Math.exp(-dt * 24); this.u.x.value += (THREE.MathUtils.clamp(look[0] + this.dart[0], -1, 1) - this.u.x.value) * e; this.u.y.value += (THREE.MathUtils.clamp(look[1] + this.dart[1], -1, 1) - this.u.y.value) * e;
  }
  dispose() { this.material.dispose(); }
}

function faceMaterial(c, u) {
  const part = attribute('uv1', 'vec2').x, soft = (d, w = 0.05) => smoothstep(w, -w, d), over = (under, colour, a) => { const alpha = a.add(under.w.mul(oneMinus(a))); return vec4(mix(under.xyz.mul(under.w), colour, a).div(max(alpha, 1e-4)), alpha); };
  const eye = (p, side) => {
    const out = p.x.mul(side), xx = p.x.mul(p.x), q = p.div(vec2(0.8, 0.9)), ball = oneMinus(length(q)).mul(0.85), mid = float(-0.3);
    const upper = mix(mid, float(1.02), u.open).sub(xx.mul(0.5)).add(out.mul(u.angle).mul(-0.18)), lower = mix(mid, mix(float(-1.05), float(-0.42), u.happy), clamp(u.open, 0, 1)).add(xx.mul(u.happy).mul(-0.5));
    const inside = min(ball, min(upper.sub(p.y), p.y.sub(lower))), a = soft(inside.negate(), 0.035).mul(smoothstep(0.02, 0.14, u.open));
    const look = vec2(u.x.mul(0.2), u.y.mul(0.16).add(-0.04)), r = p.sub(look), iris = length(r.div(vec2(0.63, 0.76).mul(u.wide))), pupil = length(r.sub(vec2(0, 0.06)).div(vec2(0.34, 0.45).mul(u.wide)));
    const tint = mix(rgb(c.iris[1]), rgb(c.iris[0]), smoothstep(-0.55, 0.45, r.y)).mul(mix(1, 0.5, smoothstep(0.78, 1, iris)));
    let col = mix(rgb('#fbf7f4'), vec3(0.62, 0.62, 0.78), smoothstep(0.35, 0.95, p.y).mul(0.6)); col = mix(col, tint, soft(iris.sub(1), 0.06)); col = mix(col, rgb(c.lash).mul(0.5), soft(pupil.sub(1), 0.1));
    col = mix(col, vec3(1), soft(length(r.sub(vec2(0.2, 0.3)).div(vec2(0.19, 0.2))).sub(1), 0.14)); col = mix(col, vec3(1), soft(length(r.sub(vec2(-0.22, -0.3))).sub(0.1), 0.05).mul(0.75)); col = mix(col, rgb(c.iris[1]).mul(1.25), soft(length(r.sub(vec2(0, -0.42)).div(vec2(0.34, 0.16))).sub(1), 0.5).mul(0.5));
    const rim = mix(float(0.045), float(0.17), smoothstep(-0.15, 0.55, p.y.sub(mid).mul(clamp(u.open, 0.3, 1)))); col = mix(col, rgb(c.lash), soft(inside.sub(rim), 0.035)); // heavier line along the upper lid
    const arc = mix(xx.mul(0.42).sub(0.34), xx.mul(-0.75).add(0.02), smoothstep(0.3, 0.7, u.happy)), shut = soft(abs(p.y.sub(arc)).sub(mix(0.1, 0.045, xx)), 0.035).mul(soft(abs(p.x).sub(0.76), 0.05)).mul(smoothstep(0.3, 0.12, u.open));
    const flick = c.lashes ? soft(abs(p.y.sub(upper.min(float(0.62))).add(out.sub(0.62).mul(-0.95)).sub(0.02)).sub(mix(0.085, 0.01, smoothstep(0.62, 0.95, out))), 0.04).mul(smoothstep(0.55, 0.62, out)).mul(soft(out.sub(0.94), 0.03)).mul(smoothstep(0.2, 0.5, u.open)) : float(0);
    return over(over(vec4(col, a), rgb(c.lash), shut), rgb(c.lash), flick);
  };
  const brow = (p, side) => { const out = p.x.mul(side), y = u.brow.mul(0.3).add(out.mul(u.angle).mul(-0.42)).sub(p.x.mul(p.x).mul(0.3)), t = mix(0.24, 0.12, smoothstep(-0.6, 0.8, out)); return vec4(rgb(c.brow), soft(length(vec2(max(abs(p.x).sub(0.62), 0).mul(1.6), p.y.sub(y))).sub(t), 0.06)); };
  const mouth = (p) => {
    const w = mix(mix(float(0.46), float(0.62), u.mouth), float(0.34), u.round), x = p.x.div(w), xx = x.mul(x), curve = xx.sub(0.45).mul(u.smile).mul(0.42), edge = oneMinus(xx).max(0), gap = u.mouth.mul(mix(0.95, 0.8, u.round)), top = curve.add(edge.sqrt().mul(gap).mul(mix(0.06, 0.6, u.round))), bottom = curve.sub(edge.sqrt().mul(gap).mul(mix(0.95, 0.75, u.round))).sub(0.02);
    const hole = max(max(p.y.sub(top), bottom.sub(p.y)), abs(x).sub(1).mul(0.6)), fill = soft(hole, 0.05).mul(smoothstep(0.04, 0.16, u.mouth)), line = soft(length(vec2(max(abs(x).sub(0.92), 0).mul(w), p.y.sub(curve))).sub(0.085), 0.05).mul(oneMinus(smoothstep(0.1, 0.3, u.mouth)));
    const tongue = soft(length(vec2(p.x.div(w).div(0.62), p.y.sub(curve.sub(gap.mul(0.95))).div(gap.mul(0.5).add(0.02)))).sub(1), 0.12), teeth = soft(top.sub(0.13).sub(p.y).negate().mul(-1), 0.03).mul(oneMinus(u.round)).mul(smoothstep(0.35, 0.6, u.mouth));
    return over(vec4(mix(mix(rgb('#6d1f2b'), rgb('#ee7f84'), tongue), rgb('#fff8f2'), teeth), fill), rgb('#7c3328'), line);
  };
  const out = Fn(() => {
    const p = uv().mul(2).sub(1), side = select(part.lessThan(0.5), float(1), select(part.lessThan(1.5), float(-1), select(part.lessThan(2.5), float(1), select(part.lessThan(3.5), float(-1), float(1))))), cheek = vec4(rgb(c.blush), smoothstep(1, 0.1, length(p)).mul(u.blush).mul(0.85));
    return select(part.lessThan(1.5), eye(p, side), select(part.lessThan(3.5), brow(p, side), select(part.lessThan(4.5), mouth(p), cheek)));
  })().toVar();
  const m = new THREE.MeshStandardNodeMaterial({ name: `face ${c.brow}`, transparent: true, depthWrite: false, roughness: 0.95 }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.colorNode = vec4(out.xyz.mul(0.86), out.w); m.emissiveNode = out.xyz.mul(0.1); return m;
}
