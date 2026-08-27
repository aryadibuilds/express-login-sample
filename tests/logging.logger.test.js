const { Writable } = require('node:stream');
const { createLogger, normalizeArgs } = require('../src/logging/logger');
const { runWithContext, setUserId } = require('../src/logging/context');

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function collectStream(lines) {
  return new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
}

function capture(opts = {}) {
  const lines = [];
  const log = createLogger({ level: 'trace', destination: collectStream(lines), ...opts });
  return {
    log,
    lines,
    json: () => lines.join('').trimEnd().split('\n').map((l) => JSON.parse(l)),
    last: () => {
      const parsed = lines.join('').trimEnd().split('\n');
      return JSON.parse(parsed[parsed.length - 1]);
    },
  };
}

describe('logging/logger', () => {
  describe('base JSON shape', () => {
    it('includes timestamp (ISO 8601), level name, service, env and message', () => {
      const { log, last } = capture();
      log.info('hello world');

      const line = last();
      expect(line.timestamp).toMatch(ISO_RE);
      expect(line.level).toBe('info');
      expect(line.service).toBe('express-login-sample');
      expect(line.env).toBeDefined();
      expect(line.message).toBe('hello world');
    });

    it('supports all six levels', () => {
      const { log, json } = capture();
      ['trace', 'debug', 'info', 'warn', 'error', 'fatal'].forEach((lvl) => log[lvl](lvl));
      expect(json().map((l) => l.level)).toEqual([
        'trace', 'debug', 'info', 'warn', 'error', 'fatal',
      ]);
    });

    it('honours the configured level (drops lower-severity lines)', () => {
      const { log, lines } = capture({ level: 'warn' });
      log.info('ignored');
      log.debug('ignored');
      log.warn('kept');
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0]).message).toBe('kept');
    });
  });

  describe('friendly, message-first call signature', () => {
    it('log.info("msg", { meta }) merges the metadata', () => {
      const { log, last } = capture();
      log.info('user created', { userId: 'u1', role: 'admin' });
      expect(last()).toMatchObject({ message: 'user created', userId: 'u1', role: 'admin' });
    });

    it('native log.info({ meta }, "msg") still works', () => {
      const { log, last } = capture();
      log.info({ userId: 'u2' }, 'native order');
      expect(last()).toMatchObject({ message: 'native order', userId: 'u2' });
    });

    it('log.error(errorInstance) serializes the stack and takes the message from the error', () => {
      const { log, last } = capture();
      log.error(new Error('kaboom'));
      const line = last();
      expect(line.message).toBe('kaboom');
      expect(line.err).toMatchObject({ type: 'Error', message: 'kaboom' });
      expect(line.err.stack).toContain('Error: kaboom');
    });

    it('log.warn("msg", errorInstance) keeps the message and serializes the error', () => {
      const { log, last } = capture();
      log.warn('comparison failed', new TypeError('bad hash'));
      const line = last();
      expect(line.message).toBe('comparison failed');
      expect(line.err).toMatchObject({ type: 'TypeError', message: 'bad hash' });
    });
  });

  describe('normalizeArgs', () => {
    it.each([
      [['msg'], [undefined, 'msg']],
      [['msg', { a: 1 }], [{ a: 1 }, 'msg']],
      [['msg', 123], [undefined, 'msg']],
      [[{ a: 1 }], [{ a: 1 }, undefined]],
    ])('%j -> %j', (input, expected) => {
      expect(normalizeArgs(input)).toEqual(expected);
    });

    it('maps (Error, "msg") to [{ err }, "msg"]', () => {
      const err = new Error('x');
      expect(normalizeArgs([err, 'ctx'])).toEqual([{ err }, 'ctx']);
    });

    it('coerces a non-string, non-object first arg', () => {
      expect(normalizeArgs([42])).toEqual([undefined, '42']);
      expect(normalizeArgs([null])).toEqual([undefined, undefined]);
    });
  });

  describe('correlation id / user id from context (mixin)', () => {
    it('adds correlationId to every line inside a context', () => {
      const { log, last } = capture();
      runWithContext({ correlationId: 'corr-42' }, () => {
        log.info('inside');
      });
      expect(last()).toMatchObject({ correlationId: 'corr-42' });
    });

    it('adds userId once bound, and omits it before', () => {
      const { log, json } = capture();
      runWithContext({ correlationId: 'c' }, () => {
        log.info('before user');
        setUserId('user-7');
        log.info('after user');
      });
      const [before, after] = json().slice(-2);
      expect(before.userId).toBeUndefined();
      expect(after).toMatchObject({ correlationId: 'c', userId: 'user-7' });
    });

    it('adds nothing when outside a context', () => {
      const { log, last } = capture();
      log.info('no context');
      expect(last().correlationId).toBeUndefined();
    });
  });

  describe('redaction', () => {
    it('censors sensitive keys at the top level, one level deep, and in headers', () => {
      const { log, last } = capture();
      log.info(
        {
          password: 'hunter2',
          token: 'abc.def',
          nested: { creditCard: '4111111111111111', ok: 'keep' },
          headers: { authorization: 'Bearer secret', 'x-ok': 'keep' },
        },
        'payload',
      );
      const line = last();
      expect(line.password).toBe('[REDACTED]');
      expect(line.token).toBe('[REDACTED]');
      expect(line.nested.creditCard).toBe('[REDACTED]');
      expect(line.nested.ok).toBe('keep');
      expect(line.headers.authorization).toBe('[REDACTED]');
      expect(line.headers['x-ok']).toBe('keep');
    });
  });

  describe('pretty mode', () => {
    it('renders human-readable text (not JSON) when pretty is forced', () => {
      const { lines, log } = capture({ pretty: true });
      log.info('pretty line');
      expect(lines.join('')).toMatch(/pretty line/i);
      expect(() => JSON.parse(lines[0])).toThrow();
    });
  });

  describe('pino-pretty unavailable', () => {
    it('falls back to JSON and warns on stderr', () => {
      jest.isolateModules(() => {
        jest.doMock('pino-pretty', () => {
          throw new Error('not installed');
        });
        const stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
        // eslint-disable-next-line global-require
        const { createLogger: create } = require('../src/logging/logger');

        const lines = [];
        const log = create({ level: 'info', pretty: true, destination: { write: (s) => lines.push(s) } });
        log.info('still json');

        expect(() => JSON.parse(lines[0])).not.toThrow();
        expect(stderrSpy).toHaveBeenCalledWith(expect.stringMatching(/pino-pretty unavailable/));
        stderrSpy.mockRestore();
      });
    });
  });

  describe('child loggers and helpers', () => {
    it('child() keeps the friendly signature and adds bindings', () => {
      const { log, last } = capture();
      const child = log.child({ component: 'auth' });
      child.info('child line', { extra: 1 });
      expect(last()).toMatchObject({ component: 'auth', extra: 1, message: 'child line' });
    });

    it('exposes level get/set, isLevelEnabled and flush', () => {
      const { log } = capture({ level: 'info' });
      expect(log.isLevelEnabled('debug')).toBe(false);
      log.level = 'debug';
      expect(log.level).toBe('debug');
      expect(log.isLevelEnabled('debug')).toBe(true);
      expect(() => log.flush()).not.toThrow();
    });
  });
});
