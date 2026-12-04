import { clamp, fbm2, lerp, noise2, smoothstep } from './noise.js';

/** Seeded valley terrain authored by key points along z plus local features. One instance is shared by physics and rendering. */
export class Terrain {
  constructor(spec) {
    Object.assign(this, { spec, seed: spec.seed, minX: spec.minX, minZ: spec.minZ, cell: spec.cell });
    this.nx = Math.round((spec.maxX - spec.minX) / spec.cell) + 1;
    this.nz = Math.round((spec.maxZ - spec.minZ) / spec.cell) + 1;
    this.keys = [...spec.valley].sort((a, b) => a[0] - b[0]);
    this.heights = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.heights[j * this.nx + i] = this.evaluate(this.minX + i * this.cell, this.minZ + j * this.cell);
  }

  /** Valley centre x, floor height and half width at z. */
  valley(z) {
    const k = this.keys;
    if (z <= k[0][0]) return { x: k[0][1], y: k[0][2], w: k[0][3] };
    for (let i = 1; i < k.length; i++) if (z <= k[i][0]) {
      const a = k[i - 1], b = k[i], t = (z - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t);
      return { x: lerp(a[1], b[1], s), y: lerp(a[2], b[2], t), w: lerp(a[3], b[3], s) };
    }
    const l = k[k.length - 1]; return { x: l[1], y: l[2], w: l[3] };
  }

  riverCentre(f, x) { return f.z + f.wobble * noise2(x * 0.035, f.z * 0.1, this.seed + 5) * smoothstep(8, 30, Math.abs(x - f.x)); }

  evaluate(x, z) {
    const v = this.valley(z), s = this.seed;
    const d = Math.abs(x - v.x) + noise2(x * 0.11, z * 0.11, s + 1) * 1.3 + noise2(x * 0.31, z * 0.31, s + 2) * 0.35;
    const floor = v.y + fbm2(x * 0.06, z * 0.06, s, 3) * 0.55 * smoothstep(2, 9, d);
    // Walls stand up sharply from the floor and round off at the top, so nobody can scramble out of the valley.
    const k = 1 - Math.max(0, Math.min(1, (d - v.w) / 6)), rim = 1 - k * k * k, far = smoothstep(v.w + 5, v.w + 46, d);
    let h = floor + rim * (11 + fbm2(x * 0.045, z * 0.045, s + 3, 4) * 7) + far * (16 + fbm2(x * 0.02, z * 0.02, s + 4, 4) * 20);
    const end = Math.max(smoothstep(this.spec.endMaxZ, this.spec.endMaxZ + 7, z), smoothstep(-this.spec.endMinZ, -this.spec.endMinZ + 7, -z));
    h += end * (13 + noise2(x * 0.08, z * 0.08, s + 6) * 4);
    for (const f of this.spec.features) h = this.feature(f, h, x, z);
    return h;
  }

  feature(f, h, x, z) {
    switch (f.type) {
      case 'disc': { const r = Math.hypot(x - f.x, z - f.z); return lerp(f.y, h, smoothstep(f.r, f.r + f.falloff, r)); }
      case 'mound': { const r = Math.hypot(x - f.x, z - f.z); return h + f.h * (1 - smoothstep(f.r * 0.25, f.r, r)); }
      case 'river': { const r = Math.abs(z - this.riverCentre(f, x)); return lerp(Math.min(h, f.bed + noise2(x * 0.3, z * 0.3, this.seed) * 0.3), h, smoothstep(f.halfWidth - f.bank, f.halfWidth, r) ** 0.7); }
      case 'pit': case 'block': {
        const e = Math.max(Math.abs(x - f.x) - f.hx, Math.abs(z - f.z) - f.hz) + (f.rough ?? 0) * noise2(x * 0.4, z * 0.4, this.seed + 9);
        const k = 1 - smoothstep(0, f.edge, e);
        if (f.type === 'block') return h + f.dy * k * (1 + 0.18 * noise2(x * 0.2, z * 0.2, this.seed + 8));
        const target = f.y + (f.noise ?? 0) * noise2(x * 0.15, z * 0.15, this.seed + 7);
        return lerp(h, Math.min(h, target), k);
      }
      default: return h;
    }
  }

  at(i, j) { return this.heights[clamp(j, 0, this.nz - 1) * this.nx + clamp(i, 0, this.nx - 1)]; }
  /** Height on the actual collision triangles (same diagonal Rapier uses). */
  height(x, z) {
    const u = clamp((x - this.minX) / this.cell, 0, this.nx - 1.0001), w = clamp((z - this.minZ) / this.cell, 0, this.nz - 1.0001);
    const i = Math.floor(u), j = Math.floor(w), fx = u - i, fz = w - j;
    const h00 = this.at(i, j), h10 = this.at(i + 1, j), h01 = this.at(i, j + 1), h11 = this.at(i + 1, j + 1);
    return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }
  normal(x, z, out = [0, 1, 0]) {
    const e = this.cell, dx = this.height(x - e, z) - this.height(x + e, z), dz = this.height(x, z - e) - this.height(x, z + e);
    const l = Math.hypot(dx, 2 * e, dz); out[0] = dx / l; out[1] = 2 * e / l; out[2] = dz / l; return out;
  }
}
