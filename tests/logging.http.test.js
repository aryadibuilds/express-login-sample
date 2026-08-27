const { correlationHeaders, correlatedFetch } = require('../src/logging/http');
const { runWithContext } = require('../src/logging/context');

describe('logging/http', () => {
  describe('correlationHeaders', () => {
    it('returns an empty object outside a request context', () => {
      expect(correlationHeaders()).toEqual({});
    });

    it('adds X-Correlation-Id from the active context', () => {
      runWithContext({ correlationId: 'corr-1' }, () => {
        expect(correlationHeaders()).toEqual({ 'X-Correlation-Id': 'corr-1' });
      });
    });

    it('merges with caller headers without dropping them', () => {
      runWithContext({ correlationId: 'corr-1' }, () => {
        expect(correlationHeaders({ Accept: 'application/json' })).toEqual({
          Accept: 'application/json',
          'X-Correlation-Id': 'corr-1',
        });
      });
    });

    it('does not override a caller-supplied correlation header (any casing)', () => {
      runWithContext({ correlationId: 'corr-1' }, () => {
        expect(correlationHeaders({ 'x-correlation-id': 'caller-set' })).toEqual({
          'x-correlation-id': 'caller-set',
        });
      });
    });
  });

  describe('correlatedFetch', () => {
    let fetchSpy;

    beforeEach(() => {
      fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true });
    });

    afterEach(() => fetchSpy.mockRestore());

    function sentHeaders() {
      return fetchSpy.mock.calls[0][1].headers;
    }

    it('forwards the current correlation id on the outgoing request', async () => {
      await runWithContext({ correlationId: 'corr-out' }, () =>
        correlatedFetch('https://api.example.com/things', { method: 'POST' }),
      );
      expect(fetchSpy).toHaveBeenCalledWith('https://api.example.com/things', expect.any(Object));
      expect(sentHeaders().get('x-correlation-id')).toBe('corr-out');
      expect(fetchSpy.mock.calls[0][1].method).toBe('POST');
    });

    it('preserves existing headers and does not override a provided correlation id', async () => {
      await runWithContext({ correlationId: 'corr-out' }, () =>
        correlatedFetch('https://api.example.com', {
          headers: { 'X-Correlation-Id': 'explicit', authorization: 'Bearer x' },
        }),
      );
      expect(sentHeaders().get('x-correlation-id')).toBe('explicit');
      expect(sentHeaders().get('authorization')).toBe('Bearer x');
    });

    it('sends no correlation header when called outside a context', async () => {
      await correlatedFetch('https://api.example.com');
      expect(sentHeaders().has('x-correlation-id')).toBe(false);
    });
  });
});
