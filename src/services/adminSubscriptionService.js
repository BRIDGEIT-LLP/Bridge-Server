'use strict';

const { addDays, format } = require('date-fns');
const { sequelize } = require('../models');
const subscriptionRepository = require('../repositories/subscriptionRepository');
const subscriptionPlanRepository = require('../repositories/subscriptionPlanRepository');
const subscriptionPaymentTransactionRepository = require('../repositories/subscriptionPaymentTransactionRepository');
const subscriptionReferralCreditRepository = require('../repositories/subscriptionReferralCreditRepository');
const subscriptionAdminActionRepository = require('../repositories/subscriptionAdminActionRepository');
const paywallPromptLogRepository = require('../repositories/paywallPromptLogRepository');
const subscriptionService = require('./subscriptionService');
const notificationService = require('./notificationService');
const userRepository = require('../repositories/userRepository');
const companyRepository = require('../repositories/companyRepository');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { ADMIN_SUBSCRIPTION_MESSAGES, SUBSCRIPTION_CONFIG } = require('../utils/constant');

/**
 * The bare plan list (id/name/code) for the Activate/Extend-trial modals'
 * plan dropdown — admin sessions use a different token type than
 * `GET /subscriptions/plans` (authMiddleware, USER-only), so this is a
 * small admin-side equivalent rather than reusing that endpoint.
 */
const listPlansForAdmin = async () => {
    try {
        const plans = await subscriptionPlanRepository.getActivePlans();
        return ServiceResponse.success({
            message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_SUCCESS,
            data: plans.map((plan) => ({ id: plan.id, plan_name: plan.plan_name, plan_code: plan.plan_code })),
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_FAILED, statusCode: 500 });
    }
};

/**
 * Every subscription in the system, for the admin "Subscriptions" tab —
 * filtering/sorting/pagination all happen client-side (this codebase's
 * existing admin-list convention, mirroring adminController.getUserList).
 */
const listSubscriptions = async () => {
    try {
        const subscriptions = await subscriptionRepository.listAllSubscriptions();

        const data = subscriptions.map((subscription) => ({
            id: subscription.id,
            user_id: subscription.user_id,
            user_name: [subscription.user?.first_name, subscription.user?.last_name].filter(Boolean).join(' ') || null,
            organization_name: subscription.user?.organization_name ?? null,
            email: subscription.user?.company_email ?? null,
            plan_name: subscription.plan?.plan_name ?? null,
            plan_code: subscription.plan?.plan_code ?? null,
            status: subscription.status,
            billing_cycle: subscription.billing_cycle,
            start_date: format(subscription.start_date, 'dd MMM yyyy'),
            end_date: format(subscription.end_date, 'dd MMM yyyy'),
            auto_renew: subscription.auto_renew,
            failed_attempt_count: subscription.failed_attempt_count,
            created_at: format(subscription.created_at, 'dd MMM yyyy')
        }));

        return ServiceResponse.success({ message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_SUCCESS, data, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.LIST_FAILED, statusCode: 500 });
    }
};

/**
 * Revenue + membership-mix KPIs for the admin dashboard tile row.
 */
const getRevenueSummary = async () => {
    try {
        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);

        const [{ totalRevenue, monthRevenue }, subscriptions, referralCredits, paywallPromptsThisMonth] = await Promise.all([
            subscriptionPaymentTransactionRepository.getRevenueSummary(monthStart),
            subscriptionRepository.listAllSubscriptions(),
            subscriptionReferralCreditRepository.listAll(),
            paywallPromptLogRepository.countSince(monthStart)
        ]);

        const statusCounts = subscriptions.reduce((acc, s) => {
            acc[s.status] = (acc[s.status] ?? 0) + 1;
            return acc;
        }, {});

        return ServiceResponse.success({
            message: ADMIN_SUBSCRIPTION_MESSAGES.REVENUE_SUCCESS,
            data: {
                total_revenue: totalRevenue,
                month_revenue: monthRevenue,
                active_count: statusCounts.active ?? 0,
                trial_count: statusCounts.trial ?? 0,
                grace_count: statusCounts.grace ?? 0,
                suspended_count: statusCounts.suspended ?? 0,
                cancelled_count: statusCounts.cancelled ?? 0,
                referral_credits_applied: referralCredits.filter((c) => c.status === 'applied').length,
                referral_credits_pending: referralCredits.filter((c) => c.status === 'pending').length,
                paywall_prompts_this_month: paywallPromptsThisMonth
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REVENUE_FAILED, statusCode: 500 });
    }
};

