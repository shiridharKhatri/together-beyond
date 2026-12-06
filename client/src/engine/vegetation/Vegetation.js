import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, dot, float, max, mix, modelWorldMatrix, normalLocal, normalWorldGeometry as normalWorld, normalize, positionGeometry, positionLocal, positionWorld, pow, texture, uv, vec3, vec4 } from 'three/tsl';
import { noise2, rng } from '@tb/shared/sim/noise.js';
import { isReserved, scatterRocks, scatterTrees, trailDistance } from '@tb/shared/sim/scatter.js';
import { env, groundTint, noiseTex, rgb, windOffset, smoothstep } from '../rendering/shared-nodes.js';

const CELL = 12, SHADOW_LAYER = 2, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), N = new THREE.Vector3(), E = new THREE.Vector3();

/** Foliage shading: wrapped light, back-lit translucency toward the sun, tip brightening, per-instance hue drift, wind. */
function foliageMaterial(src, { wind = 0.2, height = 6, leaf = true, name, tint = '#ffffff', ground = false, flat = null, snow = 0 }) {
  const m = new THREE.MeshStandardNodeMaterial({ name, side: leaf ? THREE.DoubleSide : THREE.FrontSide }); m.roughness = 0.85; m.metalness = 0;
  const map = src.map; if (map) map.anisotropy = 4;
  const t = map ? texture(map, uv()) : vec4(vec3(src.color), 1), col = attribute('iColor', 'vec3');
  if (leaf) { m.alphaTest = 0.4; m.alphaToCoverage = true; }
  const h = positionGeometry.y.div(height).clamp(0, 1), shade = leaf ? mix(float(0.55), float(1.22), smoothstep(0.1, 1, h)) : float(1);
  const v = texture(noiseTex, positionWorld.xz.mul(0.09).add(positionWorld.y.mul(0.07))).g.mul(0.5).add(0.76);
  let base = (flat ? rgb(flat) : t.rgb).mul(vec3(...(flat ? [1, 1, 1] : Array.isArray(tint) ? tint : new THREE.Color(tint).toArray()))).mul(col).mul(shade).mul(leaf ? v : float(1));
  if (ground) base = mix(groundTint(positionWorld.xz).mul(0.9), base, smoothstep(0, 0.45, h));
  if (snow) base = mix(base, vec3(0.78, 0.82, 0.88), smoothstep(0.35, 0.85, normalWorld.y).mul(snow)); /* snow settles on whatever faces the sky */
  m.colorNode = vec4(base, leaf ? t.a : 1);
  if (src.normalMap) { m.normalMap = src.normalMap; }
  if (leaf) {
    const view = normalize(cameraPosition.sub(positionWorld)), back = pow(max(dot(view.negate(), env.sunDir), 0), 3);
    m.emissiveNode = base.mul(vec3(env.sunColor)).mul(back.mul(0.62).add(0.05)).mul(float(1).sub(env.cave));
    // soft canopy normals: leaf cards light as a rounded volume rather than as flat planes
    const round = normalize(mix(normalWorld, normalize(vec3(positionGeometry.x, positionGeometry.y.sub(height * 0.45), positionGeometry.z)), 0.65)); m.normalNode = round.transformDirection(cameraViewMatrix);
  }
  m.positionNode = positionLocal.add(windOffset(vec3(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz), pow(h, 1.6), float(wind)));
  return m;
}

