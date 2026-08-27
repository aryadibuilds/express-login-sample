const { getCorrelationId, CORRELATION_HEADER } = require('./context');

/**
 * Returns `existing` headers plus `X-Correlation-Id` for the current request
 * context. A caller-supplied correlation header (any casing) is left untouched.
 * Useful for axios/got config or manual header objects.
 */
function correlationHeaders(existing = {}) {
  const id = getCorrelationId();
  if (!id) return { ...existing };

  const alreadySet = Object.keys(existing).some(
    (key) => key.toLowerCase() === CORRELATION_HEADER.toLowerCase(),
  );
  return alreadySet ? { ...existing } : { ...existing, [CORRELATION_HEADER]: id };
}

/**
 * Drop-in wrapper around global `fetch` that forwards the current correlation id
 * on the outgoing request so the downstream service logs under the same id.
 */
async function correlatedFetch(input, init = {}) {
  const headers = new Headers(init.headers || undefined);
  const id = getCorrelationId();
  if (id && !headers.has(CORRELATION_HEADER)) {
    headers.set(CORRELATION_HEADER, id);
  }
  return fetch(input, { ...init, headers });
}

module.exports = { correlationHeaders, correlatedFetch };
