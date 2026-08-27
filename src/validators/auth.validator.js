const { body } = require('express-validator');

const loginValidator = [
  body('email')
    .exists({ checkFalsy: true }).withMessage('Email is required')
    .bail()
    .isEmail().withMessage('A valid email address is required')
    .normalizeEmail(),

  body('password')
    .exists({ checkFalsy: true }).withMessage('Password is required')
    .bail()
    .isString().withMessage('Password must be a string')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'),
];

module.exports = { loginValidator };
