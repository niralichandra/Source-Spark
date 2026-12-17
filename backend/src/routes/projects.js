const express = require('express');
const projectController = require('../controllers/projectController');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/', validate({ query: projectController.listQuerySchema }), asyncHandler(projectController.listProjects));
// Must be registered before '/:id', otherwise "meta" would be treated as an ID.
router.get('/meta', asyncHandler(projectController.getProjectMeta));
router.get('/:id', validate({ params: projectController.idParamsSchema }), asyncHandler(projectController.getProject));

module.exports = router;
