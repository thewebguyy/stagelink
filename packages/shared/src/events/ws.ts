import { z } from 'zod';
import { ObsConnectionStateSchema, ObsSceneSchema, ObsStatusSchema } from '../schemas/obs.js';

export const WsEventTypeSchema = z.enum([
  'obs.connection.changed',
  'obs.scenes.updated',
  'obs.scene.changed',
  'obs.stream.changed',
  'obs.recording.changed',
  'companion.error',
]);

export type WsEventType = z.infer<typeof WsEventTypeSchema>;

export const ObsConnectionChangedEventSchema = z.object({
  type: z.literal('obs.connection.changed'),
  timestamp: z.string(),
  payload: z.object({
    connectionState: ObsConnectionStateSchema,
    reconnectAttempt: z.number().int().nonnegative(),
    lastError: z.string().nullable(),
    status: ObsStatusSchema,
  }),
});

export const ObsScenesUpdatedEventSchema = z.object({
  type: z.literal('obs.scenes.updated'),
  timestamp: z.string(),
  payload: z.object({
    scenes: z.array(ObsSceneSchema),
    currentScene: z.string().nullable(),
  }),
});

export const ObsSceneChangedEventSchema = z.object({
  type: z.literal('obs.scene.changed'),
  timestamp: z.string(),
  payload: z.object({
    currentScene: z.string(),
  }),
});

export const ObsStreamChangedEventSchema = z.object({
  type: z.literal('obs.stream.changed'),
  timestamp: z.string(),
  payload: z.object({
    streaming: z.boolean(),
  }),
});

export const ObsRecordingChangedEventSchema = z.object({
  type: z.literal('obs.recording.changed'),
  timestamp: z.string(),
  payload: z.object({
    recording: z.boolean(),
    recordingPaused: z.boolean(),
  }),
});

export const CompanionErrorEventSchema = z.object({
  type: z.literal('companion.error'),
  timestamp: z.string(),
  payload: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export const StageLinkWsEventSchema = z.discriminatedUnion('type', [
  ObsConnectionChangedEventSchema,
  ObsScenesUpdatedEventSchema,
  ObsSceneChangedEventSchema,
  ObsStreamChangedEventSchema,
  ObsRecordingChangedEventSchema,
  CompanionErrorEventSchema,
]);

export type StageLinkWsEvent = z.infer<typeof StageLinkWsEventSchema>;
