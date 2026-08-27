describe('config/env', () => {
  const ORIGINAL = { ...process.env };

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL };
  });

  afterAll(() => {
    process.env = ORIGINAL;
  });

  function load() {
    // eslint-disable-next-line global-require
    return require('../src/config/env');
  }

  it('exposes the parsed config with defaults applied', () => {
    process.env.DATABASE_URL = 'postgres://u:p@db:5432/app';
    process.env.JWT_SECRET = 'shhh';
    delete process.env.PORT;
    delete process.env.JWT_EXPIRES_IN;

    expect(load()).toEqual({
      port: 3000,
      databaseUrl: 'postgres://u:p@db:5432/app',
      jwtSecret: 'shhh',
      jwtExpiresIn: '24h',
    });
  });

  it('honours PORT and JWT_EXPIRES_IN overrides', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    process.env.PORT = '8080';
    process.env.JWT_EXPIRES_IN = '1h';

    const config = load();
    expect(config.port).toBe(8080);
    expect(config.jwtExpiresIn).toBe('1h');
  });

  it('falls back to 3000 when PORT is not a number', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    process.env.PORT = 'not-a-port';

    expect(load().port).toBe(3000);
  });

  it('throws when DATABASE_URL is missing', () => {
    delete process.env.DATABASE_URL;
    process.env.JWT_SECRET = 'y';

    expect(load).toThrow(/DATABASE_URL/);
  });

  it('throws when JWT_SECRET is missing', () => {
    process.env.DATABASE_URL = 'x';
    delete process.env.JWT_SECRET;

    expect(load).toThrow(/JWT_SECRET/);
  });

  it('lists every missing variable in the error', () => {
    delete process.env.DATABASE_URL;
    delete process.env.JWT_SECRET;

    expect(load).toThrow(/DATABASE_URL, JWT_SECRET/);
  });
});
