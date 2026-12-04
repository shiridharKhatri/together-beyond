// Geometry helpers shared by the prepare/optimize steps.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

export async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

const ATTR_SIZE = { POSITION: 3, NORMAL: 3, TEXCOORD_0: 2, TEXCOORD_1: 2, COLOR_0: 4, TANGENT: 4, JOINTS_0: 4, WEIGHTS_0: 4 };

/** Read a primitive into plain arrays with its node's world transform baked in. */
export function readPrimitive(prim, keep = ['POSITION', 'NORMAL', 'TEXCOORD_0'], matrix = null) {
  const out = {}, n = prim.getAttribute('POSITION').getCount();
  for (const k of keep) {
    const a = prim.getAttribute(k);
    const size = ATTR_SIZE[k], arr = k === 'JOINTS_0' ? new Uint16Array(n * size) : new Float32Array(n * size), el = [];
    if (a) for (let i = 0; i < n; i++) { a.getElement(i, el); for (let c = 0; c < size; c++) arr[i * size + c] = el[c] ?? 0; }
    if (a && matrix && (k === 'POSITION' || k === 'NORMAL')) {
      const m = matrix, w = k === 'POSITION' ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]];
        for (let c = 0; c < 3; c++) arr[i * 3 + c] = m[c] * x + m[4 + c] * y + m[8 + c] * z + w * m[12 + c];
        if (!w) { const l = Math.hypot(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) arr[i * 3 + c] /= l; }
      }
    }
    out[k] = arr;
  }
  const idx = prim.getIndices();
  out.indices = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
  return out;
}

/** Drop unreferenced vertices. */
export function compact(g) {
  const map = new Map(), idx = new Uint32Array(g.indices.length);
  g.indices.forEach((v, i) => { if (!map.has(v)) map.set(v, map.size); idx[i] = map.get(v); });
  const out = { indices: idx };
  for (const k of Object.keys(g)) if (k !== 'indices') {
    const s = ATTR_SIZE[k]; out[k] = new g[k].constructor(map.size * s);
    for (const [o, n] of map) for (let c = 0; c < s; c++) out[k][n * s + c] = g[k][o * s + c];
  }
  return out;
}

export function simplifyGeometry(g, ratio, error = 0.02) {
  const target = Math.max(3, Math.floor(g.indices.length * ratio / 3) * 3);
  const attrs = new Float32Array(g.POSITION.length / 3 * 2);
  attrs.set(g.TEXCOORD_0);
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(g.indices, g.POSITION, 3, attrs, 2, [0.5, 0.5], null, target, error, []);
  return compact({ ...g, indices: idx });
}

/** Distance LOD for solid parts. Kit meshes split vertices at every facet, which blocks edge collapse, so weld by position first. */
export function simplifyWelded(g, ratio, error) {
  const n = g.POSITION.length / 3, map = new Map(), to = new Uint32Array(n), N = new Float32Array(n * 3); let count = 0; const keep = [];
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(g.POSITION[i * 3 + c] * 5000)).join(); if (!map.has(k)) { map.set(k, count++); keep.push(i); } const t = (to[i] = map.get(k)); for (let c = 0; c < 3; c++) N[t * 3 + c] += g.NORMAL[i * 3 + c]; }
  const w = { POSITION: new Float32Array(count * 3), NORMAL: new Float32Array(count * 3), TEXCOORD_0: new Float32Array(count * 2), indices: new Uint32Array(g.indices.length) };
  keep.forEach((i, t) => { w.POSITION.set(g.POSITION.subarray(i * 3, i * 3 + 3), t * 3); w.TEXCOORD_0.set(g.TEXCOORD_0.subarray(i * 2, i * 2 + 2), t * 2); const l = Math.hypot(N[t * 3], N[t * 3 + 1], N[t * 3 + 2]) || 1; for (let c = 0; c < 3; c++) w.NORMAL[t * 3 + c] = N[t * 3 + c] / l; });
  const tri = []; for (let i = 0; i < g.indices.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => to[g.indices[i + k]]); if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
  const target = Math.max(36, Math.floor(g.indices.length * ratio / 3) * 3); let [idx] = MeshoptSimplifier.simplify(Uint32Array.from(tri), w.POSITION, 3, target, error, []);
  if (idx.length > target * 1.6) [idx] = MeshoptSimplifier.simplifySloppy(Uint32Array.from(tri), w.POSITION, 3, null, target, 0.2);
  return compact({ ...w, indices: idx });
}

/** Leaf-card LOD: keep every k-th connected card and scale survivors so the canopy keeps its volume. */
export function thinCards(g, keepRatio) {
  const n = g.POSITION.length / 3, parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const weld = new Map();
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((c) => Math.round(g.POSITION[i * 3 + c] * 2000)).join();
    if (weld.has(key)) parent[find(i)] = find(weld.get(key)); else weld.set(key, i);
  }
  for (let i = 0; i < g.indices.length; i += 3) { const a = find(g.indices[i]); parent[find(g.indices[i + 1])] = a; parent[find(g.indices[i + 2])] = a; }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const step = 1 / keepRatio, kept = new Set(); let k = 0, acc = 0;
  for (const r of groups.keys()) { if (k++ >= acc) { kept.add(r); acc += step; } }
  const pos = Float32Array.from(g.POSITION), s = Math.min(2.2, Math.sqrt(step));
  for (const r of kept) {
    const v = groups.get(r), c = [0, 0, 0];
    for (const i of v) for (let a = 0; a < 3; a++) c[a] += pos[i * 3 + a] / v.length;
    for (const i of v) for (let a = 0; a < 3; a++) pos[i * 3 + a] = c[a] + (pos[i * 3 + a] - c[a]) * s;
  }
  const idx = [];
  for (let i = 0; i < g.indices.length; i += 3) if (kept.has(find(g.indices[i]))) idx.push(g.indices[i], g.indices[i + 1], g.indices[i + 2]);
  return { geometry: compact({ ...g, POSITION: pos, indices: Uint32Array.from(idx) }), components: groups.size };
}

export function writePrimitive(doc, buffer, g, material) {
  const p = doc.createPrimitive().setMaterial(material);
  const TYPE = { 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };
  for (const k of Object.keys(g)) if (k !== 'indices') p.setAttribute(k, doc.createAccessor().setType(TYPE[ATTR_SIZE[k]]).setArray(g[k]).setBuffer(buffer));
  const big = g.POSITION.length / 3 > 65535;
  return p.setIndices(doc.createAccessor().setType('SCALAR').setArray(big ? g.indices : Uint16Array.from(g.indices)).setBuffer(buffer));
}

export function rgbToHsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}
