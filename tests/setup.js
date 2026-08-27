// Runs before every test file, before any module (including src/config/env.js)
// is required. Provides the two variables env.js insists on so importing the
// app never throws. Individual tests that need to probe missing-var behaviour
// mutate process.env themselves with jest.resetModules().
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
delete process.env.JWT_EXPIRES_IN;
delete process.env.PORT;
delete process.env.SERVICE_NAME;
delete process.env.LOG_REDACT_PATHS;
delete process.env.LOG_IGNORE_PATHS;

// Keep the shared logger quiet by default; tests that assert on log output
// create their own instance via createLogger({ destination }) or mock it.
process.env.LOG_LEVEL = 'silent';
