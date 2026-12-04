// Builds Luna and Sol from KayKit Adventurers parts: recoloured, re-faced, with extra bones for cape, hair and hat.
import path from 'node:path';
import sharp from 'sharp';
import { prune, dedup } from '@gltf-transform/functions';
import { compact, hslToRgb, readPrimitive, rgbToHsl, simplifyGeometry, writePrimitive } from './models.mjs';

const KEEP = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'], mix = (a, b, t) => a + (b - a) * t, sat = (v) => Math.max(0, Math.min(1, v)), ramp = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const inv = (m) => { // rigid inverse of a column-major matrix
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; for (let i = 0; i < 3; i++) r[12 + i] = -(r[i] * m[12] + r[4 + i] * m[13] + r[8 + i] * m[14]); return r;
};
const apply = (m, p, w = 1) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + w * m[12 + i]);

/** Split a geometry into welded connected pieces. */
function pieces(g) {
  const n = g.POSITION.length / 3, par = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, seen = new Map(), out = new Map();
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(g.POSITION[i * 3 + c] * 2000)).join(); if (seen.has(k)) par[find(i)] = find(seen.get(k)); else seen.set(k, i); }
  for (let i = 0; i < g.indices.length; i += 3) { par[find(g.indices[i + 1])] = find(g.indices[i]); par[find(g.indices[i + 2])] = find(g.indices[i]); }
  for (let i = 0; i < g.indices.length; i += 3) { const r = find(g.indices[i]); if (!out.has(r)) out.set(r, []); out.get(r).push(g.indices[i], g.indices[i + 1], g.indices[i + 2]); }
  return [...out.values()].map((ix) => { const c = compact({ ...g, indices: Uint32Array.from(ix) }), lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < c.POSITION.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], c.POSITION[i]); hi[a] = Math.max(hi[a], c.POSITION[i]); } return { g: c, lo, hi, tris: ix.length / 3, mid: lo.map((v, a) => (v + hi[a]) / 2) }; });
}
function subdivide(g) {
  const A = Object.fromEntries(KEEP.map((k) => [k, [...g[k]]])), size = { POSITION: 3, NORMAL: 3, TEXCOORD_0: 2, JOINTS_0: 4, WEIGHTS_0: 4 }, cache = new Map(), idx = [];
  const half = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!cache.has(k)) { cache.set(k, A.POSITION.length / 3); for (const n of KEEP) for (let c = 0; c < size[n]; c++) A[n].push(n === 'JOINTS_0' ? A[n][a * size[n] + c] : (A[n][a * size[n] + c] + A[n][b * size[n] + c]) / 2); } return cache.get(k); };
  for (let i = 0; i < g.indices.length; i += 3) { const [a, b, c] = [g.indices[i], g.indices[i + 1], g.indices[i + 2]], d = half(a, b), e = half(b, c), f = half(c, a); idx.push(a, d, f, d, b, e, f, e, c, d, e, f); }
  return Object.fromEntries([...KEEP.map((k) => [k, new g[k].constructor(A[k])]), ['indices', Uint32Array.from(idx)]]);
}
/** Close the groove modelled for a mouth; ours is drawn. */
function smoothMouth(g) {
  const P = g.POSITION, N = g.NORMAL, at = run2([[1.26, 0.362], [1.32, 0.397], [1.38, 0.425], [1.44, 0.442], [1.5, 0.45]]);
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1]; if (Math.abs(x) > 0.24 || y < 1.33 || y > 1.5 || P[i + 2] < 0.33) continue; P[i + 2] = at(y) - x * x * 1.5; const l = Math.hypot(x * 3, 0.45, 1); N[i] = x * 3 / l; N[i + 1] = -(y < 1.44 ? 0.4 : 0.1) / l; N[i + 2] = 1 / l; g.TEXCOORD_0[i / 3 * 2] = 0.5 / 8; g.TEXCOORD_0[i / 3 * 2 + 1] = 0.25 * (0.2 + (1.5 - y) * 0.9); }
  return g;
}
const run2 = (k) => (y) => { let i = 0; while (i < k.length - 2 && y > k[i + 1][0]) i++; return mix(k[i][1], k[i + 1][1], sat((y - k[i][0]) / (k[i + 1][0] - k[i][0]))); };
const join = (list) => { const o = Object.fromEntries(Object.keys(list[0]).map((k) => [k, []])); let base = 0; for (const g of list) { for (const k of Object.keys(o)) if (k === 'indices') for (const i of g.indices) o.indices.push(i + base); else for (const v of g[k]) o[k].push(v); base += g.POSITION.length / 3; } return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'indices' ? Uint32Array.from(v) : new list[0][k].constructor(v)])); };
/** Strip between two outlines, given thickness: enough for a crescent moon or a leaf. */
function ornament(inner, outer, depth, uv, joint, place) {
  const P = [], N = [], T = [], I = [], add = (p, n) => { P.push(...place(p)); N.push(...place(n, 0)); T.push(...uv); return P.length / 3 - 1; };
  for (const s of [1, -1]) { const b = P.length / 3; inner.forEach((p, i) => { add([p[0], p[1], s * depth * 0.35], [0, 0, s]); add([outer[i][0], outer[i][1], s * depth * 0.35], [0, 0, s]); }); for (let i = 0; i < inner.length - 1; i++) { const a = b + i * 2; if (s > 0) I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  for (const [line, o] of [[inner, 1], [outer, -1]]) for (let i = 0; i < line.length - 1; i++) { const [p, q] = [line[i], line[i + 1]], n = [(q[1] - p[1]) * o, -(q[0] - p[0]) * o, 0], l = Math.hypot(...n) || 1, m = n.map((v) => v / l), a = add([p[0], p[1], depth * 0.35], m), b = add([q[0], q[1], depth * 0.35], m), c = add([p[0], p[1], -depth * 0.35], m), d = add([q[0], q[1], -depth * 0.35], m); I.push(...(o > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]), ...(o > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
  const n = P.length / 3; return { POSITION: new Float32Array(P), NORMAL: new Float32Array(N), TEXCOORD_0: new Float32Array(T), JOINTS_0: new Uint16Array(n * 4).map((_, i) => (i % 4 ? 0 : joint)), WEIGHTS_0: new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), indices: Uint32Array.from(I) };
}
/** A badge sewn to the cape. `bindCape` later spreads it over the cape bones, so it folds with the cloth. */
const emblem = (inner, outer, uv, size, tilt = 0) => Object.assign(ornament(inner, outer, 0.2, uv, 0, (p, w = 1) => { const c = Math.cos(tilt), q = Math.sin(tilt), x = p[0] * c - p[1] * q, y = p[0] * q + p[1] * c; return w ? [x * size, 0.9 + y * size, -0.374 - y * size * -0.2 - p[2] * size] : [x, y, -p[2]]; }), { cape: true });
const arc = (r, a0, a1, n, cx = 0, cy = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const cell = (c, r, v = 0.4) => [(c + 0.5) / 8, (r + v) / 4];

// chains: [name, parent, [joint positions..., end position]] in model space
const CAPE = ['cape', 'chest', [[0, 1.14, -0.2], [0, 0.86, -0.32], [0, 0.58, -0.36], [0, 0.32, -0.38], [0, 0.08, -0.39]]];
const DESIGNS = {
  luna: {
    file: 'Mage', bases: [['hatbase', 'head', [0, 1.62, 0]]], // lets the whole hat come off
    parts: ['ArmLeft', 'ArmRight', 'Body', 'Cape', 'Hat', 'Head', 'LegLeft', 'LegRight'],
    chains: [CAPE, ['hat', 'hatbase', [[0, 1.86, 0], [0, 2.16, -0.02], [0, 2.46, -0.1], [0, 2.65, -0.15]]], ['hairL', 'head', [[0.43, 1.6, 0.02], [0.46, 1.34, 0.02], [0.44, 1.06, 0]]], ['hairR', 'head', [[-0.43, 1.6, 0.02], [-0.46, 1.34, 0.02], [-0.44, 1.06, 0]]], ['hairB', 'head', [[0, 1.6, -0.42], [0, 1.34, -0.44], [0, 1.08, -0.42]]]],
    drop: (p, part) => (part === 'Head' && face(p)) || (part === 'Hat' && p.tris < 70), // painted features and the hat buckle
    dye: (c, r, h, s, l) => (r === 0 && (c === 1 || c === 2) ? [246, 0.3, mix(0.6, 0.93, sat(l / 0.22))] : r === 1 && c < 2 ? [221, 0.62, l * 1.2 + 0.08] : r === 1 && c === 7 ? [258, 0.45, l * 1.25 + 0.07] : h > 310 || (h < 5 && s > 0.5) ? [262, 0.5, l * 0.95 + 0.1] : r === 0 && c === 5 ? [218, 0.24, mix(0.52, 0.9, l * 1.4)] : h > 8 && h < 24 && l < 0.6 && !(r === 0 && c === 0) && !(r === 2 && c === 7) ? [252, 0.28, l * 1.05 + 0.08] : [h, s, l]),
    ornaments: () => [emblem(arc(0.82, 1.2, 5.08, 18, 0.42, 0), arc(1, 0.85, 5.43, 18), cell(0, 3, 0.1), 0.15, 2.6)],
  },
  sol: {
    file: 'Ranger', parts: ['ArmLeft', 'ArmRight', 'Body', 'Cape', 'Head', 'LegLeft', 'LegRight'],
    chains: [CAPE, ['tuft', 'head', [[0, 1.98, 0.12], [0.02, 2.16, 0.16], [0.04, 2.32, 0.18]]]],
    drop: (p, part) => part === 'Head' && face(p), recell: { Cape: [0, 3] },
    dye: (c, r, h, s, l) => (r === 0 && c === 1 ? [17, 0.72, l * 1.12 + 0.05] : r === 0 && (c === 5 || c === 6) ? [96, 0.46, mix(0.24, 0.5, sat((l - 0.5) / 0.5))] : h > 190 && h < 250 && s > 0.4 ? [24, 0.88, l * 0.85 + 0.17] : r === 3 && c === 0 ? [41, 0.82, l * 0.95] : r === 2 && c === 2 ? [78, 0.4, l * 0.72] : [h, s, l]),
    ornaments: (J) => [emblem(Array.from({ length: 33 }, () => [0, 0]), Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2, r = i % 4 === 2 ? 1 : i % 4 === 0 ? 0.56 : 0.6; return [Math.cos(a) * r, Math.sin(a) * r]; }), cell(0, 1, 0.5), 0.15), ...[[0.5, 0.5, 0.2], [-0.35, 0.4, -0.55]].map(([tilt, s, turn]) => { const L = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [-Math.sin(t * Math.PI) * 0.24 * (1 - t * 0.25), t]; }), R = L.map(([x, y]) => [-x, y]); return ornament(L, R, 0.09, cell(5, 0, 0.15), J.tuft_2, (p, w = 1) => { const c = Math.cos(tilt), q = Math.sin(tilt), y = p[1], z = p[2] - (w ? y * y * 0.35 : 0), a = [p[0] * c - y * q, p[0] * q + y * c, z], e = Math.cos(turn), f = Math.sin(turn), b = [a[0] * e + a[2] * f, a[1], -a[0] * f + a[2] * e]; return w ? [b[0] * s * 0.62 + 0.02, b[1] * s * 0.62 + 2.13, b[2] * s * 0.62 + 0.12] : b; }); })],
  },
};
/** KayKit's brows, dot eyes and facial hair: small pieces on the front of the head. The nose stays, smaller. */
const face = (p) => p.tris < 110 && p.lo[2] > 0.27 && p.hi[1] < 1.86 && !nose(p), nose = (p) => Math.abs(p.mid[0]) < 0.02 && p.mid[1] > 1.5 && p.mid[1] < 1.65 && p.tris === 82;

