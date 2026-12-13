import { loadConfig } from './config';
import type { Logger } from './net/handlers';
import { createGameServer } from './server';

const config = loadConfig();

const logger: Logger = {
  info: (message, meta) => console.log(JSON.stringify({ level: 'info', message, ...meta })),
  warn: (message, meta) => console.warn(JSON.stringify({ level: 'warn', message, ...meta })),
  error: (message, meta) => console.error(JSON.stringify({ level: 'error', message, ...meta })),
};

const server = createGameServer({ config, logger });
const port = await server.listen();
logger.info('server listening', {
  port,
  corsOrigins: config.corsOrigins,
  nodeEnv: config.nodeEnv,
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => {
    logger.warn('forced exit after shutdown timeout');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  await server.close();
  logger.info('shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
