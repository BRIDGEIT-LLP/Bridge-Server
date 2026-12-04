'use strict';

const { Op } = require('sequelize');
const { PaywallPromptLog } = require('../models');

const create = async (data) => {
    return await PaywallPromptLog.create(data);
};

/**
 * Count of prompts shown since the given date — backs the admin revenue
 * tile row's "paywall prompts this month" number (FRD §3.5.2's "logged for
 * admin reporting").
 */
const countSince = async (sinceDate) => {
    return await PaywallPromptLog.count({ where: { created_at: { [Op.gte]: sinceDate } } });
};

module.exports = { create, countSince };
