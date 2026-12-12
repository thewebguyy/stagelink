import { AlertCircle, X } from 'lucide-react';
import { useStageLink } from './hooks/useStageLink';
import { ProductionHeader } from './components/ProductionHeader';
import { CurrentProgramPanel } from './components/CurrentProgramPanel';
import { SceneGrid } from './components/SceneGrid';

export function App() {
  const {
    companionState,
    health,
    obsStatus,
    isLoading,
    pendingScene,
    commandError,
    clearCommandError,
    switchScene,
  } = useStageLink();

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <ProductionHeader
        companionState={companionState}
        obsState={obsStatus?.connectionState ?? null}
        machineName={health?.machineName ?? null}
        reconnectAttempt={obsStatus?.reconnectAttempt ?? 0}
        obsVersion={obsStatus?.obsVersion ?? null}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {companionState === 'disconnected' && (
          <div
            role="alert"
            data-testid="companion-offline-banner"
            className="flex items-center gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>
              StageLink Companion is unreachable on localhost. Ensure the companion process is running.
            </span>
          </div>
        )}

        {obsStatus?.lastError && obsStatus.connectionState !== 'connected' && (
          <div
            role="alert"
            data-testid="obs-error-banner"
            className="flex items-center gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{obsStatus.lastError}</span>
          </div>
        )}

        {commandError && (
          <div
            role="alert"
            data-testid="command-error-banner"
            className="flex items-center justify-between gap-3 rounded-md border border-red-500/40 bg-red-500/15 px-4 py-3 text-sm text-red-200"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{commandError}</span>
            </div>
            <button
              type="button"
              onClick={clearCommandError}
              aria-label="Dismiss error"
              className="rounded p-1 text-red-300 hover:bg-red-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <CurrentProgramPanel obsStatus={obsStatus} />

        <SceneGrid
          scenes={obsStatus?.scenes ?? []}
          currentScene={obsStatus?.currentScene ?? null}
          pendingScene={pendingScene}
          obsState={obsStatus?.connectionState ?? null}
          isLoading={isLoading}
          onSelectScene={(sceneName) => {
            void switchScene(sceneName);
          }}
        />
      </main>
    </div>
  );
}

export default App;