/**
 * Manually activates a subscription for a user with no payment (promo/pilot
 * accounts, FRD §12.6) — reuses subscriptionService.selectPlan, which was
 * kept unrouted from Phase 1 specifically for this. Every call is logged
 * with the admin's mandatory reason.
 */
const activateSubscription = async ({ userId, planId, adminId, reason }) => {
    const transaction = await sequelize.transaction();
    try {
        const companyId = await companyRepository.getDefaultCompanyIdByUserId(userId);
        if (!companyId) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.USER_NOT_FOUND, statusCode: 404 });
        }

        // Shares this transaction with selectPlan (via the external-transaction option)
        // so the subscription write and the audit row below commit or roll back
        // together — a failed audit insert can no longer leave an unaudited
        // free activation behind.
        const result = await subscriptionService.selectPlan({ planId, userId, companyId }, { transaction, changedBy: adminId });
        if (!result.success) {
            await transaction.rollback();
            return result;
        }

        await subscriptionAdminActionRepository.create({
            user_subscription_id: result.data.subscription_id,
            user_id: userId,
            company_id: companyId,
            action: 'MANUAL_ACTIVATE',
            reason,
            metadata: { plan_id: planId },
            created_by: adminId
        }, { transaction });

        await transaction.commit();

        await notificationService.notifyUser({
            userId,
            companyId,
            type: 'SUBSCRIPTION_ACTIVATED_BY_ADMIN',
            title: 'Your membership is active',
            message: `An admin has activated your ${result.data.plan_name} membership.`,
            data: { subscription_id: result.data.subscription_id }
        });

        return ServiceResponse.success({
            message: ADMIN_SUBSCRIPTION_MESSAGES.ACTIVATE_SUCCESS,
            data: result.data,
            statusCode: 200
        });
    } catch (error) {
        await transaction.rollback().catch(() => {}); // Already rolled back/committed on some paths above — ignore a redundant call.
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.ACTIVATE_FAILED, statusCode: 500 });
    }
};

/**
 * Creates (or extends, if one already exists) a 'trial' subscription for a
 * user — the same mechanism Phase 9 will trigger automatically on KYC
 * approval, just admin-triggered here with a mandatory reason logged.
 */
const extendTrial = async ({ userId, planId, days, adminId, reason }) => {
    const transaction = await sequelize.transaction();
    try {
        const companyId = await companyRepository.getDefaultCompanyIdByUserId(userId);
        if (!companyId) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.USER_NOT_FOUND, statusCode: 404 });
        }

        const plan = await subscriptionPlanRepository.getPlanById(planId);
        if (!plan) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.PLAN_NOT_FOUND, statusCode: 404 });
        }

        // Refuse rather than staple a second, overlapping row onto a user who
        // already has a live subscription in any non-trial state — findCurrentSubscription
        // covers active/trial/grace/suspended; findActiveOrGraceSubscription alone (an
        // earlier version of this check) missed 'suspended', which would have let a
        // suspended user get a trial row stapled on top while their write lock stayed in
        // place from the still-present suspended row.
        const current = await subscriptionRepository.findCurrentSubscription(userId, companyId);
        if (current && current.status !== 'trial') {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.USER_ALREADY_ACTIVE, statusCode: 400 });
        }

        const existingTrial = await subscriptionRepository.findTrialSubscription(userId, companyId);
        let subscriptionId;
        let newEndDate;

        if (existingTrial) {
            newEndDate = await subscriptionRepository.extendEndDate(existingTrial.id, days, { transaction, updatedBy: adminId });
            subscriptionId = existingTrial.id;
        } else {
            const startDate = new Date();
            newEndDate = addDays(startDate, days);
            const billingCycle = plan.plan_code === 'YEARLY' ? 'yearly' : 'monthly';
            const created = await subscriptionRepository.createSubscription({
                user_id: userId,
                company_id: companyId,
                plan_id: planId,
                start_date: format(startDate, 'dd MMM yyyy'),
                end_date: format(newEndDate, 'dd MMM yyyy'),
                status: 'trial',
                billing_cycle: billingCycle,
                created_by: adminId,
                created_at: new Date()
            }, { transaction, changedBy: adminId });
            subscriptionId = created.id;
        }

        await subscriptionAdminActionRepository.create({
            user_subscription_id: subscriptionId,
            user_id: userId,
            company_id: companyId,
            action: 'EXTEND_TRIAL',
            reason,
            metadata: { plan_id: planId, days },
            created_by: adminId
        }, { transaction });

        await transaction.commit();

        await notificationService.notifyUser({
            userId,
            companyId,
            type: 'TRIAL_EXTENDED_BY_ADMIN',
            title: 'Your trial has been extended',
            message: `Your trial now runs until ${format(newEndDate, 'dd MMM yyyy')}.`,
            data: { subscription_id: subscriptionId }
        });

        return ServiceResponse.success({
            message: ADMIN_SUBSCRIPTION_MESSAGES.EXTEND_TRIAL_SUCCESS,
            data: { subscription_id: subscriptionId, end_date: format(newEndDate, 'dd MMM yyyy') },
            statusCode: 200
        });
    } catch (error) {
        await transaction.rollback().catch(() => {});
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.EXTEND_TRIAL_FAILED, statusCode: 500 });
    }
};

