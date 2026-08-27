// Paths whose values Pino replaces with `[REDACTED]` before anything is written.
// Covers the common shapes: a bare field (`password`), the same field one level
// deep (`*.password`), and a few well-known request/response header locations.
//
// Pino's redact syntax allows at most one `*` wildcard per nesting level, so
// deeper structures need an explicit path (e.g. `user.passwordHash`). Extend at
// runtime with LOG_REDACT_PATHS (comma-separated) rather than editing this list.
const BASE_PATHS = [
  // credentials / secrets
  'password',
  'passwordHash',
  'newPassword',
  'oldPassword',
  'currentPassword',
  'passphrase',
  'secret',
  'clientSecret',
  'privateKey',
  // tokens
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
  'apiKey',
  'authorization',
  'sessionId',
  'otp',
  // payment / PII
  'creditCard',
  'cardNumber',
  'cvv',
  'ssn',
  'pin',

  // one level deep (request bodies, nested DTOs, ...)
  '*.password',
  '*.passwordHash',
  '*.newPassword',
  '*.oldPassword',
  '*.secret',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.apiKey',
  '*.authorization',
  '*.creditCard',
  '*.cardNumber',
  '*.cvv',
  '*.ssn',
  '*.pin',

  // explicit deeper paths
  'body.password',
  'body.token',
  'user.password',
  'user.passwordHash',

  // headers (Pino's req/res serializers put headers under these keys)
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["proxy-authorization"]',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers.cookie',
];

function buildRedactPaths(extra = process.env.LOG_REDACT_PATHS) {
  const fromEnv = (extra || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set([...BASE_PATHS, ...fromEnv]));
}

module.exports = { BASE_PATHS, buildRedactPaths, CENSOR: '[REDACTED]' };
