// Crafted puzzle geometry: things no downloaded kit provides (mechanisms, crystals, vines, giant caps).
import * as THREE from 'three/webgpu';
import { abs, float, mix, normalLocal, positionLocal, positionWorld, sin, texture, time, triplanarTexture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2, rng } from '@tb/shared/sim/noise.js';
import { env, noiseTex, surfaceMaterial, rgb, smoothstep } from '../../engine/rendering/shared-nodes.js';

export function createMaterials(tex, kit) {
  const bark = kit.get('CommonTree_1').children.find((m) => /Bark/.test(m.material.name)).material.map;
  const wood = (tint, scale) => { const m = new THREE.MeshStandardNodeMaterial({ name: 'wood', roughness: 0.85 }); const t = triplanarTexture(texture(bark), null, null, float(scale), positionLocal, normalLocal); m.colorNode = vec4(t.rgb.mul(rgb(tint)).mul(texture(noiseTex, positionLocal.xz.mul(0.3)).g.mul(0.7).add(0.75)), 1); return m; };
  const S = (o) => surfaceMaterial(o);
  return {
    masonry: S({ map: tex.masonry, normalMap: tex.masonryN, color: '#9a917e', scale: 0.42, moss: 0.85, name: 'masonry' }), blocks: S({ map: tex.blocks, normalMap: tex.blocksN, color: '#b3a88f', scale: 0.36, moss: 0.6, name: 'blocks' }), cliff: S({ map: tex.cliff, normalMap: tex.cliffN, color: '#7f7e77', scale: 0.16, moss: 0.9, name: 'cliff' }),
    stone: S({ map: tex.blocks, normalMap: tex.blocksN, color: '#aca28c', scale: 0.4, moss: 0.35, local: true, name: 'stone' }), darkStone: S({ map: tex.cliff, normalMap: tex.cliffN, color: '#77766f', scale: 0.4, moss: 0.3, local: true, name: 'dark-stone' }),
    wood: wood('#c99f78', 0.55), vine: wood('#8fae62', 1.2), bronze: new THREE.MeshStandardNodeMaterial({ name: 'bronze', color: '#8a6238', metalness: 0.65, roughness: 0.5 }),
  };
}
export function glow(color, { base = '#20242a', idle = 0.12, power = 2.4, opacity = 1, rough = 0.3 } = {}) {
  const u = uniform(0), m = new THREE.MeshStandardNodeMaterial({ name: 'glow', color: base, roughness: rough, transparent: opacity < 1, opacity }); m.emissiveNode = rgb(color).mul(u.mul(power).add(idle)).mul(sin(time.mul(2.1)).mul(0.1).add(0.95)); m.userData.u = u; return m;
}
export function ice({ opacity = 0.9 } = {}) {
  const m = new THREE.MeshPhysicalNodeMaterial({ name: 'ice', roughness: 0.16, metalness: 0, transparent: true, opacity }), n = texture(noiseTex, positionWorld.xz.mul(0.22).add(positionWorld.y.mul(0.13))), crack = smoothstep(0.045, 0, abs(n.g.sub(0.5))); m.colorNode = vec4(mix(vec3(0.42, 0.68, 0.86), vec3(0.93, 0.98, 1), n.r.mul(0.6).add(crack.mul(0.6))), opacity); m.emissiveNode = vec3(0.05, 0.12, 0.2).mul(n.b.add(0.4)); m.clearcoat = 0.6; return m;
}

