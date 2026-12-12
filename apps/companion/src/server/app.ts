import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import {
  SwitchSceneRequestSchema,
  type StageLinkWsEvent,
} from '@stagelink/shared';
import type { CompanionConfig } from '../config/env.js';
import type { Logger } from '../logging/logger.js';
import { ObsCommandError, type ObsConnectionManager } from '../obs/connection-manager.js';

export interface CreateAppOptions {
  config: CompanionConfig;
  obsManager: ObsConnectionManager;
  logger: Logger;
}

export async function createApp(options: CreateAppOptions): Promise<FastifyInstance> {
  const { config, obsManager, logger } = options;
  const startedAt = Date.now();
  const machineName = os.hostname();

  const app = Fastify({
    logger: false,
    requestTimeout: config.REQUEST_TIMEOUT_MS,
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      if (config.ALLOWED_ORIGINS.includes(origin)) {
        cb(null, true);
        return;
      }
      logger.warn('Rejected HTTP CORS request from disallowed origin', { origin });
      cb(new Error('Origin not allowed'), false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  app.get('/api/health', async () => {
    const status = obsManager.getStatus();
    return {
      success: true,
      data: {
        status: 'ok' as const,
        service: 'stagelink-companion' as const,
        machineName,
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        obsConnectionState: status.connectionState,
      },
    };
  });

  app.get('/api/obs/status', async () => {
    return {
      success: true,
      data: obsManager.getStatus(),
    };
  });

  app.get('/api/obs/scenes', async () => {
    const status = obsManager.getStatus();
    return {
      success: true,
      data: {
        currentScene: status.currentScene,
        scenes: status.scenes,
      },
    };
  });

  app.post('/api/obs/scenes/current', async (request, reply) => {
    const parsed = SwitchSceneRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_REQUEST',
          message: parsed.error.issues[0]?.message ?? 'Invalid scene switch request',
        },
      });
    }

    try {
      const currentScene = await obsManager.switchScene(parsed.data.sceneName);
      return {
        success: true,
        data: {
          currentScene,
        },
      };
    } catch (err) {
      if (err instanceof ObsCommandError) {
        return reply.status(err.statusCode).send({
          success: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
      }

      const message = err instanceof Error ? err.message : 'Unexpected server error';
      logger.error('Unexpected error during scene switch', { error: message });
      return reply.status(500).send({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred while switching scenes.',
        },
      });
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    const message = error instanceof Error ? error.message : 'Internal server error';
    logger.error('Unhandled Fastify error', { error: message });
    void reply.status(500).send({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });

  return app;
}

export function wireObsEventsToWs(
  obsManager: ObsConnectionManager,
  broadcast: (event: StageLinkWsEvent) => void
): () => void {
  const listener = (event: StageLinkWsEvent) => {
    broadcast(event);
  };
  obsManager.on('ws-event', listener);
  return () => {
    obsManager.off('ws-event', listener);
  };
}
