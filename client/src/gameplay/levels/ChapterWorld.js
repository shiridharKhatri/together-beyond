import * as THREE from 'three/webgpu';
import { getLevel } from '@tb/shared/level-data/index.js';
import { TerrainView } from '../../engine/terrain/TerrainView.js';
import { Vegetation } from '../../engine/vegetation/Vegetation.js';
import { WaterView } from '../../engine/water/WaterView.js';
import { Atmosphere } from '../../engine/weather/Atmosphere.js';
import { Bursts, emitter, fallingLeaves, lightShafts, motes, rain, snowfall } from '../../engine/weather/Particles.js';
import { EntityViews } from '../puzzles/EntityViews.js';
import { crystalCluster, glow } from '../puzzles/pieces.js';
import { LightPool, LightSource } from '../../engine/rendering/LightPool.js';
import { mix, positionWorld, texture, vec4 } from 'three/tsl';
import { env, noiseTex, rgb, smoothstep } from '../../engine/rendering/shared-nodes.js';

const TEX = { grass: 'ground/grass_d', grassN: 'ground/grass_n', path: 'ground/path_d', dirt: 'ground/dirt_d', dirtN: 'ground/dirt_n', cliff: 'rocks/cliff_d', cliffN: 'rocks/cliff_n', mossy: 'rocks/mossy_d', blocks: 'rocks/blocks_d', blocksN: 'rocks/blocks_n', masonry: 'rocks/masonry_d', masonryN: 'rocks/masonry_n' };
export const CHAPTER_ASSETS = { 'forgotten-forest': [...Object.values(TEX).map((t) => `textures/${t}.ktx2`), 'hdri/morning.hdr', 'vegetation/nature.glb', 'environments/ruins.glb', 'props/props.glb'] };
CHAPTER_ASSETS['frozen-peaks'] = CHAPTER_ASSETS['forgotten-forest']; // the same kits and textures, dressed for snow

