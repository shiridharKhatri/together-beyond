import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, float, fract, instanceIndex, length, mix, mod, oneMinus, positionGeometry, positionWorld, sin, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '@tb/shared/sim/noise.js';
import { env, noiseTex, rgb, smoothstep } from '../rendering/shared-nodes.js';

const quad = new THREE.PlaneGeometry(1, 1), soft = () => smoothstep(0.5, 0.05, length(uv().sub(0.5)));

/** Ambient motes that wrap around the camera: pollen and fireflies outside, drifting spores in caves. Entirely on the GPU. */
export function motes(count, box = 34) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), r = rng(17), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = r();
  const s = new THREE.InstancedBufferAttribute(seed, 4), g = quad.clone(); g.setAttribute('seed', s); const a = attribute('seed', 'vec4'), t = time.mul(0.11), drift = vec3(sin(t.mul(3).add(a.w.mul(40))).mul(1.4).add(t.mul(3).mul(env.wind)), sin(t.mul(5).add(a.x.mul(50))).mul(0.8), cos(t.mul(4).add(a.y.mul(40))).mul(1.4)), p = a.xyz.mul(box).add(drift);
  const c = cameraPosition, w = mod(p.sub(c), box).sub(box / 2).add(c); m.positionNode = vec3(w.x, w.y.mul(0.6).add(c.y.mul(0.4)), w.z); m.scaleNode = vec2(a.w.mul(0.035).add(0.018)); const tw = sin(time.mul(a.x.mul(1.6).add(0.5)).add(a.y.mul(30))).mul(0.5).add(0.5), d = length(w.sub(c));
  m.colorNode = vec4(mix(mix(vec3(1, 0.88, 0.56), vec3(0.86, 1, 0.62), a.z), vec3(0.45, 0.85, 1), env.cave), soft().mul(tw.mul(0.8).add(0.12)).mul(smoothstep(0.8, 3, d)).mul(smoothstep(box / 2, box / 3, d)).mul(0.85));
  const mesh = new THREE.InstancedMesh(g, m, count); mesh.frustumCulled = false; mesh.renderOrder = 6; return identity(mesh);
}
function identity(mesh) { const a = mesh.instanceMatrix.array; for (let i = 0; i < mesh.count; i++) a[i * 16] = a[i * 16 + 5] = a[i * 16 + 10] = a[i * 16 + 15] = 1; return mesh; }

/** Soft snowflakes drifting down around the camera. `userData.amount` (0 to 1) thins them out. */
export function snowfall(count, box = 32) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false }), r = rng(29), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = r();
  const g = quad.clone(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); const a = attribute('seed', 'vec4'), t = time, amount = uniform(1), c = cameraPosition;
  const p = a.xyz.mul(box).add(vec3(t.mul(env.wind).mul(0.9).add(sin(t.mul(0.7).add(a.w.mul(30))).mul(0.6)), t.mul(a.w.mul(0.8).add(0.6)).negate(), cos(t.mul(0.6).add(a.x.mul(20))).mul(0.6)));
  const w = mod(p.sub(c), box).sub(box / 2).add(c), d = length(w.sub(c)); m.positionNode = w; m.scaleNode = vec2(a.z.mul(0.05).add(0.035));
  m.colorNode = vec4(0.96, 0.97, 1, soft().mul(smoothstep(0.6, 2.2, d)).mul(smoothstep(box / 2, box / 3, d)).mul(0.85).mul(smoothstep(a.y.sub(0.05), a.y.add(0.05), amount)).mul(oneMinus(env.cave)));
  const mesh = identity(new THREE.InstancedMesh(g, m, count)); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.amount = amount; return mesh;
}

