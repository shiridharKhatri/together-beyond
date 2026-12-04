// Uncapped frame-time benchmark of the real renderer at fixed viewpoints. Needs the dev or production server running.
//   node scripts/benchmark.mjs [--url http://localhost:5173] [--presets low,medium,high,ultra] [--backend auto|webgl2] [--size 1920x1080]
import { chromium } from '@playwright/test';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:5173'), [W, H] = arg('size', '1920x1080').split('x').map(Number);
const VIEWS = { arrival: [-14, 6, 203, -14, 4.5, 180], meeting: [-3, 8, 145, 4, 5, 120], river: [12, 9, 96, 14, 5, 74], gorge: [-2, 12, 66, -4, 5, 34], ruins: [8, 24, -4, 4, 20, -30], cave: [-10, 37, -93, -10, 33, -118], glade: [3, 41, -152, 0, 42, -192] };
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] }), rows = [];
for (const preset of arg('presets', 'low,medium,high,ultra').split(',')) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const { PRESETS } = await import('../client/src/stores/presets.js'); await page.addInitScript((s) => localStorage.setItem('tb.settings', JSON.stringify(s)), { version: 1, preset, graphics: PRESETS[preset], dynamicResolution: false, renderer: arg('backend', 'auto') });
  const t0 = Date.now(); await page.goto(`${url}/?debug`); await page.waitForFunction(() => window.__tb?.app.get().screen === 'menu', null, { timeout: 180000, polling: 100 }); const load = (Date.now() - t0) / 1000;
  for (const [name, v] of Object.entries(VIEWS)) {
    await page.evaluate((v) => { const g = window.__tb.game, c = g.camera; g.menuCamera = () => { c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); if (c.fov !== 55) { c.fov = 55; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }; g.menuCamera(); g.world.vegetation.prewarm(c); }, v);
    await page.waitForTimeout(1500); await page.evaluate(() => { const p = window.__tb.game.perf; p.n = p.i = 0; }); await page.waitForTimeout(3000);
    rows.push(await page.evaluate(([preset, name, load]) => { const g = window.__tb.game, s = g.perf.stats(), r = g.renderer.stats(), d = (x) => +x.toFixed(1); return { preset, view: name, backend: g.renderer.backend, internal: g.renderer.internal.join('x'), fps: d(s.fps), ms: d(s.ms), p95: d(s.p95), calls: r.calls, triangles: r.triangles, gpuMB: d(r.bytes / 1e6), load: d(load) }; }, [preset, name, load]));
  }
  await page.close();
}
await browser.close(); console.table(rows); if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
