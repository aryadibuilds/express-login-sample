const { validationResult } = require('express-validator');

// Runs after a route's validation chain and short-circuits with 422 if any
// rule failed. Keeps controllers free of validation bookkeeping.
module.exports = function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return next();
  }

  return res.status(422).json({
    error: 'Validation failed',
    details: errors.array().map((err) => ({ field: err.path, message: err.msg })),
  });
};
