import { EventEmitter } from 'node:events';
import OBSWebSocket from 'obs-websocket-js';
import type {
  ObsConnectionState,
  ObsScene,
  ObsStatus,
  StageLinkWsEvent,
} from '@stagelink/shared';
import type { Logger } from '../logging/logger.js';

export interface ObsClientLike {
  connect(url?: string, password?: string): Promise<unknown>;
  disconnect(): Promise<void>;
  call<T = Record<string, unknown>>(requestType: string, requestData?: Record<string, unknown>): Promise<T>;
  on(event: string, listener: (...args: any[]) => void): this;
  removeAllListeners(event?: string): this;
}

export interface ObsConnectionManagerOptions {
  url: string;
  password: string;
  logger: Logger;
  clientFactory?: () => ObsClientLike;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
}

export class ObsCommandError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = 'ObsCommandError';
  }
}

export class ObsConnectionManager extends EventEmitter {
  private client: ObsClientLike;
  private readonly url: string;
  private readonly password: string;
  private readonly logger: Logger;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;

  private connectPromise: Promise<void> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;

  private state: ObsStatus = {
    connectionState: 'disconnected',
    obsVersion: null,
    obsWebSocketVersion: null,
    currentScene: null,
    scenes: [],
    streaming: false,
    recording: false,
    recordingPaused: false,
    lastError: null,
    reconnectAttempt: 0,
    updatedAt: new Date().toISOString(),
  };

  constructor(options: ObsConnectionManagerOptions) {
    super();
    this.url = options.url;
    this.password = options.password;
    this.logger = options.logger;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? 1000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 30000;
    this.client = options.clientFactory
      ? options.clientFactory()
      : (new OBSWebSocket() as unknown as ObsClientLike);

    this.attachClientListeners();
  }

  public getStatus(): ObsStatus {
    return {
      ...this.state,
      scenes: [...this.state.scenes],
    };
  }

  public getScenes(): ObsScene[] {
    return [...this.state.scenes];
  }

