// Where does a frame go? `encode` is CPU time to record a frame, measured with the GPU idle so nothing blocks.
// `frame` is milliseconds per frame at full throughput. When it is well above `encode`, the GPU is the limit.
// Then switches features off one at a time to show what each costs.
//   node scripts/profile.mjs [--url http://localhost:2567] [--preset ultra] [--views meeting,gorge] [--size 1920x1080] [--ablate] [--cpu]
import { chromium } from '@playwright/test';
import { PRESETS } from '../client/src/stores/presets.js';
import { VIEWS } from './lib/views.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const url = arg('url', 'http://localhost:5173'), preset = arg('preset', 'ultra'), [W, H] = arg('size', '1920x1080').split('x').map(Number), views = arg('views', 'meeting,gorge').split(',');
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const page = await browser.newPage({ viewport: { width: W, height: H } }); page.on('pageerror', (e) => console.error(e.message));
await page.addInitScript((s) => localStorage.setItem('tb.settings', JSON.stringify(s)), { version: 1, preset, graphics: PRESETS[preset], dynamicResolution: false, renderer: 'auto' });
await page.goto(`${url}/?debug`); await page.waitForFunction(() => window.__tb?.app.get().screen === 'menu', null, { timeout: 180000, polling: 100 });
await page.evaluate(() => {
  const g = window.__tb.game, r = g.renderer, q = r.three.backend.device.queue; g.stop();
  window.__flow = async (n = 120) => { await q.onSubmittedWorkDone(); const t = performance.now(); for (let i = 0; i < n; i++) { await new Promise(requestAnimationFrame); g.time += 1 / 60; g.menu(1 / 60); r.render(); } await q.onSubmittedWorkDone(); return (performance.now() - t) / n; };
  window.__measure = async (n = 90) => { const enc = [], gpu = []; for (let i = 0; i < n + 15; i++) { await new Promise(requestAnimationFrame); g.time += 1 / 60; g.menu(1 / 60); const a = performance.now(); r.render(); const b = performance.now(); await q.onSubmittedWorkDone(); if (i >= 15) { enc.push(b - a); gpu.push(performance.now() - b); } } const med = (x) => +x.sort((p, s) => p - s)[x.length >> 1].toFixed(2), s = r.stats(); for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); g.menu(1 / 60); r.render(); } const t = performance.now(), N = n * 2; for (let i = 0; i < N; i++) { await new Promise(requestAnimationFrame); g.menu(1 / 60); r.render(); } await q.onSubmittedWorkDone(); return { encode: med(enc), gpu: +((performance.now() - t) / N).toFixed(2), calls: s.calls, triangles: s.triangles }; };
});
const look = (v) => page.evaluate((v) => { const g = window.__tb.game, c = g.camera; g.menuCamera = () => { c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); if (c.fov !== 55) { c.fov = 55; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }; g.menuCamera(); g.world.vegetation.prewarm(c); }, v);
const G = 'const g=window.__tb.game,r=g.renderer,w=g.world,G=r.graphics;', re = (o) => `${G} const o={...G,...${o}}; r.configure(w.scene,g.camera,o); return () => r.configure(w.scene,g.camera,G);`;
const hide = (pick) => `${G} const l=[]; w.scene.traverse(o=>{ if((o.isMesh||o.isGroup)&&(${pick})(o)){ l.push(o); o.layers.mask0=o.layers.mask; o.scaleK=o.visible; Object.defineProperty(o,'visible',{configurable:true,get:()=>false,set:()=>{}}); } }); return () => l.forEach(o=>{ delete o.visible; o.visible=o.scaleK; });`;
const ABLATIONS = { 'ambient occlusion': re('{ao:false}'), 'MSAA': re('{aa:"none"}'), 'bloom': re('{bloom:false}'),  'all post + MSAA': re('{ao:false,aa:"none",bloom:false}'), 'half the pixels': `${G} const s=r.scale; r.scale=s*Math.SQRT1_2; r.resize(); return () => { r.scale=s; r.resize(); };`,
  'point lights': `${G} const l=w.lights.lights.map(x=>[x,x.parent]); l.forEach(([x])=>x.removeFromParent()); return () => l.forEach(([x,p])=>p.add(x));`, 'environment light': `${G} const e=w.scene.environment; w.scene.environment=null; return () => { w.scene.environment=e; };`, 'sun shadows entirely': `${G} const s=w.atmosphere.sun; s.castShadow=false; return () => { s.castShadow=true; };`, 'tree bark': hide("o=>/Bark/.test(o.material?.name)&&o.isInstancedMesh"), 'tree leaves': hide("o=>/Leaves_(N|T|P)|Leaf_/.test(o.material?.name)&&o.isInstancedMesh"),
  'sun shadow pass': `${G} const s=w.atmosphere.sun.shadow; s.autoUpdate=false; s.needsUpdate=false; return () => { s.autoUpdate=true; };`, 'grass': hide("o=>/grass-blades/.test(o.material?.name)"), 'trees': hide("o=>/Bark|Leaves_(N|T|P)|Leaf_/.test(o.material?.name)&&o.isInstancedMesh"), 'all vegetation': hide("o=>o.name==='vegetation'"), 'water + falls': hide("o=>o.name==='water'"), 'terrain': hide("o=>o.name==='terrain'"), 'puzzle entities': hide("o=>o.name==='entities'"), 'everything': hide("o=>o.isMesh"), 'particles + shafts': hide("o=>o.isInstancedMesh&&o.material?.transparent") };
for (const v of views) {
  await look(VIEWS[v]); const base = await page.evaluate(() => window.__measure()); console.log(`\n${v} at ${preset} ${W}x${H}: encode ${base.encode} ms, frame ${base.gpu} ms, ${base.calls} draws, ${base.triangles.toLocaleString('en')} triangles`);
  if (has('ablate')) { // base and variant alternate within seconds, so clock changes and other apps hit both alike
    const rows = []; for (const [name, code] of Object.entries(ABLATIONS).filter(([n]) => !arg('only') || arg('only').split(',').some((o) => n.includes(o)))) {
      const d = await page.evaluate(async (code) => { const out = []; for (let k = 0; k < 5; k++) { const a = await window.__flow(), undo = new Function(code)(); await window.__flow(40); const b = await window.__flow(); undo(); await window.__flow(40); out.push([a, b]); } return out; }, code);
      const diff = d.map(([a, b]) => a - b).sort((x, y) => x - y); rows.push({ without: name, 'frame ms': +(d.reduce((x, y) => x + y[0], 0) / 5).toFixed(2), 'saves ms (median of 5)': +diff[2].toFixed(2), spread: `${diff[0].toFixed(1)} to ${diff[4].toFixed(1)}` });
    } console.table(rows.sort((x, y) => y['saves ms (median of 5)'] - x['saves ms (median of 5)']));
  }
}
if (has('cpu')) {
  const cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); const m = await page.evaluate(() => window.__measure(200)); const { profile } = await cdp.send('Profiler.stop'), self = new Map(), dt = profile.timeDeltas, at = new Map(profile.nodes.map((n) => [n.id, n])); profile.samples.forEach((id, i) => { const f = at.get(id).callFrame, k = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().slice(0, 18)}:${f.lineNumber}:${f.columnNumber}`; self.set(k, (self.get(k) ?? 0) + dt[i] / 1000); });
  console.log(`\nCPU self time per frame (encode ${m.encode} ms)`); console.table([...self].filter(([k]) => !/^\((idle|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([fn, ms]) => ({ fn, 'ms/frame': +(ms / 215).toFixed(3) })));
}
await browser.close();
