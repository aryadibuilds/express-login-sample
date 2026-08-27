const mockQuery = jest.fn();
const mockOn = jest.fn();
const MockPool = jest.fn(() => ({ query: mockQuery, on: mockOn }));

jest.mock('pg', () => ({ Pool: MockPool }));

describe('db/pool', () => {
  let db;

  beforeEach(() => {
    jest.resetModules();
    MockPool.mockClear();
    mockQuery.mockReset();
    mockOn.mockReset();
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
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(mockOn).toHaveBeenCalledWith('error', expect.any(Function));

    const [, handler] = mockOn.mock.calls.find(([event]) => event === 'error');
    expect(() => handler(new Error('connection lost'))).not.toThrow();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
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
