const { notFound, errorHandler } = require('../src/middleware/errorHandler');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('middleware/errorHandler', () => {
  let errSpy;

  beforeEach(() => {
    errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errSpy.mockRestore();
  });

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
    ])('maps connection error %s to 503', (code) => {
      const res = mockRes();
      errorHandler(Object.assign(new Error('db down'), { code }), {}, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Service temporarily unavailable, please try again',
      });
      expect(errSpy).toHaveBeenCalled();
    });

    it('maps a non-connection SQLSTATE to 500', () => {
      const res = mockRes();
      errorHandler(Object.assign(new Error('dup key'), { code: '23505' }), {}, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(errSpy).toHaveBeenCalledWith('Database error:', expect.any(Error));
    });

    it('maps an error without a code to 500', () => {
      const res = mockRes();
      errorHandler(new Error('boom'), {}, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(errSpy).toHaveBeenCalledWith('Unexpected error:', expect.any(Error));
    });

    it('treats a non-SQLSTATE-shaped code as an unexpected error', () => {
      const res = mockRes();
      errorHandler(Object.assign(new Error('weird'), { code: 'nope' }), {}, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(errSpy).toHaveBeenCalledWith('Unexpected error:', expect.any(Error));
    });
  });
});
