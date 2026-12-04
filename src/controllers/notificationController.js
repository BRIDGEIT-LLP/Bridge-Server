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
        const result = await notificationService.listNotifications({
            userId: req.userId,
            companyId: req.companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        console.error(error);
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
            userId: req.userId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        console.error(error);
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
            companyId: req.companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, { message: NOTIFICATION_MESSAGES.MARK_READ_FAILED, statusCode: 500 });
    }
};

module.exports = { getNotifications, markNotificationRead, markAllNotificationsRead };
