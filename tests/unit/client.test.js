import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

let S, Input, Anim, PRESETS;
beforeAll(async () => { const mem = new Map([['tb.settings', '{broken']]); vi.stubGlobal('localStorage', { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }); vi.stubGlobal('matchMedia', () => ({ matches: false })); vi.stubGlobal('navigator', { deviceMemory: 8 }); S = await import('../../client/src/stores/settings.js'); ({ PRESETS } = S); Input = await import('../../client/src/engine/input/Input.js'); Anim = await import('../../client/src/engine/animation/CharacterAnimator.js'); });
describe('settings', () => {
  it('falls back to defaults when stored settings are corrupted', () => { expect(S.settings.get().version).toBe(1); expect(S.settings.get().audio.master).toBeGreaterThan(0); });
  it('presets get strictly heavier and share the same keys', () => { const order = ['low', 'medium', 'high', 'ultra'].map((k) => PRESETS[k]); for (let i = 1; i < 4; i++) { expect(order[i].pixels).toBeGreaterThanOrEqual(order[i - 1].pixels); expect(order[i].vegetation).toBeGreaterThan(order[i - 1].vegetation); expect(Object.keys(order[i])).toEqual(Object.keys(order[0])); } });
  it('picks a preset from hardware, not from WebGPU support alone', () => { S.detectPreset({ backend: 'webgpu', adapter: 'google swiftshader' }); expect(S.settings.get().preset).toBe('very-low'); S.settings.set({ preset: 'auto' }); S.detectPreset({ backend: 'webgpu', adapter: 'apple metal-3' }); expect(S.settings.get().preset).toBe('high'); });
  it('remembers adventures and ignores junk ids', () => { S.adventures.remember({ id: 'a'.repeat(32), checkpoint: 2 }); S.adventures.remember({ id: 'nope' }); expect(S.adventures.list().map((a) => a.id)).toEqual(['a'.repeat(32)]); });
});
describe('input and animation', () => {
  it('dead zone is radial and continuous', () => { expect(Input.applyDeadzone(0.1, 0.1, 0.16)).toEqual([0, 0]); const [x] = Input.applyDeadzone(0.17, 0, 0.16); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(0.03); expect(Math.hypot(...Input.applyDeadzone(1, 1, 0.16))).toBeCloseTo(1); });
  it('locomotion picks the right state', () => { const f = (o) => Anim.locomotionState({ mode: 0, grounded: true, speed: 0, vy: 0, carrying: false, ...o }); expect([f({}), f({ speed: 1.5 }), f({ speed: 5.4 }), f({ speed: 7.8 }), f({ grounded: false, vy: 5 }), f({ grounded: false, vy: -5 }), f({ grounded: false, vy: -1, airTime: 0.02, speed: 5 }), f({ mode: 1 }), f({ mode: 2 }), f({ mode: 2, speed: 2 }), f({ carrying: true, speed: 2 })]).toEqual(['idle', 'walk', 'run', 'sprint', 'jumpLoop', 'fall', 'run', 'climb', 'swimIdle', 'swim', 'carry']); });
});
describe('assets', () => {
  const m = JSON.parse(readFileSync('ASSET_MANIFEST.json', 'utf8'));
  it('every shipped asset has a source, licence and checksum', () => { expect(m.assets.length).toBeGreaterThan(70); for (const a of m.assets) { expect(a.license, a.id).toMatch(/CC0|Apache|LicenseRef-Original/); expect([a.sourceUrl].flat()[0], a.id).toMatch(/^https:\/\//); expect(a.sha256).toMatch(/^[a-f0-9]{64}$/); } });
  it('files on disk match the manifest and the level', () => { expect(execFileSync('node', ['scripts/validate-assets.mjs']).toString()).toContain('assets valid'); });
});
