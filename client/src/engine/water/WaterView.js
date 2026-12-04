import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, dot, equirectUV, float, fract, max, mix, normalize, oneMinus, positionLocal, positionWorld, pow, reflect, sin, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { waterLevel } from '@tb/shared/sim/movers.js';
import { env, fogAmount, fogColor, noiseTex, rgb, smoothstep } from '../rendering/shared-nodes.js';

const STYLE = {
  river: { shallow: '#4fa596', deep: '#12505c', speed: 1, foam: 1, clarity: 1.5 }, pond: { shallow: '#5fa58a', deep: '#154a4d', speed: 0.18, foam: 0.35, clarity: 1.9 }, cave: { shallow: '#4fb0b8', deep: '#0f3a52', speed: 0.12, foam: 0.3, clarity: 2.4 },
};

function waterMaterial({ style, flow, simple, flood, hdr }) {
  const s = STYLE[style] ?? STYLE.river, m = new THREE.MeshBasicNodeMaterial({ name: `water-${style}`, transparent: true, depthWrite: false, fog: false });
  const depth = attribute('depth', 'float').add(flood), f = vec2(flow[0], flow[1]).normalize().mul(s.speed), xz = positionWorld.xz, view = normalize(cameraPosition.sub(positionWorld)), dist = cameraPosition.sub(positionWorld).length();
  // two-phase flow so the pattern never stretches
  const p = time.mul(0.32), a = fract(p), b = fract(p.add(0.5)), w = abs(a.mul(2).sub(1));
  // sample in flow space, stretched along the current
  const along = dot(xz, vec2(f.x, f.y).normalize()), across = dot(xz, vec2(f.y.negate(), f.x).normalize()), q = vec2(along.mul(style === 'river' ? 0.42 : 1), across), v = s.speed;
  const wave = (k, sc) => texture(noiseTex, q.mul(sc).sub(vec2(k.mul(v * sc * 3.2), 0))), n1 = mix(wave(a, 0.17), wave(b, 0.17).yzxw, w), n2 = mix(wave(a, 0.05), wave(b, 0.05), w), n3 = mix(wave(a, 0.52), wave(b, 0.52), w);
  const slope = vec2(n1.r.sub(0.5).mul(0.55).add(n2.g.sub(0.5).mul(0.5)).add(n3.b.sub(0.5).mul(0.22)), n1.g.sub(0.5).mul(0.55).add(n2.r.sub(0.5).mul(0.5)).add(n3.g.sub(0.5).mul(0.22))).mul(smoothstep(140, 10, dist).mul(0.75).add(0.25));
  const n = normalize(vec3(slope.x, 1, slope.y)), fres = pow(oneMinus(max(dot(n, view), 0)), 4).mul(0.6).add(0.03);
  const t = oneMinus(clamp(depth.div(s.clarity), 0, 1)), body = mix(rgb(s.deep), rgb(s.shallow), t.mul(t)).mul(n2.r.mul(0.5).add(0.75));
  const r = reflect(view.negate(), n), sky = mix(vec3(0.5, 0.68, 0.7), vec3(0.2, 0.42, 0.62), clamp(r.y, 0, 1)).mul(mix(float(1), float(0.16), env.cave));
  const glint = pow(max(dot(r, env.sunDir), 0), 220).mul(2.6).add(pow(max(dot(r, env.sunDir), 0), 24).mul(0.22)).mul(oneMinus(env.cave));
  const lines = smoothstep(0.62, 0.9, n1.g.mul(0.62).add(n3.r.mul(0.42)).add(n2.r.mul(0.12))).mul(s.foam), shore = smoothstep(0.42, 0.02, depth.add(n1.r.sub(0.5).mul(0.35)).add(sin(time.mul(1.3).add(xz.x.mul(0.6))).mul(0.04))), foam = clamp(shore.mul(0.7).add(lines.mul(0.45)), 0, 1);
  const reflection = simple ? sky : mix(sky, texture(hdr, equirectUV(r)).rgb.mul(oneMinus(env.cave.mul(0.85))), 0.68);
  let c = mix(body, reflection, fres).add(vec3(env.sunColor).mul(glint)); c = mix(c, vec3(0.9, 0.96, 0.95).mul(oneMinus(env.cave.mul(0.6))), foam);
  const alpha = clamp(mix(float(0.28), float(0.94), smoothstep(0, s.clarity, depth)).add(fres).add(foam.mul(0.4)), 0, 1).mul(smoothstep(-0.02, 0.07, depth)), fg = fogAmount();
  m.colorNode = vec4(mix(c, fogColor(), fg), alpha); if (!simple) m.positionNode = positionLocal.add(vec3(0, sin(positionLocal.x.mul(0.7).add(time.mul(1.4))).mul(0.025).add(sin(positionLocal.z.mul(0.9).sub(time.mul(1.1))).mul(0.025)), 0));
  return m;
}

