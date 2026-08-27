// Postgres / driver error codes that mean "the database is unreachable or not
// ready" rather than "the request was bad". These map to 503.
const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '57P01', // admin_shutdown
  '57P03', // cannot_connect_now
  '53300', // too_many_connections
]);

function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature.
function errorHandler(err, req, res, next) {
  if (DB_UNAVAILABLE_CODES.has(err.code)) {
    console.error('Database unavailable:', err);
    return res.status(503).json({ error: 'Service temporarily unavailable, please try again' });
  }

  if (err.code && /^[0-9A-Z]{5}$/.test(err.code)) {
    // Any other Postgres error (bad query, constraint, ...) is our bug, not the
    // client's — log the detail, return a generic message.
    console.error('Database error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }

  console.error('Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = { notFound, errorHandler };