// Expressive face: patches that follow the curve of the head. The shader draws features on them from a few uniforms.
const EYE = [0.195, 1.585, 0.128, 0.162], FACE = [[EYE[0], EYE[1], EYE[2], EYE[3]], [-EYE[0], EYE[1], EYE[2], EYE[3]], [0.2, 1.8, 0.13, 0.075], [-0.2, 1.8, 0.13, 0.075], [0, 1.39, 0.12, 0.085], [0.315, 1.43, 0.085, 0.06], [-0.315, 1.43, 0.085, 0.06]];
function facePatches(skin, headJoint) {
  const P = skin.POSITION, I = skin.indices, hit = (x, y) => { let best = null; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-9) continue; const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const z = u * a[2] + v * b[2] + (1 - u - v) * c[2]; if (best === null || z > best) best = z; } return best; };
  const o = { POSITION: [], NORMAL: [], TEXCOORD_0: [], TEXCOORD_1: [], indices: [] }, NX = 10, NY = 10;
  FACE.forEach(([cx, cy, hw, hh], part) => { const base = o.POSITION.length / 3; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const x = cx + (i / NX * 2 - 1) * hw, y = cy + (j / NY * 2 - 1) * hh, z = hit(x, y) ?? Math.sqrt(Math.max(0.01, 0.46 ** 2 - x * x)), e = 0.02, zx = (hit(x + e, y) ?? z) - (hit(x - e, y) ?? z), zy = (hit(x, y + e) ?? z) - (hit(x, y - e) ?? z), n = [-zx, -zy, 2 * e], l = Math.hypot(...n); o.POSITION.push(x - zx / l * 0.007, y, z + 0.009 + (part > 1 && part < 4 ? 0.004 : 0)); o.NORMAL.push(...n.map((v) => v / l)); o.TEXCOORD_0.push(i / NX, j / NY); o.TEXCOORD_1.push(part, 0); if (i < NX && j < NY) { const a = base + j * (NX + 1) + i, b = a + 1, c = a + NX + 1; o.indices.push(a, b, c, b, c + 1, c); } } });
  const n = o.POSITION.length / 3; return { POSITION: new Float32Array(o.POSITION), NORMAL: new Float32Array(o.NORMAL), TEXCOORD_0: new Float32Array(o.TEXCOORD_0), TEXCOORD_1: new Float32Array(o.TEXCOORD_1), JOINTS_0: new Uint16Array(n * 4).map((_, i) => (i % 4 ? 0 : headJoint)), WEIGHTS_0: new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), indices: Uint32Array.from(o.indices) };
}

