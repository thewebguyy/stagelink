import { useCallback, useEffect, useState } from 'react';
import { QrCode, Trash2, ShieldAlert, RefreshCw, X } from 'lucide-react';
import type { PairedDevice, PairingSessionResponse } from '@stagelink/shared';
import {
  closePairingSession,
  fetchPairedDevices,
  revokeAllDevices,
  revokeDevice,
  startPairingSession,
} from '../lib/api';

interface PairingAdminPanelProps {
  onClose?: () => void;
}

export function PairingAdminPanel({ onClose }: PairingAdminPanelProps) {
  const [pairing, setPairing] = useState<PairingSessionResponse | null>(null);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDevices = useCallback(async () => {
    try {
      const res = await fetchPairedDevices();
      setDevices(res.devices);
    } catch {
      // Ignore if not on loopback
    }
  }, []);

  useEffect(() => {
    void loadDevices();
    const timer = window.setInterval(() => {
      void loadDevices();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [loadDevices]);

  const handleStartPairing = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await startPairingSession();
      setPairing(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start pairing session.');
    } finally {
      setBusy(false);
    }
  };

  const handleClosePairing = async () => {
    setBusy(true);
    try {
      await closePairingSession();
      setPairing(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    await revokeDevice(id);
    await loadDevices();
  };

  const handleRevokeAll = async () => {
    await revokeAllDevices();
    await loadDevices();
  };

  return (
    <section
      aria-label="Host Pairing Administration"
      data-testid="pairing-admin-panel"
      className="rounded-md border border-zinc-800 bg-zinc-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-200">
            Host Pairing & Device Access
          </h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            aria-label="Close admin panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="start-pairing-btn"
          disabled={busy}
          onClick={() => void handleStartPairing()}
          className="rounded bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          Generate Pairing QR (2 min)
        </button>
        {pairing?.active && (
          <button
            type="button"
            data-testid="close-pairing-btn"
            disabled={busy}
            onClick={() => void handleClosePairing()}
            className="rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Close Pairing Session
          </button>
        )}
      </div>

      {pairing?.active && pairing.qrDataUrl && (
        <div
          data-testid="pairing-qr-container"
          className="flex flex-col items-start gap-4 rounded border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center"
        >
          <img
            src={pairing.qrDataUrl}
            alt="StageLink Pairing QR Code"
            className="h-40 w-40 rounded bg-white p-1"
          />
          <div className="space-y-2 text-xs text-zinc-300">
            <p className="font-semibold text-zinc-100">Scan with phone or tablet on the same Wi-Fi</p>
            <p className="text-zinc-400">
              Single-use token expires at{' '}
              <span className="font-mono text-zinc-200">
                {pairing.expiresAt ? new Date(pairing.expiresAt).toLocaleTimeString() : ''}
              </span>
            </p>
            {pairing.pairingUrl && (
              <p className="break-all font-mono text-[11px] text-zinc-500" data-testid="pairing-url">
                {pairing.pairingUrl}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Paired Devices ({devices.length})
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDevices()}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              aria-label="Refresh devices"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            {devices.length > 0 && (
              <button
                type="button"
                data-testid="revoke-all-btn"
                onClick={() => void handleRevokeAll()}
                className="flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/20"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Revoke All
              </button>
            )}
          </div>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-zinc-500">No remote devices currently paired.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded border border-zinc-800 bg-zinc-950">
            {devices.map((d) => (
              <li
                key={d.id}
                data-testid={`paired-device-${d.id}`}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-zinc-200">{d.label}</p>
                  <p className="truncate font-mono text-[11px] text-zinc-500">{d.userAgent}</p>
                </div>
                <button
                  type="button"
                  data-testid={`revoke-device-${d.id}`}
                  onClick={() => void handleRevoke(d.id)}
                  className="flex shrink-0 items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-red-500/50 hover:bg-red-500/15 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
