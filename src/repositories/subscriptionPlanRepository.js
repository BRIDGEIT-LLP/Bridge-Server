'use strict';

const { SubscriptionPlan } = require('../models');

/**
 * Returns all active, non-deleted plans ordered by validity_days ascending
 * (Monthly first, Yearly second).
 */
const getActivePlans = async () => {
    return await SubscriptionPlan.findAll({
        where: {
            is_active: true,
            is_deleted: false
        },
        attributes: ['id', 'plan_name', 'plan_code', 'plan_benefits', 'validity_days', 'price_monthly', 'price_yearly', 'gst_percent'],
        order: [['validity_days', 'ASC']]
    });
};

/**
 * Find a single plan by primary key, used before creating a subscription
 * to validate the requested plan_id.
 */
const getPlanById = async (planId) => {
    return await SubscriptionPlan.findOne({
        where: {
            id: planId,
            is_active: true,
            is_deleted: false
        },
        attributes: ['id', 'plan_name', 'plan_code', 'plan_benefits', 'validity_days', 'price_monthly', 'price_yearly', 'gst_percent']
    });
};

/**
 * Find a single plan by its plan_code (e.g. 'MONTHLY') — used to attach a
 * nominal plan to a free trial subscription, which isn't itself a paid
 * cycle but still needs a plan_id (NOT NULL on user_subscription) to drive
 * the benefits list shown on the trial banner/screens.
 */
const getPlanByCode = async (planCode) => {
    return await SubscriptionPlan.findOne({
        where: {
            plan_code: planCode,
            is_active: true,
            is_deleted: false
        },
        attributes: ['id', 'plan_name', 'plan_code', 'plan_benefits', 'validity_days', 'price_monthly', 'price_yearly', 'gst_percent']
    });
};

module.exports = { getActivePlans, getPlanById, getPlanByCode };