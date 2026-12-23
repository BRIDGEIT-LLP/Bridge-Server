'use strict';

const { Op, UniqueConstraintError, fn, col } = require('sequelize');
const { Notification, NotificationPreference } = require('../models');

const createNotification = async (notificationData) => {
    return await Notification.create(notificationData);
};

/**
 * Collapses repeat events onto one unread row: if an unread notification with
 * this dedupe_key already exists it is refreshed (new text, bumped to the top),
 * otherwise a new row is created. The partial unique index makes this race-safe —
 * a concurrent insert loses with UniqueConstraintError and falls back to the update.
 */
const upsertUnreadByDedupeKey = async (notificationData) => {
    const { user_id, dedupe_key } = notificationData;
    const refresh = async () => {
        const existing = await Notification.findOne({
            where: { user_id, dedupe_key, is_read: false, is_deleted: false }
        });
        if (!existing) return null;
        return await existing.update({
            title: notificationData.title,
            message: notificationData.message,
            data: notificationData.data,
            created_at: new Date()
        });
    };

    const refreshed = await refresh();
    if (refreshed) return refreshed;

    try {
        return await Notification.create(notificationData);
    } catch (error) {
        if (error instanceof UniqueConstraintError) {
            const retried = await refresh();
            if (retried) return retried;
        }
        throw error;
    }
};

/** True if the user already has (read or unread) a notification with this dedupe_key — backs `once` sends. */
const existsByDedupeKey = async (userId, dedupeKey) => {
    const count = await Notification.count({ where: { user_id: userId, dedupe_key: dedupeKey, is_deleted: false } });
    return count > 0;
};

const buildWhere = (userId, companyId, { category, unreadOnly } = {}) => {
    const where = { user_id: userId, company_id: companyId, is_deleted: false };
    if (category) where.category = category;
    if (unreadOnly) where.is_read = false;
    return where;
};

const listForUser = async (userId, companyId, { category, unreadOnly, limit, offset } = {}) => {
    return await Notification.findAndCountAll({
        where: buildWhere(userId, companyId, { category, unreadOnly }),
        order: [['created_at', 'DESC'], ['id', 'DESC']],
        limit,
        offset
    });
};

/** Unread totals per category — drives the sidebar badge and the tab counts in one query. */
const countUnreadByCategory = async (userId, companyId) => {
    const rows = await Notification.findAll({
        attributes: ['category', [fn('COUNT', col('id')), 'count']],
        where: buildWhere(userId, companyId, { unreadOnly: true }),
        group: ['category'],
        raw: true
    });
    return rows.reduce((acc, row) => {
        acc[row.category] = Number(row.count);
        return acc;
    }, {});
};

const markAsRead = async (notificationId, userId, companyId) => {
    const [updatedCount] = await Notification.update(
        { is_read: true, read_at: new Date(), updated_by: userId },
        { where: { id: notificationId, user_id: userId, company_id: companyId, is_deleted: false } }
    );
    return updatedCount;
};

const markAllAsRead = async (userId, companyId, { category } = {}) => {
    const [updatedCount] = await Notification.update(
        { is_read: true, read_at: new Date(), updated_by: userId },
        { where: buildWhere(userId, companyId, { category, unreadOnly: true }) }
    );
    return updatedCount;
};

/** Marks the user's unread notification(s) carrying this dedupe_key as read (e.g. `message:<dealRoomId>`); returns the updated rows. */
const markReadByDedupeKey = async (userId, dedupeKey) => {
    const [, rows] = await Notification.update(
        { is_read: true, read_at: new Date(), updated_by: userId },
        { where: { user_id: userId, dedupe_key: dedupeKey, is_read: false, is_deleted: false }, returning: true }
    );
    return rows;
};

/** Housekeeping — soft-deletes read notifications older than the cutoff. */
const purgeReadOlderThan = async (cutoff) => {
    const [count] = await Notification.update(
        { is_deleted: true, deleted_at: new Date() },
        { where: { is_read: true, is_deleted: false, created_at: { [Op.lt]: cutoff } } }
    );
    return count;
};

/* ---- preferences ---- */

const listPreferences = async (userId) => {
    return await NotificationPreference.findAll({ where: { user_id: userId, is_deleted: false } });
};

const findPreference = async (userId, category) => {
    return await NotificationPreference.findOne({ where: { user_id: userId, category, is_deleted: false } });
};

const upsertPreference = async (userId, category, values) => {
    const existing = await NotificationPreference.findOne({ where: { user_id: userId, category } });
    if (existing) {
        return await existing.update({ ...values, is_deleted: false, deleted_at: null, updated_by: userId });
    }
    return await NotificationPreference.create({ user_id: userId, category, ...values, created_by: userId });
};

module.exports = {
    createNotification,
    upsertUnreadByDedupeKey,
    existsByDedupeKey,
    listForUser,
    countUnreadByCategory,
    markAsRead,
    markAllAsRead,
    markReadByDedupeKey,
    purgeReadOlderThan,
    listPreferences,
    findPreference,
    upsertPreference
};
