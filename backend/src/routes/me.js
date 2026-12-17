const express = require('express');
const meController = require('../controllers/meController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(requireAuth);

router.patch('/profile', validate({ body: meController.profileUpdateSchema }), asyncHandler(meController.updateProfile));
router.post('/profile/refresh', asyncHandler(meController.refreshProfile));
router.patch('/settings', validate({ body: meController.settingsSchema }), asyncHandler(meController.updateSettings));
router.put('/roadmap', validate({ body: meController.roadmapSchema }), asyncHandler(meController.updateRoadmapProgress));

router.get('/saved', asyncHandler(meController.listSaved));
router.get('/saved/ids', asyncHandler(meController.savedIds));
router.post('/saved', validate({ body: meController.savedBodySchema }), asyncHandler(meController.saveItem));
router.delete(
  '/saved/:itemType/:itemId',
  validate({ params: meController.savedParamsSchema }),
  asyncHandler(meController.unsaveItem)
);

router.post('/interactions', validate({ body: meController.interactionSchema }), asyncHandler(meController.recordInteraction));

module.exports = router;
