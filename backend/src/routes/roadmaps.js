const express = require('express');
const roadmapController = require('../controllers/roadmapController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(requireAuth);

router.get('/goals', asyncHandler(roadmapController.listGoals));
router.get('/current', asyncHandler(roadmapController.getCurrent));
router.post('/', validate({ body: roadmapController.createSchema }), asyncHandler(roadmapController.createRoadmap));
router.patch(
  '/current/steps/:key',
  validate({ params: roadmapController.stepParamsSchema, body: roadmapController.stepUpdateSchema }),
  asyncHandler(roadmapController.updateStep)
);
router.post(
  '/current/steps/:key/replace',
  validate({ params: roadmapController.stepParamsSchema }),
  asyncHandler(roadmapController.replaceStep)
);

module.exports = router;
