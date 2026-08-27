/**
 * Integration tests for src/controllers/auth.controller.js against a REAL
 * PostgreSQL instance provisioned by Testcontainers. Nothing is mocked: real
 * `pg` pool, real bcrypt, real JWT, real validator chain + errorHandler. The
 * controller is exercised both through the HTTP stack (supertest) and by
 * direct invocation.
 *
 * Run with: npm run test:integration   (Docker must be running)
 *
 * If the Docker daemon is unreachable the whole suite is skipped so the command
 * still succeeds on machines without a container runtime.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const request = require('supertest');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { PostgreSqlContainer } = require('@testcontainers/postgresql');

function dockerAvailable() {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const describeIfDocker = dockerAvailable() ? describe : describe.skip;

if (!dockerAvailable()) {
  // eslint-disable-next-line no-console
  console.warn('[auth.controller integration] skipped — Docker daemon not reachable.');
}

describeIfDocker('auth.controller (integration — Testcontainers Postgres)', () => {
  const SCHEMA = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8');
  const PASSWORD = 'supersecret8';
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  let container; // StartedPostgreSqlContainer
  let admin; // dedicated pool for fixture setup / teardown
  let app; // required lazily, once DATABASE_URL points at the container
  let appPool; // src/db/pool's pool, closed in afterAll
  let login; // the controller function, for direct-call tests
  let passwordHash;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();

    // src/config/env.js reads DATABASE_URL at require time and src/db/pool.js
    // builds its Pool from it — so pin it BEFORE requiring the app.
    process.env.DATABASE_URL = container.getConnectionUri();

    admin = new Pool({ connectionString: process.env.DATABASE_URL });
    await admin.query(SCHEMA);

    passwordHash = await bcrypt.hash(PASSWORD, 10);

    /* eslint-disable global-require */
    app = require('../../src/app');
    appPool = require('../../src/db/pool').pool;
    ({ login } = require('../../src/controllers/auth.controller'));
    /* eslint-enable global-require */
  });

  afterAll(async () => {
    await Promise.allSettled([admin && admin.end(), appPool && appPool.end()]);
    if (container) {
      await container.stop();
    }
  });

  beforeEach(async () => {
    await admin.query('TRUNCATE TABLE users');
  });

  async function seedUser(overrides = {}) {
    const row = {
      email: 'alice@example.com',
      name: 'Alice',
      password_hash: passwordHash,
      ...overrides,
    };
    const { rows } = await admin.query(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, email, name`,
      [row.email, row.name, row.password_hash],
    );
    return rows[0];
  }

  function mockRes() {
    const res = {};
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    return res;
  }

  describe('through the HTTP stack (supertest)', () => {
    it('200: authenticates a real row and returns a verifiable 24h JWT', async () => {
      const user = await seedUser();
      expect(user.id).toMatch(UUID_RE);

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body.user).toEqual({ id: user.id, email: 'alice@example.com', name: 'Alice' });

      const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
      expect(decoded).toMatchObject({ sub: user.id, email: 'alice@example.com' });
      expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
    });

    it('200: email lookup is case-insensitive (normalizeEmail before the query)', async () => {
      await seedUser({ email: 'alice@example.com' });

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ALICE@Example.COM', password: PASSWORD });

      expect(res.status).toBe(200);
    });

    it('401: correct email, wrong password', async () => {
      await seedUser();

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'not-the-password' });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Invalid email or password' });
    });

    it('401: no such user in the database', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ghost@example.com', password: PASSWORD });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Invalid email or password' });
    });

    it('500: a genuine Postgres error (missing table) flows through errorHandler', async () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      await admin.query('DROP TABLE users');
      try {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email: 'alice@example.com', password: PASSWORD });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: 'Internal server error' });
        expect(errSpy).toHaveBeenCalledWith('Database error:', expect.any(Error));
      } finally {
        await admin.query(SCHEMA);
        errSpy.mockRestore();
      }
    });
  });

  describe('invoking the controller directly', () => {
    it('writes { token, user } and never calls next() on success', async () => {
      const user = await seedUser();
      const res = mockRes();
      const next = jest.fn();

      await login({ body: { email: 'alice@example.com', password: PASSWORD } }, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      const payload = res.json.mock.calls[0][0];
      expect(payload.user).toEqual({ id: user.id, email: 'alice@example.com', name: 'Alice' });
      expect(jwt.verify(payload.token, process.env.JWT_SECRET).sub).toBe(user.id);
    });

    it('responds 401 (no next) when the row is absent', async () => {
      const res = mockRes();
      const next = jest.fn();

      await login({ body: { email: 'nobody@example.com', password: PASSWORD } }, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid email or password' });
      expect(next).not.toHaveBeenCalled();
    });

    it('forwards a real DB error to next(err) without responding', async () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      await admin.query('DROP TABLE users');
      const res = mockRes();
      const next = jest.fn();
      try {
        await login({ body: { email: 'alice@example.com', password: PASSWORD } }, res, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
        expect(next.mock.calls[0][0].code).toBe('42P01'); // undefined_table
        expect(res.status).not.toHaveBeenCalled();
      } finally {
        await admin.query(SCHEMA);
        errSpy.mockRestore();
      }
    });
  });
});
