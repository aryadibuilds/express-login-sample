// server.js is the process bootstrap. We mock the app, the pool and the logger
// so nothing binds a real socket, then drive the listen callback and a signal
// handler. (Vars referenced inside jest.mock factories must be prefixed `mock`.)
const mockListen = jest.fn();
const mockClose = jest.fn();
const mockEnd = jest.fn();
const mockLogger = { info: jest.fn(), error: jest.fn(), flush: jest.fn() };

jest.mock('../src/app', () => ({ listen: mockListen }));
jest.mock('../src/db/pool', () => ({ pool: { end: mockEnd } }));
jest.mock('../src/logging', () => ({ logger: mockLogger }));

describe('server bootstrap', () => {
  let exitSpy;
  let onSpy;
  let signalHandlers;

  beforeEach(() => {
    // Loaded here (not in beforeAll) so it runs after Jest's clearMocks reset.
    process.env.PORT = '4567';
    signalHandlers = {};
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
    onSpy = jest.spyOn(process, 'on').mockImplementation((event, handler) => {
      signalHandlers[event] = handler;
      return process;
    });

    mockListen.mockImplementation((port, cb) => {
      cb();
      return { close: mockClose };
    });
    mockClose.mockImplementation((cb) => cb());
    mockEnd.mockResolvedValue();

    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      require('../src/server');
    });
  });

  afterEach(() => {
    exitSpy.mockRestore();
    onSpy.mockRestore();
    delete process.env.PORT;
  });

  it('listens on the configured port and logs readiness', () => {
    expect(mockListen).toHaveBeenCalledWith(4567, expect.any(Function));
    expect(mockLogger.info).toHaveBeenCalledWith('server listening', { port: 4567 });
  });

  it('registers SIGINT and SIGTERM handlers', () => {
    expect(Object.keys(signalHandlers).sort()).toEqual(['SIGINT', 'SIGTERM']);
  });

  it('closes the server, ends the pool, flushes logs, and exits on a signal', async () => {
    signalHandlers.SIGTERM();

    expect(mockLogger.info).toHaveBeenCalledWith('shutdown signal received', { signal: 'SIGTERM' });
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockEnd).toHaveBeenCalledTimes(1);
    await new Promise(setImmediate); // let the pool.end().finally() microtask run
    expect(mockLogger.flush).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });
});
