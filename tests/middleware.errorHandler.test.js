const mockLogger = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };

jest.mock('../src/logging', () => ({
  ...jest.requireActual('../src/logging'),
  logger: mockLogger,
}));

const { notFound, errorHandler } = require('../src/middleware/errorHandler');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('middleware/errorHandler', () => {
  describe('notFound', () => {
    it('responds 404', () => {
      const res = mockRes();
      notFound({}, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Not found' });
    });
  });

  describe('errorHandler', () => {
    it.each([
      ['ECONNREFUSED'],
      ['ETIMEDOUT'],
      ['ENOTFOUND'],
      ['EHOSTUNREACH'],
      ['08006'],
      ['57P03'],
      ['53300'],
    ])('maps connection error %s to 503 and logs err with the code', (code) => {
      const res = mockRes();
      const err = Object.assign(new Error('db down'), { code });
      errorHandler(err, {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Service temporarily unavailable, please try again',
      });
      expect(mockLogger.error).toHaveBeenCalledWith({ err, code }, 'database unavailable');
    });

    it('maps a non-connection SQLSTATE to 500', () => {
      const res = mockRes();
      const err = Object.assign(new Error('dup key'), { code: '23505' });
      errorHandler(err, {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(mockLogger.error).toHaveBeenCalledWith({ err, code: '23505' }, 'database error');
    });

    it('maps an error without a code to 500 (unhandled)', () => {
      const res = mockRes();
      const err = new Error('boom');
      errorHandler(err, {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(mockLogger.error).toHaveBeenCalledWith({ err }, 'unhandled error');
    });

    it('treats a non-SQLSTATE-shaped code as an unhandled error', () => {
      const res = mockRes();
      errorHandler(Object.assign(new Error('weird'), { code: 'nope' }), {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(mockLogger.error).toHaveBeenCalledWith(
        { err: expect.any(Error) },
        'unhandled error',
      );
    });

    it('passes through an exposed 4xx client error and logs it as a warning', () => {
      const res = mockRes();
      const err = Object.assign(new SyntaxError('Unexpected token } in JSON'), {
        status: 400,
        expose: true,
      });
      errorHandler(err, {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unexpected token } in JSON' });
      expect(mockLogger.warn).toHaveBeenCalledWith({ err, status: 400 }, 'request rejected');
    });

    it('hides the message of a non-exposed 4xx error', () => {
      const res = mockRes();
      errorHandler(Object.assign(new Error('nope'), { statusCode: 429 }), {}, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({ error: 'Bad request' });
    });
  });
});