  public async connect(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }
    if (this.state.connectionState === 'connected') {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.clearReconnectTimer();
    const nextState: ObsConnectionState =
      this.state.reconnectAttempt > 0 ? 'reconnecting' : 'connecting';
    this.updateConnectionState(nextState, null);

    this.connectPromise = this.performConnect().finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  public async disconnect(): Promise<void> {
    this.isShuttingDown = true;
    this.clearReconnectTimer();
    try {
      await this.client.disconnect();
    } catch {
      // Ignore errors during shutdown
    }
    this.state = {
      ...this.state,
      connectionState: 'disconnected',
      reconnectAttempt: 0,
      updatedAt: new Date().toISOString(),
    };
    this.emitEvent({
      type: 'obs.connection.changed',
      timestamp: this.state.updatedAt,
      payload: {
        connectionState: this.state.connectionState,
        reconnectAttempt: this.state.reconnectAttempt,
        lastError: this.state.lastError,
        status: this.getStatus(),
      },
    });
  }

  public async switchScene(sceneName: string): Promise<string> {
    if (this.state.connectionState !== 'connected') {
      throw new ObsCommandError(
        'OBS_NOT_CONNECTED',
        'Cannot switch scene: OBS is not connected.',
        503
      );
    }

    const knownScene = this.state.scenes.find((s) => s.sceneName === sceneName);
    if (!knownScene) {
      throw new ObsCommandError(
        'SCENE_NOT_FOUND',
        `Scene "${sceneName}" does not exist in the current OBS scene collection.`,
        400
      );
    }

    try {
      await this.client.call('SetCurrentProgramScene', { sceneName });
      const verify = await this.client.call<{ currentProgramSceneName: string }>(
        'GetCurrentProgramScene'
      );
      const confirmedScene = verify.currentProgramSceneName;

      if (confirmedScene !== sceneName) {
        throw new ObsCommandError(
          'SCENE_VERIFICATION_FAILED',
          `OBS reported active scene "${confirmedScene}" instead of "${sceneName}".`,
          502
        );
      }

      if (this.state.currentScene !== confirmedScene) {
        this.state.currentScene = confirmedScene;
        this.state.updatedAt = new Date().toISOString();
        this.emitEvent({
          type: 'obs.scene.changed',
          timestamp: this.state.updatedAt,
          payload: { currentScene: confirmedScene },
        });
      }

      return confirmedScene;
    } catch (err) {
      if (err instanceof ObsCommandError) {
        throw err;
      }
      const message = err instanceof Error ? err.message : 'Unknown OBS error';
      this.logger.error('Failed to switch OBS scene', { sceneName, error: message });
      throw new ObsCommandError('OBS_COMMAND_FAILED', `Failed to switch scene: ${message}`, 502);
    }
  }

  private async performConnect(): Promise<void> {
    try {
      this.logger.info('Connecting to OBS WebSocket', { url: this.url });
      await this.client.connect(this.url, this.password || undefined);

      await this.hydrateInitialState();

      this.state.reconnectAttempt = 0;
      this.updateConnectionState('connected', null);
      this.logger.info('Connected to OBS WebSocket', {
        obsVersion: this.state.obsVersion,
        obsWebSocketVersion: this.state.obsWebSocketVersion,
        currentScene: this.state.currentScene,
        sceneCount: this.state.scenes.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed';
      const isAuthError =
        message.toLowerCase().includes('authentication') ||
        message.toLowerCase().includes('auth') ||
        (typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 4009);

      if (isAuthError) {
        this.logger.error('OBS WebSocket authentication failed');
        this.updateConnectionState(
          'authentication_failed',
          'OBS WebSocket authentication failed. Check OBS_WS_PASSWORD.'
        );
        return;
      }

      this.logger.warn('OBS WebSocket connection failed', { error: message });
      this.updateConnectionState('reconnecting', message);
      this.scheduleReconnect();
    }
  }

  private async hydrateInitialState(): Promise<void> {
    const [versionRes, sceneListRes, streamRes, recordRes] = await Promise.all([
      this.client.call<{ obsVersion: string; obsWebSocketVersion: string }>('GetVersion'),
      this.client.call<{
        currentProgramSceneName: string;
        scenes: Array<{ sceneName: string; sceneIndex: number }>;
      }>('GetSceneList'),
      this.client.call<{ outputActive: boolean }>('GetStreamStatus'),
      this.client.call<{ outputActive: boolean; outputPaused: boolean }>('GetRecordStatus'),
    ]);

    const scenes: ObsScene[] = [...sceneListRes.scenes]
      .sort((a, b) => a.sceneIndex - b.sceneIndex)
      .map((s) => ({
        sceneName: s.sceneName,
        sceneIndex: s.sceneIndex,
      }));

    this.state = {
      ...this.state,
      obsVersion: versionRes.obsVersion,
      obsWebSocketVersion: versionRes.obsWebSocketVersion,
      currentScene: sceneListRes.currentProgramSceneName ?? null,
      scenes,
      streaming: Boolean(streamRes.outputActive),
      recording: Boolean(recordRes.outputActive),
      recordingPaused: Boolean(recordRes.outputPaused),
      updatedAt: new Date().toISOString(),
    };
  }

  private attachClientListeners(): void {
    this.client.on('ConnectionClosed', () => {
      if (this.isShuttingDown) {
        return;
      }
      if (this.state.connectionState === 'authentication_failed') {
        return;
      }
      this.logger.warn('OBS WebSocket connection closed');
      this.updateConnectionState('reconnecting', 'OBS WebSocket connection closed');
      this.scheduleReconnect();
    });

    this.client.on('ConnectionError', (err: unknown) => {
      const message = err instanceof Error ? err.message : 'OBS connection error';
      this.logger.error('OBS WebSocket error', { error: message });
      if (this.state.connectionState === 'connected') {
        this.updateConnectionState('error', message);
      }
    });

    this.client.on('CurrentProgramSceneChanged', (data: { sceneName: string }) => {
      if (!data?.sceneName) return;
      this.state.currentScene = data.sceneName;
      this.state.updatedAt = new Date().toISOString();
      this.emitEvent({
        type: 'obs.scene.changed',
        timestamp: this.state.updatedAt,
        payload: { currentScene: data.sceneName },
      });
    });

    this.client.on(
      'SceneListChanged',
      (data: { scenes: Array<{ sceneName: string; sceneIndex: number }> }) => {
        if (!Array.isArray(data?.scenes)) return;
        this.state.scenes = [...data.scenes]
          .sort((a, b) => a.sceneIndex - b.sceneIndex)
          .map((s) => ({ sceneName: s.sceneName, sceneIndex: s.sceneIndex }));
        this.state.updatedAt = new Date().toISOString();
        this.emitEvent({
          type: 'obs.scenes.updated',
          timestamp: this.state.updatedAt,
          payload: {
            scenes: this.getScenes(),
            currentScene: this.state.currentScene,
          },
        });
      }
    );

    this.client.on('StreamStateChanged', (data: { outputActive: boolean }) => {
      this.state.streaming = Boolean(data?.outputActive);
      this.state.updatedAt = new Date().toISOString();
      this.emitEvent({
        type: 'obs.stream.changed',
        timestamp: this.state.updatedAt,
        payload: { streaming: this.state.streaming },
      });
    });

    this.client.on(
      'RecordStateChanged',
      (data: { outputActive: boolean; outputState?: string }) => {
        this.state.recording = Boolean(data?.outputActive);
        this.state.recordingPaused = data?.outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED';
        this.state.updatedAt = new Date().toISOString();
        this.emitEvent({
          type: 'obs.recording.changed',
          timestamp: this.state.updatedAt,
          payload: {
            recording: this.state.recording,
            recordingPaused: this.state.recordingPaused,
          },
        });
      }
    );
  }

  private updateConnectionState(
    connectionState: ObsConnectionState,
    lastError: string | null
  ): void {
    this.state = {
      ...this.state,
      connectionState,
      lastError,
      updatedAt: new Date().toISOString(),
    };
    this.emitEvent({
      type: 'obs.connection.changed',
      timestamp: this.state.updatedAt,
      payload: {
        connectionState,
        reconnectAttempt: this.state.reconnectAttempt,
        lastError,
        status: this.getStatus(),
      },
    });
  }

  private scheduleReconnect(): void {
    if (this.isShuttingDown || this.reconnectTimer) {
      return;
    }
    this.state.reconnectAttempt += 1;
    const exp = Math.min(this.state.reconnectAttempt - 1, 6);
    const delay = Math.min(
      this.baseReconnectDelayMs * Math.pow(2, exp),
      this.maxReconnectDelayMs
    );

    this.logger.info('Scheduling OBS reconnect', {
      attempt: this.state.reconnectAttempt,
      delayMs: delay,
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private emitEvent(event: StageLinkWsEvent): void {
    this.emit('ws-event', event);
  }
}
