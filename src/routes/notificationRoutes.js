'use strict';

const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const authorize = require('../middleware/authorize');
const { PERMISSIONS } = require('../utils/constant');
const notificationController = require('../controllers/notificationController');

// GET /api/v1/notifications — list the authenticated user's in-app notifications.
router.get('/', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.VIEW), notificationController.getNotifications);

// PATCH /api/v1/notifications/read-all — mark every unread notification as read.
router.patch('/read-all', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.MARK_READ), notificationController.markAllNotificationsRead);

// PATCH /api/v1/notifications/:id/read — mark one notification as read.
router.patch('/:id/read', authMiddleware, authorize(PERMISSIONS.NOTIFICATION.MARK_READ), notificationController.markNotificationRead);

module.exports = router;
