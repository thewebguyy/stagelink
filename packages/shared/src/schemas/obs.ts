import { z } from 'zod';

export const ObsConnectionStateSchema = z.enum([
  'disconnected',
  'connecting',
  'connected',
  'reconnecting',
  'authentication_failed',
  'error',
]);

export type ObsConnectionState = z.infer<typeof ObsConnectionStateSchema>;

export const ObsSceneSchema = z.object({
  sceneName: z.string().min(1),
  sceneIndex: z.number().int().nonnegative(),
});

export type ObsScene = z.infer<typeof ObsSceneSchema>;

export const ObsStatusSchema = z.object({
  connectionState: ObsConnectionStateSchema,
  obsVersion: z.string().nullable(),
  obsWebSocketVersion: z.string().nullable(),
  currentScene: z.string().nullable(),
  scenes: z.array(ObsSceneSchema),
  streaming: z.boolean(),
  recording: z.boolean(),
  recordingPaused: z.boolean(),
  lastError: z.string().nullable(),
  reconnectAttempt: z.number().int().nonnegative(),
  updatedAt: z.string(),
});

export type ObsStatus = z.infer<typeof ObsStatusSchema>;

export const SwitchSceneRequestSchema = z.object({
  sceneName: z
    .string()
    .trim()
    .min(1, 'Scene name is required')
    .max(256, 'Scene name is too long'),
});

export type SwitchSceneRequest = z.infer<typeof SwitchSceneRequestSchema>;

export const SwitchSceneResponseDataSchema = z.object({
  currentScene: z.string().min(1),
});

export type SwitchSceneResponseData = z.infer<typeof SwitchSceneResponseDataSchema>;

export const HealthResponseDataSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('stagelink-companion'),
  machineName: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  obsConnectionState: ObsConnectionStateSchema,
});

export type HealthResponseData = z.infer<typeof HealthResponseDataSchema>;

export function createApiSuccessSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
  });
}

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;
