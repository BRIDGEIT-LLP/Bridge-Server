'use strict';

const { errorLogger } = require('../configs/logger');
const adminSubscriptionService = require('../services/adminSubscriptionService');
const HttpResponse = require('../utils/HttpResponse');
const { ADMIN_SUBSCRIPTION_MESSAGES } = require('../utils/constant');

const getPlans = async (req, res) => {
    try {
        const result = await adminSubscriptionService.listPlansForAdmin();
        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_FAILED, statusCode: 500 });
    }
};

const getSubscriptions = async (req, res) => {
    try {
        const result = await adminSubscriptionService.listSubscriptions();
        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_FAILED, statusCode: 500 });
    }
};

const getRevenueSummary = async (req, res) => {
    try {
        const result = await adminSubscriptionService.getRevenueSummary();
        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REVENUE_FAILED, statusCode: 500 });
    }
};

const activateSubscription = async (req, res) => {
    try {
        const adminId = req.adminId;
        const { userId, planId, reason } = req.body;

        if (!userId) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.USER_ID_REQUIRED, statusCode: 400 });
        if (!planId) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.PLAN_ID_REQUIRED, statusCode: 400 });
        if (!reason || !reason.trim()) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });

        const result = await adminSubscriptionService.activateSubscription({
            userId,
            planId: parseInt(planId, 10),
            adminId,
            reason: reason.trim()
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.ACTIVATE_FAILED, statusCode: 500 });
    }
};

const extendTrial = async (req, res) => {
    try {
        const adminId = req.adminId;
        const { userId, planId, days, reason } = req.body;

        if (!userId) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.USER_ID_REQUIRED, statusCode: 400 });
        if (!planId) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.PLAN_ID_REQUIRED, statusCode: 400 });
        if (!days || Number(days) <= 0) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.DAYS_REQUIRED, statusCode: 400 });
        if (!reason || !reason.trim()) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });

        const result = await adminSubscriptionService.extendTrial({
            userId,
            planId: parseInt(planId, 10),
            days: parseInt(days, 10),
            adminId,
            reason: reason.trim()
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.EXTEND_TRIAL_FAILED, statusCode: 500 });
    }
};

const getReferralCredits = async (req, res) => {
    try {
        const result = await adminSubscriptionService.listReferralCredits();
        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_LIST_FAILED, statusCode: 500 });
    }
};

const forceApplyReferralCredit = async (req, res) => {
    try {
        const adminId = req.adminId;
        const { creditId } = req.params;
        const { reason } = req.body;

        if (!reason || !reason.trim()) return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });

        const result = await adminSubscriptionService.forceApplyReferralCredit({
            creditId: parseInt(creditId, 10),
            adminId,
            reason: reason.trim()
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }
        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_FORCE_APPLY_FAILED, statusCode: 500 });
    }
};

module.exports = {
    getPlans,
    getSubscriptions,
    getRevenueSummary,
    activateSubscription,
    extendTrial,
    getReferralCredits,
    forceApplyReferralCredit
};
