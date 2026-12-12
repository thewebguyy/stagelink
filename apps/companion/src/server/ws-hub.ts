import type { IncomingMessage } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { StageLinkWsEvent } from '@stagelink/shared';
import type { Logger } from '../logging/logger.js';

export interface WsHubOptions {
  server: HttpServer;
  allowedOrigins: string[];
  logger: Logger;
}

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly allowedOrigins: Set<string>;
  private readonly logger: Logger;

  constructor(options: WsHubOptions) {
    this.allowedOrigins = new Set(options.allowedOrigins);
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

      const origin = request.headers.origin;
      if (origin && !this.allowedOrigins.has(origin)) {
        this.logger.warn('Rejected WebSocket connection from disallowed origin', { origin });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(request, socket, head, (ws) => {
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
