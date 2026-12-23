'use strict';

const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const authorize = require('../middleware/authorize');
const { PERMISSIONS } = require('../utils/constant');
const notificationController = require('../controllers/notificationController');
const {
    listQuerySchema, readAllQuerySchema, updatePreferencesSchema, validateQuery, validateBody
} = require('../validations/notificationValidation');

// GET /api/v1/notifications?category=&unread=&page=&limit= — paginated list + unread counts.
router.get('/', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.VIEW), validateQuery(listQuerySchema), notificationController.getNotifications);

// GET /api/v1/notifications/unread-count — lightweight badge poll.
router.get('/unread-count', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.VIEW), notificationController.getUnreadCount);

// GET/PUT /api/v1/notifications/preferences — per-category channel toggles.
router.get('/preferences', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.VIEW_PREFERENCES), notificationController.getPreferences);
router.put('/preferences', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.UPDATE_PREFERENCES), validateBody(updatePreferencesSchema), notificationController.updatePreferences);

// PATCH /api/v1/notifications/read-all[?category=] — mark unread notifications (optionally one tab) as read.
router.patch('/read-all', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.MARK_READ), validateQuery(readAllQuerySchema), notificationController.markAllNotificationsRead);

// PATCH /api/v1/notifications/:id/read — mark one notification as read.
router.patch('/:id/read', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.MARK_READ), notificationController.markNotificationRead);

module.exports = router;
