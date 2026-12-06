import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, clamp, dot, float, max, mix, normalWorldGeometry as normalWorld, normalize, positionWorld, texture, triplanarTexture, vec2, vec3, vec4 } from 'three/tsl';
import { noise2, smoothstep as sstep } from '@tb/shared/sim/noise.js';
import { trailDistance } from '@tb/shared/sim/scatter.js';
import { COLORS, env, groundTint, noiseTex, rgb, smoothstep } from '../rendering/shared-nodes.js';

const CHUNK = 44;

/** Chunked terrain mesh over the exact physics heights, with five blended materials, plus a coarse backdrop beyond the edge. */
export class TerrainView {
  constructor(level, tex) {
    this.level = level; this.group = new THREE.Group(); this.group.name = 'terrain'; this.material = this.createMaterial(tex); this.chunks = [];
    const t = level.terrain;
    this.waters = level.entities.filter((e) => e.type === 'water');
    for (let j = 0; j < t.nz - 1; j += CHUNK) for (let i = 0; i < t.nx - 1; i += CHUNK) this.chunks.push(this.chunk(i, j, Math.min(CHUNK, t.nx - 1 - i), Math.min(CHUNK, t.nz - 1 - j)));
    this.group.add(...this.chunks, this.backdrop());
  }
  weights(x, z, y) { // r trail, g wetness, b cave rock, a forest floor
    const t = trailDistance(this.level, x, z) + noise2(x * 0.45, z * 0.45, 3) * 0.7; let wet = 0;
    for (const w of this.waters) if (Math.abs(x - w.pos[0]) < w.half[0] + 2 && Math.abs(z - w.pos[2]) < w.half[2] + 2) wet = Math.max(wet, 1 - sstep(0, 1.1, y - (w.levels ? w.levels[0] : w.pos[1])));
    const v = this.level.terrain.valley(z);
    const c = this.level.json.cave, cave = c ? sstep(c[0] - 4, c[0] + 3, z) * (1 - sstep(c[1] - 3, c[1] + 4, z)) * (1 - sstep(10, 14, y - 34)) : 0; return [1 - sstep(-0.5, 0.9, t), wet, cave, sstep(-5, 9, Math.abs(x - v.x) - v.w)];
  }
  chunk(i0, j0, w, h) {
    const t = this.level.terrain, n = (w + 1) * (h + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), wt = new Float32Array(n * 4), idx = [], nv = [0, 1, 0];
    for (let j = 0, k = 0; j <= h; j++) for (let i = 0; i <= w; i++, k++) {
      const x = t.minX + (i0 + i) * t.cell, z = t.minZ + (j0 + j) * t.cell, y = t.at(i0 + i, j0 + j);
      pos.set([x, y, z], k * 3); nor.set(t.normal(x, z, nv), k * 3); wt.set(this.weights(x, z, y), k * 4);
      if (i < w && j < h) { const a = k, b = k + 1, c = k + w + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    return this.mesh(pos, nor, wt, idx);
  }
  mesh(pos, nor, wt, idx) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('weights', new THREE.BufferAttribute(wt, 4)); g.setIndex(idx);
    const m = new THREE.Mesh(g, this.material); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; return m;
  }
  /** Distant hills: same height function on an 8 m grid, so ridgelines continue past the playable area. */
  backdrop() {
    const t = this.level.terrain, s = 8, x0 = -360, x1 = 360, z0 = t.minZ - 280, z1 = t.minZ + (t.nz - 1) * t.cell + 200, w = (x1 - x0) / s, h = Math.ceil((z1 - z0) / s), pos = [], idx = [];
    const inside = (x, z) => x > t.minX + 1 && x < -t.minX - 1 && z > t.minZ + 1 && z < t.minZ + (t.nz - 1) * t.cell - 1;
    this.farHeight = (x, z) => { const out = Math.max(Math.abs(x) - 90, z - 228, -232 - z, 0); return t.evaluate(x, z) + sstep(30, 230, out) * (34 + noise2(x * 0.012, z * 0.012, 77) * 46) - (out < 2 ? 0.6 : 0); };
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const x = x0 + i * s, z = z0 + j * s; pos.push(x, inside(x, z) ? this.farHeight(x, z) - 7 : this.farHeight(x, z), z); }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + i * s, z = z0 + j * s; if (inside(x, z) && inside(x + s, z + s) && inside(x + s, z) && inside(x, z + s)) continue; const a = j * (w + 1) + i, b = a + 1, c = a + w + 1; idx.push(a, c, b, b, c, c + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const wt = new Float32Array(pos.length / 3 * 4); for (let i = 3; i < wt.length; i += 4) wt[i] = 1; g.setAttribute('weights', new THREE.BufferAttribute(wt, 4));
    const m = new THREE.Mesh(g, this.material); m.matrixAutoUpdate = false; m.receiveShadow = false; return m;
  }
  createMaterial(tex) {
    const m = new THREE.MeshStandardNodeMaterial({ name: 'terrain' }), w = attribute('weights', 'vec4'), xz = positionWorld.xz;
    const near = (map, s) => texture(map, xz.mul(s)), n1 = texture(noiseTex, xz.mul(0.021)), n2 = texture(noiseTex, xz.mul(0.11));
    const grass = near(tex.grass, 0.42), path = near(tex.path, 0.36), dirt = near(tex.dirt, 0.3), cliff = triplanarTexture(texture(tex.cliff), null, null, float(0.13)), cliffFine = triplanarTexture(texture(tex.mossy), null, null, float(0.36));
    const slope = normalWorld.y, rock = max(smoothstep(0.83, 0.66, slope.add(n2.r.sub(0.5).mul(0.22))), smoothstep(0.3, 0.7, w.z.add(n2.g.sub(0.5).mul(0.5))));
    // detail textures also act as height so materials interlock instead of cross-fading
    const trail = float(1).sub(w.z).mul(smoothstep(0.35, 0.65, w.x.add(path.g.sub(0.5).mul(0.7)).add(n2.g.sub(0.5).mul(0.5)))), floor = smoothstep(0.45, 0.7, w.w.mul(0.62).add(n1.g.mul(0.55)).add(dirt.g.sub(0.5).mul(0.4)));
    const strata = texture(noiseTex, vec2(positionWorld.y.mul(0.07).add(n1.r.mul(0.3)), 0.37)).g, mossy = smoothstep(0.46, 0.84, slope.add(n1.r.sub(0.5).mul(0.7)).add(cliff.g.sub(0.5).mul(0.35))).mul(float(1).sub(w.z.mul(0.85)));
    const cGrass = groundTint(xz).mul(grass.rgb.mul(1.5).add(0.25)), cFloor = mix(rgb(COLORS.dirt), rgb(COLORS.moss), n2.r.mul(0.9)).mul(dirt.rgb.mul(1.5)).mul(0.85), cPath = rgb(COLORS.path).mul(path.rgb.mul(1.9)).mul(n1.b.mul(0.4).add(0.75));
    const cRock = mix(rgb(COLORS.rock).mul(strata.mul(0.7).add(0.62)).mul(cliff.rgb.mul(1.9).add(0.02)).mul(cliffFine.g.mul(0.8).add(0.6)), rgb(COLORS.moss).mul(cliffFine.g.mul(1.2).add(0.35)), mossy.mul(0.78));
    let c = mix(cGrass, cFloor, floor.mul(0.8)); c = mix(c, cPath, trail); c = mix(c, cRock, rock);
    const snow = this.level.json.look?.snow ?? 0; let snowMask = float(0);
    if (snow) { // snow lies on the ground and on the tops of rocks; trodden paths show through
      const flat = smoothstep(0.6, 0.86, slope.add(n2.b.sub(0.5).mul(0.3))), drift = n1.g.mul(0.7).add(grass.g.mul(0.3));
      snowMask = clamp(max(float(1).sub(rock), flat).mul(float(1).sub(trail.mul(0.6))).mul(snow), 0, 1);
      c = mix(c, mix(vec3(0.6, 0.67, 0.78), vec3(0.84, 0.86, 0.9), drift).add(n2.g.mul(0.04)), snowMask);
    }
    const wet = w.y.mul(0.9); c = mix(c, vec3(0.2, 0.18, 0.13).mul(dirt.rgb.mul(1.8)), smoothstep(0.45, 0.95, wet).mul(0.75)); c = c.mul(float(1).sub(wet.mul(0.35)));
    m.colorNode = vec4(c, 1);
    m.roughnessNode = clamp(mix(mix(float(0.96), float(0.7), snowMask), float(0.42), wet).sub(env.wet.mul(0.3)), 0.2, 1);
    const ng = texture(tex.grassN, xz.mul(0.42)).rgb.mul(2).sub(1), nd = texture(tex.dirtN, xz.mul(0.3)).rgb.mul(2).sub(1), nr = triplanarTexture(texture(tex.cliffN), null, null, float(0.13)).rgb.mul(2).sub(1);
    const flat = mix(ng, nd, max(trail, floor)), relief = mix(vec3(flat.x, 0, flat.y.negate()).mul(0.5), vec3(nr.x, nr.y, nr.x.mul(0.5)).mul(0.95), rock);
    m.normalNode = normalize(normalWorld.add(relief.sub(normalWorld.mul(dot(relief, normalWorld))))).transformDirection(cameraViewMatrix);
    m.metalness = 0; return m;
  }
  dispose() { this.group.traverse((o) => o.geometry?.dispose()); this.material.dispose(); }
}
