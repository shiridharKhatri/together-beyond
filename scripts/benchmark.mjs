// Uncapped frame-time benchmark of the real renderer at fixed viewpoints. Needs the dev or production server running.
//   node scripts/benchmark.mjs [--url http://localhost:5173] [--presets low,medium,high,ultra] [--backend auto|webgl2] [--size 1920x1080]
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:5173'), [W, H] = arg('size', '1920x1080').split('x').map(Number);
const VIEWS = { arrival: [-14, 6, 203, -14, 4.5, 180], meeting: [-3, 8, 145, 4, 5, 120], river: [12, 9, 96, 14, 5, 74], gorge: [-2, 12, 66, -4, 5, 34], ruins: [8, 24, -4, 4, 20, -30], cave: [-10, 37, -93, -10, 33, -118], glade: [3, 41, -152, 0, 42, -192] };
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
    const gpuMs = await page.evaluate(async () => {
      const game = window.__tb.game, renderer = game.renderer.three;
      const device = renderer.backend.device;
      if (!device?.features.has('timestamp-query')) return null;
      // Timestamp the actual draw passes. Empty marker passes can be elided by Metal.
      const maxPasses = 128, bytes = 16 * maxPasses;
      const queries = device.createQuerySet({type: 'timestamp', count: 2 * maxPasses});
      const resolve = device.createBuffer({size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC});
      const read = device.createBuffer({size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
      const proto = GPUCommandEncoder.prototype, begin = proto.beginRenderPass;
      let count = 0;
      const samples = [];
      game.stop();
      try {
        proto.beginRenderPass = function(desc) {
          if (count >= maxPasses) throw new Error('GPU profile query capacity exceeded');
          const start = count++ * 2;
          return begin.call(this, {...desc, timestampWrites: {
            querySet: queries, beginningOfPassWriteIndex: start, endOfPassWriteIndex: start + 1
          }});
        };
        for (let i = 0; i < 9; i++) {
          count = 0; game.renderer.render();
          const enc = device.createCommandEncoder(), length = count * 16;
          enc.resolveQuerySet(queries, 0, count * 2, resolve, 0);
          enc.copyBufferToBuffer(resolve, 0, read, 0, length);
          device.queue.submit([enc.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          const times = new BigUint64Array(read.getMappedRange());
          let total = 0;
          for (let pass = 0; pass < count; pass++) total += Number(times[pass*2+1] - times[pass*2]) / 1e6;
          samples.push(total); read.unmap();
        }
        const median = samples.sort((a,b) => a-b)[4];
        return median > 0 ? Number(median.toFixed(2)) : null;
      } finally {
        proto.beginRenderPass = begin;
        read.destroy(); resolve.destroy(); queries.destroy(); game.start();
      }
    });
    rows.at(-1).gpuMs = gpuMs;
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
