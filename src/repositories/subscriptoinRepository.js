const { Op } = require('sequelize');
const { UserSubscription } = require("../models");

// 'trial' counts as "has premium access" the same as 'active' (FRD §3.5/§5.1 — the
// Discovery trial grants full feature access for its window, not a degraded preview).
// Without this, Phase 9's new trial subscriptions would create a row that silently
// does nothing, since every premium gate checks this function.
const findActivePrememiumSubscription = async (companyId, userId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['active', 'trial'] },
            is_deleted: false
        }
    });
}


module.exports = {
    findActivePrememiumSubscription
}