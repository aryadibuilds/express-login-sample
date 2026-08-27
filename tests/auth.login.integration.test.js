jest.mock('../src/db/pool', () => ({ query: jest.fn(), pool: { end: jest.fn() } }));

const request = require('supertest');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../src/db/pool');
const app = require('../src/app');

const PASSWORD = 'supersecret8';
let passwordHash;

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4); // low cost: fast in tests
});

function userRow(overrides = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'alice@example.com',
    name: 'Alice',
    password_hash: passwordHash,
    ...overrides,
  };
}

describe('POST /api/auth/login', () => {
  it('200: returns a valid 24h JWT and the public user object', async () => {
    db.query.mockResolvedValue({ rows: [userRow()] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'alice@example.com',
      name: 'Alice',
    });

    const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(decoded.sub).toBe('11111111-1111-1111-1111-111111111111');
    expect(decoded.email).toBe('alice@example.com');
    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
  });

  it('sets a generated X-Correlation-Id response header', async () => {
    db.query.mockResolvedValue({ rows: [userRow()] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.headers['x-correlation-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('reuses an inbound X-Request-Id as the correlation id', async () => {
    db.query.mockResolvedValue({ rows: [userRow()] });

    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Request-Id', 'trace-abc-123')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.headers['x-correlation-id']).toBe('trace-abc-123');
  });

  it('normalizes the email (lowercased) before querying', async () => {
    db.query.mockResolvedValue({ rows: [userRow()] });

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'ALICE@Example.com', password: PASSWORD });

    expect(db.query).toHaveBeenCalledWith(expect.any(String), ['alice@example.com']);
  });

  it('422: missing body reports both fields as required', async () => {
    const res = await request(app).post('/api/auth/login').send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('Validation failed');
    expect(res.body.details).toEqual(
      expect.arrayContaining([
        { field: 'email', message: 'Email is required' },
        { field: 'password', message: 'Password is required' },
      ]),
    );
    expect(db.query).not.toHaveBeenCalled();
  });

  it('422: invalid email and short password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(422);
    const fields = res.body.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('422: non-string password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 12345678 });

    expect(res.status).toBe(422);
    expect(res.body.details).toEqual(
      expect.arrayContaining([{ field: 'password', message: 'Password must be a string' }]),
    );
  });

  it('401: unknown email', async () => {
    db.query.mockResolvedValue({ rows: [] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
  });

  it('401: wrong password (same message as unknown email)', async () => {
    db.query.mockResolvedValue({ rows: [userRow()] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'wrongpassword' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
  });

  it('401: stored hash is malformed', async () => {
    db.query.mockResolvedValue({ rows: [userRow({ password_hash: 'not-a-bcrypt-hash' })] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.status).toBe(401);
  });

  it('503: database connection failure', async () => {
    db.query.mockRejectedValue(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'Service temporarily unavailable, please try again' });
  });

  it('500: unexpected database error', async () => {
    db.query.mockRejectedValue(Object.assign(new Error('syntax error'), { code: '42601' }));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: PASSWORD });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });
});

describe('app wiring', () => {
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('unknown route returns 404 JSON', async () => {
    const res = await request(app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
