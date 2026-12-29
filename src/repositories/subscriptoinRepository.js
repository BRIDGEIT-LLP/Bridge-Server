const { Op } = require('sequelize');
const { UserSubscription } = require('../models');

// Only a paid ('active') subscription counts as premium here. The 'trial' row that
// KYC approval creates is not a purchase: a trial user stays on the free tier for
// connection limit (user_limit_config.allowed_connections, seeded from
// free_trial_connection_limit) only while the trial is running, and sees the
// trial countdown on the dashboard.
// Callers: connectionController (send + usage) and matchingService (limit + the
// dashboard's hasActiveSubscription). Other trial access checks live in
// subscriptionRepository and still include 'trial'.
const findActivePrememiumSubscription = async (companyId, userId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: 'active',
            is_deleted: false
        }
    });
};

// The Discovery trial, only while it has not ended. end_date is checked here as
// well as status, because the expiry job that flips the status runs hourly.
const findRunningTrialSubscription = async (companyId, userId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: 'trial',
            end_date: { [Op.gt]: new Date() },
            is_deleted: false
        }
    });
};

module.exports = {
    findActivePrememiumSubscription,
    findRunningTrialSubscription
};