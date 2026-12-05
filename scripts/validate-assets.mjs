// Fails the build if a shipped asset is missing, altered, mislabelled, unlicensed, or referenced by a level but absent.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { PUBLIC, ROOT, exists, hashFile, readJson, sniff, walk } from './lib/util.mjs';
import { describe, makeIO } from './inspect-model.mjs';

const problems = [], bad = (m) => problems.push(m), manifest = await readJson(path.join(ROOT, 'ASSET_MANIFEST.json'), null);
if (!manifest) { console.error('ASSET_MANIFEST.json is missing. Run: npm run assets'); process.exit(1); }
const FIELDS = ['id', 'name', 'author', 'sourceUrl', 'license', 'attribution', 'localPath', 'format', 'size', 'sha256', 'optimization'], OK = new Set(['LicenseRef-Original' /* made for this project, no third-party terms */, 'CC0-1.0', 'CC-BY-4.0', 'Apache-2.0', 'MIT', 'OFL-1.1', 'CC0-1.0 AND LicenseRef-CMU-mocap' /* free to copy, modify and redistribute, see THIRD_PARTY_LICENSES.md */]), ids = new Set();
for (const a of manifest.assets) {
  for (const f of FIELDS) if (a[f] === undefined || a[f] === null || a[f] === '') bad(`${a.localPath}: missing ${f}`);
  if (ids.has(a.id)) bad(`duplicate id ${a.id}`); ids.add(a.id); if (!OK.has(a.license)) bad(`${a.localPath}: licence ${a.license} is not on the allowed list`);
  const p = path.join(ROOT, a.localPath); if (!await exists(p)) { bad(`missing file ${a.localPath}`); continue; }
  if (await hashFile(p) !== a.sha256) bad(`${a.localPath}: checksum differs from manifest`);
  if (/\.(glb|ktx2|mp3|hdr)$/.test(p)) { const t = await sniff(p), ext = path.extname(p).slice(1); if (t !== ext) bad(`${a.localPath}: contents are ${t}, not ${ext}`); }
}
const listed = new Set(manifest.assets.map((a) => path.join(ROOT, a.localPath)));
for (const f of await walk(PUBLIC)) if (!listed.has(f) && !f.endsWith('manifest.json') && !f.includes('/thumbnails/')) bad(`unlisted asset ${path.relative(ROOT, f)}`);
if (!process.argv.includes('--quick')) {
  const io = await makeIO(), names = {};
  for (const [kit, file] of Object.entries({ nature: 'vegetation/nature.glb', ruins: 'environments/ruins.glb', props: 'props/props.glb' })) { const d = await io.read(path.join(PUBLIC, file)); names[kit] = new Set(d.getRoot().listNodes().map((n) => n.getName())); }
  const level = await readJson(path.join(ROOT, 'shared/level-data/forgotten-forest.v1.json')); for (const s of level.statics) if (!names[s.kit ?? 'nature'].has(s.model)) bad(`level uses ${s.model}, which is not in the ${s.kit ?? 'nature'} kit`);
  for (const c of ['luna', 'sol']) { const d = describe(await io.read(path.join(PUBLIC, `characters/${c}/${c}.glb`))); if (d.joints < 27) bad(`${c} has ${d.joints} joints, expected the 23 shared ones plus cape and hair`); if (d.size[1] < 2 || d.size[1] > 2.8) bad(`${c} is ${d.size[1]} units tall`); }
  const clips = new Set(describe(await io.read(path.join(PUBLIC, 'animations/animations.glb'))).clips); for (const c of ['idle', 'walk', 'run', 'sprint', 'jumpStart', 'jumpLoop', 'land', 'swim', 'swimIdle', 'climb', 'wade', 'holding', 'spell', 'hush', 'grow', 'kindle', 'interact', 'pickup', 'wave', 'cheer', 'highfive', 'offer', 'dance', 'sitDown', 'sit', 'idleLook', 'hug', 'kissA', 'kissB', 'celebrate', 'danceA', 'danceB', 'sitA', 'sitB', 'backLead', 'backRide', 'carryLead', 'carryRide', 'boostA', 'boostB', 'pullA', 'pullB', 'brace']) if (!clips.has(c)) bad(`animation ${c} is missing`);
}
if (problems.length) { console.error(`${problems.length} asset problem(s):\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`assets valid: ${manifest.assets.length} files`);
