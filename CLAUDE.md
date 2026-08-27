# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install                                              # install deps (bcrypt is a native module)
cp .env.example .env                                     # then set DATABASE_URL and JWT_SECRET
npm run db:migrate                                       # apply db/schema.sql to DATABASE_URL
npm run create-user -- <email> "<name>" <password>       # upsert a user with a bcrypt-hashed password
npm run dev                                              # nodemon, http://localhost:3000
npm start                                                # plain node

npm test                                                 # unit + app-level tests (no DB); enforces >= 90% coverage
npm run test:coverage                                    # same + coverage report
npm run test:watch
npm run test:integration                                 # real-Postgres suite via Testcontainers (needs Docker); skipped if the daemon is down
npx jest tests/auth.login.integration.test.js            # one file
npx jest -t "unknown email"                              # one test by name
```

`tests/setup.js` (`setupFiles`, used by both configs) injects `DATABASE_URL`/`JWT_SECRET` before any module loads so importing the app never trips `config/env.js`. `jest.config.js` is the default run: `clearMocks: true`, a 90% `coverageThreshold` on all four metrics (currently 100%), and `testPathIgnorePatterns` excluding `tests/integration/`. `jest.integration.config.js` is the opt-in real-DB run: `testMatch` = `tests/integration/**`, `testTimeout: 120000`. No linter/formatter is configured; editor diagnostics come only from the TS language service checking plain JS.

Test strategy:
- **`tests/*.test.js` (default `npm test`, no database):**
  - *controller / pool / server* — collaborators (`pg`, `bcrypt`, `jsonwebtoken`, `../db/pool`, `../app`) are `jest.mock`ed. `server.js` is loaded inside `jest.isolateModules` in a `beforeEach` (after `clearMocks`) with `process.on`/`process.exit`/`app.listen` stubbed.
  - *env.js* — reloaded via `jest.resetModules()` with `process.env` mutated to hit the throw paths.
  - *auth.login.integration.test.js* — real `app` through `supertest`; only `../db/pool` is mocked, so the validator chain, `validate`, controller, bcrypt, JWT signing and `errorHandler` all run for real.
- **`tests/integration/auth.controller.integration.test.js` (real Postgres, opt-in):** nothing mocked. `beforeAll` starts a `postgres:16-alpine` container via `@testcontainers/postgresql`, sets `process.env.DATABASE_URL` to `container.getConnectionUri()` *before* requiring `src/app`, opens a separate admin `Pool`, and applies `db/schema.sql`; `afterAll` ends the pools and `container.stop()`s. `TRUNCATE` between tests. Real-error paths are triggered with `DROP TABLE users` (PG `42P01`) and restored in `finally`. Gated on `docker info` succeeding (`describe.skip` otherwise) so the command still exits 0 without Docker.

Manual endpoint check (needs Postgres running + a user created):

```bash
curl -sS -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"supersecret8"}'
```

## Architecture

Single endpoint — `POST /api/auth/login` — layered so each concern is isolated and testable:

```
server.js  → app.js  → routes/auth.routes.js  → [loginValidator, validate, login controller]
```

- **`src/config/env.js`** is loaded first by everything that needs config. It calls `dotenv` and **throws at import time** if `DATABASE_URL` or `JWT_SECRET` is missing — so any file that requires it (directly or transitively) will crash fast without a `.env`. Tests/scripts must set those two env vars.
- **`src/db/pool.js`** owns the single `pg` `Pool`. Import `db.query` for queries; import `db.pool` only to call `pool.end()` on shutdown (server.js) or after one-off scripts. An `error` listener keeps idle-connection drops from crashing the process.
- **Validation is a two-part contract**: `validators/auth.validator.js` defines the express-validator chain (uses `.bail()` so only the first failure per field is reported, and `.normalizeEmail()` so the controller always sees a lowercased email). `middleware/validate.js` runs after the chain and is what actually sends **422** `{ error, details: [{field, message}] }`. Add a new validated route by pairing a new chain with this same `validate` middleware.
- **`controllers/auth.controller.js`** does lookup → bcrypt compare → JWT sign. Two deliberate security choices:
  - Unknown email and wrong password both return the **same 401** `{ error: "Invalid email or password" }`.
  - When the user is not found it still runs `bcrypt.compare` against `DUMMY_HASH` to keep response timing similar (anti-enumeration). A malformed stored hash is caught and treated as "no match", not a 500.
  - JWT payload is `{ sub: user.id, email }`, signed with `config.jwtSecret`, expiry `config.jwtExpiresIn` (default `24h`).
- **Error handling is centralized.** The controller never sends 5xx itself — it calls `next(err)`. `middleware/errorHandler.js` classifies: driver/PG connection codes (`ECONNREFUSED`, `ETIMEDOUT`, `08xxx`, `57P0x`, `53300`, …) → **503**; any other 5-char PG `SQLSTATE` → **500**; everything else → **500**. Real error detail is logged server-side only. New DB-touching code should follow the same `try/catch → next(err)` pattern rather than formatting its own 5xx response.

## Data model

`users` table (`db/schema.sql`): `id UUID` (default `gen_random_uuid()`, needs `pgcrypto`), `email TEXT UNIQUE` (app stores lowercase — no `citext`), `name TEXT`, `password_hash TEXT`, `created_at TIMESTAMPTZ`. Password hashing is bcrypt cost 12 (see `scripts/create-user.js`).

## Conventions

- CommonJS (`require`/`module.exports`) throughout; `"type"` is not set in `package.json`. Ignore the editor hint suggesting ESM conversion.
- Route handlers live in `controllers/`, are `async`, and return `res.json(...)` on success or `next(err)` on failure.
- All SQL uses parameterized `$1, $2` placeholders via `db.query(text, params)`.
