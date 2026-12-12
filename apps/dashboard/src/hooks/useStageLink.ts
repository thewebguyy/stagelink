import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StageLinkWsEventSchema,
  type HealthResponseData,
  type ObsStatus,
} from '@stagelink/shared';
import { ApiRequestError, fetchHealth, fetchObsStatus, switchObsScene } from '../lib/api';

export type CompanionConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface StageLinkState {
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

export function useStageLink(): StageLinkState {
  const [companionState, setCompanionState] = useState<CompanionConnectionState>('connecting');
  const [health, setHealth] = useState<HealthResponseData | null>(null);
  const [obsStatus, setObsStatus] = useState<ObsStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingScene, setPendingScene] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const hydrate = useCallback(async () => {
    try {
      const [healthData, statusData] = await Promise.all([fetchHealth(), fetchObsStatus()]);
      if (!isMountedRef.current) return;
      setHealth(healthData);
      setObsStatus(statusData);
      setIsLoading(false);
    } catch {
      if (!isMountedRef.current) return;
      setCompanionState('disconnected');
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void hydrate();

    const connectWs = () => {
      if (!isMountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMountedRef.current) return;
        setCompanionState('connected');
        void hydrate();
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

      ws.onclose = () => {
        if (!isMountedRef.current) return;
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
      isMountedRef.current = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [hydrate]);

  const switchScene = useCallback(
    async (sceneName: string) => {
      if (pendingScene !== null) {
        return;
      }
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
    companionState,
    health,
    obsStatus,
    isLoading,
    pendingScene,
    commandError,
    clearCommandError,
    switchScene,
    refresh: hydrate,
  };
}
