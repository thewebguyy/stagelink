import type { IncomingMessage } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { StageLinkWsEvent } from '@stagelink/shared';
import type { Logger } from '../logging/logger.js';
import { SESSION_COOKIE_NAME, type AuthService } from '../security/auth.js';

export interface WsHubOptions {
  server: HttpServer;
  allowedOrigins: string[];
  allowedHosts: string[];
  authService: AuthService;
  logger: Logger;
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly allowedOrigins: Set<string>;
  private readonly allowedHosts: Set<string>;
  private readonly authService: AuthService;
  private readonly logger: Logger;
  private readonly clientsByDevice = new Map<string, Set<WebSocket>>();

  constructor(options: WsHubOptions) {
    this.allowedOrigins = new Set(options.allowedOrigins);
    this.allowedHosts = new Set(options.allowedHosts);
    this.authService = options.authService;
    this.logger = options.logger;
    this.wss = new WebSocketServer({
      noServer: true,
    });

    options.server.on('upgrade', (request: IncomingMessage, socket, head) => {
      const url = request.url ?? '';
      if (!url.startsWith('/ws')) {
        socket.destroy();
        return;
      }

      const host = request.headers.host;
      if (!host || !this.allowedHosts.has(host)) {
        this.logger.warn('Rejected WebSocket connection with invalid Host header', { host });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const origin = request.headers.origin;
      if (!origin || !this.allowedOrigins.has(origin)) {
        this.logger.warn('Rejected WebSocket connection from missing or disallowed origin', {
          origin,
        });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const cookies = parseCookieHeader(request.headers.cookie);
      const sessionToken = cookies[SESSION_COOKIE_NAME];
      const validation = this.authService.validateSession(sessionToken);
      if (!validation.valid) {
        this.logger.warn('Rejected unauthenticated WebSocket connection', {
          reason: validation.reason,
        });
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.registerClient(validation.device.id, ws);
        this.wss.emit('connection', ws, request);
      });
    });

    this.wss.on('connection', (ws: WebSocket) => {
      this.logger.info('Dashboard WebSocket client connected', {
        clientCount: this.wss.clients.size,
      });

      ws.on('close', () => {
        this.logger.info('Dashboard WebSocket client disconnected', {
          clientCount: this.wss.clients.size,
        });
      });

      ws.on('error', (err) => {
        this.logger.warn('Dashboard WebSocket client error', { error: err.message });
      });
    });
  }

  private registerClient(deviceId: string, ws: WebSocket): void {
    let set = this.clientsByDevice.get(deviceId);
    if (!set) {
      set = new Set();
      this.clientsByDevice.set(deviceId, set);
    }
    set.add(ws);
    ws.on('close', () => {
      set?.delete(ws);
      if (set && set.size === 0) {
        this.clientsByDevice.delete(deviceId);
      }
    });
  }

  public disconnectDevice(deviceId: string): void {
    const set = this.clientsByDevice.get(deviceId);
    if (!set) return;
    for (const ws of set) {
      ws.close(4001, 'Session revoked');
    }
    this.clientsByDevice.delete(deviceId);
  }

  public disconnectAll(): void {
    for (const set of this.clientsByDevice.values()) {
      for (const ws of set) {
        ws.close(4001, 'Session revoked');
      }
    }
    this.clientsByDevice.clear();
  }

  public broadcast(event: StageLinkWsEvent): void {
    const payload = JSON.stringify(event);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  public close(): Promise<void> {
    return new Promise((resolve) => {
      for (const client of this.wss.clients) {
        client.terminate();
      }
      this.wss.close(() => resolve());
    });
  }
}