/** One model (possibly several materials) drawn as instances, refilled from cells that are near and roughly in view. */
class Layer {
  constructor(group, node, { max, distance, shadow = false, materials, near = 0 }) {
    Object.assign(this, { max, distance, near, meshes: [] });
    this.colors = new Float32Array(max * 3); this.matrices = new THREE.InstancedBufferAttribute(new Float32Array(max * 16), 16); // deliberately not DynamicDrawUsage: three re-uploads dynamic attributes in every pass of every frame, changed or not
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colors, 3);
    node.traverse((o) => {
      if (!o.isMesh) return;
      const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) if (o.geometry.attributes[k]) g.setAttribute(k, o.geometry.attributes[k]); g.setIndex(o.geometry.index); g.setAttribute('iColor', this.colorAttr);
      const m = new THREE.InstancedMesh(g, materials(o), max); m.instanceMatrix = this.matrices; m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; this.meshes.push(m); group.add(m);
      if (m.material.alphaTest > 0) m.renderOrder = 1; // cut-outs last: tile-based GPUs can only reject hidden pixels behind geometry that does not discard
    });
    this.count = 0;
  }
  begin() { this.count = 0; }
  push(mat, off, col, coff) { if (this.count >= this.max) return false; this.matrices.array.set(mat.subarray(off, off + 16), this.count * 16); this.colors.set(col.subarray(coff, coff + 3), this.count * 3); this.count++; return true; }
  append(cell, wanted = cell.n) {
    const count = Math.min(wanted, this.max - this.count);
    if (!count) return;
    this.matrices.array.set(cell.m.subarray(0, count * 16), this.count * 16);
    this.colors.set(cell.c.subarray(0, count * 3), this.count * 3);
    this.count += count;
  }
  end() { for (const m of this.meshes) { m.count = this.count; m.visible = this.count > 0; } this.matrices.clearUpdateRanges(); this.colorAttr.clearUpdateRanges(); if (this.count) { this.matrices.addUpdateRange(0, this.count * 16); this.colorAttr.addUpdateRange(0, this.count * 3); this.matrices.needsUpdate = this.colorAttr.needsUpdate = true; } }
}

/** Grass blades: a light custom clump, coloured from the same ground tint as the terrain beneath it. */
function bladeClump(distant = false) {
  const pos = [], nor = [], uvs = [], idx = [], r = rng(99);
  for (let b = 0; b < 7; b++) {
    const a = b / 7 * 6.28 + r(), d = 0.05 + r() * 0.2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.34 + r() * 0.36, w = 0.026 + r() * 0.016, lean = 0.1 + r() * 0.2, ya = r() * 6.28, cx = Math.cos(ya), cz = Math.sin(ya), base = pos.length / 3;
    for (const [t, k] of (distant ? [[0, 1]] : [[0, 1], [0.55, 0.72]] )) for (const s of [-1, 1]) { pos.push(x + cx * w * k * s + Math.cos(a) * lean * t * t, h * t, z + cz * w * k * s + Math.sin(a) * lean * t * t); nor.push(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4); uvs.push(s * 0.5 + 0.5, t); }
    pos.push(x + Math.cos(a) * lean, h, z + Math.sin(a) * lean); nor.push(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4); uvs.push(0.5, 1);
    if (distant) idx.push(base, base + 1, base + 2);
    else idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); return g;
}
function bladeMaterial(snowy = false) {
  const m = new THREE.MeshStandardNodeMaterial({ name: 'grass-blades', side: THREE.DoubleSide }); m.roughness = 0.9;
  const h = uv().y, col = attribute('iColor', 'vec3'), g = groundTint(positionWorld.xz), tip = g.mul(1.6).add(vec3(0.03, 0.035, 0.002)), base = mix(mix(g.mul(0.72), tip, smoothstep(0.05, 1, h)).mul(col), vec3(0.66, 0.71, 0.74), snowy ? 0.5 : 0); /* frosted under snow */
  m.colorNode = vec4(base, 1);
  const view = normalize(cameraPosition.sub(positionWorld)), back = pow(max(dot(view.negate(), env.sunDir), 0), 4);
  m.emissiveNode = base.mul(vec3(env.sunColor)).mul(back.mul(0.55).mul(h)).mul(float(1).sub(env.cave)); m.normalNode = normalize(vec3(0, 1, 0).add(normalLocal.mul(0.25))).transformDirection(cameraViewMatrix);
  m.positionNode = positionLocal.add(windOffset(vec3(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz), h.mul(h), float(0.3)));
  return m;
}

