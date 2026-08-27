const { Router } = require('express');
const { loginValidator } = require('../validators/auth.validator');
const validate = require('../middleware/validate');
const { login } = require('../controllers/auth.controller');

const router = Router();

// POST /api/auth/login
router.post('/login', loginValidator, validate, login);

module.exports = router;
