const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db/pool');
const config = require('../config/env');
const { logger, setUserId } = require('../logging');

// Well-formed bcrypt hash that matches nothing. Comparing against it when the
// user is not found keeps the response time similar to the found case, which
// avoids leaking account existence through timing.
const DUMMY_HASH = `$2b$12$${'.'.repeat(53)}`;

async function login(req, res, next) {
  // Values are already validated and normalized by the route's middleware.
  const { email, password } = req.body;

  try {
    const { rows } = await db.query(
      'SELECT id, email, name, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];

    let passwordMatches = false;
    try {
      passwordMatches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    } catch (compareErr) {
      // A malformed stored hash should read as "no match", not a 500.
      logger.warn('bcrypt comparison failed', compareErr);
      passwordMatches = false;
    }

    if (!user || !passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign(
      { sub: user.id, email: user.email },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn },
    );

    // Bind the user to the request context; it now appears on every subsequent
    // log line for this request, including the request-completed log.
    setUserId(user.id);
    logger.info('user authenticated', { userId: user.id });

    return res.status(200).json({
      token,
      user: { id: user.id, email: user.email, name: user.name },
    });
  } catch (err) {
    // Database failures (connection refused, query errors, ...) land here and
    // are translated to a client-safe response by the central error handler.
    return next(err);
  }
}

module.exports = { login };
