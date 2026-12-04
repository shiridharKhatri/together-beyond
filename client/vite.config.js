import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.CLIENT_PORT) || 5173, host: true, strictPort: true, fs: { allow: ['..'] } },
  optimizeDeps: { exclude: ['@tb/shared'], include: ['@dimforge/rapier3d-compat', 'three/webgpu', 'three/tsl'] },
  build: {
    target: 'es2023', assetsDir: 'build', chunkSizeWarningLimit: 2600,
    rollupOptions: { output: { manualChunks: (id) => (/node_modules\/three/.test(id) ? 'three' : /rapier/.test(id) ? 'rapier' : /node_modules/.test(id) ? 'vendor' : undefined) } },
  },
});
