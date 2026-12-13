import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApp } from './app.js';
import { AuthService } from '../security/auth.js';
import { ObsConnectionManager, type ObsClientLike } from '../obs/connection-manager.js';
import type { CompanionConfig } from '../config/env.js';
import type { Logger } from '../logging/logger.js';

class StubObsClient extends EventEmitter implements ObsClientLike {
  async connect() {
    return {};
  }
  async disconnect() {}
  async call<T = Record<string, unknown>>(): Promise<T> {
    return {} as T;
  }
}

const silentLogger: Logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const testConfig: CompanionConfig = {
  ENABLE_LAN: false,
  COMPANION_HOST: '127.0.0.1',
  COMPANION_PORT: 4545,
  ALLOWED_ORIGINS: ['http://127.0.0.1:4545', 'http://localhost:5173'],
  OBS_WS_URL: 'ws://127.0.0.1:4455',
  OBS_WS_PASSWORD: 'super-secret-obs-password',
  REQUEST_TIMEOUT_MS: 5000,
};

describe('Companion HTTP Security (Integration)', () => {
  let authService: AuthService;
  let obsManager: ObsConnectionManager;

  beforeEach(() => {
    authService = new AuthService();
    obsManager = new ObsConnectionManager({
      url: testConfig.OBS_WS_URL,
      password: testConfig.OBS_WS_PASSWORD,
      logger: silentLogger,
      clientFactory: () => new StubObsClient(),
    });
  });

  it('rejects unauthenticated /api/obs/status and /api/obs/scenes/current', async () => {
    const app = await createApp({
      config: testConfig,
      obsManager,
      authService,
      logger: silentLogger,
    });

    const statusRes = await app.inject({
      method: 'GET',
      url: '/api/obs/status',
      headers: { host: '127.0.0.1:4545' },
    });
    expect(statusRes.statusCode).toBe(401);

    const switchRes = await app.inject({
      method: 'POST',
      url: '/api/obs/scenes/current',
      headers: {
        host: '127.0.0.1:4545',
        origin: 'http://127.0.0.1:4545',
      },
      payload: { sceneName: 'Worship' },
    });
    expect(switchRes.statusCode).toBe(401);
    await app.close();
  });

  it('rejects missing or invalid Origin on state-changing requests and invalid Host headers', async () => {
    const app = await createApp({
      config: testConfig,
      obsManager,
      authService,
      logger: silentLogger,
    });

    const badHost = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { host: 'evil.example.com:4545' },
    });
    expect(badHost.statusCode).toBe(403);

    const missingOrigin = await app.inject({
      method: 'POST',
      url: '/api/auth/pair',
      headers: { host: '127.0.0.1:4545' },
      payload: { token: '1234567890123456' },
    });
    expect(missingOrigin.statusCode).toBe(403);

    const badOrigin = await app.inject({
      method: 'POST',
      url: '/api/auth/pair',
      headers: {
        host: '127.0.0.1:4545',
        origin: 'http://evil.example.com',
      },
      payload: { token: '1234567890123456' },
    });
    expect(badOrigin.statusCode).toBe(403);
    await app.close();
  });

  it('never leaks OBS_WS_PASSWORD in health or auth responses', async () => {
    const app = await createApp({
      config: testConfig,
      obsManager,
      authService,
      logger: silentLogger,
    });

    const healthRes = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { host: '127.0.0.1:4545' },
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.body).not.toContain('super-secret-obs-password');
    await app.close();
  });
});
