import { createStore } from './store.js';

export const PRESETS = {
  low: { pixels: 0.95e6, shadow: 1024, shadowRadius: 34, textures: 0.5, vegetation: 0.35, viewDistance: 0.6, water: 'simple', ao: false, bloom: false, shafts: false, particles: 0.4, aa: 'none', detail: 0 },
  medium: { pixels: 1.5e6, shadow: 2048, shadowRadius: 42, textures: 1, vegetation: 0.65, viewDistance: 0.85, water: 'full', ao: false, bloom: true, shafts: true, particles: 0.7, aa: 'fxaa', detail: 1 },
  high: { pixels: 2.1e6, shadow: 2048, shadowRadius: 48, textures: 1, vegetation: 1, viewDistance: 1, water: 'full', ao: false, bloom: true, shafts: true, particles: 1, aa: 'msaa', detail: 2 },
  ultra: { pixels: 3.7e6, shadow: 4096, shadowRadius: 60, textures: 1, vegetation: 1.4, viewDistance: 1.25, water: 'full', ao: true, bloom: true, shafts: true, particles: 1, aa: 'msaa', detail: 2 },
};
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', interact: 'KeyE', ability: 'KeyQ', ability2: 'KeyR', coop: 'KeyF', ping: 'KeyG', objectives: 'Tab', emotes: 'KeyB', pause: 'Escape' };
const VERSION = 1, KEY = 'tb.settings';
const DEFAULTS = {
  version: VERSION, name: '', preset: 'auto', graphics: { ...PRESETS.high }, dynamicResolution: true, fpsTarget: 60, showPerf: false, renderer: 'auto',
  audio: { master: 0.8, music: 0.6, ambience: 0.8, effects: 0.9, ui: 0.6 }, keys: { ...DEFAULT_KEYS },
  sensitivity: 1, padSensitivity: 1, invertY: false, deadzone: 0.16, cameraDistance: 1, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, subtitles: true, textScale: 1, highContrast: false,
};
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)); if (s?.version !== VERSION) return DEFAULTS;
    return { ...DEFAULTS, ...s, graphics: { ...DEFAULTS.graphics, ...s.graphics }, audio: { ...DEFAULTS.audio, ...s.audio }, keys: { ...DEFAULT_KEYS, ...s.keys } };
  } catch { return DEFAULTS; }
}
export const settings = createStore(load());
settings.subscribe(() => { try { localStorage.setItem(KEY, JSON.stringify(settings.get())); } catch { /* private mode: settings last for the session */ } });
export const applyPreset = (preset) => settings.set({ preset, graphics: { ...PRESETS[preset] } });

/** First-run guess from what the GPU reports. Availability of WebGPU alone says nothing about speed. */
export function detectPreset({ backend, adapter = '' }) {
  if (settings.get().preset !== 'auto') return;
  const weak = /swiftshader|llvmpipe|software|basic render/i.test(adapter), memory = navigator.deviceMemory ?? 8, apple = /apple/i.test(adapter);
  const pick = weak ? 'low' : backend === 'webgl2' ? (memory >= 8 ? 'medium' : 'low') : apple || memory >= 8 ? 'high' : 'medium';
  settings.set({ graphics: { ...PRESETS[pick] }, preset: pick });
}
// Saved adventures this browser took part in. The id is a secret only the two players hold.
export const adventures = {
  list() { try { const l = JSON.parse(localStorage.getItem('tb.adventures')); return Array.isArray(l) ? l.filter((a) => /^[a-f0-9]{32}$/.test(a?.id)) : []; } catch { return []; } },
  remember(a) { try { localStorage.setItem('tb.adventures', JSON.stringify([a, ...this.list().filter((x) => x.id !== a.id)].slice(0, 8))); } catch { /* ignore */ } },
  forget(id) { try { localStorage.setItem('tb.adventures', JSON.stringify(this.list().filter((x) => x.id !== id))); } catch { /* ignore */ } },
};
