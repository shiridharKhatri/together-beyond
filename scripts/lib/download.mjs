import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';

export const USER_AGENT = 'TogetherBeyondAssetPipeline/0.1 (free game asset fetcher)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function request(url, { retries = 3, timeoutMs = 30000, headers = {}, ...init } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(1000 * 2 ** attempt);
    try {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      last = new Error(`HTTP ${res.status} for ${new URL(url).host}`);
      if (res.status < 500 && res.status !== 429) break; // a refusal is an answer, not something to retry
    } catch (e) { last = e; }
  }
  throw last;
}

/** Stream to `<dest>.part`, enforcing a byte ceiling, then rename atomically. */
export async function download(url, dest, { maxBytes, timeoutMs = 600000, retries = 2, ...opts }) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await request(url, { ...opts, timeoutMs, retries: 0 });
      if (Number(res.headers.get('content-length')) > maxBytes) throw new Error(`exceeds size limit ${maxBytes}`);
      let n = 0;
      const limit = new Transform({ transform(c, _, cb) { n += c.length; cb(n > maxBytes ? new Error(`exceeds size limit ${maxBytes}`) : null, c); } });
      await pipeline(Readable.fromWeb(res.body), limit, createWriteStream(part));
      await fs.rename(part, dest);
      return n;
    } catch (e) { last = e; await fs.rm(part, { force: true }); if (/size limit|HTTP 4/.test(e.message)) break; await sleep(2000 * (attempt + 1)); }
  }
  throw last;
}

/** Extract a zip, rejecting traversal, absolute paths, symlinks, executables and decompression bombs. */
export function extractZip(file, dest, { maxTotal = 3e9, maxEntries = 20000, filter = () => true } = {}) {
  const root = path.resolve(dest);
  const blocked = /\.(exe|dll|bat|cmd|sh|app|dmg|pkg|msi|js|mjs|py|jar|command|scr|ps1)$/i;
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      let total = 0, count = 0;
      const fail = (e) => { zip.close(); reject(e); };
      zip.on('error', fail).on('end', () => resolve({ count, total }));
      zip.on('entry', (entry) => {
        const name = entry.fileName;
        const out = path.resolve(root, name);
        const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
        if (!out.startsWith(root + path.sep) && out !== root) return fail(new Error(`unsafe path ${name}`));
        if (mode === 0xa000) return fail(new Error(`symlink in archive: ${name}`));
        if (/\/$/.test(name) || /__MACOSX|\.DS_Store/.test(name) || blocked.test(name) || !filter(name)) return zip.readEntry();
        total += entry.uncompressedSize;
        if (++count > maxEntries || total > maxTotal) return fail(new Error('archive too large'));
        zip.openReadStream(entry, async (e, rs) => {
          if (e) return fail(e);
          try { await fs.mkdir(path.dirname(out), { recursive: true }); await pipeline(rs, createWriteStream(out)); zip.readEntry(); } catch (x) { fail(x); }
        });
      });
      zip.readEntry();
    });
  });
}
