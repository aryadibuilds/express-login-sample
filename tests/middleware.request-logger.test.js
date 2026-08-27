const { EventEmitter } = require('node:events');

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

jest.mock('../src/logging', () => ({
  ...jest.requireActual('../src/logging'),
  logger: mockLogger,
}));

const requestLogger = require('../src/middleware/request-logger');

function mockReq(overrides = {}) {
  return { method: 'GET', originalUrl: '/api/things', ...overrides };
}

function mockRes({ statusCode = 200, writableFinished = true } = {}) {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  res.writableFinished = writableFinished;
  return res;
}

describe('middleware/request-logger', () => {
  it('logs one structured line on finish with method, path, statusCode, durationMs', () => {
    const req = mockReq();
    const res = mockRes({ statusCode: 201 });
    const next = jest.fn();

    requestLogger(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    res.emit('finish');

    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    const [fields, message] = mockLogger.info.mock.calls[0];
    expect(message).toBe('request completed');
    expect(fields).toMatchObject({ method: 'GET', path: '/api/things', statusCode: 201 });
    expect(typeof fields.durationMs).toBe('number');
    expect(fields.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('uses warn for 4xx and error for 5xx', () => {
    const r1 = mockRes({ statusCode: 404 });
    requestLogger(mockReq(), r1, jest.fn());
    r1.emit('finish');
    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 404 }),
      'request completed',
    );

    const r2 = mockRes({ statusCode: 503 });
    requestLogger(mockReq(), r2, jest.fn());
    r2.emit('finish');
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 503 }),
      'request completed',
    );
  });

  it('skips ignored paths (e.g. /health) and still calls next', () => {
    const next = jest.fn();
    const res = mockRes();
    requestLogger(mockReq({ originalUrl: '/health' }), res, next);

    expect(next).toHaveBeenCalledTimes(1);
    res.emit('finish');
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it('logs "request aborted" as a warning when the socket closes before finish', () => {
    const res = mockRes({ statusCode: 200, writableFinished: false });
    requestLogger(mockReq(), res, jest.fn());

    res.emit('close');

    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', path: '/api/things' }),
      'request aborted',
    );
  });

  it('does not double-log when finish is followed by close', () => {
    const res = mockRes({ statusCode: 200 });
    requestLogger(mockReq(), res, jest.fn());

    res.emit('finish');
    res.emit('close');

    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });
});
