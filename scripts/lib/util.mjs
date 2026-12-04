import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CACHE = path.join(ROOT, '.asset-cache');
export const SOURCE = path.join(ROOT, 'assets-source');
export const PUBLIC = path.join(ROOT, 'client/public/assets');
export const LOCK = path.join(CACHE, 'downloads.lock.json');

export const exists = (p) => fs.access(p).then(() => true, () => false);
export const readJson = async (p, fallback) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return fallback; } };
export const writeJson = async (p, v) => { await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, JSON.stringify(v, null, 2) + '\n'); };

export function hashFile(file, algo = 'sha256') {
  return new Promise((res, rej) => {
    const h = createHash(algo);
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

export async function walk(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p)); else if (e.isFile()) out.push(p);
  }
  return out;
}

const MAGIC = [
  ['zip', (b) => b.readUInt32LE(0) === 0x04034b50],
  ['glb', (b) => b.toString('latin1', 0, 4) === 'glTF'],
  ['png', (b) => b.readUInt32BE(0) === 0x89504e47],
  ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8],
  ['webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
  ['wav', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE'],
  ['ogg', (b) => b.toString('latin1', 0, 4) === 'OggS'],
  ['mp3', (b) => b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)],
  ['hdr', (b) => b.toString('latin1', 0, 2) === '#?'],
  ['ktx2', (b) => b.toString('latin1', 1, 7) === 'KTX 20'],
];
/** Identify a file by its leading bytes; returns 'html' for error pages saved under a binary name. */
export async function sniff(file) {
  const fh = await fs.open(file);
  const b = Buffer.alloc(64);
  const { bytesRead } = await fh.read(b, 0, 64, 0); await fh.close();
  if (bytesRead < 12) return 'empty';
  for (const [t, test] of MAGIC) if (test(b)) return t;
  if (/^\s*<(!doctype|html|\?xml)/i.test(b.toString('utf8'))) return 'html';
  return 'unknown';
}
