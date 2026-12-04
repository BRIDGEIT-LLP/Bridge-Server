'use strict';

const { Notification } = require('../models');

const createNotification = async (notificationData) => {
    return await Notification.create(notificationData);
};

const listForUser = async (userId, companyId) => {
    return await Notification.findAll({
        where: {
            user_id: userId,
            company_id: companyId,
            is_deleted: false
        },
        order: [['created_at', 'DESC']]
    });
};

const markAsRead = async (notificationId, userId) => {
    const [updatedCount] = await Notification.update(
        {
            is_read: true,
            read_at: new Date(),
            updated_by: userId
        },
        {
            where: { id: notificationId, user_id: userId }
        }
    );
    return updatedCount;
};

const markAllAsRead = async (userId, companyId) => {
    const [updatedCount] = await Notification.update(
        {
            is_read: true,
            read_at: new Date(),
            updated_by: userId
        },
        {
            where: { user_id: userId, company_id: companyId, is_read: false }
        }
    );
    return updatedCount;
};

module.exports = { createNotification, listForUser, markAsRead, markAllAsRead };
