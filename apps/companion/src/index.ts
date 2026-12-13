import { getAllowedHosts, getAllowedOrigins, loadConfig } from './config/env.js';
import { logger } from './logging/logger.js';
import { ObsConnectionManager } from './obs/connection-manager.js';
import { AuthService } from './security/auth.js';
import { createApp, wireObsEventsToWs } from './server/app.js';
import { WsHub } from './server/ws-hub.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const authService = new AuthService();

  const obsManager = new ObsConnectionManager({
    url: config.OBS_WS_URL,
    password: config.OBS_WS_PASSWORD,
    logger,
  });

  let wsHub: WsHub | null = null;

  const app = await createApp({
    config,
    obsManager,
    authService,
    logger,
    onDeviceRevoked: (deviceId) => wsHub?.disconnectDevice(deviceId),
    onAllDevicesRevoked: () => wsHub?.disconnectAll(),
  });

  wsHub = new WsHub({
    server: app.server,
    allowedOrigins: getAllowedOrigins(config),
    allowedHosts: getAllowedHosts(config),
    authService,
    logger,
  });

  const unwire = wireObsEventsToWs(obsManager, (event) => wsHub?.broadcast(event));

  try {
    await app.listen({
      host: config.COMPANION_HOST,
      port: config.COMPANION_PORT,
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EADDRINUSE') {
      logger.error(
        `Port ${config.COMPANION_PORT} is already in use on ${config.COMPANION_HOST}. Stop the conflicting process or change COMPANION_PORT.`
      );
      process.exit(1);
    }
    throw err;
  }

  logger.info('StageLink Companion listening', {
    host: config.COMPANION_HOST,
    port: config.COMPANION_PORT,
    lanEnabled: config.ENABLE_LAN,
  });

  void obsManager.connect();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down StageLink Companion', { signal });
    unwire();
    await wsHub?.close();
    await obsManager.disconnect();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Fatal error starting StageLink Companion', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
