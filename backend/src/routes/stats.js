const express = require('express');
const { getStats } = require('../controllers/statsController');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/', asyncHandler(getStats));

module.exports = router;
