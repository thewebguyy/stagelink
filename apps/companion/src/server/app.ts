import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import QRCode from 'qrcode';
import {
  PairExchangeRequestSchema,
  SwitchSceneRequestSchema,
  type StageLinkWsEvent,
} from '@stagelink/shared';
import {
  getAllowedHosts,
  getAllowedOrigins,
  type CompanionConfig,
} from '../config/env.js';
import type { Logger } from '../logging/logger.js';
import { ObsCommandError, type ObsConnectionManager } from '../obs/connection-manager.js';
import { AuthError, AuthService, SESSION_COOKIE_NAME } from '../security/auth.js';

export interface CreateAppOptions {
  config: CompanionConfig;
  obsManager: ObsConnectionManager;
  authService: AuthService;
  logger: Logger;
  onDeviceRevoked?: (deviceId: string) => void;
  onAllDevicesRevoked?: () => void;
}

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function isLoopbackRequest(request: FastifyRequest): boolean {
  const remoteIp = request.socket.remoteAddress ?? '';
  return LOOPBACK_IPS.has(remoteIp);
}

export async function createApp(options: CreateAppOptions): Promise<FastifyInstance> {
  const { config, obsManager, authService, logger, onDeviceRevoked, onAllDevicesRevoked } =
    options;
  const startedAt = Date.now();
  const machineName = os.hostname();
  const allowedOrigins = getAllowedOrigins(config);
  const allowedHosts = new Set(getAllowedHosts(config));

  const app = Fastify({
    logger: false,
    requestTimeout: config.REQUEST_TIMEOUT_MS,
  });

  await app.register(cookie);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, false);
        return;
      }
      if (allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      logger.warn('Rejected HTTP CORS request from disallowed origin', { origin });
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  });

  // Host header validation (DNS rebinding defense) + strict Origin check on state-changing requests
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const host = request.headers.host;
    if (!host || !allowedHosts.has(host)) {
      logger.warn('Rejected HTTP request with invalid Host header', { host });
      return reply.status(403).send({
        success: false,
        error: { code: 'INVALID_HOST', message: 'Invalid Host header.' },
      });
    }

    if (request.method === 'POST' || request.method === 'DELETE') {
      const origin = request.headers.origin;
      if (!origin || !allowedOrigins.includes(origin)) {
        logger.warn('Rejected state-changing request with missing or disallowed Origin', {
          method: request.method,
          url: request.url,
          origin,
        });
        return reply.status(403).send({
          success: false,
          error: { code: 'INVALID_ORIGIN', message: 'Origin not allowed.' },
        });
      }
    }
  });

  const requireSession = async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies[SESSION_COOKIE_NAME];
    const validation = authService.validateSession(token);
    if (!validation.valid) {
      return reply.status(401).send({
        success: false,
        error: {
          code: validation.reason === 'revoked' ? 'SESSION_REVOKED' : 'UNAUTHORIZED',
          message:
            validation.reason === 'revoked'
              ? 'Device session has been revoked.'
              : validation.reason === 'expired'
                ? 'Device session has expired.'
                : 'Device pairing required.',
        },
      });
    }
  };

  const requireLoopback = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isLoopbackRequest(request)) {
      logger.warn('Rejected non-loopback admin request', {
        remoteAddress: request.socket.remoteAddress,
        url: request.url,
      });
      return reply.status(403).send({
        success: false,
        error: {
          code: 'LOOPBACK_ONLY',
          message: 'Host administration is restricted to localhost.',
        },
      });
    }
  };

  // Public health endpoint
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

  // Auth status & pairing exchange
  app.get('/api/auth/status', async (request) => {
    const token = request.cookies[SESSION_COOKIE_NAME];
    const validation = authService.validateSession(token);
    if (!validation.valid) {
      return {
        success: true,
        data: {
          authenticated: false,
          reason: validation.reason,
          device: null,
        },
      };
    }
    return {
      success: true,
      data: {
        authenticated: true,
        reason: 'ok' as const,
        device: validation.device,
      },
    };
  });

  app.post('/api/auth/pair', async (request, reply) => {
    const parsed = PairExchangeRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_REQUEST',
          message: parsed.error.issues[0]?.message ?? 'Invalid pairing request',
        },
      });
    }

    try {
      const { sessionToken, device, expiresAtMs } = authService.exchangePairingToken({
        token: parsed.data.token,
        clientIp: request.socket.remoteAddress ?? 'unknown',
        userAgent: String(request.headers['user-agent'] ?? 'Unknown'),
        deviceLabel: parsed.data.deviceLabel,
      });

      reply.setCookie(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        expires: new Date(expiresAtMs),
      });

      logger.info('Device paired successfully', { deviceId: device.id, label: device.label });
      return {
        success: true,
        data: {
          authenticated: true,
          device,
        },
      };
    } catch (err) {
      if (err instanceof AuthError) {
        return reply.status(err.statusCode).send({
          success: false,
          error: { code: err.code, message: err.message },
        });
      }
      throw err;
    }
  });

  // Host-only pairing administration (loopback-enforced)
  app.post('/api/admin/pairing', { preHandler: requireLoopback }, async () => {
    const { token, expiresAt } = authService.startPairingSession();
    const baseHost =
      config.ENABLE_LAN && config.COMPANION_HOST !== '0.0.0.0'
        ? config.COMPANION_HOST
        : '127.0.0.1';
    const pairingUrl = `http://${baseHost}:${config.COMPANION_PORT}/#pair=${token}`;
    const qrDataUrl = await QRCode.toDataURL(pairingUrl, { width: 256, margin: 2 });

    logger.info('Host started pairing session', { expiresAt });
    return {
      success: true,
      data: {
        active: true,
        expiresAt,
        pairingUrl,
        qrDataUrl,
      },
    };
  });

  app.get('/api/admin/pairing', { preHandler: requireLoopback }, async () => {
    const status = authService.getPairingStatus();
    return {
      success: true,
      data: {
        active: status.active,
        expiresAt: status.expiresAt,
        pairingUrl: null,
        qrDataUrl: null,
      },
    };
  });

  app.delete('/api/admin/pairing', { preHandler: requireLoopback }, async () => {
    authService.closePairingSession();
    logger.info('Host closed pairing session');
    return { success: true, data: { active: false } };
  });

  app.get('/api/admin/devices', { preHandler: requireLoopback }, async () => {
    return {
      success: true,
      data: {
        devices: authService.listDevices(),
      },
    };
  });

  app.delete<{ Params: { id: string } }>(
    '/api/admin/devices/:id',
    { preHandler: requireLoopback },
    async (request, reply) => {
      const revoked = authService.revokeDevice(request.params.id);
      if (!revoked) {
        return reply.status(404).send({
          success: false,
          error: { code: 'DEVICE_NOT_FOUND', message: 'Device not found.' },
        });
      }
      onDeviceRevoked?.(request.params.id);
      logger.info('Host revoked device', { deviceId: request.params.id });
      return { success: true, data: { revokedId: request.params.id } };
    }
  );

  app.delete('/api/admin/devices', { preHandler: requireLoopback }, async () => {
    const revokedIds = authService.revokeAll();
    onAllDevicesRevoked?.();
    logger.info('Host revoked all devices', { count: revokedIds.length });
    return { success: true, data: { revokedCount: revokedIds.length } };
  });

  // Protected OBS control endpoints
  app.get('/api/obs/status', { preHandler: requireSession }, async () => {
    return {
      success: true,
      data: obsManager.getStatus(),
    };
  });

  app.get('/api/obs/scenes', { preHandler: requireSession }, async () => {
    const status = obsManager.getStatus();
    return {
      success: true,
      data: {
        currentScene: status.currentScene,
        scenes: status.scenes,
      },
    };
  });

  app.post('/api/obs/scenes/current', { preHandler: requireSession }, async (request, reply) => {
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

  // Serve built dashboard static bundle in production
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const dashboardDist = path.resolve(__dirname, '../../../dashboard/dist');
  if (fs.existsSync(dashboardDist)) {
    await app.register(fastifyStatic, {
      root: dashboardDist,
      prefix: '/',
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/') || request.url.startsWith('/ws')) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Endpoint not found.' },
        });
      }
      return reply.sendFile('index.html');
    });
  }

  app.setErrorHandler((error, _request, reply) => {
    const message = error instanceof Error ? error.message : 'Internal server error';
    if (message === 'Origin not allowed') {
      void reply.status(403).send({
        success: false,
        error: {
          code: 'INVALID_ORIGIN',
          message: 'Origin not allowed.',
        },
      });
      return;
    }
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
