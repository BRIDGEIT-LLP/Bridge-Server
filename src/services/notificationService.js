'use strict';

const notificationRepository = require('../repositories/notificationRepository');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { NOTIFICATION_MESSAGES, NOTIFICATION_CONFIG, SOCKET_EVENTS } = require('../utils/constant');
const { NOTIFICATION_CATEGORY_VALUES, NON_MUTABLE_CATEGORIES, getCategoryForType } = require('../utils/notificationTypes');

const serialize = (n) => ({
    id: n.id,
    type: n.type,
    category: n.category,
    title: n.title,
    message: n.message,
    data: n.data,
    is_read: n.is_read,
    read_at: n.read_at,
    created_at: n.created_at
});

const sumCounts = (byCategory) => Object.values(byCategory).reduce((total, n) => total + n, 0);

/**
 * GET /api/v1/notifications?category=&unread=&page=&limit=
 * One response carries everything the screen needs: the page of rows, pagination,
 * the total unread count (sidebar/bell badge) and unread-per-category (tab badges).
 */
const listNotifications = async ({ userId, companyId, category, unreadOnly = false, page = 1, limit = NOTIFICATION_CONFIG.DEFAULT_PAGE_SIZE }) => {
    try {
        if (category && !NOTIFICATION_CATEGORY_VALUES.includes(category)) {
            return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.INVALID_CATEGORY, statusCode: 400 });
        }

        const safeLimit = Math.min(Math.max(Number(limit) || NOTIFICATION_CONFIG.DEFAULT_PAGE_SIZE, 1), NOTIFICATION_CONFIG.MAX_PAGE_SIZE);
        const safePage = Math.max(Number(page) || 1, 1);

        const [{ rows, count }, unreadByCategory] = await Promise.all([
            notificationRepository.listForUser(userId, companyId, {
                category, unreadOnly, limit: safeLimit, offset: (safePage - 1) * safeLimit
            }),
            notificationRepository.countUnreadByCategory(userId, companyId)
        ]);

        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.FETCH_SUCCESS,
            data: {
                notifications: rows.map(serialize),
                pagination: { page: safePage, limit: safeLimit, total: count, has_more: safePage * safeLimit < count },
                unread_count: sumCounts(unreadByCategory),
                unread_by_category: unreadByCategory
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

/** GET /api/v1/notifications/unread-count — cheap endpoint for badge polling. */
const getUnreadCount = async ({ userId, companyId }) => {
    try {
        const unreadByCategory = await notificationRepository.countUnreadByCategory(userId, companyId);
        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.UNREAD_COUNT_SUCCESS,
            data: { unread_count: sumCounts(unreadByCategory), unread_by_category: unreadByCategory },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.UNREAD_COUNT_FAILED, statusCode: 500 });
    }
};

/**
 * PATCH /api/v1/notifications/:id/read
 */
