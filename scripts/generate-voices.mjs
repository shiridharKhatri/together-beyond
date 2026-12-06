// Bump `version` in voice/voices.json after changing synth.py, so that everything is recorded again.
// Records every line of dialogue locally with Kokoro TTS and packs it for the game. Nothing is sent anywhere and nothing runs in the browser.
//   npm run voices                         make whatever is new or changed
//   npm run voices -- --check              also listen back with a speech recogniser and list doubtful takes
//   npm run voices -- --only hug,chat      limit to ids starting with these words   --force  redo them
//   npm run voices -- --say "Hello there|happy" --who sol      try a line out: writes .asset-cache/kokoro/try.wav
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { allLines } from '../shared/dialogue/lines.js';
import { PUBLIC, ROOT, exists, hashFile, readJson, writeJson } from './lib/util.mjs';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const HOME = path.join(ROOT, '.asset-cache/kokoro'), MODEL = path.join(HOME, 'model'), TAKES = path.join(HOME, 'takes'), OUT = path.join(PUBLIC, 'audio/voice'), PY = path.join(HOME, 'venv/bin/python'), cfg = await readJson(path.join(ROOT, 'scripts/voice/voices.json')), env = { ...process.env, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', PYTHONWARNINGS: 'ignore', TOKENIZERS_PARALLELISM: 'false' };
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { stdio: ['ignore', 'inherit', 'pipe'], env, cwd: ROOT, ...o }); if (r.status) throw new Error(`${path.basename(cmd)} failed\n${r.stderr?.toString().split('\n').slice(-12).join('\n')}`); }, has = (c) => !spawnSync(c, ['--version'], { stdio: 'ignore' }).error;

// ---------------------------------------------------------------- setup: a private Python environment and the model, both inside .asset-cache
async function setup() {
  if (!has('ffmpeg')) throw new Error('ffmpeg is needed to compress the voices. Install it and run this again.');
  const want = createHash('sha256').update(JSON.stringify(cfg.packages)).digest('hex').slice(0, 12), mark = path.join(HOME, 'installed'); await fs.mkdir(path.join(MODEL, 'voices'), { recursive: true });
  if (!await exists(PY) || (await fs.readFile(mark, 'utf8').catch(() => '')) !== want) {
    console.log('Setting up Kokoro in .asset-cache/kokoro (about 1 GB, once)'); if (has('uv')) { if (!await exists(PY)) run('uv', ['venv', '-q', '--python', '3.12', path.join(HOME, 'venv')]); run('uv', ['pip', 'install', '-q', '--python', PY, ...cfg.packages]); }
    else { const py = ['python3.12', 'python3.11', 'python3.10'].find(has); if (!py) throw new Error('Kokoro needs Python 3.10 to 3.12, or uv to fetch one.'); if (!await exists(PY)) run(py, ['-m', 'venv', path.join(HOME, 'venv')]); run(PY, ['-m', 'pip', 'install', '-q', ...cfg.packages]); } await fs.writeFile(mark, want);
  }
  const { repo, revision, files } = cfg.model, base = `https://huggingface.co/${repo}/resolve/${revision}`, names = [...new Set(Object.values(cfg.voices).flatMap((v) => Object.keys(v.blend)))]; let sums = null;
  const get = async (rel, sum) => { const to = path.join(MODEL, rel); if (await exists(to) && await hashFile(to) === sum) return; console.log(`  downloading ${rel}`); const r = await fetch(`${base}/${rel}`); if (!r.ok) throw new Error(`${rel}: ${r.status}`); await fs.writeFile(to, Buffer.from(await r.arrayBuffer())); if (await hashFile(to) !== sum) { await fs.rm(to); throw new Error(`${rel}: checksum mismatch`); } };
  for (const [f, sum] of Object.entries(files)) await get(f, sum); const seen = path.join(HOME, 'voice-sums.json'); sums = await readJson(seen, null); if (!sums || names.some((n) => !sums[n])) { const tree = await (await fetch(`https://huggingface.co/api/models/${repo}/tree/${revision}/voices`)).json(); sums = Object.fromEntries(tree.map((t) => [path.basename(t.path, '.pt'), t.lfs.oid])); await writeJson(seen, sums); } for (const n of names) await get(`voices/${n}.pt`, sums[n]);
}
const speak = async (jobs, dir) => { const f = path.join(HOME, 'jobs.json'); await writeJson(f, { voices: cfg.voices, moods: cfg.moods, jobs }); run(PY, ['scripts/voice/synth.py', f, MODEL, dir]); return f; };
// ---------------------------------------------------------------- one-off line
if (arg('say')) { await setup(); const [say, mood = 'calm'] = arg('say').split('|'); await speak([{ id: 'try', who: arg('who', 'luna'), say, mood }], HOME); console.log(`${path.relative(ROOT, path.join(HOME, 'try.wav'))}  ${(await readJson(path.join(HOME, 'try.json'))).seconds} s`); process.exit(); }

