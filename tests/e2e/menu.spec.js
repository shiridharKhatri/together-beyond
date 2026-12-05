import { expect, test } from '@playwright/test';
import { player, poll } from './helpers.js';

const opts = (info) => ({ baseURL: info.project.use.baseURL, launchOptions: { ...info.project.use.launchOptions, channel: 'chromium' } });
for (const renderer of ['auto', 'webgl2']) test(`launches, loads every asset and draws the forest (${renderer})`, async ({}, info) => {
  const p = await player(null, { name: 'Solo', renderer, ...opts(info) }); try {
    await expect(p.page.getByRole('heading', { name: /Together/ })).toBeVisible(); await poll(p.page, () => window.__tb.game.perf.n >= 4); const r = await p.page.evaluate(() => { const g = window.__tb.game; return { backend: g.renderer.backend, failed: [...g.assets.failed], calls: g.renderer.stats().calls, trees: g.world.level._trees.length, loading: window.__tb.app.get().loading }; });
    if (renderer === 'webgl2') expect(r.backend).toBe('webgl2'); expect(r.failed).toEqual([]); expect(r.calls).toBeGreaterThan(50); expect(r.trees).toBeGreaterThan(500); expect(r.loading.done).toBe(r.loading.total); await p.page.waitForTimeout(1500); const shot = await p.page.screenshot({ path: `test-results/shots/menu-${renderer}.png` });
    const colours = await p.page.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 64, 36); const d = x.getImageData(32, 0, 32, 36).data, s = new Set(); for (let k = 0; k < d.length; k += 4) s.add(`${d[k] >> 4},${d[k + 1] >> 4},${d[k + 2] >> 4}`); return s.size; }, shot.toString('base64')); expect(colours, 'canvas shows a varied scene, not a flat fill').toBeGreaterThan(25); expect(p.errors).toEqual([]);
  } finally { await p.close(); }
});
test('menus navigate, and settings apply and persist', async ({}, info) => {
  const p = await player(null, { name: 'Solo', ...opts(info) }); const { page } = p; try {
    for (const [b, h] of [['Chapters', 'Chapters'], ['Credits', 'Credits'], ['Settings', 'Settings']]) { await page.getByRole('button', { name: b, exact: true }).click(); await expect(page.getByRole('heading', { name: h })).toBeVisible(); if (b !== 'Settings') await page.getByRole('button', { name: 'Back' }).click(); }
    await page.getByRole('button', { name: 'Medium', exact: true }).click(); await poll(page, () => window.__tb.app.get().applying === false && window.__tb.game.renderer.graphics.shadow === 2048, null, 60_000); await page.getByRole('tab', { name: 'Sound' }).click(); await page.getByRole('slider', { name: 'Music' }).fill('0.2'); await page.getByRole('tab', { name: 'Controls' }).click(); await page.locator('.keys .row', { hasText: 'Jump' }).getByRole('button').click(); await page.keyboard.press('KeyJ'); await page.getByRole('tab', { name: 'Comfort' }).click(); await page.getByRole('switch', { name: /Reduced motion/ }).check();
    await page.reload(); await poll(page, () => window.__tb?.app.get().screen === 'menu', null, 60_000); const s = await page.evaluate(() => window.__tb.settings.get()); expect([s.preset, s.audio.music, s.keys.jump, s.reducedMotion]).toEqual(['medium', 0.2, 'KeyJ', true]); expect(p.errors).toEqual([]);
  } finally { await p.close(); }
});
test('explains bad codes and a missing asset instead of hanging', async ({}, info) => {
  const p = await player(null, { name: 'Solo', ...opts(info) }); const { page } = p; try {
    await page.getByRole('button', { name: 'Play Together' }).click(); await page.getByRole('button', { name: 'I have a code' }).click(); await page.getByLabel('Room code').fill('abc-234'); await expect(page.getByLabel('Room code')).toHaveValue('ABC234'); await page.getByRole('button', { name: 'Join', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('No adventure has that code');
    await page.route('**/nature.glb', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><p>not a model</p>' })); await page.goto('/'); await expect(page.getByRole('alertdialog')).toContainText('nature.glb', { timeout: 60_000 }); await page.unroute('**/nature.glb'); await page.getByRole('button', { name: 'Try again' }).click(); await poll(page, () => window.__tb.app.get().screen === 'menu', null, 60_000);
  } finally { await p.close(); }
});
