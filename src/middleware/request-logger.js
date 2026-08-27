const { logger } = require('../logging');

// Paths that should not produce a log line per hit (health/readiness probes).
// Override with LOG_IGNORE_PATHS (comma-separated).
const IGNORED_PATHS = new Set(
  (process.env.LOG_IGNORE_PATHS || '/health')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean),
);

function levelForStatus(status) {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

/**
 * Logs one structured line per completed request:
 *   { method, path, statusCode, durationMs, correlationId, userId, ... }
 * `correlationId` and `userId` are injected by the logger from the request
 * context, so they are not set here. Mount after `correlationMiddleware`.
 */
function requestLogger(req, res, next) {
  const path = req.originalUrl || req.url;
  if (IGNORED_PATHS.has(path.split('?')[0])) return next();

  const startedAt = process.hrtime.bigint();
  let settled = false;

  const finalize = (outcome) => {
    if (settled) return;
    settled = true;

    const fields = {
      method: req.method,
      path,
      statusCode: res.statusCode,
      durationMs: Math.round((Number(process.hrtime.bigint() - startedAt) / 1e6) * 1000) / 1000,
    };

    if (outcome === 'aborted') {
      logger.warn(fields, 'request aborted');
    } else {
      logger[levelForStatus(res.statusCode)](fields, 'request completed');
    }
  };

  res.on('finish', () => finalize('finish'));
  res.on('close', () => finalize(res.writableFinished ? 'finish' : 'aborted'));

  next();
}

module.exports = requestLogger;
