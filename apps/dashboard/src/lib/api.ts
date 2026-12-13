import type {
  ApiErrorResponse,
  AuthStatusResponse,
  HealthResponseData,
  ObsStatus,
  PairedDevice,
  PairingSessionResponse,
  SwitchSceneResponseData,
} from '@stagelink/shared';

export class ApiRequestError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const json = (await res.json()) as { success: true; data: T } | ApiErrorResponse;
  if (!res.ok || !json.success) {
    const err = json.success ? { code: 'HTTP_ERROR', message: res.statusText } : json.error;
    throw new ApiRequestError(err.code, err.message, res.status);
  }
  return json.data;
}

export async function fetchHealth(): Promise<HealthResponseData> {
  const res = await fetch('/api/health');
  return parseResponse<HealthResponseData>(res);
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', { credentials: 'include' });
  return parseResponse<AuthStatusResponse>(res);
}

export async function exchangePairingToken(
  token: string,
  deviceLabel?: string
): Promise<{ authenticated: boolean; device: PairedDevice }> {
  const res = await fetch('/api/auth/pair', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, deviceLabel }),
  });
  return parseResponse<{ authenticated: boolean; device: PairedDevice }>(res);
}

export async function startPairingSession(): Promise<PairingSessionResponse> {
  const res = await fetch('/api/admin/pairing', {
    method: 'POST',
    credentials: 'include',
  });
  return parseResponse<PairingSessionResponse>(res);
}

export async function closePairingSession(): Promise<{ active: boolean }> {
  const res = await fetch('/api/admin/pairing', {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseResponse<{ active: boolean }>(res);
}

export async function fetchPairedDevices(): Promise<{ devices: PairedDevice[] }> {
  const res = await fetch('/api/admin/devices', { credentials: 'include' });
  return parseResponse<{ devices: PairedDevice[] }>(res);
}

export async function revokeDevice(deviceId: string): Promise<{ revokedId: string }> {
  const res = await fetch(`/api/admin/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseResponse<{ revokedId: string }>(res);
}

export async function revokeAllDevices(): Promise<{ revokedCount: number }> {
  const res = await fetch('/api/admin/devices', {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseResponse<{ revokedCount: number }>(res);
}

export async function fetchObsStatus(): Promise<ObsStatus> {
  const res = await fetch('/api/obs/status', { credentials: 'include' });
  return parseResponse<ObsStatus>(res);
}

export async function switchObsScene(sceneName: string): Promise<SwitchSceneResponseData> {
  const res = await fetch('/api/obs/scenes/current', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sceneName }),
  });
  return parseResponse<SwitchSceneResponseData>(res);
}
