import { hash2, noise2, rng } from './noise.js';

/** Distance from a point to the nearest authored trail polyline. */
export function trailDistance(level, x, z) {
  let best = 1e9;
  for (const t of level.trails) for (let i = 1; i < t.points.length; i++) {
    const a = t.points[i - 1], b = t.points[i], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2));
    best = Math.min(best, Math.hypot(x - a[0] - dx * k, z - a[2] - dz * k) - t.width);
  }
  return best;
}
/** True when decoration at (x,z) would collide with gameplay: trails, puzzle pieces, blocks, water, pits. */
export function isReserved(level, x, z, pad = 0, clearings = true) {
  const near = (p, hx, hz) => Math.abs(x - p[0]) < hx + pad && Math.abs(z - p[2]) < hz + pad;
  if (clearings) for (const c of level.json.clearings ?? []) if (Math.hypot(x - c[0], z - c[1]) < c[2] + pad) return true;
  for (const b of level.blocks) if (near(b.pos, Math.hypot(b.half[0], b.yaw ? b.half[2] : 0) + 0.3, (b.yaw ? Math.hypot(b.half[0], b.half[2]) : b.half[2]) + 0.3)) return true;
  for (const e of level.entities) {
    if (e.type === 'water') { if (near(e.pos, e.half[0] - 1, e.half[2] - 0.4) && level.terrain.height(x, z) < (e.levels ? e.levels[1] : e.pos[1]) + 0.25) return true; }
    else if (e.type === 'mover') { for (const p of [e.a, e.b]) if (near(p, e.half[0] + 0.5, e.half[2] + 0.5)) return true; }
    else if (e.type === 'solid') { if (near(e.pos, e.half[0] + 0.3, (e.shape === 'cylinder' ? e.half[0] : e.half[2]) + 0.3)) return true; }
    else if (['plate', 'target', 'lever', 'obelisk', 'carryable', 'checkpoint', 'reveal', 'coop'].includes(e.type) && near(e.pos, 1.4, 1.4)) return true;
  }
  return trailDistance(level, x, z) < pad;
}

const DEAD = ['DeadTree_2', 'DeadTree_5', 'DeadTree_2', 'DeadTree_5', 'DeadTree_2'];
const FAMILY = [['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5'], ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5'], ['TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3', 'TwistedTree_4', 'TwistedTree_5']];
/** Deterministic forest. Shared because trees near the path are solid. Memoised per level. */
export function scatterTrees(level) {
  if (level._trees) return level._trees;
  const t = level.terrain, out = [], r = rng(t.seed * 7 + 3), step = 4.4, n = [0, 1, 0];
  for (let z = t.minZ + 3; z < t.minZ + (t.nz - 1) * t.cell - 3; z += step) for (let x = t.minX + 3; x < t.minX + (t.nx - 1) * t.cell - 3; x += step) {
    const px = x + (r() - 0.5) * step * 0.9, pz = z + (r() - 0.5) * step * 0.9, pick = r(), size = r(), yaw = r() * 360;
    const v = t.valley(pz), edge = Math.abs(px - v.x) - v.w;
    const density = edge < -4 ? 0.07 : edge < 1 ? 0.28 : edge < 5 ? 0 : edge < 30 ? 0.82 : 0.6;
    if (hash2(Math.round(px * 10), Math.round(pz * 10), t.seed) > density * (0.75 + 0.5 * noise2(px * 0.05, pz * 0.05, 91))) continue;
    if (t.normal(px, pz, n)[1] < 0.74) continue;
    if (edge < 5 && isReserved(level, px, pz, 3.4)) continue;
    if (isReserved(level, px, pz, 0.6)) continue;
    const grove = noise2(px * 0.022, pz * 0.022, 47), fam = level.json.look?.trees === 'alpine' ? (pick > 0.93 ? DEAD : FAMILY[1]) : FAMILY[edge > 14 && grove > -0.1 ? 1 : pick < 0.12 && edge > 5 ? 2 : grove > 0.35 ? 1 : 0]; // a snowy chapter grows pines and the odd bare tree
    out.push({ model: fam[Math.floor(pick * 4.999)], pos: [px, t.height(px, pz) - 0.12, pz], yaw, scale: (fam === FAMILY[2] ? 0.8 : 1.15) + size * 0.75, edge });
  }
  return (level._trees = out);
}

/** Loose boulders along the valley sides. Shared, like the trees, because players can reach and stand on them. */
export function scatterRocks(level) {
  if (level._rocks) return level._rocks;
  const t = level.terrain, out = [], r = rng(t.seed * 13 + 5), step = 9, n = [0, 1, 0];
  for (let z = t.minZ + 4; z < t.minZ + (t.nz - 1) * t.cell - 4; z += step) for (let x = t.minX + 4; x < -t.minX - 4; x += step) {
    const px = x + (r() - 0.5) * step, pz = z + (r() - 0.5) * step, keep = r(), size = r(), pick = r(), yaw = r() * 360, v = t.valley(pz), edge = Math.abs(px - v.x) - v.w;
    if (keep > 0.42 || edge < -3.2 || t.normal(px, pz, n)[1] < 0.7 || isReserved(level, px, pz, 1.6)) continue;
    const scale = 0.25 + size * 0.7, h = t.height(px, pz), q = scale * 1.8; if ([[q, 0], [-q, 0], [0, q], [0, -q]].some(([a, b]) => Math.abs(t.height(px + a, pz + b) - h) > scale * 0.6)) continue; // never perched on an edge
    out.push({ model: pick < 0.5 ? 'Rock_Medium_1' : 'Rock_Medium_3', pos: [px, t.height(px, pz) - 0.12 - scale * 0.15, pz], yaw, scale });
  }
  return (level._rocks = out);
}
