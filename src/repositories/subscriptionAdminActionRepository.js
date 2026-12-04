'use strict';

const { SubscriptionAdminAction } = require('../models');

/**
 * Appends one mandatory-reason admin action entry — append-only audit log,
 * mirroring the userSuspensionHistoryRepository.create pattern.
 */
const create = async (data, { transaction } = {}) => {
    return await SubscriptionAdminAction.create(data, { transaction });
};

module.exports = { create };