/** Everything visible in a chapter. Built from level data; updated with synchronised state each frame. */
export class ChapterWorld {
  constructor(id, assets, renderer, graphics) { Object.assign(this, { id, assets, renderer, graphics, scene: new THREE.Scene(), level: getLevel(id) }); }
  async load(progress = () => {}) {
    const a = this.assets, mobile = this.graphics.mobile, tex = {};
    const entries = Object.entries(TEX).filter(([k]) => !mobile || !['grassN', 'dirtN'].includes(k));
    const [hdrPath, naturePath, ruinsPath, propsPath] = CHAPTER_ASSETS[this.id].slice(-4);
    const pathOf = (p) => `textures/${p}.ktx2`;
    await a.expect([...entries.map(([, p]) => pathOf(p)), hdrPath, naturePath, ruinsPath, propsPath]);
    const jobs = entries.map(([k, p]) => async () => {
      tex[k] = await a.texture(pathOf(p), { srgb: p.endsWith('_d'), anisotropy: mobile ? 2 : 8 });
    });
    const [nature, ruins, props, hdr] = await a.batch([
      () => a.kit(naturePath), () => a.kit(ruinsPath), () => a.kit(propsPath), () => a.hdr(hdrPath), ...jobs,
    ]);
    this.kits = { nature, ruins, props }; this.tex = tex; progress('Growing the forest'); await new Promise((r) => setTimeout(r)); this.build(hdr); return this;
  }
  get characters() { return this.assets.travellers.characters; }
  get animations() { return this.assets.travellers.animations; }
  async loadTravellers() {
    const assets = this.assets;
    assets.travellers = await assets.once('travellers', async () => {
      const paths = ['characters/luna/luna.glb', 'characters/sol/sol.glb', 'animations/animations.glb'];
      await assets.expect(paths);
      const [luna, sol, animations] = await assets.batch(paths.map(path => () => assets.model(path)));
      return { characters: { luna, sol }, animations };
    });
  }
  build(hdr) {
    const { scene, level, graphics: g } = this; this.atmosphere = new Atmosphere(scene, this.renderer, g); this.atmosphere.setEnvironment(hdr);
    this.terrain = new TerrainView(level, this.tex); this.water = new WaterView(level, g, hdr); this.entities = new EntityViews({ level, kits: this.kits, tex: this.tex, graphics: g }); this.vegetation = new Vegetation(level, this.kits.nature, g, this.terrain.farHeight); scene.add(this.terrain.group, this.water.group, this.entities.group, this.vegetation.group);
    this.dress(); this.bursts = new Bursts(scene); const n = (v) => Math.round(v * g.particles); this.motes = motes(n(520)); this.leaves = fallingLeaves(n(150)); scene.add(this.motes, this.leaves); const look = level.json.look ?? {}; if (look.snow) this.leaves.visible = false; if (look.snowfall) { this.snowfall = snowfall(n(2400)); this.snowfall.userData.amount.value = look.snowfall; scene.add(this.snowfall); } this.rain = rain(n(2600)); this.rain.visible = false; scene.add(this.rain);
    this.lights = new LightPool(scene, g.detail ? 5 : 3); this.lights.collect();
    if (g.shafts) scene.add(lightShafts(level.json.shafts ?? [], [0.5, 0.5, 0.42]));
    for (const m of level.json.mist ?? []) { const e = emitter({ count: n(m.count ?? 50), size: m.size ?? 3, life: m.life ?? 4, area: m.area, velocity: m.velocity ?? [0, 0.7, 0], spread: 0.6, color: '#eef6f4', opacity: m.opacity ?? 0.22, seed: m.pos[0] | 0 }); e.position.set(...m.pos); scene.add(e); }
  }
  /** Authored props, plus the Heart Tree and the cave's crystals. */
  dress() {
    const inst = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    const banks = [];
    for (const [i, f] of (this.level.json.waterfalls ?? []).entries()) {
      for (const side of [-1, 1]) {
        const x = f.pos[0] + side * f.width * 0.48, z = f.pos[2] - 2.5;
        const height = this.level.terrain.height(x,z);
        banks.push({model: `Rock_Medium_${i%3+1}`, pos: [x,height-0.32,z], scale: 1.1, yaw: 47*i+side*29});
        banks.push({model: 'Fern_1', pos: [x+side*0.6,this.level.terrain.height(x+side*0.6,z-0.8),z-0.8], scale: 1.3, yaw: 68*i});
      }
    }
    for (const s of [...this.level.statics, ...banks]) { const k = `${s.kit ?? 'nature'}/${s.model}/${Math.floor(s.pos[2] / 64)}`; if (!inst.has(k)) inst.set(k, []); const e = new THREE.Euler((s.tilt?.[0] ?? 0) * Math.PI / 180, (s.yaw ?? 0) * Math.PI / 180, (s.tilt?.[1] ?? 0) * Math.PI / 180, 'YXZ'); inst.get(k).push(new THREE.Matrix4().compose(new THREE.Vector3(...s.pos), q.setFromEuler(e).clone(), new THREE.Vector3().setScalar(s.scale ?? 1))); }
    for (const [k, list] of inst) { const [kit, model] = k.split('/'), src = this.kits[kit].get(model); if (!src) { console.warn('level uses unknown model', k); continue; } for (const c of src.children) { const m = new THREE.InstancedMesh(c.geometry, c.material, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.scene.add(m); } }
    const h = this.level.json.heartTree; if (h) {
      const p = this.level.place(h.zone, h.pos), y = this.level.terrain.height(p[0], p[2]); const make = (n, s) => { const g = new THREE.Group(); this.kits.nature.get(n).children.forEach((c) => { const m = new THREE.Mesh(c.geometry, c.material); m.castShadow = m.receiveShadow = true; g.add(m); }); g.scale.setScalar(s); g.position.set(p[0], y - 0.4, p[2]); g.rotation.y = h.yaw ?? 0; this.scene.add(g); return g; };
      this.heart = { live: make(h.live, h.scale), light: new LightSource('#ffdca0', 0, 60), petals: fallingLeaves(Math.round(500 * this.graphics.particles), '#ffc9b0', 44), k: 0 }; this.heart.light.position.set(p[0], y + 9, p[2] + 4); this.heart.petals.userData.amount.value = 0; this.scene.add(this.heart.light, this.heart.petals); this.heart.leaves = this.heart.live.children.filter((m) => /Leaves/.test(m.material.name)); this.heart.leaves.forEach((m) => { const t = texture(m.material.map), n = new THREE.MeshStandardNodeMaterial({ name: 'heart-leaves', side: THREE.DoubleSide, alphaTest: 0.4, roughness: 0.8 }), v = texture(noiseTex, positionWorld.xz.mul(0.07)).g, live = mix(rgb('#f7b64e'), rgb('#ffe6b0'), smoothstep(0.35, 0.7, v)), col = mix(rgb('#4a3138').mul(v.add(0.6)), live, env.restore); n.colorNode = vec4(col, t.a); n.emissiveNode = live.mul(env.restore.mul(0.5)); m.material = n; });
    }
    const cr = this.level.json.caveCrystals ?? [], m1 = glow('#5fb8ff', { base: '#6ea9d8', idle: 0.9, power: 1, rough: 0.15 }), m2 = glow('#b28cff', { base: '#9d86d8', idle: 0.8, power: 1, rough: 0.15 }); cr.forEach(([zone, pos, s, yaw], i) => { const p = this.level.place(zone, pos), m = new THREE.Mesh(crystalCluster(i + 20, s), i % 3 ? m1 : m2); m.position.set(...p); m.rotation.y = yaw ?? i; m.castShadow = true; this.scene.add(m); if (i % 2 === 0) { const l = new LightSource(i % 3 ? '#63bcff' : '#b794ff', 16 * s, 15); l.position.set(p[0], p[1] + 1.6, p[2]); this.scene.add(l); } });
  }
  caveAt(p) { const c = this.level.json.cave; if (!c) return 0; const inside = Math.min(p.z - c[0], c[1] - p.z); return THREE.MathUtils.clamp(inside / 7, 0, 1) * (p.y < c[2] ? 1 : 0); }
  update(dt, camera, focus, ctx) {
    this.atmosphere.update(dt, focus, this.caveAt(focus)); this.rain.visible = env.wet.value > 0.02; this.water.update(ctx.states, ctx.tick, dt); if (ctx.states) this.entities.update(dt, { ...ctx, eye: camera.position }); this.vegetation.update(camera); this.bursts.update(dt); this.lights.update(dt, focus); const done = ctx.states?.get('complete')?.on ?? false;
    if (this.heart) { const h = this.heart; h.k += ((done ? 1 : 0) - h.k) * (1 - Math.exp(-dt * 0.5)); h.light.intensity = h.k * 240; h.petals.userData.amount.value = h.k; h.petals.visible = h.k > 0.02; env.restore.value = h.k; }
  }
  dispose() { this.vegetation?.dispose(); this.atmosphere?.dispose(); // kit geometry and materials stay cached for the next build; everything made for this scene is released
    this.scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.isMesh) { if (!o.geometry.userData.shared) o.geometry.dispose(); for (const m of [o.material].flat()) if (!m.userData.shared) m.dispose(); } if (o.isLight) o.dispose?.(); }); this.scene.clear(); }
}
