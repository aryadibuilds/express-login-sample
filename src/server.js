const app = require('./app');
const config = require('./config/env');
const { pool } = require('./db/pool');
const { logger } = require('./logging');

const server = app.listen(config.port, () => {
  logger.info('server listening', { port: config.port });
});

function shutdown(signal) {
  logger.info('shutdown signal received', { signal });
  server.close(() => {
    pool.end().finally(() => {
      logger.flush();
      process.exit(0);
    });
  });
}

['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => shutdown(signal));
});
