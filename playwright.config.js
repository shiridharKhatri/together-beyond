import { defineConfig } from '@playwright/test';

// Own ports and a throwaway save directory, so tests never touch a running dev server or real adventures.
const SERVER = 2580, CLIENT = 5190;
export default defineConfig({
  testDir: 'tests/e2e', timeout: 180_000, expect: { timeout: 15_000 }, workers: 1, retries: 0, reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: `http://localhost:${CLIENT}`, viewport: { width: 1280, height: 720 }, screenshot: 'only-on-failure', launchOptions: { args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }, channel: 'chromium' },
  webServer: [
    { command: 'node server/src/index.js', url: `http://localhost:${SERVER}/healthz`, env: { SERVER_PORT: String(SERVER), MONGODB_URI: '', SAVE_DIR: 'test-results/saves', TB_TEST_HOOKS: '1', RECONNECT_SECONDS: '30' }, reuseExistingServer: false },
    { command: 'npm run dev -w client -- --bypass-lock', url: `http://localhost:${CLIENT}`, env: { CLIENT_PORT: String(CLIENT), VITE_SERVER_PORT: String(SERVER), VITE_CACHE_DIR: 'node_modules/.vite-e2e' }, reuseExistingServer: false },
  ],
});