// ---------------------------------------------------------------- the whole script
const levels = await Promise.all(['forgotten-forest', 'frozen-peaks'].map((c) => readJson(path.join(ROOT, `shared/level-data/${c}.v1.json`)))), lines = [...new Map(levels.flatMap((l) => [...allLines(l)])).values()], /* every chapter's lines, shared ones once */ stampFile = path.join(HOME, 'takes.json'), stamps = await readJson(stampFile, {}), only = arg('only')?.split?.(',');
const job = (l) => ({ id: l.id, who: l.who, mood: l.mood, say: (l.say ?? l.text).replace(/…/g, '...').replace(/[“”"]/g, ''), ...(cfg.retakes?.[l.id] ?? {}) }), key = (j) => createHash('sha256').update(JSON.stringify([j, cfg.voices[j.who], cfg.moods[j.mood], cfg.model.revision, cfg.version])).digest('hex').slice(0, 16);
const jobs = lines.map(job), mine = (j) => !only || only.some((o) => j.id.startsWith(o)), todo = []; for (const j of jobs) if (mine(j) && (arg('force') || stamps[j.id] !== key(j) || !await exists(path.join(TAKES, `${j.id}.mp3`)))) todo.push(j);
await fs.mkdir(TAKES, { recursive: true }); await fs.mkdir(OUT, { recursive: true }); if (todo.length || arg('check')) await setup();
if (todo.length) {
  console.log(`Recording ${todo.length} of ${lines.length} lines`); await speak(todo, TAKES);
  for (const j of todo) { execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(TAKES, `${j.id}.wav`), '-af', 'highpass=f=90,equalizer=f=3200:t=q:w=1.1:g=1.6', '-ac', '1', '-ar', '24000', '-codec:a', 'libmp3lame', '-q:a', '5', '-map_metadata', '-1', path.join(TAKES, `${j.id}.mp3`)]); stamps[j.id] = key(j); } await writeJson(stampFile, stamps);
}
if (arg('check')) {
  const f = path.join(HOME, 'check-jobs.json'), fresh = path.join(HOME, 'check-new.json'), report = path.join(HOME, 'check.json'), list = jobs.filter(mine), r = await readJson(report, {}), due = list.filter((j) => r[j.id]?.key !== key(j)); await writeJson(f, { jobs: due }); if (due.length) console.log(`Listening to ${due.length} lines (about a second and a half each)`); if (due.length) run(PY, ['scripts/voice/check.py', f, TAKES, path.join(HOME, 'whisper'), fresh], { env: { ...env, HF_HUB_OFFLINE: await exists(path.join(HOME, 'whisper')) ? '1' : '0' } }); for (const [id, x] of Object.entries(due.length ? await readJson(fresh) : {})) r[id] = { ...x, key: key(jobs.find((j) => j.id === id)) }; await writeJson(report, r); const bad = Object.entries(r).filter(([id, x]) => list.some((j) => j.id === id) && x.score !== undefined && x.score < 0.72), med = (w, k) => { const a = list.filter((j) => j.who === w).map((j) => r[j.id][k]).filter(Boolean).sort((x, y) => x - y); return a[a.length >> 1]; };
  console.log(`Understood ${list.filter((j) => r[j.id].score >= 0.72).length} of ${list.filter((j) => r[j.id].score !== undefined).length} spoken lines. Median pitch: Luna ${med('luna', 'f0')} Hz, Sol ${med('sol', 'f0')} Hz`); for (const [id, x] of bad) console.log(`  ${id.padEnd(22)} ${x.score}  "${jobs.find((j) => j.id === id).say}"  heard "${x.heard}"`);
}
// Packs: plain MP3 files laid end to end. The index says where each one starts, how long it lasts and how the mouth moves.
const index = {}, groups = {}, B64 = 'ABCDEFGHIJKLMNOP'; for (const l of lines) (groups[l.group] ??= []).push(l); let total = 0, seconds = 0;
for (const [g, list] of Object.entries(groups)) { const parts = []; let at = 0; for (const l of list) { const mp3 = await fs.readFile(path.join(TAKES, `${l.id}.mp3`)), t = await readJson(path.join(TAKES, `${l.id}.json`)); index[l.id] = [g, at, mp3.length, t.seconds, t.mouth.map(([o, r]) => B64[o] + B64[r]).join('')]; parts.push(mp3); at += mp3.length; seconds += t.seconds; } await fs.writeFile(path.join(OUT, `${g}.pack`), Buffer.concat(parts)); total += at; }
for (const f of await fs.readdir(OUT)) if (f.endsWith('.pack') && !groups[path.basename(f, '.pack')]) await fs.rm(path.join(OUT, f)); await fs.writeFile(path.join(OUT, 'index.json'), JSON.stringify(index));
await fs.writeFile(path.join(ROOT, 'shared/dialogue/timing.js'), `// Generated by scripts/generate-voices.mjs: how long each recorded line lasts, in seconds. The server uses it to take turns.\nexport const SECONDS = ${JSON.stringify(Object.fromEntries(Object.entries(index).map(([k, v]) => [k, v[3]])), null, 0).replace(/,"/g, ',\n"')};\n`);
console.log(`${lines.length} lines, ${Math.round(seconds)} s, ${(total / 1e6).toFixed(2)} MB in ${Object.keys(groups).length} packs`);