/** Falling sheet of water: streaks stretched down the fall, broken edges, foam at lip and base. `freeze` 0..1 turns it to ice. */
export function waterfallMesh({ width, height, bow = 1.2, seed = 0, terrain, pos = [0, 0, 0] }) {
  const g = new THREE.PlaneGeometry(width, height, 32, 26), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = g.attributes.uv.getX(i), t = 1 - g.attributes.uv.getY(i);
    const x = (u - 0.5) * width;
    // Follow each cross-section of the actual cliff from upstream into free fall.
    const crest = terrain ? terrain.height(pos[0] + x, pos[2] - 3) - pos[1] : 0.45 * Math.sin(7*u + seed);
    const fan = 0.78 + 0.28 * t + 0.05 * Math.sin(t * 9 + seed);
    const z = -3.2 + (3.2 + bow) * (1 - Math.exp(-t * 5)) + 0.22 * Math.sin(u * 23 + seed + t * 4);
    let y = crest - (height + crest) * t * t;
    if (terrain && t < 0.45) y = Math.max(y, terrain.height(pos[0]+x*fan, pos[2]+z)-pos[1]+0.04);
    p.setXYZ(i, x * fan + 0.35 * Math.sin(t * 5 + seed), y, z);
  }
  g.computeVertexNormals();
  const freeze = uniform(0), m = new THREE.MeshBasicNodeMaterial({ name: 'waterfall', transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }), u = uv(), fall = time.mul(0.62).mul(oneMinus(freeze));
  const q = vec2(u.x.mul(width * 0.09).add(seed), u.y.mul(height * 0.022)), a = texture(noiseTex, q.mul(vec2(2.1, 1)).add(vec2(0, fall.mul(0.55)))), b = texture(noiseTex, q.mul(vec2(4.7, 2.2)).add(vec2(0.3, fall.mul(0.95))));
  const streak = a.r.mul(0.6).add(b.g.mul(0.5)), edge = smoothstep(0, 0.13, u.x.add(a.g.sub(0.5).mul(0.12))).mul(smoothstep(1, 0.87, u.x.add(b.r.sub(0.5).mul(0.12)))), base = smoothstep(0.24, 0, u.y), lip = smoothstep(0.93, 1, u.y);
  const white = clamp(smoothstep(0.46, 0.68, streak).add(base.mul(0.7)).add(lip.mul(0.3)), 0, 1), water = mix(vec3(0.32, 0.6, 0.64), vec3(0.93, 0.98, 1), white), ice = mix(vec3(0.5, 0.74, 0.92), vec3(0.95, 0.99, 1), smoothstep(0.35, 0.65, b.g));
  const lit = mix(water, ice, freeze).mul(oneMinus(env.cave.mul(0.45))); m.colorNode = vec4(mix(lit, fogColor(), fogAmount().mul(0.85)), edge.mul(smoothstep(0.33, 0.59, streak.add(base.mul(0.22)))).mul(mix(white.mul(0.55).add(0.35), float(0.96), freeze)).mul(smoothstep(1, 0.85, u.y)).mul(smoothstep(0, 0.09, u.y)));
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.userData.freeze = freeze; return mesh;
}