/**
 * Every referral credit in the system, for the admin "Referrals" tab.
 */
const listReferralCredits = async () => {
    try {
        const credits = await subscriptionReferralCreditRepository.listAll();

        const data = credits.map((credit) => ({
            id: credit.id,
            referral_code: credit.referral_code,
            referrer_name: [credit.referrer_user?.first_name, credit.referrer_user?.last_name].filter(Boolean).join(' ') || null,
            referrer_organization: credit.referrer_user?.organization_name ?? null,
            referred_name: [credit.referred_user?.first_name, credit.referred_user?.last_name].filter(Boolean).join(' ') || null,
            referred_organization: credit.referred_user?.organization_name ?? null,
            status: credit.status,
            applied_at: credit.applied_at ? format(credit.applied_at, 'dd MMM yyyy') : null,
            created_at: format(credit.created_at, 'dd MMM yyyy')
        }));

        return ServiceResponse.success({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_LIST_SUCCESS, data, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_LIST_FAILED, statusCode: 500 });
    }
};

/**
 * Manually applies a pending referral credit that was silently skipped
 * (the referrer had no active subscription at the time) — re-checks for an
 * active subscription now and, if found, extends it exactly like the
 * automatic path would have.
 */
const forceApplyReferralCredit = async ({ creditId, adminId, reason }) => {
    const transaction = await sequelize.transaction();
    try {
        const credit = await subscriptionReferralCreditRepository.findById(creditId);
        if (!credit) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_NOT_FOUND, statusCode: 404 });
        }
        if (credit.status === 'applied') {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_ALREADY_APPLIED, statusCode: 400 });
        }

        const referrerSubscription = await subscriptionRepository.getActiveSubscription(credit.referrer_user_id, credit.referrer_company_id);
        if (!referrerSubscription) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRER_HAS_NO_ACTIVE_SUBSCRIPTION, statusCode: 400 });
        }

        // Atomic claim first (WHERE status='pending'), same ordering fix as
        // subscriptionService.applyReferralCreditIfEligible — guards against this
        // running concurrently with the automatic path for the same credit.
        const claimed = await subscriptionReferralCreditRepository.markApplied(credit.id, referrerSubscription.id, { transaction });
        if (!claimed) {
            await transaction.rollback();
            return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_ALREADY_APPLIED, statusCode: 400 });
        }

        await subscriptionRepository.extendEndDate(referrerSubscription.id, SUBSCRIPTION_CONFIG.REFERRAL_FREE_DAYS, { transaction, updatedBy: adminId });

        await subscriptionAdminActionRepository.create({
            referral_credit_id: credit.id,
            user_id: credit.referrer_user_id,
            company_id: credit.referrer_company_id,
            action: 'REFERRAL_CREDIT_FORCE_APPLY',
            reason,
            metadata: { referred_user_id: credit.referred_user_id },
            created_by: adminId
        }, { transaction });

        await transaction.commit();

        await notificationService.notifyUser({
            userId: credit.referrer_user_id,
            companyId: credit.referrer_company_id,
            type: 'REFERRAL_CREDIT_APPLIED',
            title: 'You earned a free month!',
            message: 'Someone you referred just became a member — your next month is on us.',
            data: { credit_id: credit.id }
        });

        return ServiceResponse.success({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_FORCE_APPLY_SUCCESS, statusCode: 200 });
    } catch (error) {
        await transaction.rollback().catch(() => {});
        errorLogger.error(error);
        return ServiceResponse.error({ message: ADMIN_SUBSCRIPTION_MESSAGES.REFERRAL_CREDIT_FORCE_APPLY_FAILED, statusCode: 500 });
    }
};

module.exports = {
    listPlansForAdmin,
    listSubscriptions,
    getRevenueSummary,
    activateSubscription,
    extendTrial,
    listReferralCredits,
    forceApplyReferralCredit
};
