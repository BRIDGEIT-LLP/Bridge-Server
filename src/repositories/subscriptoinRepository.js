const { UserSubscription } = require('../models');

// Only a paid ('active') subscription counts as premium here. The 'trial' row that
// KYC approval creates is not a purchase: a trial user stays on the free tier for
// connection requests (user_limit_config.allowed_connections, seeded from
// free_trial_connection_limit) and sees the trial countdown on the dashboard.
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


module.exports = {
    findActivePrememiumSubscription
};