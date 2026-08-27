# express-login-sample

`POST /api/auth/login` built with Express, express-validator, PostgreSQL (`pg`), bcrypt, and JWT.

## Setup

```bash
npm install
cp .env.example .env        # then edit DATABASE_URL and JWT_SECRET
npm run db:migrate          # create the users table
npm run create-user -- alice@example.com "Alice" supersecret8
npm run dev                 # http://localhost:3000
```

### PostgreSQL 16 via Docker

If you don't have a local PostgreSQL, run one in a container. These credentials match the
default `DATABASE_URL` in `.env.example`
(`postgres://postgres:postgres@localhost:5432/express_login_sample`):

```bash
docker run -d --name express-login-db \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=express_login_sample \
  -p 5432:5432 \
  -v express-login-db-data:/var/lib/postgresql/data \
  postgres:16
```

Then apply the schema and seed a user:

```bash
npm run db:migrate
npm run create-user -- alice@example.com "Alice" supersecret8
```

Managing the container:

```bash
docker stop express-login-db      # stop (data kept in the named volume)
docker start express-login-db     # start again
docker logs -f express-login-db   # follow logs / wait for "database system is ready"
docker exec -it express-login-db psql -U postgres -d express_login_sample   # psql shell

docker rm -f express-login-db && docker volume rm express-login-db-data     # remove container + data
```

> The integration test suite (`npm run test:integration`) starts its **own** disposable
> `postgres:16-alpine` container via Testcontainers — it does not use this one.

## Endpoint

### `POST /api/auth/login`

Request body:

| Field      | Rules                          |
|------------|--------------------------------|
| `email`    | required, valid email          |
| `password` | required, string, min 8 chars  |

**200 OK**

```json
{
  "token": "<jwt>",
  "user": { "id": "…", "email": "alice@example.com", "name": "Alice" }
}
```

The JWT is signed with `JWT_SECRET` and carries `{ sub: user.id, email }`, expiring per `JWT_EXPIRES_IN` (default `24h`).

### Error responses

| Status | When                                             | Body                                                          |
|--------|--------------------------------------------------|--------------------------------------------------------------|
| 422    | Missing/invalid `email` or `password`            | `{ "error": "Validation failed", "details": [ … ] }`         |
| 401    | Unknown email or wrong password                  | `{ "error": "Invalid email or password" }`                   |
| 503    | Database unreachable                             | `{ "error": "Service temporarily unavailable, please try again" }` |
| 500    | Unexpected server/database error                 | `{ "error": "Internal server error" }`                       |

401 is intentionally identical for "no such user" and "bad password" to avoid account enumeration; a dummy bcrypt comparison runs in the not-found case to keep response timing consistent.

Every response also carries an `X-Correlation-Id` header (see below).

## Logging

Structured JSON logging via **Pino** with a request-scoped **correlation id** carried through `AsyncLocalStorage` — every log line for a request is tagged with the same id automatically, and it is forwarded to outgoing HTTP calls.

- **Per request:** `middleware/correlation.js` reuses an inbound `X-Correlation-Id` / `X-Request-Id` (validated) or mints a v4 UUID, opens the context, and sets `req.correlationId` + the `X-Correlation-Id` response header. `middleware/request-logger.js` then emits one line per completed request: `{ method, path, statusCode, durationMs, correlationId, userId }`.
- **Anywhere in the request:** `const { logger } = require('./logging'); logger.info('user created', { userId })` — no `correlationId` argument needed. `logger.error(err)` keeps the full stack inside the JSON.
- **Outgoing calls:** `const { correlatedFetch } = require('./logging'); await correlatedFetch(url, init)` forwards the id as `X-Correlation-Id`. For axios: `axios.create({ headers: correlationHeaders() })` or an interceptor using `getCorrelationId()`.
- **Redaction:** `password`, `token`, `authorization`, `creditCard`, `cvv`, `ssn`, … (and one level deep) are replaced with `[REDACTED]`. Extend with `LOG_REDACT_PATHS`.
- **Config:** `LOG_LEVEL` (`trace`…`fatal`/`silent`; default `debug` in development, `info` in production). Development pretty-prints via `pino-pretty`; production emits raw JSON. `SERVICE_NAME` and `NODE_ENV` appear as `service` / `env`.

## Quick test

```bash
curl -sS -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"supersecret8"}'
```

## Automated tests

```bash
npm test               # unit + app-level tests, no database needed (>= 90% coverage, currently ~100%)
npm run test:coverage   # same, with the coverage report + threshold gate
```

`tests/*.test.js` mock only the `pg` pool; validation, bcrypt, JWT signing, and error handling run for real.

### Real-database integration tests

`tests/integration/auth.controller.integration.test.js` exercises the login controller against a **real PostgreSQL** with nothing mocked (real pool, real bcrypt, real JWT), both through HTTP and by direct call. The database is provisioned automatically with [Testcontainers](https://testcontainers.com/) — no manual setup, just a running Docker daemon:

```bash
npm run test:integration   # uses jest.integration.config.js
```

It boots a `postgres:16-alpine` container, applies `db/schema.sql`, `TRUNCATE`s between tests, and stops the container in `afterAll`. First run pulls the image (hence the 120s test timeout); later runs take a few seconds. If the Docker daemon is unreachable the suite is skipped so the command still exits 0.

These tests are excluded from the default `npm test` (see `testPathIgnorePatterns` in `jest.config.js`).
