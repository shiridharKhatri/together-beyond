// After `vite build`: writes .br and .gz beside every text file in client/dist that is worth compressing, so the server
// can send them without compressing on each request. Models, textures and sounds are already compressed and are skipped.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = path.resolve(import.meta.dirname, '../client/dist'), TEXT = /\.(js|mjs|css|wasm|json|html|svg|webmanifest|txt)$/;
const walk = async (d) => (await Promise.all((await fs.readdir(d, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])))).flat();
let before = 0, after = 0, n = 0;
for (const f of await walk(DIST)) {
  if (!TEXT.test(f)) continue; const raw = await fs.readFile(f); if (raw.length < 1024) continue;
  const br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }), gz = zlib.gzipSync(raw, { level: 9 });
  if (br.length > raw.length * 0.9) continue; await fs.writeFile(f + '.br', br); await fs.writeFile(f + '.gz', gz); before += raw.length; after += br.length; n++;
}
console.log(`precompressed ${n} files: ${(before / 1e6).toFixed(2)} MB to ${(after / 1e6).toFixed(2)} MB with Brotli`);
