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

## Quick test

```bash
curl -sS -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"supersecret8"}'
```

## Automated tests

```bash
npm test               # unit + app-level tests, no database needed (>= 90% coverage, currently 100%)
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
