const {
  runWithContext,
  getCorrelationId,
  extractCorrelationId,
  CORRELATION_HEADER,
} = require('../logging/context');

/**
 * Express middleware. For each request:
 *   1. reuse a valid `X-Correlation-Id` / `X-Request-Id` from upstream, else mint a v4 UUID
 *   2. open an AsyncLocalStorage context holding that id for the whole request
 *   3. expose it as `req.correlationId` and on the `X-Correlation-Id` response header
 *   4. hand off to the next handler *inside* the context so all downstream
 *      sync/async work — and the logger — see the same id
 *
 * Mount this first, before body parsing and routes.
 */
function correlationMiddleware(req, res, next) {
  const inbound = extractCorrelationId(req.headers);

  runWithContext({ correlationId: inbound }, () => {
    const id = getCorrelationId();
    req.correlationId = id;
    res.setHeader(CORRELATION_HEADER, id);
    next();
  });
}

module.exports = correlationMiddleware;
