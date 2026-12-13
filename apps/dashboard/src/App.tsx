import { useState } from 'react';
import { AlertCircle, Loader2, Lock, QrCode, X } from 'lucide-react';
import { useStageLink } from './hooks/useStageLink';
import { ProductionHeader } from './components/ProductionHeader';
import { CurrentProgramPanel } from './components/CurrentProgramPanel';
import { SceneGrid } from './components/SceneGrid';
import { PairingAdminPanel } from './components/PairingAdminPanel';

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');

export function App() {
  const {
    authState,
    pairingError,
    companionState,
    health,
    obsStatus,
    isLoading,
    pendingScene,
    commandError,
    clearCommandError,
    switchScene,
  } = useStageLink();

  const [showAdmin, setShowAdmin] = useState(false);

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
        {isLocalhost && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="toggle-admin-btn"
              onClick={() => setShowAdmin((v) => !v)}
              className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              {showAdmin ? 'Hide Host Pairing' : 'Host Pairing & Devices'}
            </button>
          </div>
        )}

        {isLocalhost && showAdmin && <PairingAdminPanel onClose={() => setShowAdmin(false)} />}

        {authState === 'checking' || authState === 'pairing' ? (
          <div
            data-testid="pairing-progress-banner"
            className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 py-14 text-sm text-zinc-300"
          >
            <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-emerald-400" />
            {authState === 'pairing' ? 'Pairing device with StageLink…' : 'Checking session…'}
          </div>
        ) : authState !== 'authenticated' ? (
          <div
            data-testid="pairing-required-panel"
            className="mx-auto max-w-md rounded-md border border-zinc-800 bg-zinc-900 p-6 text-center space-y-3"
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-zinc-300">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-zinc-100">
              {authState === 'revoked'
                ? 'Device Session Revoked'
                : authState === 'expired'
                  ? 'Session Expired'
                  : 'Device Pairing Required'}
            </h2>
            <p className="text-xs text-zinc-400">
              {pairingError ??
                (authState === 'revoked'
                  ? 'This device was revoked by the production host. Scan a new QR code on the host laptop to reconnect.'
                  : 'Open StageLink on the production laptop and scan the pairing QR code to control OBS.')}
            </p>
          </div>
        ) : (
          <>
            {companionState === 'disconnected' && (
              <div
                role="alert"
                data-testid="companion-offline-banner"
                className="flex items-center gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>
                  StageLink Companion is unreachable. Ensure the companion process is running.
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
          </>
        )}
      </main>
    </div>
  );
}

export default App;
