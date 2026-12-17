const express = require('express');
const recommendationController = require('../controllers/recommendationController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get(
  '/issues',
  requireAuth,
  validate({ query: recommendationController.querySchema }),
  asyncHandler(recommendationController.recommendIssues)
);

module.exports = router;
