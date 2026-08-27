const {
  runWithContext,
  getStore,
  getCorrelationId,
  setUserId,
  setContextValue,
  extractCorrelationId,
  sanitizeCorrelationId,
} = require('../src/logging/context');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('logging/context', () => {
  describe('runWithContext', () => {
    it('mints a v4 UUID when no id is seeded', () => {
      runWithContext({}, () => {
        expect(getCorrelationId()).toMatch(UUID_RE);
      });
    });

    it('reuses a valid seeded id', () => {
      runWithContext({ correlationId: 'trace-abc-123' }, () => {
        expect(getCorrelationId()).toBe('trace-abc-123');
      });
    });

    it('replaces an unsafe seeded id with a fresh UUID', () => {
      runWithContext({ correlationId: 'has spaces\nand newline' }, () => {
        expect(getCorrelationId()).toMatch(UUID_RE);
      });
    });

    it('keeps extra seed fields on the store', () => {
      runWithContext({ correlationId: 'c1', tenant: 'acme' }, () => {
        expect(getStore()).toMatchObject({ correlationId: 'c1', tenant: 'acme' });
      });
    });
  });

  describe('propagation across async boundaries', () => {
    it('survives await / setTimeout / promise chains', async () => {
      await runWithContext({ correlationId: 'c-async' }, async () => {
        await Promise.resolve();
        await new Promise((r) => setTimeout(r, 5));
        await Promise.resolve().then(() => {});
        expect(getCorrelationId()).toBe('c-async');
      });
    });

    it('isolates concurrent contexts', async () => {
      const seen = await Promise.all([
        runWithContext({ correlationId: 'a' }, async () => {
          await new Promise((r) => setTimeout(r, 10));
          return getCorrelationId();
        }),
        runWithContext({ correlationId: 'b' }, async () => {
          await new Promise((r) => setTimeout(r, 1));
          return getCorrelationId();
        }),
      ]);
      expect(seen).toEqual(['a', 'b']);
    });
  });

  describe('mutation helpers', () => {
    it('setUserId / setContextValue mutate the active store and stay visible after await', async () => {
      await runWithContext({ correlationId: 'c' }, async () => {
        setUserId('user-9');
        setContextValue('role', 'admin');
        await Promise.resolve();
        expect(getStore()).toMatchObject({ userId: 'user-9', role: 'admin' });
      });
    });

    it('are no-ops outside any context', () => {
      expect(() => setUserId('nobody')).not.toThrow();
      expect(getCorrelationId()).toBeUndefined();
      expect(getStore()).toBeUndefined();
    });
  });

  describe('extractCorrelationId', () => {
    it('prefers x-correlation-id, then x-request-id', () => {
      expect(
        extractCorrelationId({ 'x-correlation-id': 'corr', 'x-request-id': 'req' }),
      ).toBe('corr');
      expect(extractCorrelationId({ 'x-request-id': 'req' })).toBe('req');
    });

    it('unwraps an array header value', () => {
      expect(extractCorrelationId({ 'x-request-id': ['first', 'second'] })).toBe('first');
    });

    it('returns undefined when absent or unsafe', () => {
      expect(extractCorrelationId({})).toBeUndefined();
      expect(extractCorrelationId({ 'x-request-id': 'bad id with spaces' })).toBeUndefined();
    });
  });

  describe('sanitizeCorrelationId', () => {
    it('accepts UUIDs, ULIDs and trace-style ids', () => {
      expect(sanitizeCorrelationId('3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(
        '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      );
      expect(sanitizeCorrelationId('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(
        '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      );
      expect(sanitizeCorrelationId('  edge:trace.7  ')).toBe('edge:trace.7');
    });

    it('rejects whitespace, control chars, over-long, and non-strings', () => {
      expect(sanitizeCorrelationId('a b')).toBeUndefined();
      expect(sanitizeCorrelationId('line\nbreak')).toBeUndefined();
      expect(sanitizeCorrelationId('x'.repeat(129))).toBeUndefined();
      expect(sanitizeCorrelationId(12345)).toBeUndefined();
      expect(sanitizeCorrelationId(undefined)).toBeUndefined();
    });
  });
});
