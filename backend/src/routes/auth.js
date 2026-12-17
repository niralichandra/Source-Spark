const express = require('express');
const authController = require('../controllers/authController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimits');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  validate({ body: authController.registerSchema }),
  asyncHandler(authController.register)
);

router.post(
  '/login',
  authLimiter,
  validate({ body: authController.loginSchema }),
  asyncHandler(authController.login)
);

router.post('/logout', asyncHandler(authController.logout));
router.get('/me', requireAuth, asyncHandler(authController.me));
router.get('/providers', asyncHandler(authController.providers));

router.get(
  '/github',
  authLimiter,
  validate({ query: authController.githubStartSchema }),
  asyncHandler(authController.githubStart)
);
router.get('/github/callback', authLimiter, asyncHandler(authController.githubCallback));

module.exports = router;
