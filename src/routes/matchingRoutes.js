'use strict';

const express = require('express');
const router = express.Router();
const matchingController = require('../matching/matchingController');
const matchingEventController = require('../controllers/matchingEventController');
const authMiddleware = require('../middleware/authMiddleware');
const authorize = require('../middleware/authorize');
const { validateMatchEvent } = require('../validations/matchingEventValidation');
const { PERMISSIONS } = require('../utils/constant');

// GET /api/v1/matching/profiles — get ranked matches for a profile
router.get('/profiles', authMiddleware, authorize(PERMISSIONS.MATCHING.VIEW_PROFILES), matchingController.getMatches);

// POST /api/v1/matching/events — log a user action on a suggested profile
router.post('/events', authMiddleware, authorize(PERMISSIONS.MATCHING.VIEW_PROFILES), validateMatchEvent, matchingEventController.logMatchEvent);

module.exports = router;