/** Weathered block: rounded edges, uneven sides, but a flat top so feet meet the collision surface exactly. */
export function blockGeometry([hx, hy, hz], { rough = 0.05, seed = 0, flatBottom = false } = {}) {
  const r = Math.min(0.14, Math.min(hx, hy, hz) * 0.45), g = new RoundedBoxGeometry(hx * 2, hy * 2, hz * 2, 2, r), big = Math.max(hx, hy, hz) > 2;
  if (!big) return g; const seg = (h) => Math.max(1, Math.min(22, Math.round(h * 2 / 0.7))), b = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2, seg(hx), seg(hy), seg(hz)), p = b.attributes.position, o = b.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const top = v.y > hy - 1e-3, n = noise2(v.x * 0.7 + seed, v.y * 0.7 + v.z * 0.7, 4) + noise2(v.x * 2 + seed, (v.y + v.z) * 2, 5) * 0.4, ex = hx - Math.abs(v.x), ez = hz - Math.abs(v.z), ey = hy - Math.abs(v.y); const near = [ex, ey, ez].filter((e) => e < 0.02).length; const pull = near > 1 ? r * 0.75 : 0; if (pull) { if (ex < 0.02) v.x -= Math.sign(v.x) * pull * (0.6 + n * 0.5); if (ez < 0.02) v.z -= Math.sign(v.z) * pull * (0.6 + n * 0.5); if (ey < 0.02 && !top) v.y -= Math.sign(v.y) * pull * 0.6; } if (!top && !(flatBottom && v.y < 0)) { v.x += o.getX(i) * n * rough * 2.2; v.z += o.getZ(i) * n * rough * 2.2; } p.setXYZ(i, v.x, v.y, v.z); }
  b.computeVertexNormals(); return b;
}
export const merge = (list) => mergeGeometries(list.map((g) => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); return c; }));
export const put = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); return g.applyMatrix4(m); };

export function crystalCluster(seed = 1, scale = 1) {
  const r = rng(seed), list = []; for (let i = 0; i < 7; i++) { const h = (i ? 0.45 + r() * 0.7 : 1.5) * scale, w = (i ? 0.1 + r() * 0.1 : 0.24) * scale, a = i * 2.4, lean = i ? 0.25 + r() * 0.4 : 0.05, g = merge([put(new THREE.CylinderGeometry(w * 0.85, w, h, 6, 1), 0, h / 2), put(new THREE.ConeGeometry(w * 0.85, w * 2, 6), 0, h + w)]); list.push(put(g, Math.cos(a) * 0.22 * scale * (i ? 1 : 0), -0.1, Math.sin(a) * 0.22 * scale * (i ? 1 : 0), Math.sin(a) * lean, 0, -Math.cos(a) * lean)); }
  const g = merge(list); g.computeVertexNormals(); return g;
}
export function gear(radius = 0.8, teeth = 10, depth = 0.22) { const s = new THREE.Shape(), n = teeth * 4; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, k = i % 4 < 2 ? radius : radius * 0.8; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); } for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, h = new THREE.Path(); h.absarc(Math.cos(a) * radius * 0.47, Math.sin(a) * radius * 0.47, radius * 0.15, 0, 6.283, true); s.holes.push(h); } return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -depth / 2); }
export function tube(points, radius, seg = 24, taper = true) { const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, radius, 6, false); if (taper) { const p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3(); for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const k = 1 - (i / seg) * 0.65; for (let j = 0; j <= 6; j++) { const n = i * 7 + j; v.fromBufferAttribute(p, n).sub(q).multiplyScalar(k).add(q); p.setXYZ(n, v.x, v.y, v.z); } } } return g; }
/** Giant mushroom whose cap top is flat enough to stand on at y = 0. */
export function giantMushroom(radius, stem, seed = 0) {
  const R = radius, cap = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; cap.push(new THREE.Vector2(Math.sin(a) * R * 1.08, (Math.cos(a) - 1) * R * 0.42 + (a < 1 ? 0.02 : 0))); } cap.push(new THREE.Vector2(R * 1.04, -R * 0.5), new THREE.Vector2(R * 0.8, -R * 0.45), new THREE.Vector2(R * 0.2, -R * 0.3));
  const c = new THREE.LatheGeometry(cap.reverse(), 28), p = c.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), d = Math.hypot(x, z) / R, k = 1 + noise2(Math.cos(a) * 2 + seed, Math.sin(a) * 2, 9) * 0.1 * d; p.setXYZ(i, x * k, p.getY(i) + noise2(Math.cos(a) * 2, Math.sin(a) * 2 + seed, 8) * 0.12 * d * d * R, z * k); } c.computeVertexNormals();
  const H = stem, st = new THREE.LatheGeometry([[0.36, 0], [0.26, 0.12], [0.2, 0.4], [0.2, 0.75], [0.3, 1]].map(([r, t]) => new THREE.Vector2(r * R * (1 + 0.25 / Math.max(1, H / 3)), -H - R * 0.2 + t * H)), 14); return { cap: c, stem: st };
}
export function mushroomMaterials(color, spot = '#fff1d8') {
  const cap = new THREE.MeshStandardNodeMaterial({ name: 'mushroom-cap', roughness: 0.55 }), glowU = uniform(0), d = positionLocal.xz, cell = texture(noiseTex, d.mul(0.085).add(0.2)), under = smoothstep(0.1, -0.3, normalLocal.y), spots = smoothstep(0.6, 0.64, cell.g).mul(smoothstep(0.1, 0.5, normalLocal.y)), c = new THREE.Color(color), dark = c.clone().multiplyScalar(0.55); const gills = sin(uv().x.mul(340)).mul(0.5).add(0.5);
  cap.colorNode = vec4(mix(mix(mix(rgb(dark), rgb(c), smoothstep(-0.4, 0.6, normalLocal.y)).mul(cell.r.mul(0.5).add(0.75)), rgb(spot), spots), vec3(0.93, 0.8, 0.62).mul(gills.mul(0.4).add(0.6)), under), 1); cap.emissiveNode = rgb(c).mul(glowU.mul(0.5).add(under.mul(0.12))); cap.userData.u = glowU; const stem = new THREE.MeshStandardNodeMaterial({ name: 'mushroom-stem', roughness: 0.8 }), n = texture(noiseTex, uv().mul(vec2(2, 0.35))); stem.colorNode = vec4(vec3(0.86, 0.78, 0.64).mul(n.g.mul(0.6).add(0.62)), 1); return { cap, stem };
}

