const { Pool } = require('pg');
const config = require('../config/env');
const { logger } = require('../logging');

const pool = new Pool({ connectionString: config.databaseUrl });

// A connection dropped while idle should not crash the process; requests that
// touch the DB afterwards will surface the error through the normal path.
pool.on('error', (err) => {
  logger.error('unexpected error on idle PostgreSQL client', err);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
