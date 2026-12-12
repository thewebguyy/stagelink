import { loadConfig } from './config/env.js';
import { logger } from './logging/logger.js';
import { ObsConnectionManager } from './obs/connection-manager.js';
import { createApp, wireObsEventsToWs } from './server/app.js';
import { WsHub } from './server/ws-hub.js';

async function main(): Promise<void> {
  const config = loadConfig();

  const obsManager = new ObsConnectionManager({
    url: config.OBS_WS_URL,
    password: config.OBS_WS_PASSWORD,
    logger,
  });

  const app = await createApp({
    config,
    obsManager,
    logger,
  });

  const wsHub = new WsHub({
    server: app.server,
    allowedOrigins: config.ALLOWED_ORIGINS,
    logger,
  });

  const unwire = wireObsEventsToWs(obsManager, (event) => wsHub.broadcast(event));

  await app.listen({
    host: config.COMPANION_HOST,
    port: config.COMPANION_PORT,
  });

  logger.info('StageLink Companion listening', {
    host: config.COMPANION_HOST,
    port: config.COMPANION_PORT,
  });

  void obsManager.connect();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down StageLink Companion', { signal });
    unwire();
    await wsHub.close();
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