const markAsRead = async ({ notificationId, userId, companyId }) => {
    try {
        const updatedCount = await notificationRepository.markAsRead(notificationId, userId, companyId);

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
 * PATCH /api/v1/notifications/read-all  (optional ?category= to scope to one tab)
 */
const markAllAsRead = async ({ userId, companyId, category }) => {
    try {
        if (category && !NOTIFICATION_CATEGORY_VALUES.includes(category)) {
            return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.INVALID_CATEGORY, statusCode: 400 });
        }
        await notificationRepository.markAllAsRead(userId, companyId, { category });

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

/* ---- preferences ---- */

/** GET /api/v1/notifications/preferences — every category, defaulting to on. */
const getPreferences = async ({ userId }) => {
    try {
        const rows = await notificationRepository.listPreferences(userId);
        const byCategory = new Map(rows.map((r) => [r.category, r]));

        const data = NOTIFICATION_CATEGORY_VALUES.map((category) => {
            const row = byCategory.get(category);
            return {
                category,
                in_app: NON_MUTABLE_CATEGORIES.includes(category) ? true : (row ? row.in_app : true),
                email: row ? row.email : true,
                in_app_locked: NON_MUTABLE_CATEGORIES.includes(category)
            };
        });

        return ServiceResponse.success({ message: NOTIFICATION_MESSAGES.PREFERENCES_FETCH_SUCCESS, data, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.PREFERENCES_FETCH_FAILED, statusCode: 500 });
    }
};

/** PUT /api/v1/notifications/preferences — body: { preferences: [{ category, in_app?, email? }] } */
const updatePreferences = async ({ userId, preferences }) => {
    try {
        for (const pref of preferences) {
            const values = {};
            // Account (billing) notifications can never be switched off in-app.
            if (typeof pref.in_app === 'boolean' && !NON_MUTABLE_CATEGORIES.includes(pref.category)) values.in_app = pref.in_app;
            if (typeof pref.email === 'boolean') values.email = pref.email;
            if (Object.keys(values).length) {
                await notificationRepository.upsertPreference(userId, pref.category, values);
            }
        }
        const current = await getPreferences({ userId });
        return ServiceResponse.success({
            message: NOTIFICATION_MESSAGES.PREFERENCES_UPDATE_SUCCESS,
            data: current.data,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: NOTIFICATION_MESSAGES.PREFERENCES_UPDATE_FAILED, statusCode: 500 });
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
 * Pushes the new notification to the user's open tabs. Lazy-required because
 * sockets/index pulls in services that themselves call notifyUser (cycle).
 * Best effort — polling /unread-count is the fallback if the socket is down.
 */
const pushToUser = async (userId, notification) => {
    try {
        const { emitToUser } = require('../sockets');
        const unreadByCategory = await notificationRepository.countUnreadByCategory(userId, notification.company_id);
        emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_NEW, {
            notification: serialize(notification),
            unread_count: sumCounts(unreadByCategory),
            unread_by_category: unreadByCategory
        });
    } catch (error) {
        errorLogger.error(error);
    }
};

const isInAppEnabled = async (userId, category) => {
    if (NON_MUTABLE_CATEGORIES.includes(category)) return true;
    const pref = await notificationRepository.findPreference(userId, category);
    return pref ? pref.in_app : true;
};

/**
 * Single entry point the rest of the app calls to notify a user — persists
 * the in-app row (honouring the user's per-category preference), pushes it live
 * over the socket and fans out to the (currently stubbed) email/SMS paths.
 *
 * `once` (with dedupeKey): never send the same keyed notification twice (reminder jobs).
 * `dedupeKey` (optional): collapse repeat events into one unread row — e.g.
 * `message:<dealRoomId>` so a burst of chat messages is a single notification.
 * Never throws: delivery must not roll back the business action that triggered it.
 */
const notifyUser = async ({ userId, companyId, type, title, message, data, dedupeKey, once = false }) => {
    try {
        const category = getCategoryForType(type);

        // `once`: this exact (user, dedupeKey) event is only ever delivered a single time,
        // even if the row has since been read — for scheduled reminders that may re-run.
        if (once && dedupeKey && await notificationRepository.existsByDedupeKey(userId, dedupeKey)) {
            return null;
        }

        if (!(await isInAppEnabled(userId, category))) {
            return null;
        }

        const payload = {
            user_id: userId,
            company_id: companyId,
            type,
            category,
            title,
            message,
            data: data ?? null,
            dedupe_key: dedupeKey || null
        };

        const notification = dedupeKey
            ? await notificationRepository.upsertUnreadByDedupeKey(payload)
            : await notificationRepository.createNotification(payload);

        await Promise.all([
            pushToUser(userId, notification),
            sendEmailNotification({ userId, companyId, type, title, message }),
            sendSmsNotification({ userId, companyId, type, message })
        ]);

        return notification;
    } catch (error) {
        errorLogger.error(error);
        return null;
    }
};

/**
 * Marks the notification(s) for a dedupe key as read when the user has seen the
 * underlying thing (e.g. opened the deal room chat) and syncs the badge counts
 * to the user's other open tabs. Best effort — never throws.
 */
const markReadByDedupeKey = async ({ userId, dedupeKey }) => {
    try {
        const updated = await notificationRepository.markReadByDedupeKey(userId, dedupeKey);
        if (!updated.length) return;

        const { emitToUser } = require('../sockets');
        // Counts are per company; the key belongs to one deal room so this is one company in practice.
        const companyId = updated[0].company_id;
        const unreadByCategory = await notificationRepository.countUnreadByCategory(userId, companyId);
        emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_COUNTS_UPDATED, {
            company_id: companyId,
            unread_count: sumCounts(unreadByCategory),
            unread_by_category: unreadByCategory
        });
    } catch (error) {
        errorLogger.error(error);
    }
};

/** Cron entry point — drops read notifications past the retention window. */
const purgeOldNotifications = async () => {
    const cutoff = new Date(Date.now() - NOTIFICATION_CONFIG.RETENTION_DAYS * 24 * 60 * 60 * 1000);
    return await notificationRepository.purgeReadOlderThan(cutoff);
};

module.exports = {
    listNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    getPreferences,
    updatePreferences,
    notifyUser,
    markReadByDedupeKey,
    purgeOldNotifications
};
