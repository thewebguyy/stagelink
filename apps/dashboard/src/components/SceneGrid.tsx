import { Loader2, Layers } from 'lucide-react';
import type { ObsScene, ObsConnectionState } from '@stagelink/shared';

interface SceneGridProps {
  scenes: ObsScene[];
  currentScene: string | null;
  pendingScene: string | null;
  obsState: ObsConnectionState | null;
  isLoading: boolean;
  onSelectScene: (sceneName: string) => void;
}

export function SceneGrid({
  scenes,
  currentScene,
  pendingScene,
  obsState,
  isLoading,
  onSelectScene,
}: SceneGridProps) {
  const isObsConnected = obsState === 'connected';
  const isDisabled = !isObsConnected || pendingScene !== null;

  return (
    <section aria-label="Scene Controls" className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <Layers className="h-3.5 w-3.5" />
          <span>Scenes</span>
        </div>
        {pendingScene && (
          <div className="flex items-center gap-1.5 text-xs text-amber-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Switching to {pendingScene}…</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/60 py-12 text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading scenes…
        </div>
      ) : !isObsConnected ? (
        <div className="rounded-md border border-zinc-800 bg-zinc-900/60 px-4 py-10 text-center text-sm text-zinc-400">
          Waiting for OBS Studio connection on local companion.
        </div>
      ) : scenes.length === 0 ? (
        <div className="rounded-md border border-zinc-800 bg-zinc-900/60 px-4 py-10 text-center text-sm text-zinc-400">
          No scenes found in the current OBS scene collection.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {scenes.map((scene) => {
            const isActive = scene.sceneName === currentScene;
            const isPending = scene.sceneName === pendingScene;

            return (
              <button
                key={scene.sceneName}
                type="button"
                data-testid={`scene-button-${scene.sceneName}`}
                data-active={isActive ? 'true' : 'false'}
                disabled={isDisabled}
                onClick={() => onSelectScene(scene.sceneName)}
                className={`group relative flex min-h-20 flex-col justify-between rounded-md border px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:cursor-not-allowed ${
                  isActive
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-50'
                    : isPending
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800/80 disabled:opacity-50'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-base font-semibold">{scene.sceneName}</span>
                  {isActive && (
                    <span className="shrink-0 rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-950">
                      Program
                    </span>
                  )}
                  {isPending && (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
                  )}
                </div>
                <span className="mt-2 font-mono text-[11px] text-zinc-500">
                  Index {scene.sceneIndex}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
