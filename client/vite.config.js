import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFile } from 'node:fs/promises';

/** Development only: lets the in-game editor save the level file. Never part of a build. */
const levelSaver = { name: 'level-saver', apply: 'serve', configureServer(s) {
  s.middlewares.use('/__dev/level', (req, res) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress), sameSite = !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; const done = (code, m) => { res.statusCode = code; res.end(m); };
    if (req.method !== 'POST' || !local || !sameSite) return done(403, 'only the local editor may save'); let body = ''; req.on('data', (d) => { body += d; if (body.length > 2e6) req.destroy(); });
    req.on('end', async () => { try { const j = JSON.parse(body); if (j.id !== 'forgotten-forest' || j.schema !== 1) throw new Error('unexpected level'); const list = (a) => `[\n${a.map((x) => '    ' + JSON.stringify(x)).join(',\n')}\n  ]`; await writeFile(new URL('../shared/level-data/forgotten-forest.v1.json', import.meta.url), `{\n${Object.entries(j).map(([k, v]) => `  ${JSON.stringify(k)}: ${Array.isArray(v) && v.length && typeof v[0] === 'object' ? list(v) : JSON.stringify(v)}`).join(',\n')}\n}\n`); done(200, 'saved'); } catch (e) { done(400, e.message); } });
  });
} };

export default defineConfig({
  cacheDir: process.env.VITE_CACHE_DIR || undefined, // tests run beside a dev server, so they keep their own dependency cache
  plugins: [react(), levelSaver],
  server: { port: Number(process.env.CLIENT_PORT) || 5173, host: true, strictPort: true, fs: { allow: ['..'] } },
  optimizeDeps: { exclude: ['@tb/shared'], include: ['@dimforge/rapier3d-compat', 'three/webgpu', 'three/tsl'] },
  build: {
    target: 'es2023', assetsDir: 'build', chunkSizeWarningLimit: 2600,
    rollupOptions: { output: { manualChunks: (id) => (/node_modules\/three/.test(id) ? 'three' : /rapier/.test(id) ? 'rapier' : /node_modules/.test(id) ? 'vendor' : undefined) } },
  },
});
