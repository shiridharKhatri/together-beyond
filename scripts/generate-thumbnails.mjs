// Renders every model with the game's own renderer. Needs the dev server: npm run dev, then npm run assets:thumbnails
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { PUBLIC, walk } from './lib/util.mjs';

const url = process.argv[2] || 'http://localhost:5173', out = path.join(PUBLIC, 'thumbnails'); await fs.mkdir(out, { recursive: true });
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 320, height: 320 } }); p.on('pageerror', (e) => console.error(e.message));
await p.goto(`${url}/?gallery`); await p.waitForFunction(() => window.__gallery, null, { timeout: 120000, polling: 200 }); await p.evaluate(() => { window.__gallery.panel.hidden = true; });
const names = await p.evaluate(() => window.__gallery.names); for (const n of names) { await p.evaluate((x) => window.__gallery.focus(x, true), n); await p.waitForTimeout(120); await p.screenshot({ path: path.join(out, `${n.replace('/', '-')}.jpg`), type: 'jpeg', quality: 78 }); }
await b.close(); console.log(`${(await walk(out)).length} thumbnails in client/public/assets/thumbnails`);
