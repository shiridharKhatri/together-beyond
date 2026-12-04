// Resolve, download, verify and extract every source in asset-sources.mjs. Safe to re-run: valid cached files are kept.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { SOURCES } from './asset-sources.mjs';
import { CACHE, LOCK, SOURCE, exists, hashFile, readJson, sniff, writeJson } from './lib/util.mjs';
import { download, extractZip, request } from './lib/download.mjs';

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const lock = await readJson(LOCK, {});

/** itch.io's public "no thanks, just take me to the downloads" flow for free packs. No account involved. */
async function resolveItch(s) {
  const jar = new Map();
  const call = async (url, init = {}) => {
    const res = await request(url, { ...init, headers: { ...(init.headers || {}), Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    return res;
  };
  const page = await (await call(s.source)).text();
  if (!/Creative Commons Zero|CC0/i.test(page)) throw new Error('CC0 licence statement not found on source page');
  const html = await (await call(`${s.source}/purchase`)).text();
  const token = /name="csrf_token" value="([^"]+)"/.exec(html)?.[1] ?? /csrf_token" value="([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error('could not find the free-download form');
  const form = (o) => ({ method: 'POST', body: new URLSearchParams(o) });
  const { url } = await (await call(`${s.source}/download_url`, form({ csrf_token: token }))).json();
  const dl = await (await call(url)).text();
  const upload = [...dl.matchAll(/data-upload_id="(\d+)"([\s\S]*?)(?=data-upload_id|$)/g)]
    .map((m) => ({ id: m[1], name: /title="([^"]+)"/.exec(m[2])?.[1] ?? '' })).find((u) => s.uploadMatch.test(u.name));
  if (!upload) throw new Error('no matching free upload');
  const file = await (await call(`${s.source}/file/${upload.id}?source=game_download`, form({ csrf_token: token }))).json();
  if (!file.url) throw new Error(`itch.io refused: ${JSON.stringify(file.errors ?? file)}`);
  // The CDN link is signed and expires, so the manifest records the stable upload reference instead.
  return [{ url: file.url, record: `${s.source} (upload ${upload.id}: ${upload.name})`, name: `${s.id}.zip` }];
}

async function resolvePolyHaven(s) {
  const f = await (await request(`https://api.polyhaven.com/files/${s.asset}`)).json();
  const pick = (n, ext) => ({ url: n[s.res][ext].url, md5: n[s.res][ext].md5, name: path.basename(new URL(n[s.res][ext].url).pathname) });
  return s.kind === 'hdri' ? [pick(f.hdri, 'hdr')] : [pick(f.Diffuse, 'jpg'), pick(f.nor_gl, 'jpg'), pick(f.arm, 'jpg')];
}

async function resolveOga(s) {
  const page = await (await request(s.source)).text();
  if (!/license-name'?"?>\s*CC0/.test(page)) throw new Error('CC0 licence not found on source page');
  const url = [...page.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+)"/g)].map((m) => m[1]).find((u) => u.endsWith('/' + s.file));
  if (!url) throw new Error(`file ${s.file} no longer listed`);
  return [{ url, name: decodeURIComponent(s.file).replace(/\s+/g, '_') }];
}
/** Plain-text skeletons (.asf) and takes (.amc). Their FAQ is the licence statement. */
async function resolveCmu(s) {
  const page = (await (await request(s.source)).text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); if (!/may be copied, modified, or redistributed without permission/i.test(page)) throw new Error('licence statement not found on source page');
  const at = (f) => ({ url: `http://mocap.cs.cmu.edu/subjects/${f.slice(0, 2)}/${f}`, name: f, plain: f.endsWith('.asf') ? /^(#|:version)/ : /^#!OML:ASF/ }); return [...s.subjects.map((x) => at(`${x}.asf`)), ...s.takes.map((x) => at(`${x}.amc`))];
}
const RESOLVE = { cmu: resolveCmu, itch: resolveItch, polyhaven: resolvePolyHaven, opengameart: resolveOga };

async function isValid(s) {
  const entry = lock[s.id];
  if (!entry) return false;
  for (const f of entry.files) {
    const p = path.join(CACHE, f.file);
    if (!await exists(p) || await hashFile(p) !== f.sha256) return false;
  }
  return exists(path.join(SOURCE, s.id));
}

async function acquire(s) {
  if (await isValid(s)) return console.log(`= ${s.id} (cached)`);
  const files = [];
  const out = path.join(SOURCE, s.id);
  for (const t of await RESOLVE[s.provider](s)) {
    const rel = `${s.id}/${t.name}`, dest = path.join(CACHE, rel);
    const bytes = await download(t.url, dest, { maxBytes: s.maxBytes });
    const type = t.plain ? (t.plain.test((await fs.readFile(dest, 'utf8')).slice(0, 400)) ? 'text' : 'unknown') : await sniff(dest);
    if (['html', 'empty', 'unknown'].includes(type)) { await fs.rm(dest); throw new Error(`${t.name} is not a real asset (${type})`); }
    if (t.md5 && await hashFile(dest, 'md5') !== t.md5) { await fs.rm(dest); throw new Error(`${t.name} checksum mismatch`); }
    files.push({ file: rel, url: t.record ?? t.url, bytes, type, sha256: await hashFile(dest), checksumVerified: !!t.md5 });
    if (type === 'zip') await extractZip(dest, out);
    else { await fs.mkdir(out, { recursive: true }); await fs.copyFile(dest, path.join(out, t.name)); }
  }
  lock[s.id] = { files, retrieved: new Date().toISOString() };
  await writeJson(LOCK, lock);
  console.log(`+ ${s.id} ${(files.reduce((a, f) => a + f.bytes, 0) / 1e6).toFixed(1)} MB`);
}

const failures = [];
for (const s of SOURCES.filter((x) => !only.length || only.some((o) => x.id.includes(o)))) {
  try { await acquire(s); } catch (e) { failures.push(s.id); console.error(`! ${s.id}: ${e.message}`); }
}
if (failures.length) { console.error(`\n${failures.length} source(s) failed: ${failures.join(', ')}`); process.exit(1); }
