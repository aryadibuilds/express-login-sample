// Real-database integration tests. Run with: npm run test:integration
// These spin up a throwaway PostgreSQL via Testcontainers, so Docker must be
// running. Kept out of the default `npm test` (see testPathIgnorePatterns in
// jest.config.js) because they are slower and need a container runtime.
module.exports = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/tests/setup.js'],
  clearMocks: true,
  testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
  // First run may pull the postgres image.
  testTimeout: 120000,
};
