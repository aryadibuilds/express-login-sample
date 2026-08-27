const pino = require('pino');
const config = require('../config/env');
const { getStore } = require('./context');
const { buildRedactPaths, CENSOR } = require('./redact');

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

function baseOptions(level) {
  return {
    level: level || config.logLevel,
    messageKey: 'message',
    // Fields stamped on every line.
    base: { service: config.serviceName, env: config.env },
    // ISO 8601 timestamp under the key `timestamp`.
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    // Emit the level as its name ("info") rather than a number.
    formatters: {
      level: (label) => ({ level: label }),
    },
    redact: { paths: buildRedactPaths(), censor: CENSOR },
    serializers: {
      err: pino.stdSerializers.err,
      req: pino.stdSerializers.req,
      res: pino.stdSerializers.res,
    },
    // Runs on every log call: pull the correlation id (and user id, once known)
    // out of AsyncLocalStorage so callers never pass them explicitly.
    mixin() {
      const store = getStore();
      if (!store) return {};
      const fields = { correlationId: store.correlationId };
      if (store.userId != null) fields.userId = store.userId;
      return fields;
    },
  };
}

/**
 * Normalizes a friendly, message-first call into Pino's object-first signature.
 * Accepts:
 *   log.info('msg')
 *   log.info('msg', { meta })
 *   log.info('msg', errorInstance)
 *   log.info(errorInstance)            // message taken from the error
 *   log.info(errorInstance, 'msg')
 *   log.info({ meta }, 'msg')          // native Pino order, passed through
 */
function normalizeArgs(args) {
  const [a, b] = args;

  if (a instanceof Error) {
    return [{ err: a }, typeof b === 'string' ? b : a.message];
  }

  if (typeof a === 'string') {
    if (b instanceof Error) return [{ err: b }, a];
    if (b !== null && typeof b === 'object') return [b, a];
    return [undefined, a];
  }

  if (a !== null && typeof a === 'object') {
    return [a, typeof b === 'string' ? b : undefined];
  }

  return [undefined, a == null ? undefined : String(a)];
}

function wrap(pinoInstance) {
  const api = {
    raw: pinoInstance,
    child: (bindings, opts) => wrap(pinoInstance.child(bindings, opts)),
    isLevelEnabled: (lvl) => pinoInstance.isLevelEnabled(lvl),
    flush: () => {
      if (typeof pinoInstance.flush === 'function') pinoInstance.flush();
    },
    get level() {
      return pinoInstance.level;
    },
    set level(lvl) {
      pinoInstance.level = lvl;
    },
  };

  for (const lvl of LEVELS) {
    api[lvl] = (...args) => {
      const [mergeObj, message] = normalizeArgs(args);
      if (mergeObj === undefined) return pinoInstance[lvl](message);
      if (message === undefined) return pinoInstance[lvl](mergeObj);
      return pinoInstance[lvl](mergeObj, message);
    };
  }

  return api;
}

/**
 * @param {object} [opts]
 * @param {string} [opts.level]        override the configured level
 * @param {boolean} [opts.pretty]      force pino-pretty on/off (defaults to env === 'development')
 * @param {NodeJS.WritableStream} [opts.destination]  where lines are written (defaults to stdout)
 */
function createLogger(opts = {}) {
  const options = baseOptions(opts.level);
  const wantPretty = opts.pretty ?? config.env === 'development';

  if (wantPretty) {
    try {
      // eslint-disable-next-line global-require
      const build = require('pino-pretty');
      const stream = build({
        colorize: !opts.destination,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
        messageKey: 'message',
        destination: opts.destination || process.stdout,
      });
      return wrap(pino(options, stream));
    } catch {
      process.stderr.write('[logger] pino-pretty unavailable; falling back to JSON output\n');
    }
  }

  return wrap(pino(options, opts.destination || undefined));
}

// The shared instance used everywhere in the app. Synchronous stdout by default
// (no buffered lines lost on a crash); swap in an async destination behind high
// throughput and call logger.flush() on shutdown.
const logger = createLogger();

module.exports = { logger, createLogger, normalizeArgs };
