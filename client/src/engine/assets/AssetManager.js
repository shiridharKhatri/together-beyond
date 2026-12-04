import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

const BASE = '/assets/';
const MAGIC = { glb: 'glTF', ktx2: '«KTX 20»', hdr: '#?' };

/** Undo mesh quantisation so kit geometry can be instanced, merged and measured in plain metres. */
function bake(root) {
  const out = new THREE.Group(); out.name = root.name; root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return; const g = new THREE.BufferGeometry(), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (const [k, a] of Object.entries(o.geometry.attributes)) {
      const n = a.itemSize, f = new Float32Array(a.count * n);
      for (let i = 0; i < a.count; i++) if (k === 'position' || k === 'normal') { v.fromBufferAttribute(a, i); if (k === 'position') v.applyMatrix4(o.matrixWorld); else v.applyMatrix3(nm).normalize(); v.toArray(f, i * 3); } else for (let c = 0; c < n; c++) f[i * n + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, n));
    }
    g.setIndex(o.geometry.index); g.userData.shared = o.material.userData.shared = true; const m = new THREE.Mesh(g, o.material); m.name = o.name; out.add(m);
  });
  return out;
}

/** Loads, verifies, caches and disposes runtime assets. Progress counts bytes actually received. */
export class AssetManager {
  constructor(renderer, onProgress = () => {}) {
    this.cache = new Map(); this.onProgress = onProgress; this.failed = new Map(); this.sizes = new Map(); this.received = new Map(); this.label = '';
    this.ktx2 = new KTX2Loader().setTranscoderPath(`${BASE}decoders/basis/`).detectSupport(renderer);
    this.gltf = new GLTFLoader().setKTX2Loader(this.ktx2).setMeshoptDecoder(MeshoptDecoder);
  }
  async manifest() { if (this.index) return this.index; const r = await fetch(`${BASE}manifest.json`); if (!r.ok) throw new Error('asset manifest missing'); this.index = new Map((await r.json()).map((e) => [e.path, e.size])); return this.index; }
  async expect(paths) { const m = await this.manifest(); for (const p of paths) { if (!m.has(p)) throw new Error(`asset not in manifest: ${p}`); this.sizes.set(p, m.get(p)); } this.report(); }
  report() { let t = 0, d = 0; for (const [p, s] of this.sizes) { t += s; d += Math.min(s, this.received.get(p) ?? 0); } this.onProgress({ done: d, total: t || 1, label: this.label }); }

  async bytes(path, retries = 2) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(BASE + path); if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader(), parts = []; let n = 0; this.label = path;
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; this.received.set(path, n); this.report(); }
        const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
        const ext = path.split('.').pop(), magic = MAGIC[ext];
        if (magic && !new TextDecoder('latin1').decode(out.subarray(0, 12)).includes(magic)) throw new Error('not a valid ' + ext);
        if (!this.sizes.has(path)) this.sizes.set(path, n); this.received.set(path, this.sizes.get(path)); this.failed.delete(path); this.report();
        return out.buffer;
      } catch (e) { if (attempt >= retries) { this.failed.set(path, e.message); throw new Error(`Could not load ${path} (${e.message})`); } await new Promise((r) => setTimeout(r, 500 * 2 ** attempt)); }
    }
  }
  once(key, fn) { if (!this.cache.has(key)) this.cache.set(key, fn().catch((e) => { this.cache.delete(key); throw e; })); return this.cache.get(key); }
  model(path) { return this.once(path, async () => { const b = await this.bytes(path); return this.gltf.parseAsync(b, ''); }); }
  texture(path, { repeat = true, srgb = false, anisotropy = 8 } = {}) {
    return this.once(path, async () => {
      const b = await this.bytes(path), t = await new Promise((ok, no) => this.ktx2.parse(b, ok, no));
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
    });
  }
  hdr(path) {
    return this.once(path, async () => {
      const d = new HDRLoader().parse(await this.bytes(path)), t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
      t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true; t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true; return t;
    });
  }
  async kit(path) { // a kit GLB holds many named models; index them by name
    return this.once(`kit:${path}`, async () => { const g = await this.model(path), parts = new Map(); for (const n of [...g.scene.children]) parts.set(n.userData.name ?? n.name, bake(n)); return parts; });
  }
  /** Free GPU memory for everything under a path prefix, for example when a chapter is unloaded. */
  async release(prefix) {
    for (const [k, p] of [...this.cache]) if (k.includes(prefix)) {
      this.cache.delete(k); const v = await p.catch(() => null); if (!v) continue;
      if (v.isTexture) v.dispose(); else v.scene?.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat().filter(Boolean)) { for (const t of Object.values(m)) if (t?.isTexture) t.dispose(); m.dispose(); } });
    }
  }
}
