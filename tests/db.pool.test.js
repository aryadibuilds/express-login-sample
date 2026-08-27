const mockQuery = jest.fn();
const mockOn = jest.fn();
const MockPool = jest.fn(() => ({ query: mockQuery, on: mockOn }));
const mockLogger = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };

jest.mock('pg', () => ({ Pool: MockPool }));
jest.mock('../src/logging', () => ({
  ...jest.requireActual('../src/logging'),
  logger: mockLogger,
}));

describe('db/pool', () => {
  let db;

  beforeEach(() => {
    jest.resetModules();
    MockPool.mockClear();
    mockQuery.mockReset();
    mockOn.mockReset();
    mockLogger.error.mockReset();
    // eslint-disable-next-line global-require
    db = require('../src/db/pool');
  });

  it('builds a single Pool from the configured connection string', () => {
    expect(MockPool).toHaveBeenCalledTimes(1);
    expect(MockPool).toHaveBeenCalledWith({
      connectionString: process.env.DATABASE_URL,
    });
  });

  it('registers an idle-client error listener that only logs', () => {
    expect(mockOn).toHaveBeenCalledWith('error', expect.any(Function));

    const [, handler] = mockOn.mock.calls.find(([event]) => event === 'error');
    const err = new Error('connection lost');
    expect(() => handler(err)).not.toThrow();
    expect(mockLogger.error).toHaveBeenCalledWith(
      'unexpected error on idle PostgreSQL client',
      err,
    );
  });

  it('delegates query() to the underlying pool with text and params', async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: 1 }] });

    const result = await db.query('SELECT $1', ['a']);

    expect(mockQuery).toHaveBeenCalledWith('SELECT $1', ['a']);
    expect(result).toEqual({ rows: [{ id: 1 }] });
  });

  it('re-exports the pool instance', () => {
    expect(db.pool).toBeDefined();
    expect(typeof db.pool.query).toBe('function');
  });
});
