const app = require('./app');
const config = require('./config/env');
const { pool } = require('./db/pool');

const server = app.listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}

['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => shutdown(signal));
});
