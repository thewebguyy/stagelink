import { Radio, Monitor, RefreshCw, AlertTriangle } from 'lucide-react';
import type { ObsConnectionState } from '@stagelink/shared';
import type { CompanionConnectionState } from '../hooks/useStageLink';

interface ProductionHeaderProps {
  companionState: CompanionConnectionState;
  obsState: ObsConnectionState | null;
  machineName: string | null;
  reconnectAttempt: number;
  obsVersion: string | null;
}

function getCompanionBadge(state: CompanionConnectionState) {
  switch (state) {
    case 'connected':
      return { label: 'Companion Online', dot: 'bg-emerald-400', text: 'text-emerald-300' };
    case 'connecting':
      return { label: 'Companion Connecting', dot: 'bg-amber-400', text: 'text-amber-300' };
    case 'disconnected':
      return { label: 'Companion Offline', dot: 'bg-red-400', text: 'text-red-300' };
    case 'error':
      return { label: 'Companion Error', dot: 'bg-red-400', text: 'text-red-300' };
  }
}

function getObsBadge(state: ObsConnectionState | null, reconnectAttempt: number) {
  switch (state) {
    case 'connected':
      return { label: 'OBS Connected', dot: 'bg-emerald-400', text: 'text-emerald-300' };
    case 'connecting':
      return { label: 'OBS Connecting', dot: 'bg-amber-400', text: 'text-amber-300' };
    case 'reconnecting':
      return {
        label: `OBS Reconnecting (${reconnectAttempt})`,
        dot: 'bg-amber-400',
        text: 'text-amber-300',
      };
    case 'authentication_failed':
      return { label: 'OBS Auth Failed', dot: 'bg-red-400', text: 'text-red-300' };
    case 'error':
      return { label: 'OBS Error', dot: 'bg-red-400', text: 'text-red-300' };
    case 'disconnected':
    default:
      return { label: 'OBS Disconnected', dot: 'bg-zinc-500', text: 'text-zinc-400' };
  }
}

export function ProductionHeader({
  companionState,
  obsState,
  machineName,
  reconnectAttempt,
  obsVersion,
}: ProductionHeaderProps) {
  const companionBadge = getCompanionBadge(companionState);
  const obsBadge = getObsBadge(obsState, reconnectAttempt);

  return (
    <header className="border-b border-zinc-800 bg-zinc-900/90 px-4 py-3 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-zinc-100">StageLink</h1>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Phase 0
              </span>
            </div>
            <p className="text-xs text-zinc-400">OBS Studio Production Control</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {machineName && (
            <div className="flex items-center gap-1.5 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300">
              <Monitor className="h-3.5 w-3.5 text-zinc-400" />
              <span className="font-mono">{machineName}</span>
            </div>
          )}

          <div
            data-testid="companion-status-badge"
            className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs"
          >
            <span className={`h-2 w-2 rounded-full ${companionBadge.dot}`} />
            <span className={companionBadge.text}>{companionBadge.label}</span>
          </div>

          <div
            data-testid="obs-status-badge"
            className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs"
          >
            {obsState === 'reconnecting' ? (
              <RefreshCw className="h-3 w-3 animate-spin text-amber-400" />
            ) : obsState === 'authentication_failed' || obsState === 'error' ? (
              <AlertTriangle className="h-3 w-3 text-red-400" />
            ) : (
              <span className={`h-2 w-2 rounded-full ${obsBadge.dot}`} />
            )}
            <span className={obsBadge.text}>{obsBadge.label}</span>
            {obsVersion && obsState === 'connected' && (
              <span className="font-mono text-[11px] text-zinc-500">v{obsVersion}</span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
