'use strict';

const { errorLogger } = require('../configs/logger');
const notificationService = require('../services/notificationService');
const { NOTIFICATION_MESSAGES } = require('../utils/constant');
const HttpResponse = require('../utils/HttpResponse');

/**
 * GET /api/v1/notifications
 */
const getNotifications = async (req, res) => {
    try {
        const { category, unread, page, limit } = req.validatedQuery || {};
        const result = await notificationService.listNotifications({
            userId: req.userId,
            companyId: req.companyId,
            category,
            unreadOnly: unread === true,
            page,
            limit
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

/**
 * PATCH /api/v1/notifications/:id/read
 */
const markNotificationRead = async (req, res) => {
    try {
        const notificationId = Number(req.params.id);
        if (!Number.isInteger(notificationId) || notificationId <= 0) {
            return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.NOT_FOUND, statusCode: 400 });
        }

        const result = await notificationService.markAsRead({
            notificationId,
            userId: req.userId,
            companyId: req.companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.MARK_READ_FAILED, statusCode: 500 });
    }
};

/**
 * PATCH /api/v1/notifications/read-all
 */
const markAllNotificationsRead = async (req, res) => {
    try {
        const result = await notificationService.markAllAsRead({
            userId: req.userId,
            companyId: req.companyId,
            category: req.validatedQuery?.category
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.MARK_READ_FAILED, statusCode: 500 });
    }
};

const respond = (res, result) => (result.success
    ? HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode })
    : HttpResponse.error(res, { message: result.message, statusCode: result.statusCode }));

/**
 * GET /api/v1/notifications/unread-count
 */
const getUnreadCount = async (req, res) => {
    try {
        return respond(res, await notificationService.getUnreadCount({ userId: req.userId, companyId: req.companyId }));
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.UNREAD_COUNT_FAILED, statusCode: 500 });
    }
};

/**
 * GET /api/v1/notifications/preferences
 */
const getPreferences = async (req, res) => {
    try {
        return respond(res, await notificationService.getPreferences({ userId: req.userId }));
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.PREFERENCES_FETCH_FAILED, statusCode: 500 });
    }
};

/**
 * PUT /api/v1/notifications/preferences
 */
const updatePreferences = async (req, res) => {
    try {
        return respond(res, await notificationService.updatePreferences({ userId: req.userId, preferences: req.body.preferences }));
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.PREFERENCES_UPDATE_FAILED, statusCode: 500 });
    }
};

module.exports = { getNotifications, getUnreadCount, markNotificationRead, markAllNotificationsRead, getPreferences, updatePreferences };
