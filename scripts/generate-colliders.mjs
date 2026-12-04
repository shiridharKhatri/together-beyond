// Collision hulls taken from the real kit meshes, one per connected piece, so what stops you is what you see.
// Run after the kits change: node scripts/generate-colliders.mjs
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { PUBLIC, ROOT } from './lib/util.mjs';
import { createIO, readPrimitive } from './lib/models.mjs';

const SOLID = { 'vegetation/nature.glb': /^Rock_Medium_\d$/, 'environments/ruins.glb': /^(Prop_Brick\d|Prop_Wagon|Prop_Crate)$/, 'props/props.glb': /^(Bench|Vase_\d|Vase_Rubble_Medium|Barrel|Crate_Wooden|Chest_Wood|Cauldron|Stool)$/ };
const io = await createIO(), out = {};
for (const [file, want] of Object.entries(SOLID)) for (const node of (await io.read(path.join(PUBLIC, file))).getRoot().listNodes()) {
  if (!node.getMesh() || !want.test(node.getName())) continue;
  const pts = [], tris = []; for (const p of node.getMesh().listPrimitives()) { const g = readPrimitive(p, ['POSITION'], node.getWorldMatrix()), o = pts.length; for (let i = 0; i < g.POSITION.length; i += 3) pts.push([g.POSITION[i], g.POSITION[i + 1], g.POSITION[i + 2]]); for (const i of g.indices) tris.push(i + o); }
  const parent = pts.map((_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, seen = new Map(); pts.forEach((p, i) => { const k = p.map((v) => Math.round(v * 500)).join(); if (seen.has(k)) parent[find(i)] = find(seen.get(k)); else seen.set(k, i); }); for (let i = 0; i < tris.length; i += 3) { parent[find(tris[i + 1])] = find(tris[i]); parent[find(tris[i + 2])] = find(tris[i]); }
  const parts = new Map(); for (const i of seen.values()) { const r = find(i); if (!parts.has(r)) parts.set(r, []); parts.get(r).push(pts[i]); }
  let hulls = [...parts.values()].filter((c) => { const s = [0, 1, 2].map((a) => Math.max(...c.map((p) => p[a])) - Math.min(...c.map((p) => p[a]))); return c.length > 5 && Math.max(...s) > 0.25 && Math.min(...s) > 0.02; });
  if (!/^Rock/.test(node.getName()) || !hulls.length) hulls = [[...seen.values()].map((i) => pts[i])]; // man-made props: one hull is close enough
  // keep the extreme point along 42 directions: a tight hull with few vertices
  const dirs = []; for (let i = 0; i < 42; i++) { const y = 1 - (i + 0.5) / 21, r = Math.sqrt(1 - y * y), a = i * 2.399963; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  out[node.getName()] = hulls.map((c) => [...new Set(dirs.map((d) => c.reduce((b, p) => (p[0] * d[0] + p[1] * d[1] + p[2] * d[2] > b[0] * d[0] + b[1] * d[1] + b[2] * d[2] ? p : b))))].flatMap((p) => p.map((v) => +v.toFixed(3))));
}
await fs.writeFile(path.join(ROOT, 'shared/level-data/model-hulls.json'), JSON.stringify(out) + '\n');
for (const [k, h] of Object.entries(out)) console.log(k, h.map((p) => p.length / 3).join('+'), 'points');
