const express = require('express');
const { getPublicProfile, paramsSchema } = require('../controllers/publicProfileController');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// Public: no sign-in required. Only opted-in profiles are returned.
router.get('/:login', validate({ params: paramsSchema }), asyncHandler(getPublicProfile));

module.exports = router;