/** Petals or leaves tumbling down around the camera. */
export function fallingLeaves(count, color = '#f3b6a0', box = 30) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), g = new THREE.CircleGeometry(0.055, 5), r = rng(5), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = r(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  const a = attribute('seed', 'vec4'), t = time, c = cameraPosition, amount = uniform(1), p = a.xyz.mul(box).add(vec3(t.mul(env.wind).mul(0.7).add(sin(t.add(a.w.mul(30))).mul(0.7)), t.mul(a.w.mul(0.5).add(0.5)).negate(), cos(t.mul(0.8).add(a.x.mul(20))).mul(0.8)));
  const w = mod(p.sub(c), box).sub(box / 2).add(c), an = t.mul(a.y.mul(2).add(1)).add(a.z.mul(20)), l = positionGeometry, rot = vec3(l.x.mul(cos(an)), l.x.mul(sin(an)).add(l.y.mul(0.6)), l.y.mul(cos(an.mul(0.7)))); m.positionNode = w.add(rot.mul(smoothstep(a.w.sub(0.05), a.w.add(0.05), amount))); m.colorNode = mix(rgb(color), vec3(0.95, 0.8, 0.35), a.z.mul(0.6)); m.emissiveNode = vec3(0.12, 0.07, 0.04);
  const mesh = identity(new THREE.InstancedMesh(g, m, count)); mesh.frustumCulled = false; mesh.userData.amount = amount; return mesh;
}

/** Rain streaks around the camera. */
export function rain(count = 2600, box = 26) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }), g = new THREE.PlaneGeometry(0.012, 0.75), r = rng(8), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = r(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  const a = attribute('seed', 'vec4'), c = cameraPosition, p = a.xyz.mul(box).add(vec3(0, time.mul(a.w.mul(5).add(17)).negate(), 0)), w = mod(p.sub(c), box).sub(box / 2).add(c), to = c.sub(w), side = vec3(to.z, 0, to.x.negate()).normalize(); m.positionNode = w.add(side.mul(positionGeometry.x)).add(vec3(0, positionGeometry.y, 0)); m.colorNode = vec4(0.75, 0.85, 0.92, float(0.3).mul(env.wet).mul(oneMinus(env.cave)));
  const mesh = identity(new THREE.InstancedMesh(g, m, count)); mesh.frustumCulled = false; mesh.renderOrder = 7; return mesh;
}

/** Continuous local emitter (mist at a waterfall, sparks over an engine, a geyser). Positions are closed-form in time. */
export function emitter({ count = 60, size = 1.2, life = 3, area = [2, 0.2, 1], velocity = [0, 1, 0], spread = 0.6, gravity = 0, color = '#ffffff', opacity = 0.3, additive = false, noise = true, seed = 1, rate = 1 }) {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }), g = quad.clone(), r = rng(seed * 97), s4 = new Float32Array(count * 4), on = uniform(1); for (let i = 0; i < s4.length; i++) s4[i] = r(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s4, 4));
  const a = attribute('seed', 'vec4'), age = fract(time.mul(rate / life).add(a.w)), t = age.mul(life), p0 = a.xyz.sub(0.5).mul(2).mul(vec3(...area)), v = vec3(...velocity).add(a.yzx.sub(0.5).mul(2 * spread)); m.positionNode = p0.add(v.mul(t)).add(vec3(0, t.mul(t).mul(-0.5 * gravity), 0)); m.scaleNode = vec2(size).mul(noise ? age.mul(0.9).add(0.45) : oneMinus(age.mul(0.6)));
  const n = noise ? texture(noiseTex, uv().mul(0.22).add(a.xy)).g.mul(1.5) : float(1); m.colorNode = vec4(rgb(color).mul(additive ? 1 : oneMinus(env.cave.mul(0.5))), clamp(soft().mul(n).mul(smoothstep(0, 0.15, age)).mul(smoothstep(1, 0.55, age)).mul(opacity), 0, 1).mul(on));
  const mesh = identity(new THREE.InstancedMesh(g, m, count)); // Include the full shader-driven trajectory and billboard radius in the CPU culling bound.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(...area) + (Math.hypot(...velocity) + spread * 1.74) * life + Math.abs(gravity) * life * life / 2 + size * 1.5);
  mesh.renderOrder = 5; mesh.userData.on = on; return mesh;
}

