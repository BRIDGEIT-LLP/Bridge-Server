'use strict';

const notificationRepository = require('../repositories/notificationRepository');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { NOTIFICATION_MESSAGES } = require('../utils/constant');

/**
 * GET /api/v1/notifications
 */
const listNotifications = async ({ userId, companyId }) => {
    try {
        const notifications = await notificationRepository.listForUser(userId, companyId);

        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.FETCH_SUCCESS,
            data: notifications.map((n) => ({
                id: n.id,
                type: n.type,
                title: n.title,
                message: n.message,
                data: n.data,
                is_read: n.is_read,
                created_at: n.created_at
            })),
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: NOTIFICATION_MESSAGES.FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * PATCH /api/v1/notifications/:id/read
 */
const markAsRead = async ({ notificationId, userId }) => {
    try {
        const updatedCount = await notificationRepository.markAsRead(notificationId, userId);

        if (!updatedCount) {
            return ServiceResponse.error({
                message: NOTIFICATION_MESSAGES.NOT_FOUND,
                statusCode: 404
            });
        }

        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.MARK_READ_SUCCESS,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: NOTIFICATION_MESSAGES.MARK_READ_FAILED,
            statusCode: 500
        });
    }
};

/**
 * PATCH /api/v1/notifications/read-all
 */
const markAllAsRead = async ({ userId, companyId }) => {
    try {
        await notificationRepository.markAllAsRead(userId, companyId);

        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.MARK_READ_SUCCESS,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: NOTIFICATION_MESSAGES.MARK_READ_FAILED,
            statusCode: 500
        });
    }
};

/* ===========================================================================
 * Dispatch — called internally by other services (subscriptionService's
 * webhook/job handlers, for now) to actually notify a user on an event.
 *
 * In-app is the only real channel today. Email/SMS are stubbed with the exact
 * shape they'll need (see email.service.js's sendEmail({from,to,subject,text,
 * html}) and configs/twilio.js's smsClient.messages.create({body,from,to})) so
 * wiring them up in a later sprint is a drop-in, not a redesign.
 * ======================================================================== */

/* eslint-disable no-unused-vars */
const sendEmailNotification = async ({ userId, companyId, type, title, message }) => {
    // TODO (upcoming sprint): call email.service.js's sendEmail({ from, to, subject, text })
    // once we have the user's email on hand here and a decision on which notification
    // types should actually email. Intentionally a no-op for now.
};

const sendSmsNotification = async ({ userId, companyId, type, message }) => {
    // TODO (upcoming sprint): call configs/twilio.js's smsClient.messages.create({ body, from, to })
    // once we have the user's phone number on hand here and a decision on which notification
    // types should actually SMS. Intentionally a no-op for now.
};
/* eslint-enable no-unused-vars */

/**
 * Single entry point the rest of the app calls to notify a user — persists
 * the real in-app row and fans out to the (currently stubbed) email/SMS paths.
 */
const notifyUser = async ({ userId, companyId, type, title, message, data }) => {
    try {
        const notification = await notificationRepository.createNotification({
            user_id: userId,
            company_id: companyId,
            type,
            title,
            message,
            data: data ?? null
        });

        await Promise.all([
            sendEmailNotification({ userId, companyId, type, title, message }),
            sendSmsNotification({ userId, companyId, type, message })
        ]);

        return notification;
    } catch (error) {
        // Notification delivery failing should never roll back the business
        // transaction that triggered it (e.g. a webhook activating a subscription).
        errorLogger.error(error);
        return null;
    }
};

module.exports = {
    listNotifications,
    markAsRead,
    markAllAsRead,
    notifyUser
};
