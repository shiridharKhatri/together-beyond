// One command from clone to playable. Installs nothing outside this folder; reports optional tools instead.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), run = (c, a) => { console.log(`> ${c} ${a.join(' ')}`); execFileSync(c, a, { cwd: ROOT, stdio: 'inherit' }); }, has = (c, a = ['-version']) => spawnSync(c, a).status === 0;
if (Number(process.versions.node.split('.')[0]) < 22) { console.error(`Node 22 or newer is needed; this is ${process.versions.node}.`); process.exit(1); }
if (!existsSync(path.join(ROOT, 'node_modules/three'))) run('npm', ['install']);
if (!existsSync(path.join(ROOT, '.env'))) { copyFileSync(path.join(ROOT, '.env.example'), path.join(ROOT, '.env')); console.log('Created .env from .env.example'); }
const valid = spawnSync('node', ['scripts/validate-assets.mjs', '--quick'], { cwd: ROOT }).status === 0;
if (valid) console.log('Assets: present and verified.'); else { if (!has('ffmpeg')) { console.error('Rebuilding assets needs ffmpeg (brew install ffmpeg).'); process.exit(1); } console.log('Assets: rebuilding from source packs (about 900 MB of downloads, 10 minutes of encoding).'); run('npm', ['run', 'assets']); }
const mongo = await new Promise((r) => { const s = connect(27017, '127.0.0.1').on('connect', () => { s.destroy(); r(true); }).on('error', () => r(false)); });
console.log(`MongoDB on :27017  ${mongo ? 'yes' : 'no  (saves will be written to server/.data instead)'}\nffmpeg             ${has('ffmpeg') ? 'yes' : 'no  (only needed to rebuild audio)'}\nBlender CLI        ${has('blender', ['--version']) ? 'yes' : 'no  (only needed for scripts/convert-models.py, which no current asset uses)'}\n\nReady. Start with: npm run dev   then open http://localhost:5173`);
