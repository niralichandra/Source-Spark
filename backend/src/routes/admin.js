const express = require('express');
const { getStatus } = require('../controllers/adminController');
const requireAuth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(requireAuth, requireAdmin);
router.get('/status', asyncHandler(getStatus));

module.exports = router;