/** Pool of short bursts for ability casts, landings and pickups. Fixed size, so it can never grow. */
export class Bursts {
  constructor(scene, slots = 28, each = 26) {
    this.pool = Array.from({ length: slots }, (_, k) => {
      const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), g = quad.clone(), r = rng(k * 31 + 7), d = new Float32Array(each * 4); for (let i = 0; i < d.length; i++) d[i] = r(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(d, 4));
      const u = { age: uniform(9), color: uniform(new THREE.Color()), speed: uniform(3), up: uniform(1), gravity: uniform(2), size: uniform(0.14), life: uniform(0.9), swirl: uniform(0), flat: uniform(0) }, a = attribute('seed', 'vec4'), t = u.age, k2 = clamp(t.div(u.life), 0, 1), th = a.x.mul(6.283).add(u.swirl.mul(k2).mul(a.z.add(0.5))), ph = a.y.mul(2).sub(1).mul(oneMinus(u.flat)), dir = vec3(cos(th).mul(oneMinus(ph.mul(ph)).sqrt()), ph.add(u.up), sin(th).mul(oneMinus(ph.mul(ph)).sqrt())); m.positionNode = dir.mul(u.speed).mul(a.z.mul(0.7).add(0.3).mul(oneMinus(u.flat.mul(0.6)))).mul(oneMinus(oneMinus(k2).pow(3)).mul(0.45)).add(vec3(0, t.mul(t).mul(-0.5).mul(u.gravity), 0)); m.scaleNode = vec2(u.size.mul(a.w.mul(0.8).add(0.5)).mul(oneMinus(k2))); m.colorNode = vec4(vec3(u.color).mul(1.6), soft().mul(oneMinus(k2))); /* swirl turns each spark round the centre as it flies; flat spreads them into a ring */
      const mesh = identity(new THREE.InstancedMesh(g, m, each)); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 8; mesh.userData.u = u; scene.add(mesh); return mesh;
    }); this.next = 0;
  }
  fire(pos, { color = '#ffffff', speed = 3, up = 0.6, gravity = 2, size = 0.14, life = 0.9, swirl = 0, flat = 0 } = {}) { const m = this.pool[this.next++ % this.pool.length], u = m.userData.u; m.position.copy(pos); m.visible = true; u.age.value = 0; u.color.value.set(color); Object.entries({ speed, up, gravity, size, life, swirl, flat }).forEach(([k, v]) => { u[k].value = v; }); }
  update(dt) { for (const m of this.pool) if (m.visible) { const u = m.userData.u; u.age.value += dt; if (u.age.value > u.life.value) m.visible = false; } }
}

/** Slim sunbeams through gaps in the canopy. Each turns about its own axis to face the camera and fades out up close, so it never veils the view or cuts the ground. */
export function lightShafts(points, dir) {
  const axis = new THREE.Vector3(...dir).normalize(), r = rng(61), beams = points.flatMap((p) => [0, 1, 2].map(() => [p[0] + (r() - 0.5) * (p[3] ?? 5), p[1], p[2] + (r() - 0.5) * (p[3] ?? 5), 0.55 + r() * 0.95])), g = new THREE.PlaneGeometry(1, 1, 4, 10); g.setAttribute('beam', new THREE.InstancedBufferAttribute(new Float32Array(beams.flat()), 4));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }), b = attribute('beam', 'vec4'), a = vec3(axis.x, axis.y, axis.z), L = 15, along = positionGeometry.y.add(0.5).mul(L), spine = b.xyz.add(a.mul(along)), side = a.cross(cameraPosition.sub(spine)).normalize();
  m.positionNode = spine.add(side.mul(positionGeometry.x).mul(b.w).mul(positionGeometry.y.add(1.2)));
  const u = uv(), d = positionWorld.sub(cameraPosition).length(), drift = texture(noiseTex, vec2(instanceIndex.toFloat().mul(0.173).add(time.mul(0.006)), 0.4)).g;
  m.colorNode = vec4(vec3(env.sunColor), sin(u.x.mul(Math.PI)).pow(2).mul(smoothstep(0, 0.4, u.y)).mul(smoothstep(1, 0.55, u.y)).mul(smoothstep(0.35, 0.65, drift)).mul(smoothstep(7, 18, d)).mul(smoothstep(95, 55, d)).mul(0.085).mul(oneMinus(env.cave)));
  const mesh = identity(new THREE.InstancedMesh(g, m, beams.length)); mesh.name = 'light-shafts'; mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}
