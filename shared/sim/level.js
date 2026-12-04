import { Terrain } from './terrain.js';

/** Expand a level JSON: resolve zone-relative coordinates and ground-snapped heights, and index entities. */
export function loadLevel(json) {
  if (json.schema !== 1) throw new Error(`unsupported level schema ${json.schema}`);
  const terrain = new Terrain(json.terrain);
  const zones = Object.fromEntries(json.zones.map((z) => [z.id, z]));
  const place = (zone, p) => {
    if (!p) return p;
    const o = zone ? zones[zone].origin : [0, 0, 0], x = o[0] + p[0], z = o[2] + p[2];
    const y = typeof p[1] === 'string' ? terrain.height(x, z) + Number(p[1].slice(1) || 0) : o[1] + p[1]; // "g0.3" = ground + 0.3
    return [x, y, z];
  };
  const resolve = (e) => {
    const out = { ...e, pos: place(e.zone, e.pos) };
    for (const k of ['a', 'b', 'look', 'from', 'to']) if (Array.isArray(e[k])) out[k] = place(e.zone, e[k]);
    if (e.spawn) out.spawn = e.spawn.map((p) => place(e.zone, p));
    if (e.points) out.points = e.points.map((p) => place(e.zone, p));
    if (e.shots) out.shots = e.shots.map((s) => ({ ...s, from: place(e.zone, s.from), to: place(e.zone, s.to), look: place(e.zone, s.look), lookTo: place(e.zone, s.lookTo ?? s.look) }));
    return out;
  };
  const entities = json.entities.map(resolve), byId = new Map();
  entities.forEach((e, i) => { if (byId.has(e.id)) throw new Error(`duplicate entity id ${e.id}`); e.index = i; byId.set(e.id, e); });
  const known = (id) => byId.has(id.replace('!', ''));
  for (const e of entities) for (const k of ['when', 'in', 'requires', 'reset', 'power', 'slow', 'obelisks'])
    for (const ref of [e[k]].flat().filter(Boolean)) if (!known(ref)) throw new Error(`${e.id}.${k} references unknown entity ${ref}`);
  return {
    id: json.id, version: json.version, title: json.title, json, terrain, zones, entities, byId, place,
    statics: (json.statics ?? []).map(resolve), blocks: (json.blocks ?? []).map(resolve), trails: (json.trails ?? []).map(resolve), barriers: (json.barriers ?? []).map(resolve),
    cinematics: Object.fromEntries((json.cinematics ?? []).map((c) => [c.id, resolve(c)])), objectives: json.objectives,
    checkpoints: entities.filter((e) => e.type === 'checkpoint').sort((a, b) => a.order - b.order),
  };
}

// Conservative collision shapes for kit models, in unscaled model space: [type, ...dims, centreY]
export const MODEL_COLLIDERS = {
  Rock_Medium_1: ['hull', 1.25, 1.05, 1.15, 0.85], Rock_Medium_2: ['hull', 1.2, 0.9, 0.95, 0.85], Rock_Medium_3: ['hull', 1.35, 1.05, 1.3, 0.85],
  CommonTree: ['cyl', 0.36, 2.5, 2.2], Pine: ['cyl', 0.34, 2.5, 2.2], TwistedTree: ['cyl', 0.62, 3, 2.6], DeadTree: ['cyl', 0.4, 2.5, 2.2],
  Corner_Exterior_Brick: ['cyl', 0.36, 1.5, 1.5], Chest_Wood: ['box', 0.55, 0.4, 0.4, 0.4], Crate_Wooden: ['box', 0.45, 0.45, 0.45, 0.45], Barrel: ['cyl', 0.42, 0.55, 0.55],
  Wall_UnevenBrick_Straight: ['box', 1, 1.55, 0.2, 1.55],
};
export const modelCollider = (m) => MODEL_COLLIDERS[m] ?? MODEL_COLLIDERS[m.replace(/_\d+$/, '')];