const ACCENTS = { // name: [per-cell attempts, wanted noise patch, distance, scale, wind, height]
  Fern_1: [5, (x, z) => noise2(x * 0.07, z * 0.07, 21) > 0.05, 62, [0.6, 0.6], 0.08, 0.8], Clover_1: [3, (x, z) => noise2(x * 0.1, z * 0.1, 22) > 0.2, 34, [0.28, 0.22], 0.05, 1.1],
  Plant_1_Big: [1.4, (x, z) => noise2(x * 0.09, z * 0.09, 23) > 0.1, 60, [0.4, 0.4], 0.08, 2.3], Flower_3_Group: [2.6, (x, z) => noise2(x * 0.055, z * 0.055, 24) > 0.22, 62, [0.3, 0.2], 0.12, 2], Flower_4_Group: [2.2, (x, z) => noise2(x * 0.055, z * 0.055, 25) > 0.25, 62, [0.28, 0.2], 0.12, 2.4],
  Grass_Common_Tall: [3.5, (x, z) => noise2(x * 0.05, z * 0.05, 26) > -0.1, 40, [0.4, 0.3], 0.16, 1.8], Grass_Wispy_Tall: [1.6, (x, z) => noise2(x * 0.05, z * 0.05, 27) > 0.1, 36, [0.45, 0.35], 0.16, 1.6],
  Mushroom_Common: [1.3, (x, z) => noise2(x * 0.12, z * 0.12, 28) > 0.15, 40, [0.5, 0.8], 0, 0.5], Pebble_Round_1: [4, (x, z) => trail(x, z) < 2.2, 34, [0.4, 0.5], 0, 0.1], Pebble_Square_1: [3, (x, z) => trail(x, z) < 2, 34, [0.4, 0.5], 0, 0.1],
  RockPath_Round_Thin: [1.6, (x, z) => trail(x, z) < -0.1, 40, [0.7, 0.5], 0, 0.2], RockPath_Square_Wide: [0.9, (x, z) => trail(x, z) < -0.4, 40, [0.6, 0.5], 0, 0.2],
  Bush_Common: [0.9, (x, z) => noise2(x * 0.06, z * 0.06, 29) > 0.02, 110, [0.6, 0.6], 0.06, 1.5], Bush_Common_Flowers: [0.5, (x, z) => noise2(x * 0.06, z * 0.06, 30) > 0.12, 110, [0.6, 0.5], 0.06, 1.5],
  Rock_Medium_1: [0, () => false, 150, [0, 0], 0, 2], Rock_Medium_3: [0, () => false, 150, [0, 0], 0, 2], // placed by scatterRocks, which physics shares
};
let trail = () => 99;
const WIDE = /Bush|Rock/, SNOWY = /^(Rock|Pebble|RockPath|Grass_Wispy|Bush_Common$)/;

