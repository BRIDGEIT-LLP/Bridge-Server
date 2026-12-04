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
        // typeof check first — a non-string reason (number, object, array) has
        // no .trim() and would otherwise throw a TypeError here, surfacing as
        // a 500 instead of the intended 400. Length capped at 255 to match the
        // reason column (STRING(255)) — rejecting here is clearer than a DB
        // truncation or constraint error.
        if (typeof reason !== 'string' || !reason.trim() || reason.length > 255) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });
        }

        const parsedPlanId = parseInt(planId, 10);
        if (!Number.isInteger(parsedPlanId) || parsedPlanId <= 0) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.PLAN_ID_REQUIRED, statusCode: 400 });
        }

        const result = await adminSubscriptionService.activateSubscription({
            userId,
            planId: parsedPlanId,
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
        if (typeof reason !== 'string' || !reason.trim() || reason.length > 255) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });
        }

        const parsedPlanId = parseInt(planId, 10);
        if (!Number.isInteger(parsedPlanId) || parsedPlanId <= 0) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.PLAN_ID_REQUIRED, statusCode: 400 });
        }

        // Integer-only and capped at a year. `Number(...)` (not parseInt, which
        // silently truncates "1.5" to 1) catches fractional/non-numeric input,
        // and the upper bound stops a typo from granting a decades-long trial.
        const parsedDays = Number(days);
        if (!Number.isInteger(parsedDays) || parsedDays <= 0 || parsedDays > 365) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.DAYS_REQUIRED, statusCode: 400 });
        }

        const result = await adminSubscriptionService.extendTrial({
            userId,
            planId: parsedPlanId,
            days: parsedDays,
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

        if (typeof reason !== 'string' || !reason.trim() || reason.length > 255) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REASON_REQUIRED, statusCode: 400 });
        }

        const parsedCreditId = parseInt(creditId, 10);
        if (!Number.isInteger(parsedCreditId) || parsedCreditId <= 0) {
            return HttpResponse.error(res, { message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_NOT_FOUND, statusCode: 404 });
        }

        const result = await adminSubscriptionService.forceApplyReferralCredit({
            creditId: parsedCreditId,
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
