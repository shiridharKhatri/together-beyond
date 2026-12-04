import * as THREE from 'three/webgpu';
import { abs, exp, perspectiveDepthToViewZ, vec2, sample, Fn, dot, float, mix, pass, smoothstep, uniform, vec3, vec4, screenUV, length, mrt, output, normalView, renderOutput } from 'three/tsl';
import { SoftBloom } from './SoftBloom.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

/** Rendering abstraction: picks a backend, owns the post chain, and scales internal resolution to hold the frame-rate target. */
export class Renderer {
  constructor(canvas) { this.canvas = canvas; this.scale = 1; this.frameAvg = 16; this.grade = { vignette: uniform(0.22), fade: uniform(0), warmth: uniform(1), letter: uniform(0) }; }

  async init({ force = 'auto' } = {}) {
    const make = async (forceWebGL) => {
      const r = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL, powerPreference: 'high-performance', alpha: false });
      await r.init(); return r;
    };
    const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]); // a busy GPU process can leave these pending forever
    const wantGL = force === 'webgl2' || !navigator.gpu || !(await within(navigator.gpu.requestAdapter(), 5000).catch(() => null));
    try { this.three = await (wantGL ? make(true) : within(make(false), 9000)); } catch (e) { if (wantGL) throw new Error(`This browser could not start 3D graphics (${e.message}).`); console.warn('WebGPU failed, using WebGL 2', e); const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; this.three = await make(true); }
    const r = this.three;
    this.backend = r.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
    this.adapter = this.describeAdapter();
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.22; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    return this;
  }
  describeAdapter() {
    try {
      if (this.backend === 'webgpu') { const i = this.three.backend.device.adapterInfo ?? {}; return [i.vendor, i.architecture, i.description].filter(Boolean).join(' '); }
      const gl = this.three.backend.gl, x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch { return ''; }
  }

  configure(scene, camera, g) {
    this.scene = scene; this.camera = camera; this.graphics = g; this.pipeline?.dispose(); for (const e of this.effects ?? []) e.dispose?.(); this.effects = []; // passes own render targets and must be released by hand
    const sp = (this.scenePass = pass(scene, camera, { samples: g.aa === 'msaa' ? 4 : 0 })); this.effects.push(sp);
    sp.renderTarget.storeMultisampledColorBuffer = false; // only the resolved image is read; writing the 4x samples back to memory is pure bandwidth
    if (!g.ao) sp.renderTarget.storeMultisampledDepthBuffer = false;
    if (g.ao) {
      sp.setMRT(mrt({ output, normal: normalView.mul(0.5).add(0.5) }));
      sp.getTexture('normal').type = THREE.UnsignedByteType;
    }
    let color = sp.getTextureNode('output');
    if (g.ao) {
      const n = ao(sp.getTextureNode('depth'), sample(uv => sp.getTextureNode('normal').sample(uv).rgb.mul(2).sub(1)), camera); n.resolutionScale = 0.5; n.radius.value = 0.7; n.thickness.value = 1; n.distanceExponent.value = 1.4;
      n.samples.value = 9; this.effects.push(n);
      // Half-resolution AO is noisy by design. Average it over the noise tile, weighting by depth so it never bleeds across an edge.
      const half = uniform(new THREE.Vector2(1, 1)), near = uniform(camera.near), far = uniform(camera.far); this.aoTexel = half; const depthTex = sp.getTextureNode('depth'), z = (uvN) => perspectiveDepthToViewZ(depthTex.sample(uvN).r, near, far).negate();
      const smoothed = Fn(() => { const z0 = z(screenUV).toVar(), sum = n.getTextureNode().sample(screenUV).r.toVar(), w = float(1).toVar(); for (const [x, y] of [[-1.5, -0.5], [0.5, -1.5], [1.5, 0.5], [-0.5, 1.5], [-2.5, 1.5], [2.5, -1.5]]) { const q = screenUV.add(vec2(x, y).mul(half)), k = exp(abs(z(q).sub(z0)).div(z0.mul(0.012).add(0.02)).negate()); sum.addAssign(n.getTextureNode().sample(q).r.mul(k)); w.addAssign(k); } return mix(sum.div(w), float(1), smoothstep(9, 26, z0)); })(); // and let haze own the distance
      color = vec4(color.rgb.mul(mix(float(0.35), float(1), smoothed)), color.a);
    }
    if (g.bloom) { const b = new SoftBloom(sp.getTextureNode('output'), { strength: 0.2, threshold: 1 }); this.effects.push(b); color = color.add(b); }
    const { vignette, fade, warmth } = this.grade;
    const graded = Fn(([c]) => {
      const l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      // cool the shadows, warm the lights, lift saturation slightly after AgX's gentle desaturation
      const tint = mix(vec3(0.93, 1.0, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.08, 0.75, l)), toned = mix(c.rgb, c.rgb.mul(tint), warmth);
      const sat = mix(vec3(l), toned, 1.3), con = sat.sub(0.5).mul(1.16).add(0.485), d = length(screenUV.sub(0.5)).mul(1.35);
      return vec4(con.mul(float(1).sub(smoothstep(0.35, 1.25, d)).mul(vignette).add(float(1).sub(vignette))).mul(float(1).sub(fade)), 1);
    });
    const display = graded(renderOutput(color));
    this.pipeline = new THREE.RenderPipeline(this.three); this.pipeline.outputColorTransform = false;
    const out = g.aa === 'fxaa' ? fxaa(display) : display; if (out !== display) this.effects.push(out); this.pipeline.outputNode = out;
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, g = this.graphics; if (!g || !w || !h) return;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(g.pixels / (w * h))) * this.scale;
    this.three.setPixelRatio(ratio); this.three.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.internal = [Math.round(w * ratio), Math.round(h * ratio)]; this.aoTexel?.value.set(2 / this.internal[0], 2 / this.internal[1]);
  }
  /** Lower internal resolution when the GPU cannot keep up; raise it again slowly. Changes are rare to avoid shimmer. */
  adapt(ms, { target, enabled }) {
    this.frameAvg += (Math.min(ms, 100) - this.frameAvg) * 0.04; this.hold = (this.hold ?? 180) - 1;
    if (!enabled || this.hold > 0) return;
    const budget = 1000 / target;
    if (this.frameAvg > budget * 1.18 && this.scale > 0.6) { this.scale = Math.max(0.6, this.scale - 0.1); this.hold = 150; this.resize(); }
    else if (this.frameAvg < budget * 1.04 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.hold = 420; this.resize(); }
  }
  render() { this.three.info.reset(); this.pipeline.render(); }
  async warm(scene, camera) { await this.three.compileAsync(scene, camera); }
  stats() { const i = this.three.info; return { calls: i.render.drawCalls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, bytes: i.memory.total ?? 0 }; }
}