export class Vegetation {
  constructor(level, kit, graphics, farHeight) {
    Object.assign(this, { level, graphics, farHeight, group: new THREE.Group(), cells: new Map(), layers: [], last: new THREE.Vector3(1e9, 0, 0), lastDir: new THREE.Vector3(), frustum: new THREE.Frustum() });
    trail = (x, z) => trailDistance(level, x, z); this.group.name = 'vegetation'; this.snowy = !!level.json.look?.snow;
    const cache = new Map(), q = graphics.vegetation, vd = graphics.viewDistance;
    const mats = (opt) => (o) => {
      const src = o.material, leaf = /Leaves|Leaf|Flowers|Grass/.test(src.name), key = `${src.name}|${opt.height}|${opt.wind}|${opt.flat}`;
      if (!cache.has(key)) cache.set(key, foliageMaterial(src, { ...opt, leaf, snow: (level.json.look?.snow ?? 0) * (leaf ? 0.75 : 0.9), name: src.name, wind: leaf ? opt.wind : opt.wind * 0.5, tint: TINT[src.name] ?? '#ffffff', ground: opt.ground && leaf }));
      return cache.get(key);
    };
    // trees with three levels of detail
    this.trees = { near: 22 * vd, mid: 60 * vd, far: 330 * vd, byModel: new Map() };
    for (const t of [...scatterTrees(level), ...this.farTrees()]) { if (!this.trees.byModel.has(t.model)) this.trees.byModel.set(t.model, []); this.trees.byModel.get(t.model).push(this.packTree(t)); }
    for (const [model, list] of this.trees.byModel) {
      const height = /Twisted/.test(model) ? 16 : /Pine/.test(model) ? 8 : 7.5, opt = { wind: /Twisted/.test(model) ? 0.35 : 0.3, height };
      list.lods = ['', '__L1', '__L2'].map((s, i) => this.add(new Layer(this.group, kit.get(model + s), { max: Math.min(list.length, [90, 220, 1200][i]), shadow: true, distance: 0, materials: mats(opt) })));
      list.lods.forEach((l, i) => l.meshes.forEach((m) => { if (m.renderOrder) m.renderOrder = 1 + i * 0.1; }));
      for (const m of [...list.lods[0].meshes, ...list.lods[2].meshes]) m.castShadow = false; // shadows come from a dedicated light proxy
      list.shadow = this.add(new Layer(this.group, kit.get(model + '__L2'), { max: 120, distance: 0, shadow: true, materials: mats(opt) })); for (const m of list.lods[1].meshes) m.castShadow = false; for (const m of list.shadow.meshes) m.layers.set(SHADOW_LAYER);
    }
    // ground cover
    this.accents = Object.entries(ACCENTS).map(([name, a], i) => ({ name, a, i, layer: this.add(new Layer(this.group, kit.get(name), { max: 1400, distance: a[2] * vd, shadow: WIDE.test(name) || /Plant_1_Big|Fern/.test(name), materials: mats({ wind: a[4], height: a[5], ground: /Grass/.test(name), flat: name === 'Bush_Common' ? '#4b7f30' : null }) })) }));
    for (const a of this.accents) if (kit.has(`${a.name}__L1`)) a.far = this.add(new Layer(this.group, kit.get(`${a.name}__L1`), { max: 900, distance: a.layer.distance, shadow: false, materials: mats({ wind: a.a[4], height: a.a[5], ground: false, flat: a.name === 'Bush_Common' ? '#4b7f30' : null }) }));
    const blades = new THREE.Mesh(bladeClump()); this.bladeLayer = this.add(new Layer(this.group, blades, { max: Math.round(26000 * q), distance: 42 * Math.min(1.2, vd + 0.1), materials: () => (this.bladeMat = bladeMaterial(this.snowy)) }));
    this.distantBlades = this.add(new Layer(this.group, new THREE.Mesh(bladeClump(true)), {
      max: this.bladeLayer.max, distance: this.bladeLayer.distance, materials: () => this.bladeMat
    }));
    this.bladeDensity = 8.4 * q * (level.json.look?.grass ?? 1); // under snow: sparse frosted grass, no flowers
  }
  add(l) { this.layers.push(l); return l; }
  packTree(t) {
    const r = rng(Math.round(t.pos[0] * 13 + t.pos[2] * 7)); M.compose(P.set(...t.pos), Q.setFromAxisAngle(UP, t.yaw * Math.PI / 180), S.setScalar(t.scale));
    const warm = noise2(t.pos[0] * 0.03, t.pos[2] * 0.03, 60); C.setHSL(0.21 + warm * 0.07, 0.35, 0.5).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(0.95 + r() * 0.35);
    return { pos: new THREE.Vector3(...t.pos), m: new Float32Array(M.elements), c: new Float32Array([C.r, C.g, C.b]), r: 6 * t.scale };
  }
  farTrees() {
    const out = [], r = rng(501), t = this.level.terrain; for (let i = 0; i < 1500; i++) { const z0 = t.minZ, z1 = t.minZ + (t.nz - 1) * t.cell, a = r() * 6.28, d = 95 + r() * 130, x = Math.cos(a) * d, z = (z0 + z1) / 2 + Math.sin(a) * (d + (z1 - z0) / 2 - 80); const inside = Math.abs(x) < -t.minX + 2 && z > z0 - 2 && z < z1 + 2; if (inside) continue; out.push({ model: r() < (this.snowy ? 1 : 0.7) ? `Pine_${1 + Math.floor(r() * 5)}` : `CommonTree_${1 + Math.floor(r() * 5)}`, pos: [x, this.farHeight(x, z) - 0.6, z], yaw: r() * 360, scale: 1.5 + r() * 1.3 }); } return out; }
  /** Deterministic contents of a cell, generated the first time it is seen. */
  cell(cx, cz, grass = false) {
    const key = (cx * 4096 + cz) * 2 + Number(grass); let c = this.cells.get(key); if (c) return c;
    const t = this.level.terrain, r = rng((cx + 500) * 7919 + (cz + 500) * 104729), n = [0, 1, 0], x0 = cx * CELL, z0 = cz * CELL, lists = new Map();
    const put = (id, x, z, y, s, yaw, tilt, color) => { if (!lists.has(id)) lists.set(id, { m: [], c: [] }); const l = lists.get(id); Q.setFromAxisAngle(UP, yaw); if (tilt) Q.premultiply((this.tiltQ ??= new THREE.Quaternion()).setFromUnitVectors(UP, N.set(n[0], n[1], n[2]).lerp(UP, 1 - tilt).normalize())); M.compose(P.set(x, y, z), Q, Array.isArray(s) ? S.set(s[0], s[1], s[0]) : S.setScalar(s)); l.m.push(...M.elements); l.c.push(...color); };
    const inside = (x, z) => x > t.minX + 1 && x < -t.minX - 1 && z > t.minZ + 1 && z < t.minZ + (t.nz - 1) - 1;
    const sample = () => { const x = x0 + r() * CELL, z = z0 + r() * CELL; if (!inside(x, z)) return null; t.normal(x, z, n); return [x, z, t.height(x, z)]; };
    if (!grass) for (const { name, a, i } of this.accents) {
      const want = this.snowy && !SNOWY.test(name) ? 0 : a[0] * (name.startsWith('Rock') ? 1 : 1.3) * (this.snowy && /Grass/.test(name) ? 0.35 : 1), k = Math.floor(want) + (r() < want % 1 ? 1 : 0);
      for (let j = 0; j < k; j++) {
        const s = sample(), z1 = r(), z2 = r(); if (!s || n[1] < (WIDE.test(name) ? 0.7 : 0.78) || !a[1](s[0], s[1])) continue;
        const wide = WIDE.test(name);
        if (isReserved(this.level, s[0], s[1], /Pebble|RockPath/.test(name) ? 0 : wide ? 1.4 : 0.5) && !(/Pebble|RockPath/.test(name) && trail(s[0], s[1]) < 0.4 && !isReserved(this.level, s[0], s[1], -5))) continue;
        const g = 0.85 + z2 * 0.35; put(i, s[0], s[1], s[2] - (name.startsWith('RockPath') ? 0.02 : 0.03), a[3][0] + z1 * a[3][1], z2 * 6.28, wide ? 0.4 : name.startsWith('RockPath') ? 1 : 0.7, [g, g, g * (0.92 + z1 * 0.1)]);
      }
    }
    if (!grass) for (const k of scatterRocks(this.level)) if (Math.floor(k.pos[0] / CELL) === cx && Math.floor(k.pos[2] / CELL) === cz) { const i = this.accents.find((a) => a.name === k.model).i, g = 0.92 + (k.yaw % 1) * 0.2; put(i, k.pos[0], k.pos[2], k.pos[1], k.scale, k.yaw * Math.PI / 180, 0, [g, g, g]); }
    const cave = this.level.json.cave, nBlades = Math.round(this.bladeDensity * CELL * CELL);
    for (let j = 0; grass && j < nBlades; j++) {
      const s = sample(), z1 = r(), z2 = r(); if (!s || n[1] < 0.8) continue;
      if (cave && s[1] > cave[0] - 2 && s[1] < cave[1] + 2) continue; const d = trail(s[0], s[1]) + noise2(s[0] * 0.45, s[1] * 0.45, 3) * 0.7; if (d < 0.25 + z1 * 0.9 || isReserved(this.level, s[0], s[1], -0.2, false)) continue;
      const patch = noise2(s[0] * 0.13, s[1] * 0.13, 12); if (z2 > 0.82 + patch * 0.5) continue;
      put('b', s[0], s[1], s[2] - 0.02, [0.95 + z1 * 0.5, (0.62 + z2 * 0.5 + patch * 0.35) * Math.min(1, 0.35 + d * 0.32)], z1 * 6.28, 0.6, [0.85 + z2 * 0.3, 0.88 + z2 * 0.26, 0.8 + z1 * 0.2]);
    }
    c = new Map([...lists].map(([k, l]) => [k, { m: new Float32Array(l.m), c: new Float32Array(l.c), n: l.c.length / 3 }])); this.cells.set(key, c); return c;
  }
  update(camera, budget = 3) {
    const p = camera.position; camera.getWorldDirection(E);
    if (!this.pending && p.distanceToSquared(this.last) < 2.2 && E.dot(this.lastDir) > 0.985) return;
    this.last.copy(p); this.lastDir.copy(E); this.pending = false;
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const sphere = this.sphere ??= new THREE.Sphere();
    for (const l of this.layers) l.begin();
    const T = this.trees;
    for (const list of T.byModel.values()) { for (const t of list) t.d = Math.hypot(t.pos.x - p.x, t.pos.z - p.z); list.sort((a, b) => a.d - b.d); } // near leaves first, so the depth test can skip shading the ones behind them
    for (const list of T.byModel.values()) for (const t of list) {
      const d = t.d; if (d > T.far) continue; if (d < this.graphics.shadowRadius + 14) list.shadow.push(t.m, 0, t.c, 0); sphere.center.copy(t.pos); sphere.center.y += t.r * 0.8; sphere.radius = t.r * 1.5 + 2;
      if (!this.frustum.intersectsSphere(sphere)) continue; const i = d < T.near ? 0 : d < T.mid ? 1 : 2; if (!list.lods[i].push(t.m, 0, t.c, 0) && i < 2) list.lods[i + 1].push(t.m, 0, t.c, 0);
    }
    const R = Math.ceil(112 * this.graphics.viewDistance / CELL), cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL), order = [];
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const x = (cx + i + 0.5) * CELL, z = (cz + j + 0.5) * CELL, d = Math.hypot(x - p.x, z - p.z); if (d < R * CELL && Math.abs(x) < 96 && z > -240 && z < 236) order.push([d, cx + i, cz + j, x, z]); }
    order.sort((a, b) => a[0] - b[0]); let made = 0;
    for (const [d, i, j, x, z] of order) {
      sphere.center.set(x, this.level.terrain.height(x, z) + 1, z); sphere.radius = CELL * 0.8 + 6; if (d > CELL * 1.5 && !this.frustum.intersectsSphere(sphere)) continue;
      const known = this.cells.has((i * 4096 + j) * 2); if (!known && made >= budget) { this.pending = true; continue; } if (!known) made++;
      const c = this.cell(i, j);
      for (const a of this.accents) if (d < a.layer.distance + CELL * 0.6) { const l = c.get(a.i), to = a.far && d > 20 ? a.far : a.layer; if (l) to.append(l); }
      if (d < this.bladeLayer.distance + CELL * 0.5) { const key = (i * 4096 + j) * 2 + 1;
        if (!this.cells.has(key)) {
          if (made >= budget) { this.pending = true; continue; }
          made++;
        }
        const l = this.cell(i, j, true).get('b'); if (l) { const keep = d < 20 ? 1 : d < 32 ? 0.65 : 0.4, n = Math.floor(l.n * keep); const layer = d < 24 ? this.bladeLayer : this.distantBlades;
          layer.append(l, Math.min(n, this.bladeLayer.max - this.bladeLayer.count - this.distantBlades.count)); } }
    }
    for (const l of this.layers) l.end();
  }
  prewarm(camera) { this.last.x = 1e9; this.update(camera, 1e9); }
  get loadedCells() { return this.cells.size; }
  dispose() { for (const l of this.layers) for (const m of l.meshes) { m.dispose(); m.geometry.dispose(); m.material.dispose(); } this.group.removeFromParent(); }
}
const TINT = { Leaves_NormalTree: [2.5, 2.05, 1.6], Leaves_TwistedTree: [1.75, 3.2, 1.9], Leaves_Pine: [1.5, 1.75, 1.9], Leaves: '#ffffff', Grass: '#ffffff' };
