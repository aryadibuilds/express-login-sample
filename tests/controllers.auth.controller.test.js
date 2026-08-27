const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const mockSetUserId = jest.fn();

jest.mock('../src/db/pool', () => ({ query: jest.fn(), pool: {} }));
jest.mock('bcrypt', () => ({ compare: jest.fn() }));
jest.mock('jsonwebtoken', () => ({ sign: jest.fn() }));
jest.mock('../src/logging', () => ({
  ...jest.requireActual('../src/logging'),
  logger: mockLogger,
  setUserId: mockSetUserId,
}));

const db = require('../src/db/pool');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { login } = require('../src/controllers/auth.controller');

const USER_ROW = {
  id: 'user-uuid',
  email: 'alice@example.com',
  name: 'Alice',
  password_hash: '$2b$12$storedhashstoredhashstoredhashstoredhashstoredhashsto',
};

function mockReq(body = { email: 'alice@example.com', password: 'supersecret8' }) {
  return { body };
}

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('controllers/auth.login', () => {
  it('returns 200 with a token and the public user fields on valid credentials', async () => {
    db.query.mockResolvedValue({ rows: [USER_ROW] });
    bcrypt.compare.mockResolvedValue(true);
    jwt.sign.mockReturnValue('signed.jwt.token');

    const req = mockReq();
    const res = mockRes();
    const next = jest.fn();

    await login(req, res, next);

    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM users WHERE email = $1'),
      ['alice@example.com'],
    );
    expect(bcrypt.compare).toHaveBeenCalledWith('supersecret8', USER_ROW.password_hash);
    expect(jwt.sign).toHaveBeenCalledWith(
      { sub: 'user-uuid', email: 'alice@example.com' },
      'test-secret',
      { expiresIn: '24h' },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      token: 'signed.jwt.token',
      user: { id: 'user-uuid', email: 'alice@example.com', name: 'Alice' },
    });
    expect(next).not.toHaveBeenCalled();

    // binds the user to the request context + emits an audit line
    expect(mockSetUserId).toHaveBeenCalledWith('user-uuid');
    expect(mockLogger.info).toHaveBeenCalledWith('user authenticated', { userId: 'user-uuid' });
  });

  it('returns 401 and still runs a dummy bcrypt compare when the user is unknown', async () => {
    db.query.mockResolvedValue({ rows: [] });
    bcrypt.compare.mockResolvedValue(false);

    const res = mockRes();
    const next = jest.fn();

    await login(mockReq(), res, next);

    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    const [, hashArg] = bcrypt.compare.mock.calls[0];
    expect(hashArg).toMatch(/^\$2b\$12\$\.{53}$/);
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'Invalid email or password' });
  });

  it('returns 401 when the password does not match', async () => {
    db.query.mockResolvedValue({ rows: [USER_ROW] });
    bcrypt.compare.mockResolvedValue(false);

    const res = mockRes();
    await login(mockReq(), res, jest.fn());

    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('treats a bcrypt failure as a non-match (401), not a crash', async () => {
    db.query.mockResolvedValue({ rows: [USER_ROW] });
    bcrypt.compare.mockRejectedValue(new Error('invalid hash'));

    const res = mockRes();
    const next = jest.fn();
    await login(mockReq(), res, next);

    expect(mockLogger.warn).toHaveBeenCalledWith('bcrypt comparison failed', expect.any(Error));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards database errors to next() without responding', async () => {
    const dbErr = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
    db.query.mockRejectedValue(dbErr);

    const res = mockRes();
    const next = jest.fn();
    await login(mockReq(), res, next);

    expect(next).toHaveBeenCalledWith(dbErr);
    expect(res.status).not.toHaveBeenCalled();
  });
});
