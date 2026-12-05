// Graphics presets. `pixels` caps internal resolution in total pixels; everything else scales cost or reach.
export const PRESETS = {
  'very-low': { pixels: 0.5e6, shadow: 512, shadowRadius: 23, textures: 0.5, vegetation: 0.15, viewDistance: 0.5, water: 'simple', ao: false, bloom: false, shafts: false, particles: 0.2, aa: 'none', detail: 0 }, // for old laptops and software rendering
  low: { pixels: 0.95e6, shadow: 1024, shadowRadius: 34, textures: 0.5, vegetation: 0.35, viewDistance: 0.6, water: 'simple', ao: false, bloom: false, shafts: false, particles: 0.4, aa: 'none', detail: 0 },
  medium: { pixels: 1.5e6, shadow: 2048, shadowRadius: 42, textures: 1, vegetation: 0.65, viewDistance: 0.85, water: 'full', ao: false, bloom: true, shafts: true, particles: 0.7, aa: 'fxaa', detail: 1 },
  high: { pixels: 2.1e6, shadow: 2048, shadowRadius: 48, textures: 1, vegetation: 1, viewDistance: 1, water: 'full', ao: false, bloom: true, shafts: true, particles: 1, aa: 'msaa', detail: 2 },
  ultra: { pixels: 2.1e6, shadow: 4096, shadowRadius: 60, textures: 1, vegetation: 1.4, viewDistance: 1.25, water: 'full', ao: true, bloom: true, shafts: true, particles: 1, aa: 'msaa', detail: 2 },
};
