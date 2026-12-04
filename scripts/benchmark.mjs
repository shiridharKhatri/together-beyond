// Uncapped frame-time benchmark of the real renderer at fixed viewpoints. Needs the dev or production server running.
//   node scripts/benchmark.mjs [--url http://localhost:5173] [--presets low,medium,high,ultra] [--backend auto|webgl2] [--size 1920x1080]
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { VIEWS } from './lib/views.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:5173'), [W, H] = arg('size', '1920x1080').split('x').map(Number);

const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] }), rows = [];
for (const preset of arg('presets', 'low,medium,high,ultra').split(',')) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) errors.push(msg.text()); });
  const { PRESETS } = await import('../client/src/stores/presets.js'); await page.addInitScript((s) => localStorage.setItem('tb.settings', JSON.stringify(s)), { version: 1, preset, graphics: PRESETS[preset], dynamicResolution: false, renderer: arg('backend', 'auto') });
  const captures = arg('captures', null);
  if (captures) await mkdir(captures, { recursive: true });
  const t0 = Date.now(); await page.goto(`${url}/?debug`); await page.waitForFunction(() => window.__tb?.app.get().screen === 'menu', null, { timeout: 180000, polling: 100 }); const load = (Date.now() - t0) / 1000;
  for (const [name, v] of Object.entries(VIEWS)) {
    if (!arg('views', Object.keys(VIEWS).join(',')).split(',').includes(name)) continue;
    await page.evaluate((v) => { const g = window.__tb.game, c = g.camera; g.menuCamera = () => { c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); if (c.fov !== 55) { c.fov = 55; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }; g.menuCamera(); g.world.vegetation.prewarm(c); }, v);
    await page.waitForTimeout(1500); await page.evaluate(() => { const p = window.__tb.game.perf; p.n = p.i = 0; }); await page.waitForTimeout(3000);
    rows.push(await page.evaluate(([preset, name, load]) => { const g = window.__tb.game, s = g.perf.stats(), r = g.renderer.stats(), d = (x) => +x.toFixed(1); return { preset, view: name, backend: g.renderer.backend, internal: g.renderer.internal.join('x'), fps: d(s.fps), ms: d(s.ms), p95: d(s.p95), cpuMs: d(g.perf.cpu), submitMs: d(g.perf.draw), calls: r.calls, triangles: r.triangles, gpuMB: d(r.bytes / 1e6), load: d(load) }; }, [preset, name, load]));
    if (captures && ['river', 'gorge'].includes(name)) {
      await page.addStyleTag({content: '#root { visibility: hidden } canvas { visibility: visible }'});
      await page.locator('canvas').first().screenshot({path: `${captures}/${preset}-${name}.jpg`, quality: 85});
    }
  }
  const rebuilds = Number(arg('rebuilds', '0'));
  if (rebuilds > 0) {
    const cdp = await page.context().newCDPSession(page);
    for (let i = 0; i <= rebuilds; i++) {
      if (i) await page.evaluate(() => window.__tb.game.applyGraphics());
      await page.waitForTimeout(400);
      await cdp.send('HeapProfiler.collectGarbage');
      const {usedSize} = await cdp.send('Runtime.getHeapUsage');
      console.log(`World rebuild ${i}: ${(usedSize/1e6).toFixed(1)} MB JS heap`);
    }
    await cdp.detach();
  }
  await page.close();
  if (errors.length) throw new Error(errors[0]);
}
await browser.close(); console.table(rows); if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
