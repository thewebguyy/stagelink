import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StageLinkWsEventSchema,
  type HealthResponseData,
  type ObsStatus,
  type PairedDevice,
} from '@stagelink/shared';
import {
  ApiRequestError,
  exchangePairingToken,
  fetchAuthStatus,
  fetchHealth,
  fetchObsStatus,
  switchObsScene,
} from '../lib/api';

export type CompanionConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';
export type AuthState =
  | 'checking'
  | 'unpaired'
  | 'pairing'
  | 'authenticated'
  | 'expired'
  | 'revoked';

export interface StageLinkState {
  authState: AuthState;
  pairingError: string | null;
  device: PairedDevice | null;
  companionState: CompanionConnectionState;
  health: HealthResponseData | null;
  obsStatus: ObsStatus | null;
  isLoading: boolean;
  pendingScene: string | null;
  commandError: string | null;
  clearCommandError: () => void;
  switchScene: (sceneName: string) => Promise<void>;
  refresh: () => Promise<void>;
}

function extractHashPairingToken(): string | null {
  const hash = window.location.hash;
  if (!hash || !hash.includes('pair=')) return null;
  const params = new URLSearchParams(hash.slice(1));
  const token = params.get('pair');
  // Immediately remove token from browser history
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return token;
}

export function useStageLink(): StageLinkState {
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [device, setDevice] = useState<PairedDevice | null>(null);

  const [companionState, setCompanionState] = useState<CompanionConnectionState>('connecting');
  const [health, setHealth] = useState<HealthResponseData | null>(null);
  const [obsStatus, setObsStatus] = useState<ObsStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingScene, setPendingScene] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const authStateRef = useRef<AuthState>('checking');

  useEffect(() => {
    authStateRef.current = authState;
  }, [authState]);

  const hydrateObs = useCallback(async () => {
    try {
      const [healthData, statusData] = await Promise.all([fetchHealth(), fetchObsStatus()]);
      if (!isMountedRef.current) return;
      setHealth(healthData);
      setObsStatus(statusData);
      setIsLoading(false);
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err instanceof ApiRequestError && err.statusCode === 401) {
        setAuthState(err.code === 'SESSION_REVOKED' ? 'revoked' : 'expired');
        setObsStatus(null);
      } else {
        setCompanionState('disconnected');
      }
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    const init = async () => {
      try {
        const healthData = await fetchHealth();
        if (!isMountedRef.current) return;
        setHealth(healthData);
      } catch {
        if (!isMountedRef.current) return;
        setCompanionState('disconnected');
        setIsLoading(false);
        return;
      }

      const pairToken = extractHashPairingToken();
      if (pairToken) {
        setAuthState('pairing');
        try {
          const res = await exchangePairingToken(pairToken);
          if (!isMountedRef.current) return;
          setDevice(res.device);
          setAuthState('authenticated');
          return;
        } catch (err) {
          if (!isMountedRef.current) return;
          setPairingError(
            err instanceof ApiRequestError ? err.message : 'Pairing failed. Request a new QR code.'
          );
          setAuthState('unpaired');
          setIsLoading(false);
          return;
        }
      }

      try {
        const status = await fetchAuthStatus();
        if (!isMountedRef.current) return;
        if (status.authenticated && status.device) {
          setDevice(status.device);
          setAuthState('authenticated');
        } else {
          setAuthState(
            status.reason === 'revoked'
              ? 'revoked'
              : status.reason === 'expired'
                ? 'expired'
                : 'unpaired'
          );
          setIsLoading(false);
        }
      } catch {
        if (!isMountedRef.current) return;
        setCompanionState('disconnected');
        setIsLoading(false);
      }
    };

    void init();

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (authState !== 'authenticated') {
      return;
    }

    void hydrateObs();

    const connectWs = () => {
      if (!isMountedRef.current || authStateRef.current !== 'authenticated') return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMountedRef.current) return;
        setCompanionState('connected');
        void hydrateObs();
      };

      ws.onmessage = (msg) => {
        if (!isMountedRef.current) return;
        try {
          const parsed = StageLinkWsEventSchema.safeParse(JSON.parse(String(msg.data)));
          if (!parsed.success) return;
          const event = parsed.data;

          switch (event.type) {
            case 'obs.connection.changed':
              setObsStatus(event.payload.status);
              break;
            case 'obs.scenes.updated':
              setObsStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      scenes: event.payload.scenes,
                      currentScene: event.payload.currentScene,
                      updatedAt: event.timestamp,
                    }
                  : prev
              );
              break;
            case 'obs.scene.changed':
              setObsStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      currentScene: event.payload.currentScene,
                      updatedAt: event.timestamp,
                    }
                  : prev
              );
              break;
            case 'obs.stream.changed':
              setObsStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      streaming: event.payload.streaming,
                      updatedAt: event.timestamp,
                    }
                  : prev
              );
              break;
            case 'obs.recording.changed':
              setObsStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      recording: event.payload.recording,
                      recordingPaused: event.payload.recordingPaused,
                      updatedAt: event.timestamp,
                    }
                  : prev
              );
              break;
            case 'companion.error':
              setCommandError(event.payload.message);
              break;
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = (ev) => {
        if (!isMountedRef.current) return;
        if (ev.code === 4001) {
          setAuthState('revoked');
          setObsStatus(null);
          return;
        }
        setCompanionState('disconnected');
        reconnectTimerRef.current = window.setTimeout(connectWs, 2000);
      };

      ws.onerror = () => {
        if (!isMountedRef.current) return;
        setCompanionState('error');
      };
    };

    connectWs();

    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [authState, hydrateObs]);

  const switchScene = useCallback(
    async (sceneName: string) => {
      if (pendingScene !== null) return;
      setCommandError(null);
      setPendingScene(sceneName);

      try {
        const result = await switchObsScene(sceneName);
        if (!isMountedRef.current) return;
        setObsStatus((prev) =>
          prev
            ? {
                ...prev,
                currentScene: result.currentScene,
                updatedAt: new Date().toISOString(),
              }
            : prev
        );
      } catch (err) {
        if (!isMountedRef.current) return;
        if (err instanceof ApiRequestError && err.statusCode === 401) {
          setAuthState(err.code === 'SESSION_REVOKED' ? 'revoked' : 'expired');
          return;
        }
        const message =
          err instanceof ApiRequestError
            ? err.message
            : 'Failed to switch scene. Check OBS connection.';
        setCommandError(message);
      } finally {
        if (isMountedRef.current) {
          setPendingScene(null);
        }
      }
    },
    [pendingScene]
  );

  const clearCommandError = useCallback(() => {
    setCommandError(null);
  }, []);

  return {
    authState,
    pairingError,
    device,
    companionState,
    health,
    obsStatus,
    isLoading,
    pendingScene,
    commandError,
    clearCommandError,
    switchScene,
    refresh: hydrateObs,
  };
}
