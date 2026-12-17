const express = require('express');
const issueController = require('../controllers/issueController');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/', validate({ query: issueController.listQuerySchema }), asyncHandler(issueController.listIssues));
router.get('/meta', asyncHandler(issueController.getIssueMeta));
router.get('/:id', validate({ params: issueController.idParamsSchema }), asyncHandler(issueController.getIssue));

module.exports = router;
