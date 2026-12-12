import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObsConnectionManager, ObsCommandError, type ObsClientLike } from './connection-manager.js';
import type { Logger } from '../logging/logger.js';

class MockObsClient extends EventEmitter implements ObsClientLike {
  public connectImpl: (url?: string, password?: string) => Promise<unknown> = async () => ({});
  public disconnectImpl: () => Promise<void> = async () => {};
  public callImpl: (requestType: string, requestData?: Record<string, unknown>) => Promise<any> =
    async (requestType) => {
      switch (requestType) {
        case 'GetVersion':
          return { obsVersion: '31.0.0', obsWebSocketVersion: '5.5.4' };
        case 'GetSceneList':
          return {
            currentProgramSceneName: 'Welcome',
            scenes: [
              { sceneName: 'Welcome', sceneIndex: 0 },
              { sceneName: 'Worship', sceneIndex: 1 },
              { sceneName: 'Sermon', sceneIndex: 2 },
            ],
          };
        case 'GetStreamStatus':
          return { outputActive: false };
        case 'GetRecordStatus':
          return { outputActive: false, outputPaused: false };
        case 'SetCurrentProgramScene':
          return {};
        case 'GetCurrentProgramScene':
          return { currentProgramSceneName: 'Worship' };
        default:
          return {};
      }
    };

  async connect(url?: string, password?: string): Promise<unknown> {
    return this.connectImpl(url, password);
  }

  async disconnect(): Promise<void> {
    return this.disconnectImpl();
  }

  async call<T = Record<string, unknown>>(
    requestType: string,
    requestData?: Record<string, unknown>
  ): Promise<T> {
    return this.callImpl(requestType, requestData) as Promise<T>;
  }
}

const silentLogger: Logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe('ObsConnectionManager (Mocked OBS)', () => {
  let mockClient: MockObsClient;
  let manager: ObsConnectionManager;

  beforeEach(() => {
    mockClient = new MockObsClient();
    manager = new ObsConnectionManager({
      url: 'ws://127.0.0.1:4455',
      password: 'secret-password',
      logger: silentLogger,
      clientFactory: () => mockClient,
      baseReconnectDelayMs: 50,
      maxReconnectDelayMs: 200,
    });
  });

  it('connects and hydrates initial OBS state', async () => {
    await manager.connect();
    const status = manager.getStatus();
    expect(status.connectionState).toBe('connected');
    expect(status.obsVersion).toBe('31.0.0');
    expect(status.currentScene).toBe('Welcome');
    expect(status.scenes).toHaveLength(3);
  });

  it('detects authentication failure and does not schedule reconnect', async () => {
    mockClient.connectImpl = async () => {
      const err = new Error('Authentication failed') as Error & { code?: number };
      err.code = 4009;
      throw err;
    };

    await manager.connect();
    const status = manager.getStatus();
    expect(status.connectionState).toBe('authentication_failed');
    expect(status.reconnectAttempt).toBe(0);
  });

  it('switches scene and verifies resulting program scene', async () => {
    await manager.connect();
    const confirmed = await manager.switchScene('Worship');
    expect(confirmed).toBe('Worship');
    expect(manager.getStatus().currentScene).toBe('Worship');
  });

  it('rejects unknown scene names without calling OBS', async () => {
    await manager.connect();
    await expect(manager.switchScene('NonExistent')).rejects.toThrow(ObsCommandError);
  });

  it('updates state when OBS emits CurrentProgramSceneChanged', async () => {
    await manager.connect();
    const events: string[] = [];
    manager.on('ws-event', (ev) => events.push(ev.type));

    mockClient.emit('CurrentProgramSceneChanged', { sceneName: 'Sermon' });
    expect(manager.getStatus().currentScene).toBe('Sermon');
    expect(events).toContain('obs.scene.changed');
  });

  it('transitions to reconnecting on ConnectionClosed', async () => {
    await manager.connect();
    mockClient.emit('ConnectionClosed');
    expect(manager.getStatus().connectionState).toBe('reconnecting');
    await manager.disconnect();
  });

  it('automatically reconnects and refreshes OBS state after ConnectionClosed', async () => {
    await manager.connect();
    expect(manager.getStatus().currentScene).toBe('Welcome');

    // Simulate scene changing while disconnected
    mockClient.callImpl = async (requestType) => {
      switch (requestType) {
        case 'GetVersion':
          return { obsVersion: '31.0.0', obsWebSocketVersion: '5.5.4' };
        case 'GetSceneList':
          return {
            currentProgramSceneName: 'Sermon',
            scenes: [
              { sceneName: 'Welcome', sceneIndex: 0 },
              { sceneName: 'Worship', sceneIndex: 1 },
              { sceneName: 'Sermon', sceneIndex: 2 },
            ],
          };
        case 'GetStreamStatus':
          return { outputActive: false };
        case 'GetRecordStatus':
          return { outputActive: false, outputPaused: false };
        default:
          return {};
      }
    };

    mockClient.emit('ConnectionClosed');
    expect(manager.getStatus().connectionState).toBe('reconnecting');

    // Wait for baseReconnectDelayMs (50ms) + connect
    await new Promise((r) => setTimeout(r, 150));

    const status = manager.getStatus();
    expect(status.connectionState).toBe('connected');
    expect(status.currentScene).toBe('Sermon');
    expect(status.reconnectAttempt).toBe(0);
    await manager.disconnect();
  });
});