const GLYPH = { // drawn in a 100-unit box
  moon: (c) => { c.arc(50, 50, 34, 0.7, 5.6); c.arc(66, 50, 26, 5.1, 1.2, true); c.closePath(); c.stroke(); }, sun: (c) => { c.arc(50, 50, 17, 0, 7); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.moveTo(50 + Math.cos(a) * 26, 50 + Math.sin(a) * 26); c.lineTo(50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40); } c.stroke(); },
  leaf: (c) => { c.moveTo(50, 90); c.bezierCurveTo(10, 60, 24, 22, 50, 8); c.bezierCurveTo(76, 22, 90, 60, 50, 90); c.moveTo(50, 90); c.lineTo(50, 34); c.moveTo(50, 66); c.lineTo(34, 52); c.moveTo(50, 66); c.lineTo(66, 52); c.stroke(); }, wave: (c) => { for (const y of [30, 50, 70]) { c.moveTo(12, y); c.bezierCurveTo(28, y - 22, 36, y + 22, 50, y); c.bezierCurveTo(64, y - 22, 72, y + 22, 88, y); } c.stroke(); }, twin: (c) => { c.arc(38, 50, 24, 0, 7); c.moveTo(86, 50); c.arc(62, 50, 24, 0, 7); c.stroke(); },
};
const glyphCache = new Map();
export function glyphTexture(name) { if (!glyphCache.has(name)) { const e = document.createElement('canvas'); e.width = e.height = 256; const c = e.getContext('2d'); c.scale(2.56, 2.56); c.strokeStyle = '#fff'; c.lineWidth = 3.4; c.lineCap = c.lineJoin = 'round'; c.shadowColor = '#fff'; c.shadowBlur = 5; c.beginPath(); GLYPH[name](c); const t = new THREE.CanvasTexture(e); t.anisotropy = 4; glyphCache.set(name, t); } return glyphCache.get(name); }
export function glyphPlane(name, size, color) { const u = uniform(0), m = new THREE.MeshBasicNodeMaterial({ name: `glyph-${name}`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }), t = texture(glyphTexture(name)); m.colorNode = vec4(rgb(color).mul(1.7), smoothstep(0.45, 0.95, t.r).add(t.r.mul(0.16)).mul(u).mul(sin(time.mul(1.7)).mul(0.12).add(0.88))); const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.renderOrder = 4; p.userData.u = u; return p; }
/** Soft ring of light on the ground around anything that answers to an ability. */
export function beacon(color, radius = 1.3) { const u = uniform(0), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), d = uv().sub(0.5).length().mul(2), n = texture(noiseTex, uv().mul(0.5).add(time.mul(0.02))).g; m.colorNode = vec4(rgb(color), smoothstep(0.66, 0.84, d).mul(smoothstep(1, 0.88, d)).add(smoothstep(1, 0, d).mul(0.13)).mul(n.add(0.35)).mul(sin(time.mul(2)).mul(0.2).add(0.8)).mul(u)); const p = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), m); p.renderOrder = 4; p.userData.u = u; return p; }
export { env };