export async function buildTraveller(name, { io, find, out }) {
  const cfg = DESIGNS[name], doc = await io.read(await find(`${cfg.file}.glb`)), root = doc.getRoot(), buffer = root.listBuffers()[0], skin = root.listSkins()[0], material = root.listMaterials()[0], holder = root.listNodes().find((n) => n.getMesh()).getParentNode();
  const J = Object.fromEntries(skin.listJoints().map((j, i) => [j.getName(), i])), byName = Object.fromEntries(root.listNodes().map((n) => [n.getName(), n]));
  // extra bones, world-aligned at rest so the spring solver has a simple frame
  for (const [name, parent, at] of cfg.bases ?? []) { const n = byName[name] = doc.createNode(name), q = byName[parent].getWorldRotation(); n.setTranslation(apply(inv(byName[parent].getWorldMatrix()), at)).setRotation([-q[0], -q[1], -q[2], q[3]]); byName[parent].addChild(n); J[name] = skin.listJoints().length; skin.addJoint(n); }
  for (const [chain, parent, pts] of cfg.chains) { let up = byName[parent]; pts.forEach((p, i) => { const w = up.getWorldMatrix(), end = i === pts.length - 1, n = doc.createNode(end ? `${chain}_end` : `${chain}_${i + 1}`), iw = inv(w); n.setTranslation(apply(iw, p)); const q = up.getWorldRotation(); n.setRotation([-q[0], -q[1], -q[2], q[3]]); up.addChild(n); if (!end) { J[n.getName()] = skin.listJoints().length; skin.addJoint(n); } up = n; }); }
  const ibm = new Float32Array(skin.listJoints().length * 16); skin.listJoints().forEach((j, i) => ibm.set(inv(j.getWorldMatrix()), i * 16)); skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));

  /** Blend a vertex along a chain by how far down it lies; `anchor` is what holds the top. */
  const hang = (g, chain, anchor, where) => { const pts = cfg.chains.find((c) => c[0] === chain)[2], joints = [anchor, ...pts.slice(0, -1).map((_, i) => J[`${chain}_${i + 1}`])], up = pts.at(-1)[1] > pts[0][1]; for (let v = 0; v < g.POSITION.length / 3; v++) { const p = [0, 1, 2].map((c) => g.POSITION[v * 3 + c]), amount = where ? where(p) : 1; if (amount <= 0) continue; const y = p[1], t = pts.slice(0, -1).map((q, i) => { const half = Math.abs(pts[i + 1][1] - q[1]) * 0.5; return up ? ramp(q[1] - half, q[1] + half, y) : ramp(q[1] + half, q[1] - half, y); }); const w = [1 - t[0], ...t.map((x, i) => x - (t[i + 1] ?? 0))].map((x) => Math.max(0, x) * amount); w[0] += 1 - amount; const best = w.map((x, i) => [x, joints[i]]).sort((a, b) => b[0] - a[0]).slice(0, 4), sum = best.reduce((a, b) => a + b[0], 0); for (let k = 0; k < 4; k++) { g.JOINTS_0[v * 4 + k] = best[k]?.[1] ?? 0; g.WEIGHTS_0[v * 4 + k] = (best[k]?.[0] ?? 0) / sum; } } return g; };
  const body = []; let skinPiece = null;
  for (const part of cfg.parts) {
    const node = byName[`${cfg.file}_${part}`];
    for (const p of pieces(readPrimitive(node.getMesh().listPrimitives()[0], KEEP))) {
      if (cfg.drop(p, part)) continue; let g = p.g;
      if (part === 'Head' && nose(p)) for (let i = 0; i < g.POSITION.length; i += 3) { g.POSITION[i] *= 0.62; g.POSITION[i + 1] = 1.5 + (g.POSITION[i + 1] - p.mid[1]) * 0.5; g.POSITION[i + 2] = 0.445 + (g.POSITION[i + 2] - 0.445) * 0.6; }
      if (part === 'Head' && p.lo[1] > 1.2 && p.lo[2] < -0.35 && p.hi[2] > 0.4 && p.mid[1] < 1.8 && p.tris > 200 && p.tris < 700) skinPiece = smoothMouth(g);
      if (part === 'Cape') { g = hang(subdivide(subdivide(g)), 'cape', J.chest); const back = { ...g, POSITION: g.POSITION.map((v, i) => v - g.NORMAL[i] * 0.004), NORMAL: g.NORMAL.map((v) => -v), indices: g.indices.map((v, i, a) => a[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) }; g = join([g, back]); } // a lining, or the cloth vanishes from inside
      if (part === 'Hat') for (let i = 0; i < g.POSITION.length; i += 3) { const r = Math.hypot(g.POSITION[i], g.POSITION[i + 2]); if (r > 0.46) { const k = (0.46 + (r - 0.46) * 0.72) / r; g.POSITION[i] *= k; g.POSITION[i + 2] *= k; } } // a narrower brim: two people have to fit through a cave
      if (part === 'Hat') for (let i = 0; i < g.TEXCOORD_0.length; i += 2) if (g.TEXCOORD_0[i] < 2 / 8) g.TEXCOORD_0[i + 1] = (1.24 + sat((2.65 - g.POSITION[i / 2 * 3 + 1]) / 1.35) * 0.34) / 4; // one even blue; the original has a faded square patch
      if (part === 'Hat') { g.JOINTS_0.fill(0); g.WEIGHTS_0.fill(0); for (let i = 0; i < g.JOINTS_0.length; i += 4) { g.JOINTS_0[i] = J.hatbase; g.WEIGHTS_0[i] = 1; } }
      if (part === 'Hat') g = hang(subdivide(g), 'hat', J.hatbase, (q) => ramp(0.62, 0.42, Math.hypot(q[0], q[2])));
      if (part === 'Head' && name === 'luna' && p.lo[1] < 1.2) for (let i = 0; i < g.POSITION.length; i += 3) { const t = ramp(1.72, 1.3, g.POSITION[i + 1]), z = g.POSITION[i + 2]; if (z > 0.06) g.POSITION[i + 2] = mix(z, 0.06 + (z - 0.06) * 0.2, t); } // long locks fall beside the face, not in front of the chin
      if (part === 'Head' && name === 'luna' && p.lo[1] < 1.2) { hang(g, 'hairB', J.head, (q) => ramp(0.05, -0.2, q[2]) * ramp(0.34, 0.2, Math.abs(q[0]))); const side = (s) => (q) => ramp(0.2, 0.34, q[0] * s); const keep = { j: g.JOINTS_0.slice(), w: g.WEIGHTS_0.slice() }; for (const [c, s] of [['hairL', 1], ['hairR', -1]]) { const t = hang({ ...g, JOINTS_0: g.JOINTS_0.slice(), WEIGHTS_0: g.WEIGHTS_0.slice() }, c, J.head, side(s)); for (let v = 0; v < g.POSITION.length / 3; v++) if (side(s)([g.POSITION[v * 3], 0, 0]) > 0.02) for (let k = 0; k < 4; k++) { keep.j[v * 4 + k] = t.JOINTS_0[v * 4 + k]; keep.w[v * 4 + k] = t.WEIGHTS_0[v * 4 + k]; } } g.JOINTS_0 = keep.j; g.WEIGHTS_0 = keep.w; }
      if (part === 'Head' && name === 'sol' && p.hi[1] > 2) hang(g, 'tuft', J.head, (q) => 0.45 * ramp(1.98, 2.2, q[1]) * ramp(0, 0.2, q[2]));
      if (cfg.recell?.[part]) { const [c, r] = cfg.recell[part]; for (let i = 0; i < g.TEXCOORD_0.length; i += 2) { g.TEXCOORD_0[i] = (c + 0.5) / 8; g.TEXCOORD_0[i + 1] = (r + sat((g.TEXCOORD_0[i + 1] * 4) % 1)) / 4; } }
      body.push(g);
    }
  }
  if (!skinPiece) throw new Error(`${name}: face surface not found`);
  for (const { cape, ...g } of cfg.ornaments(J)) body.push(cape ? hang(g, 'cape', J.chest) : g); for (const n of root.listNodes()) if (n.getMesh()) n.dispose();
  const image = material.getBaseColorTexture(), { data, info } = await sharp(image.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) { const px = i / 3, x = px % info.width, y = Math.floor(px / info.width), c = Math.floor(x / info.width * 8), r = Math.floor(y / info.height * 4), [h, s, l] = cfg.dye(c, r, ...rgbToHsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255)), q = hslToRgb(((h % 360) + 360) % 360, sat(s), sat(l)); for (let k = 0; k < 3; k++) data[i + k] = q[k] * 255; }
  image.setImage(new Uint8Array(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer())).setMimeType('image/png').setURI('');
  material.setName('traveller').setRoughnessFactor(0.78).setMetallicFactor(0).setDoubleSided(false);
  const add = (id, g, m) => holder.addChild(doc.createNode(id).setSkin(skin).setMesh(doc.createMesh(id).addPrimitive(writePrimitive(doc, buffer, g, m))));
  const merged = join(body); add(`${name}_body`, simplifyGeometry(merged, 0.85, 0.0015), material); add(`${name}_face`, facePatches(skinPiece, J.head), doc.createMaterial('face').setAlphaMode('BLEND').setRoughnessFactor(0.4));
  for (const a of root.listAnimations()) a.dispose(); await doc.transform(prune({ keepLeaves: true, keepAttributes: true }), dedup()); await io.write(path.join(out, `${name}.glb`), doc);
  console.log(`character ${name}: ${merged.indices.length / 3} triangles before simplification, ${skin.listJoints().length} joints`);
}

/** One clip library on the shared Rig_Medium skeleton. Only the hips may translate; everything else is rotation. */
export const CLIPS = {
  General: { Idle_A: 'idle', Idle_B: 'idleLook', Interact: 'interact', PickUp: 'pickup', Hit_A: 'flinch' },
  MovementBasic: { Walking_A: 'walk', Running_A: 'run', Running_B: 'sprint', Jump_Start: 'jumpStart', Jump_Idle: 'jumpLoop', Jump_Land: 'land' },

  Simulation: { Cheering: 'cheer', Waving: 'wave', Sit_Floor_Down: 'sitDown', Sit_Floor_Idle: 'sit', Sit_Floor_StandUp: 'sitUp', Lie_StandUp: 'wake' },
  Tools: { Holding_A: 'holding' },
};
