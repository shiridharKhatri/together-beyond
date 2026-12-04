import * as THREE from 'three/webgpu';
import { Fn, float, luminance, min, passTexture, texture, textureBicubicLevel, uniform, uv, vec2, vec4, context } from 'three/tsl';

const quad = new THREE.QuadMesh(), size = new THREE.Vector2(); let saved;

/**
 * Wide, stable bloom in four render passes. Each level is a 13-tap downsample of the one before; the final shader blends
 * them with bicubic filtering, so there are no blur or upsample passes. three's BloomNode needs twelve, and on tile-based
 * GPUs every dependent pass costs a fixed flush however small it is.
 */
export class SoftBloom extends THREE.Node {
  static get type() { return 'SoftBloom'; }
  constructor(input, { strength = 0.22, threshold = 1 } = {}) {
    super('vec4'); this.input = input; this.strength = uniform(strength); this.threshold = uniform(threshold); this.updateBeforeType = THREE.NodeUpdateType.FRAME;
    this.levels = [0, 1, 2, 3].map((i) => { const t = new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType }); t.texture.name = `bloom-${i}`; t.texture.generateMipmaps = false; return { target: t, texel: uniform(new THREE.Vector2()), material: null }; });
    this.outputs = this.levels.map((l) => passTexture(this, l.target.texture)); // reading any level makes this node render first
  }
  updateBefore({ renderer }) {
    saved = THREE.RendererUtils.resetRendererState(renderer, saved); renderer.getDrawingBufferSize(size); let w = size.x, h = size.y;
    for (const l of this.levels) { l.texel.value.set(1 / w, 1 / h); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); l.target.setSize(w, h); renderer.setRenderTarget(l.target); quad.material = l.material; quad.name = l.target.texture.name; quad.render(renderer); }
    THREE.RendererUtils.restoreRendererState(renderer, saved);
  }
  setup(builder) {
    const shared = context(builder.getSharedContext());
    this.levels.forEach((l, i) => {
      const src = i ? texture(this.levels[i - 1].target.texture) : this.input, tap = (x, y) => src.sample(uv().add(vec2(x, y).mul(l.texel))).rgb, m = (l.material ??= new THREE.NodeMaterial());
      m.contextNode = shared; m.name = `bloom-down-${i}`; m.fragmentNode = Fn(() => { // Jimenez 13-tap: five overlapping boxes, which is what keeps small highlights from shimmering
        const inner = tap(-1, -1).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1)).mul(0.125), centre = tap(0, 0).mul(0.125), edge = tap(0, -2).add(tap(0, 2)).add(tap(-2, 0)).add(tap(2, 0)).mul(0.0625), corner = tap(-2, -2).add(tap(2, -2)).add(tap(-2, 2)).add(tap(2, 2)).mul(0.03125), c = inner.add(centre).add(edge).add(corner);
        if (i) return vec4(c, 1); const l0 = luminance(c); return vec4(min(c, 12).mul(l0.sub(this.threshold).max(0).div(l0.max(1e-4))), 1);
      })(); m.needsUpdate = true;
    });
    const [a, b] = this.outputs, wide = (i) => textureBicubicLevel(texture(this.levels[i].target.texture, uv()), float(0)).rgb; return vec4(a.rgb.mul(0.7).add(b.rgb.mul(0.8)).add(wide(2).mul(0.8)).add(wide(3).mul(0.9)).mul(this.strength), 0);
  }
  dispose() { for (const l of this.levels) { l.target.dispose(); l.material?.dispose(); } super.dispose?.(); }
}
