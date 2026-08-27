const correlationMiddleware = require('../src/middleware/correlation');
const { getCorrelationId } = require('../src/logging/context');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function mockReq(headers = {}) {
  return { headers };
}

function mockRes() {
  return { setHeader: jest.fn() };
}

describe('middleware/correlation', () => {
  it('generates a UUID, exposes it on req + response header, and runs next in context', () => {
    const req = mockReq();
    const res = mockRes();
    let idInsideNext;

    correlationMiddleware(req, res, () => {
      idInsideNext = getCorrelationId();
    });

    expect(req.correlationId).toMatch(UUID_RE);
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', req.correlationId);
    expect(idInsideNext).toBe(req.correlationId);
  });

  it('reuses a valid inbound X-Correlation-Id', () => {
    const req = mockReq({ 'x-correlation-id': 'upstream-123' });
    const res = mockRes();

    correlationMiddleware(req, res, () => {});

    expect(req.correlationId).toBe('upstream-123');
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', 'upstream-123');
  });

  it('falls back to X-Request-Id when X-Correlation-Id is absent', () => {
    const req = mockReq({ 'x-request-id': 'req-777' });
    const res = mockRes();

    correlationMiddleware(req, res, () => {});

    expect(req.correlationId).toBe('req-777');
  });

  it('ignores an unsafe inbound id and generates a fresh one', () => {
    const req = mockReq({ 'x-correlation-id': 'bad id with spaces' });
    const res = mockRes();

    correlationMiddleware(req, res, () => {});

    expect(req.correlationId).toMatch(UUID_RE);
  });

  it('the context does not leak outside the request', () => {
    correlationMiddleware(mockReq(), mockRes(), () => {});
    expect(getCorrelationId()).toBeUndefined();
  });
});
