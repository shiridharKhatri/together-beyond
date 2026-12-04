import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, cameraViewMatrix, clamp, dot, exp, float, max, mix, normalize, normalLocal, normalWorldGeometry as normalWorld, oneMinus, positionLocal, positionWorld, pow, smoothstep as rawSmoothstep, texture, time, triplanarTexture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { hash2, noise2 } from '@tb/shared/sim/noise.js';

/** Constant colour node. `vec3(THREE.Color)` silently yields black in TSL, so colours must be expanded. */
export const rgb = (c) => { const k = c.isColor ? c : new THREE.Color(c); return vec3(k.r, k.g, k.b); };
/** smoothstep that also accepts descending edges; WGSL leaves those undefined. */
export const smoothstep = (a, b, x) => (typeof a === 'number' && typeof b === 'number' && a > b ? oneMinus(rawSmoothstep(b, a, x)) : rawSmoothstep(a, b, x));

/** Tiling noise: R low frequency, G medium, B fine, A white. Sampled everywhere instead of evaluating noise per pixel. */
function makeNoise(n = 256) {
  const d = new Uint8Array(n * n * 4);
  const tile = (x, y, f, s) => { const u = x / n * f, v = y / n * f, g = (i, j) => hash2(((i % f) + f) % f, ((j % f) + f) % f, s), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b); return (g(i, j) * (1 - sa) + g(i + 1, j) * sa) * (1 - sb) + (g(i, j + 1) * (1 - sa) + g(i + 1, j + 1) * sa) * sb; };
  const fbm = (x, y, f, s) => (tile(x, y, f, s) * 8 + tile(x, y, f * 2, s + 1) * 4 + tile(x, y, f * 4, s + 2) * 2 + tile(x, y, f * 8, s + 3)) / 15;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; d[o] = fbm(x, y, 4, 11) * 255; d[o + 1] = fbm(x, y, 8, 37) * 255; d[o + 2] = fbm(x, y, 16, 71) * 255; d[o + 3] = hash2(x, y, 5) * 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const noiseTex = makeNoise();

export const env = {
  sunDir: uniform(new THREE.Vector3(0.45, 0.62, 0.5).normalize()), sunColor: uniform(new THREE.Color(1, 0.86, 0.66)),
  fogNear: uniform(new THREE.Color('#b9cfc4')), fogFar: uniform(new THREE.Color('#a9c4d6')), fogDensity: uniform(0.0085), fogHeight: uniform(6), cave: uniform(0), restore: uniform(0), wind: uniform(1), wet: uniform(0),
};
export const COLORS = { grassA: new THREE.Color('#4c7d2b'), grassB: new THREE.Color('#6f9136'), grassC: new THREE.Color('#2f6638'), dirt: new THREE.Color('#6b5239'), path: new THREE.Color('#8f7450'), rock: new THREE.Color('#706f69'), moss: new THREE.Color('#4a6a2a') };

/** Meadow colour at a world position. Used by both terrain and grass blades so they blend without a seam. */
export const groundTint = Fn(([xz]) => {
  const n = texture(noiseTex, xz.mul(0.0065)), m = texture(noiseTex, xz.mul(0.031));
  const c = mix(rgb(COLORS.grassA), rgb(COLORS.grassB), smoothstep(0.35, 0.7, n.r));
  return mix(c, rgb(COLORS.grassC), smoothstep(0.5, 0.75, n.g).mul(0.75)).mul(m.r.mul(0.5).add(0.76));
});

/** Horizontal sway. `bend` is 0 at the root and 1 at the tip. */
export const windOffset = Fn(([world, bend, strength]) => {
  const t = time.mul(0.9), gust = texture(noiseTex, world.xz.mul(0.011).add(vec2(t.mul(0.028), t.mul(0.017)))).r;
  const flutter = texture(noiseTex, world.xz.mul(0.13).add(vec2(t.mul(0.16), t.mul(-0.11)))).gb.sub(0.5);
  const k = bend.mul(strength).mul(env.wind);
  return vec3(gust.sub(0.36).mul(1.9).add(flutter.x.mul(0.6)), gust.sub(0.5).mul(-0.25), gust.sub(0.4).mul(0.9).add(flutter.y.mul(0.6))).mul(k);
});

/** Height-aware haze, tinted toward the sun. */
export const fogAmount = Fn(() => {
  const d = positionWorld.sub(cameraPosition).length(), low = oneMinus(smoothstep(env.fogHeight.sub(4), env.fogHeight.add(16), positionWorld.y));
  const f = float(1).sub(exp(d.sub(7).max(0).mul(env.fogDensity).mul(low.mul(0.6).add(0.5)).negate()));
  return clamp(f, 0, 0.97).mul(float(1).sub(env.cave.mul(0.45)));
});
export const fogColor = Fn(() => {
  const v = normalize(positionWorld.sub(cameraPosition)), s = pow(max(dot(v, env.sunDir), 0), 6), d = positionWorld.sub(cameraPosition).length();
  const c = mix(vec3(env.fogNear), vec3(env.fogFar), smoothstep(25, 150, d));
  return mix(mix(c, vec3(env.sunColor).mul(1.05), s.mul(0.4)), vec3(0.035, 0.06, 0.085), env.cave);
});

/** Triplanar surface used by ruins, cliffs and crafted puzzle pieces: detail texture x palette, moss on upward faces. */
export function surfaceMaterial({ map, normalMap, color, scale = 0.35, moss = 0.8, roughness = 0.92, local = false, name }) {
  const m = new THREE.MeshStandardNodeMaterial({ name }); m.roughness = roughness; m.metalness = 0;
  const tp = (t) => (local ? triplanarTexture(texture(t), null, null, float(scale), positionLocal, normalLocal) : triplanarTexture(texture(t), null, null, float(scale)));
  const d = tp(map), big = texture(noiseTex, positionWorld.xz.add(positionWorld.y).mul(0.045));
  const base = rgb(color).mul(d.rgb.mul(2)).mul(big.g.mul(0.6).add(0.7));
  const m1 = smoothstep(0.42, 0.75, normalWorld.y.add(big.r.sub(0.5).mul(0.9)).add(d.g.sub(0.5).mul(0.5))).mul(moss), mossCol = rgb(COLORS.moss).mul(d.g.mul(1.1).add(0.4));
  m.colorNode = vec4(mix(base, mossCol, m1), 1); m.roughnessNode = mix(d.a.mul(0.35).add(0.6), float(1), m1).sub(env.wet.mul(0.4));
  if (normalMap) { // cheap triplanar relief: perturb the world normal with the dominant plane's tangent-space normal
    const n = tp(normalMap).rgb.mul(2).sub(1), nw = normalWorld, rel = vec3(n.x, n.y, n.x.mul(-0.6)).mul(0.55).mul(float(1).sub(m1.mul(0.6)));
    m.normalNode = normalize(nw.add(rel.sub(nw.mul(dot(rel, nw))))).transformDirection(cameraViewMatrix);
  }
  return m;
}
