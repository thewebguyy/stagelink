import { Tv, Circle, Radio } from 'lucide-react';
import type { ObsStatus } from '@stagelink/shared';

interface CurrentProgramPanelProps {
  obsStatus: ObsStatus | null;
}

export function CurrentProgramPanel({ obsStatus }: CurrentProgramPanelProps) {
  const isConnected = obsStatus?.connectionState === 'connected';
  const currentScene = obsStatus?.currentScene ?? null;
  const streaming = obsStatus?.streaming ?? false;
  const recording = obsStatus?.recording ?? false;
  const recordingPaused = obsStatus?.recordingPaused ?? false;

  return (
    <section
      aria-label="Current Program"
      className="rounded-md border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Tv className="h-3.5 w-3.5" />
            <span>Program Output</span>
          </div>
          <div
            data-testid="current-program-scene"
            className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl"
          >
            {isConnected ? (currentScene ?? 'No Active Scene') : 'OBS Unavailable'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            data-testid="stream-status"
            className={`flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold uppercase tracking-wider ${
              isConnected && streaming
                ? 'border-red-500/40 bg-red-500/15 text-red-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${isConnected && streaming ? 'text-red-400' : ''}`} />
            <span>{isConnected && streaming ? 'Streaming Live' : 'Stream Off'}</span>
          </div>

          <div
            data-testid="record-status"
            className={`flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold uppercase tracking-wider ${
              isConnected && recording
                ? recordingPaused
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-red-500/40 bg-red-500/15 text-red-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            <Circle
              className={`h-3 w-3 ${
                isConnected && recording
                  ? recordingPaused
                    ? 'fill-amber-400 text-amber-400'
                    : 'fill-red-400 text-red-400'
                  : 'text-zinc-500'
              }`}
            />
            <span>
              {isConnected && recording
                ? recordingPaused
                  ? 'Recording Paused'
                  : 'Recording'
                : 'Record Off'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
