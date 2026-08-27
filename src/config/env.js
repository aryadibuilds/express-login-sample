require('dotenv').config();

const REQUIRED = ['DATABASE_URL', 'JWT_SECRET'];
const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const environment = process.env.NODE_ENV || 'development';
const isProduction = environment === 'production';

module.exports = {
  env: environment,
  isProduction,
  port: parseInt(process.env.PORT, 10) || 3000,
  serviceName: process.env.SERVICE_NAME || 'express-login-sample',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  // Development defaults to `debug`, production to `info`; LOG_LEVEL always wins.
  // `silent` disables logging entirely (used by the test setup).
  logLevel: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
};