export class WaterView {
  constructor(level, graphics, hdr) {
    this.group = new THREE.Group(); this.group.name = 'water'; this.level = level; this.surfaces = []; const t = level.terrain;
    for (const e of level.entities.filter((x) => x.type === 'water')) {
      const y0 = e.levels ? e.levels[0] : e.pos[1], yMax = e.levels ? e.levels[1] : y0, step = e.half[0] > 40 ? 1.5 : 0.75, flood = uniform(0);
      const x0 = Math.max(t.minX + 0.5, e.pos[0] - e.half[0]), x1 = Math.min(-t.minX - 0.5, e.pos[0] + e.half[0]), z0 = e.pos[2] - e.half[2], z1 = e.pos[2] + e.half[2], nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), pos = [], dep = [], idx = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; pos.push(x - e.pos[0], 0, z - e.pos[2]); dep.push(y0 - t.height(x, z)); }
      const ok = (k) => dep[k] + (yMax - y0) > -0.5; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (ok(a) || ok(b) || ok(c) || ok(d)) idx.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx);
      const mesh = new THREE.Mesh(g, waterMaterial({ style: e.style, flow: e.flow ?? [0.6, 0.35], simple: graphics.water === 'simple', flood, hdr })); mesh.position.set(e.pos[0], y0, e.pos[2]); mesh.renderOrder = 2; mesh.name = e.id; this.group.add(mesh); this.surfaces.push({ e, mesh, y0, flood });
    }
    this.falls = (level.json.waterfalls ?? []).map((f, i) => { const m = waterfallMesh({ ...f, seed: i * 3.7, terrain: t }); m.position.set(...f.pos); m.rotation.y = (f.yaw ?? 0) * Math.PI / 180; this.group.add(m); return m; });
    // Whitewater boils disperse into overlapping rings at each plunge pool.
    for (const f of level.json.waterfalls ?? []) {
      const water = this.surfaces.find(({e}) => Math.abs(f.pos[0]-e.pos[0]) < e.half[0] && Math.abs(f.pos[2]+f.bow-e.pos[2]) < e.half[2]);
      if (!water) continue;
      const mat = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false});
      const noise = texture(noiseTex, positionWorld.xz.mul(0.32).add(time.mul(0.08))).g;
      const radius = uv().sub(0.5).length().add(noise.sub(0.5).mul(0.12));
      const rings = sin(radius.mul(55).sub(time.mul(3))).mul(0.5).add(0.5);
      mat.colorNode = vec4(0.71, 0.88, 0.84, smoothstep(0.49, 0.08, radius).mul(rings.mul(0.45).add(noise.mul(0.45))));
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(f.width*1.5, 5).rotateX(-Math.PI/2), mat);
      foam.position.set(f.pos[0], water.y0+0.055, f.pos[2]+f.bow+0.65);
      foam.renderOrder = 3; this.group.add(foam);
    }
    this.nextRing = 0;
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const radius = uv().sub(0.5).length();
    this.rings = Array.from({ length: 12 }, () => {
      const opacity = uniform(0);
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      const wave = smoothstep(0.07, 0.0, abs(radius.sub(0.4))).add(smoothstep(0.045, 0, abs(radius.sub(0.28))).mul(0.42));
      mat.colorNode = vec4(0.59, 0.88, 0.86, wave.mul(opacity));
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.visible = false; mesh.renderOrder = 4; this.group.add(mesh);
      return { mesh, opacity, age: 0, power: 0 };
    });
  }
  ripple(x, y, z, power) {
    const ring = this.rings[this.nextRing++ % this.rings.length];
    ring.mesh.position.set(x, y + 0.06, z); ring.mesh.visible = true;
    ring.age = 0; ring.power = power;
  }
  update(states, tick, dt) {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += dt;
      ring.mesh.visible = ring.age < 1.35;
      ring.opacity.value = (1 - Math.min(1, ring.age / 1.35)) * ring.power;
      ring.mesh.scale.setScalar(0.27 + ring.age * (1.4 + ring.power));
    }
    for (const s of this.surfaces) if (s.e.levels && states) { const y = waterLevel(s.e, states.get(s.e.id), tick); s.mesh.position.y = y; s.flood.value = y - s.y0; } }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.group.removeFromParent(); }
}
