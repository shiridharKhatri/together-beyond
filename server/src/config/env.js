import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));
const ice = (s) => { const v = JSON.parse(s); if (!Array.isArray(v) || v.some((x) => !x.urls)) throw new Error('ICE_SERVERS must be a JSON list of {"urls": …}'); return v; };
const e = process.env, int = (k, d) => { const v = e[k] === undefined ? d : Number(e[k]); if (!Number.isInteger(v)) throw new Error(`${k} must be a whole number`); return v; };
export const config = {
  port: int(e.NODE_ENV === 'production' && e.PORT ? 'PORT' : 'SERVER_PORT', 2567), host: e.HOST || '0.0.0.0', production: e.NODE_ENV === 'production',
  mongoUri: e.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/together_beyond',
  dataDir: e.SAVE_DIR || path.join(ROOT, 'server/.data'),
  reconnectSeconds: int('RECONNECT_SECONDS', 120), inviteMinutes: int('INVITE_MINUTES', 120),
  allowedOrigins: (e.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: e.TRUST_PROXY === '1', simulateLatency: int('SIMULATE_LATENCY_MS', 0), iceServers: e.ICE_SERVERS === undefined ? [{ urls: 'stun:stun.cloudflare.com:3478' }] : e.ICE_SERVERS.trim() ? ice(e.ICE_SERVERS) : [], testHooks: e.TB_TEST_HOOKS === '1' && e.NODE_ENV !== 'production',
};
