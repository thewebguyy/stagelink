import type {
  ApiErrorResponse,
  HealthResponseData,
  ObsStatus,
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

export async function fetchObsStatus(): Promise<ObsStatus> {
  const res = await fetch('/api/obs/status');
  return parseResponse<ObsStatus>(res);
}

export async function switchObsScene(sceneName: string): Promise<SwitchSceneResponseData> {
  const res = await fetch('/api/obs/scenes/current', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sceneName }),
  });
  return parseResponse<SwitchSceneResponseData>(res);
}
