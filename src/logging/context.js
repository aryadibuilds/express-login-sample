const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');

/**
 * Per-request context propagated implicitly across every async boundary
 * (promises, callbacks, timers, event emitters) for the lifetime of the
 * request. Nothing needs to thread a `correlationId` argument through the call
 * stack — the logger reads it from here on every log call.
 */
const storage = new AsyncLocalStorage();

// Inbound headers checked, in order, for an ID set by an upstream gateway/service.
const INBOUND_HEADERS = ['x-correlation-id', 'x-request-id'];

// The header this service sets on responses and outgoing requests.
const CORRELATION_HEADER = 'X-Correlation-Id';

// Accept only compact, single-token IDs (UUID, ULID, trace-id, ...). Anything
// with whitespace, control characters, or absurd length is rejected to prevent
// log injection / forging from an untrusted upstream.
const SAFE_ID = /^[\w.:-]{1,128}$/;

function sanitizeCorrelationId(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_ID.test(trimmed) ? trimmed : undefined;
}

function extractCorrelationId(headers = {}) {
  for (const name of INBOUND_HEADERS) {
    const value = headers[name];
    const candidate = Array.isArray(value) ? value[0] : value;
    const clean = sanitizeCorrelationId(candidate);
    if (clean) return clean;
  }
  return undefined;
}

/**
 * Run `callback` inside a fresh context. `seed.correlationId` is reused when
 * provided (and valid); otherwise a new v4 UUID is generated.
 */
function runWithContext(seed, callback) {
  const { correlationId, ...rest } = seed || {};
  const store = {
    correlationId: sanitizeCorrelationId(correlationId) || randomUUID(),
    ...rest,
  };
  return storage.run(store, callback);
}

function getStore() {
  return storage.getStore();
}

function getCorrelationId() {
  const store = storage.getStore();
  return store ? store.correlationId : undefined;
}

function setContextValue(key, value) {
  const store = storage.getStore();
  if (store) store[key] = value;
}

// Attach the authenticated user id once it is known; it then appears on every
// subsequent log line for the request (including the request-completed log).
function setUserId(userId) {
  setContextValue('userId', userId);
}

module.exports = {
  storage,
  runWithContext,
  getStore,
  getContext: getStore,
  getCorrelationId,
  setContextValue,
  setUserId,
  extractCorrelationId,
  sanitizeCorrelationId,
  INBOUND_HEADERS,
  CORRELATION_HEADER,
};
