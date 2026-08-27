describe('config/env', () => {
  const ORIGINAL = { ...process.env };

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL };
    delete process.env.PORT;
    delete process.env.JWT_EXPIRES_IN;
    delete process.env.SERVICE_NAME;
    delete process.env.LOG_LEVEL;
  });

  afterAll(() => {
    process.env = ORIGINAL;
  });

  function load() {
    // eslint-disable-next-line global-require
    return require('../src/config/env');
  }

  it('exposes the parsed config with development defaults applied', () => {
    process.env.DATABASE_URL = 'postgres://u:p@db:5432/app';
    process.env.JWT_SECRET = 'shhh';
    process.env.NODE_ENV = 'development';

    expect(load()).toEqual({
      env: 'development',
      isProduction: false,
      port: 3000,
      serviceName: 'express-login-sample',
      databaseUrl: 'postgres://u:p@db:5432/app',
      jwtSecret: 'shhh',
      jwtExpiresIn: '24h',
      logLevel: 'debug',
    });
  });

  it('applies production defaults (info level, isProduction)', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    process.env.NODE_ENV = 'production';

    const config = load();
    expect(config.env).toBe('production');
    expect(config.isProduction).toBe(true);
    expect(config.logLevel).toBe('info');
  });

  it('honours PORT, JWT_EXPIRES_IN, SERVICE_NAME and LOG_LEVEL overrides', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    process.env.NODE_ENV = 'production';
    process.env.PORT = '8080';
    process.env.JWT_EXPIRES_IN = '1h';
    process.env.SERVICE_NAME = 'auth-svc';
    process.env.LOG_LEVEL = 'trace';

    const config = load();
    expect(config.port).toBe(8080);
    expect(config.jwtExpiresIn).toBe('1h');
    expect(config.serviceName).toBe('auth-svc');
    expect(config.logLevel).toBe('trace');
  });

  it('falls back to 3000 when PORT is not a number', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    process.env.PORT = 'not-a-port';

    expect(load().port).toBe(3000);
  });

  it('defaults env to development when NODE_ENV is unset', () => {
    process.env.DATABASE_URL = 'x';
    process.env.JWT_SECRET = 'y';
    delete process.env.NODE_ENV;

    expect(load().env).toBe('development');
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
