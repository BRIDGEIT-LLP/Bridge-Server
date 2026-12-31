'use strict';

const crypto = require('crypto');
const { addDays, format } = require('date-fns');
const { sequelize } = require('../models');
const subscriptionPlanRepository = require('../repositories/subscriptionPlanRepository');
const subscriptionRepository = require('../repositories/subscriptionRepository');
const subscriptionPaymentTransactionRepository = require('../repositories/subscriptionPaymentTransactionRepository');
const subscriptionReferralCreditRepository = require('../repositories/subscriptionReferralCreditRepository');
const paywallPromptLogRepository = require('../repositories/paywallPromptLogRepository');
const razorpayWebhookEventRepository = require('../repositories/razorpayWebhookEventRepository');
const companyRepository = require('../repositories/companyRepository');
const userRepository = require('../repositories/userRepository');
const notificationService = require('./notificationService');
const { sendTemplatedEmail } = require('./otp.service');
// Preserved to keep findActivePrememiumSubscription working for connectionController
// and matchingService — the typo in the filename is intentional (matches existing file).
const subscriptoinRepository = require('../repositories/subscriptoinRepository');
const { errorLogger } = require('../configs/logger');
const { razorpayClient, razorpayWebhookSecret } = require('../configs/razorpay');
const ServiceResponse = require('../utils/ServiceResponse');
const { SUBSCRIPTION_PLAN_MESSAGES, SUBSCRIPTION_MESSAGES, SUBSCRIPTION_PAYMENT_MESSAGES, SUBSCRIPTION_CONFIG, KYC_STATUS, INVOICE_SELLER, REDIRECT_ROUTES } = require('../utils/constant');

/**
 * Constant-time signature comparison — a plain `!==` on two hex digests leaks
 * timing information proportional to how many leading characters match,
 * which is the textbook reason HMAC signature checks use
 * `crypto.timingSafeEqual` instead of string equality. Guards the length
 * check first since `timingSafeEqual` throws (rather than returning false)
 * when the two buffers differ in length.
 */
const safeCompareSignatures = (expectedHex, providedHex) => {
    if (typeof providedHex !== 'string' || expectedHex.length !== providedHex.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expectedHex), Buffer.from(providedHex));
};

/**
 * Fetch all active subscription plans.
 * The "valid till" preview date is calculated server-side so the UI just renders
 * what it receives. We return it as an ISO date string (YYYY-MM-DD).
 */
const getPlans = async () => {
    try {
        const plans = await subscriptionPlanRepository.getActivePlans();

        const today = new Date();
        const data = plans
            // A plan with no price configured for its own billing cycle isn't
            // purchasable (createCheckoutOrder already rejects it with
            // PLAN_PRICE_NOT_CONFIGURED) — Number(null) is 0, so without this
            // filter it would silently render as a free "₹0" plan here instead.
            .filter((plan) => {
                const price = plan.plan_code === 'YEARLY' ? plan.price_yearly : plan.price_monthly;
                return price !== null && price !== undefined;
            })
            .map((plan) => {
                const billingCycle = plan.plan_code === 'YEARLY' ? 'yearly' : 'monthly';
                const baseAmount = Number(billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly);
                const gstPercent = Number(plan.gst_percent);
                const gstAmount = Math.round(baseAmount * (gstPercent / 100) * 100) / 100;
                const totalAmount = Math.round((baseAmount + gstAmount) * 100) / 100;

                return {
                    id: plan.id,
                    plan_name: plan.plan_name,
                    plan_code: plan.plan_code,
                    billing_cycle: billingCycle,
                    plan_benefits: plan.plan_benefits,
                    validity_days: plan.validity_days,
                    base_amount: baseAmount,
                    gst_percent: gstPercent,
                    gst_amount: gstAmount,
                    total_amount: totalAmount,
                    // Preview: "if the user subscribes today, valid until …"
                    valid_till_preview: format(addDays(today, plan.validity_days), 'dd MMM yyyy')
                };
            });

        return ServiceResponse.success({
            message: SUBSCRIPTION_PLAN_MESSAGES.PLANS_FETCH_SUCCESS,
            data,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PLAN_MESSAGES.PLANS_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Select a plan for the authenticated user.
 * - Validates that the requested plan exists and is active.
 * - Cancels any current active subscription before creating the new one.
 * - Calculates start_date (today) and end_date (today + validity_days) using date-fns.
 * - All writes happen inside a single transaction.
 */
/**
 * `externalTransaction` lets a caller (admin "Activate" — see
 * adminSubscriptionService.activateSubscription) fold this into its own
 * transaction, so the subscription write and that caller's audit-log row
 * commit or roll back together, rather than this committing on its own and
 * leaving an unaudited activation if the audit insert fails afterward. When
 * omitted, behaves exactly as before: owns and commits its own transaction.
 */
const selectPlan = async ({ planId, userId, companyId }, { transaction: externalTransaction, changedBy = userId } = {}) => {
    const transaction = externalTransaction ?? await sequelize.transaction();
    const ownsTransaction = !externalTransaction;
    try {
        const plan = await subscriptionPlanRepository.getPlanById(planId);
        if (!plan) {
            if (ownsTransaction) await transaction.rollback();
            return ServiceResponse.error({
                message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_NOT_FOUND,
                statusCode: 404
            });
        }

        // Cancel any currently active subscription for this user+company
        await subscriptionRepository.cancelActiveSubscriptions(userId, companyId, changedBy, { transaction });

        const startDate = new Date();
        const endDate = addDays(startDate, plan.validity_days);

        const subscription = await subscriptionRepository.createSubscription(
            {
                user_id: userId,
                company_id: companyId,
                plan_id: plan.id,
                start_date: format(startDate, 'dd MMM yyyy'),
                end_date: format(endDate, 'dd MMM yyyy'),
                status: 'active',
                // Derived from the plan itself, same as createCheckoutOrder/
                // extendTrial — without this, an admin "Activate" on a yearly
                // plan silently defaulted to the billing_cycle column default
                // ('monthly'), showing the wrong cycle everywhere downstream.
                billing_cycle: plan.plan_code === 'YEARLY' ? 'yearly' : 'monthly',
                created_by: userId,
                created_at: new Date()
            },
            { transaction, changedBy }
        );

        if (ownsTransaction) await transaction.commit();

        return ServiceResponse.success({
            message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_SELECT_SUCCESS,
            data: {
                subscription_id: subscription.id,
                plan_name: plan.plan_name,
                start_date: subscription.start_date,
                end_date: subscription.end_date,
                status: subscription.status
            },
            statusCode: 201
        });
    } catch (error) {
        if (ownsTransaction) await transaction.rollback();
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_SELECT_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Fetch the currently active subscription (with plan details) for a user+company.
 */
const getUserSubscription = async ({ userId, companyId }) => {
    try {
        const subscription = await subscriptionRepository.findCurrentSubscription(userId, companyId);

        if (!subscription) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PLAN_MESSAGES.SUBSCRIPTION_NOT_FOUND,
                statusCode: 404
            });
        }

        return ServiceResponse.success({
            message: SUBSCRIPTION_PLAN_MESSAGES.SUBSCRIPTION_FETCH_SUCCESS,
            data: {
                subscription_id: subscription.id,
                plan_id: subscription.plan_id,
                plan_name: subscription.plan?.plan_name ?? null,
                plan_benefits: subscription.plan?.plan_benefits ?? [],
                start_date: format(subscription.start_date, 'dd MMM yyyy'),
                end_date: format(subscription.end_date, 'dd MMM yyyy'),
                status: subscription.status,
                billing_cycle: subscription.billing_cycle,
                auto_renew: subscription.auto_renew,
                cancel_at_period_end: subscription.cancel_at_period_end,
                failed_attempt_count: subscription.failed_attempt_count,
                grace_period_ends_at: subscription.grace_period_ends_at
                    ? format(subscription.grace_period_ends_at, 'dd MMM yyyy')
                    : null
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PLAN_MESSAGES.SUBSCRIPTION_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Preserved from the original subscriptionService — called by:
 *   - src/controllers/connectionController.js (send-connection-request flow)
 *   - src/matching/matchingService.js (getMatches orchestrator)
 *
 * Uses the pre-existing subscriptoinRepository (filename typo retained intentionally).
 */
const findActivePrememiumSubscription = async (companyId, userId) => {
    try {
        const userPremiumSubscription = await subscriptoinRepository.findActivePrememiumSubscription(companyId, userId);
        return ServiceResponse.success({
            data: userPremiumSubscription,
            message: SUBSCRIPTION_MESSAGES.SUBSCRIPTION_FETCH_SUCCESS,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_MESSAGES.SUBSCRIPTION_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * The user's trial if it is still running, otherwise null. Without a running
 * trial or an active subscription, no connection requests can be sent.
 */
const findRunningTrialSubscription = async (companyId, userId) => {
    try {
        const trial = await subscriptoinRepository.findRunningTrialSubscription(companyId, userId);
        return ServiceResponse.success({
            data: trial,
            message: SUBSCRIPTION_MESSAGES.SUBSCRIPTION_FETCH_SUCCESS,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_MESSAGES.SUBSCRIPTION_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Lazily generates+persists a stable referral code the first time it's
 * needed (FRD §3.7) — "BRIDGE-<FIRSTNAME>-<3 digits>", retried on the rare
 * unique-constraint collision.
 */
const getOrCreateReferralCode = async (user) => {
    if (user.referral_code) return user.referral_code;

    const namePart = (user.first_name || 'MEMBER').toUpperCase().replace(/[^A-Z]/g, '') || 'MEMBER';
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const suffix = String(Math.floor(Math.random() * 900) + 100);
        const candidate = `BRIDGE-${namePart}-${suffix}`;
        try {
            await userRepository.setReferralCode(user.id, candidate);
            return candidate;
        } catch (error) {
            // Unique constraint hit — try again with a new random suffix.
            if (attempt === 4) throw error;
        }
    }
    return null;
};

/**
 * "Vouch for someone" widget data — the user's own code plus everyone
 * they've referred so far and whether the free-month credit has applied.
 */
const getReferralOverview = async ({ userId, companyId }) => {
    try {
        const user = await userRepository.getUserById(userId);
        const referralCode = await getOrCreateReferralCode(user);
        const credits = await subscriptionReferralCreditRepository.listForReferrer(userId);

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REFERRAL_FETCH_SUCCESS,
            data: {
                referral_code: referralCode,
                referred: credits.map((credit) => ({
                    name: [credit.referred_user?.first_name, credit.referred_user?.last_name].filter(Boolean).join(' ') || 'Member',
                    organization_name: credit.referred_user?.organization_name ?? null,
                    status: credit.status,
                    applied_at: credit.applied_at ? format(credit.applied_at, 'dd MMM yyyy') : null,
                    // Applied: when the credit actually applied. Still pending: when they
                    // redeemed the code (the only date that exists yet) — shown next to
                    // their name on the Membership screen's referred-list row.
                    date: format(credit.applied_at ?? credit.created_at, 'dd MMM yyyy')
                }))
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REFERRAL_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Creates a pending referral credit row the first time a user's checkout
 * carries a referral code — a no-op (not an error) for a missing/unknown/
 * self-referral code, or if this user has already redeemed one before.
 */
const redeemReferralCodeIfEligible = async ({ referralCode, referredUserId, referredCompanyId }) => {
    if (!referralCode) return;

    const alreadyRedeemed = await subscriptionReferralCreditRepository.findByReferredUserId(referredUserId);
    if (alreadyRedeemed) return;

    const referrer = await userRepository.findByReferralCode(referralCode);
    if (!referrer || referrer.id === referredUserId) return;

    const referrerCompanyId = await companyRepository.getDefaultCompanyIdByUserId(referrer.id);
    if (!referrerCompanyId) return;

    await subscriptionReferralCreditRepository.createCredit({
        referrer_user_id: referrer.id,
        referrer_company_id: referrerCompanyId,
        referred_user_id: referredUserId,
        referred_company_id: referredCompanyId,
        referral_code: referralCode.toUpperCase(),
        status: 'pending',
        created_at: new Date()
    });
};

/**
 * If this was the referred user's first-ever successful payment, applies
 * their pending referral credit: extends the referrer's current active
 * subscription by REFERRAL_FREE_DAYS and marks the credit 'applied'.
 *
 * `verifyCheckoutPayment` and the webhook's `activateTransactionFromWebhook`
 * both call this after a successful payment, and can race each other for
 * the same payment. `markApplied`'s conditional `WHERE status='pending'`
 * update is the atomic claim: whichever caller's UPDATE actually flips a row
 * wins (returns a truthy count), and only that caller proceeds to extend the
 * referrer's subscription and notify them. The loser sees 0 rows affected
 * and returns — without this check-before-act ordering, both callers would
 * see `status==='pending'` from their own prior read and both would extend
 * the referrer's end_date, crediting them twice for one payment.
 */
const applyReferralCreditIfEligible = async (referredUserId) => {
    const successfulCount = await subscriptionPaymentTransactionRepository.countSuccessfulByUser(referredUserId);
    if (successfulCount !== 1) return;

    const credit = await subscriptionReferralCreditRepository.findByReferredUserId(referredUserId);
    if (!credit || credit.status !== 'pending') return;

    const referrerSubscription = await subscriptionRepository.getActiveSubscription(credit.referrer_user_id, credit.referrer_company_id);
    if (!referrerSubscription) return; // Referrer has no active cycle to extend — nothing to credit yet.

    // markApplied + extendEndDate share a transaction — without it, a failure
    // between the two (e.g. a transient DB error on extendEndDate) leaves the
    // credit permanently marked 'applied' with the referrer never actually
    // credited, and nothing would ever retry it.
    const transaction = await sequelize.transaction();
    let claimed;
    try {
        claimed = await subscriptionReferralCreditRepository.markApplied(credit.id, referrerSubscription.id, { transaction });
        if (!claimed) {
            await transaction.rollback();
            return; // Lost the race to another concurrent call for the same credit.
        }
        await subscriptionRepository.extendEndDate(referrerSubscription.id, SUBSCRIPTION_CONFIG.REFERRAL_FREE_DAYS, { transaction });
        await transaction.commit();
    } catch (dbError) {
        await transaction.rollback();
        throw dbError;
    }

    await notificationService.notifyUser({
        userId: credit.referrer_user_id,
        companyId: credit.referrer_company_id,
        type: 'REFERRAL_CREDIT_APPLIED',
        title: 'You earned a free month!',
        message: 'Someone you referred just became a member — your next month is on us.',
        data: { credit_id: credit.id }
    });
};

/**
 * Flushes a credit this user is owed as a referrer, now that they have an
 * active subscription to extend. `applyReferralCreditIfEligible` above only
 * runs at the referred user's payment moment and bails if the referrer has
 * no active subscription yet (e.g. the referrer is themselves still on a
 * free trial, never having paid) — nothing previously ever revisited that
 * credit afterwards, so it stayed 'pending' forever and the referrer never
 * actually got their free month. FRD §3.7 says the credit is "applied to
 * their next billing cycle", so the right moment to retry is whenever this
 * user's own subscription next activates (a fresh purchase or a renewal).
 * Called from the same two places `applyReferralCreditIfEligible` is.
 *
 * A credit is created as 'pending' the moment the referred user *starts* a
 * checkout with this referrer's code (see `redeemReferralCodeIfEligible`,
 * which allows redeeming on ANY checkout, not just a first one — it only
 * blocks a second code for the same user, not a code entered well after
 * they're already a paying customer). So unlike `applyReferralCreditIfEligible`
 * (which only ever runs right after the referred user's own successful
 * payment and requires that to be their very first — `successfulCount !== 1`),
 * this function can't just check "has paid at least once, ever": a user who
 * already made a purchase and only then entered a friend's code on a later
 * checkout would satisfy ">= 1" despite not being a genuine first-payment
 * referral, over-crediting the referrer for something that doesn't meet
 * FRD §3.7's "upon the referred user's first successful payment". A credit
 * only counts as earned if it was redeemed before the referred user's first
 * successful payment (comparing the credit's `created_at` to that payment's
 * `paid_at` is the only reliable signal, since `countSuccessfulByUser` alone
 * can no longer tell "first" from "nth" once renewals have happened since).
 */
const applyOwnPendingReferralCreditAsReferrer = async (userId, companyId, subscriptionId) => {
    const candidates = await subscriptionReferralCreditRepository.listPendingForReferrer(userId);
    let credit = null;
    for (const candidate of candidates) {
        // eslint-disable-next-line no-await-in-loop -- sequential by design, bails on the first earned credit
        const earliestPaidAt = await subscriptionPaymentTransactionRepository.findEarliestSuccessfulPaidAt(candidate.referred_user_id);
        if (earliestPaidAt && candidate.created_at <= earliestPaidAt) {
            credit = candidate;
            break;
        }
    }
    if (!credit) return;

    const transaction = await sequelize.transaction();
    let claimed;
    try {
        claimed = await subscriptionReferralCreditRepository.markApplied(credit.id, subscriptionId, { transaction });
        if (!claimed) {
            await transaction.rollback();
            return; // Lost the race to another concurrent call for the same credit.
        }
        await subscriptionRepository.extendEndDate(subscriptionId, SUBSCRIPTION_CONFIG.REFERRAL_FREE_DAYS, { transaction });
        await transaction.commit();
    } catch (dbError) {
        await transaction.rollback();
        throw dbError;
    }

    await notificationService.notifyUser({
        userId,
        companyId,
        type: 'REFERRAL_CREDIT_APPLIED',
        title: 'You earned a free month!',
        message: 'Someone you referred earlier just became a member — your next month is on us.',
        data: { credit_id: credit.id }
    });
};

/**
 * Auto-creates the Discovery trial subscription on KYC approval (FRD §3.5,
 * §5.1) — called from kycService.updateReviewStatus's 'approve' branch,
 * inside its already-open transaction. A nominal plan (Monthly) is attached
 * purely so the trial banner/screens have benefits/pricing to show; the
 * trial itself is free — nothing is charged. Skips silently if this
 * user+company already has any subscription history (re-approval, or a
 * company that's already a paying/past member) so a trial is never
 * stapled onto real subscription history.
 */
const createTrialOnApproval = async ({ userId, companyId, trialDays, transaction, changedBy }) => {
    const alreadyHasSubscription = await subscriptionRepository.hasAnySubscription(userId, companyId, { transaction });
    if (alreadyHasSubscription) return null;

    const plan = await subscriptionPlanRepository.getPlanByCode('MONTHLY');
    if (!plan) return null; // No plan configured yet — nothing to attach the trial to.

    // Falls back to the platform default rather than feeding a bad config
    // value into addDays — a missing/zero/non-numeric allowedFreeTrialDays
    // (e.g. an unset trial-config row) would otherwise produce an Invalid
    // Date here, which fails the subscription insert and rolls back the
    // *entire KYC approval* over an unrelated config problem.
    const safeTrialDays = Number.isFinite(Number(trialDays)) && Number(trialDays) > 0
        ? Number(trialDays)
        : SUBSCRIPTION_CONFIG.DEFAULT_TRIAL_DAYS;

    const startDate = new Date();
    const endDate = addDays(startDate, safeTrialDays);

    return await subscriptionRepository.createSubscription(
        {
            user_id: userId,
            company_id: companyId,
            plan_id: plan.id,
            start_date: format(startDate, 'dd MMM yyyy'),
            end_date: format(endDate, 'dd MMM yyyy'),
            status: 'trial',
            billing_cycle: 'monthly',
            created_by: userId,
            created_at: new Date()
        },
        { transaction, changedBy }
    );
};

/**
 * Creates a Razorpay order for the given plan and a matching 'pending'
 * user_subscription + subscription_payment_transaction pair.
 * - KYC must already be Approved (defense-in-depth — the FRD locks KYC-pending/
 *   rejected users out of every platform feature, including checkout, well before
 *   this point, but a direct API call must not be able to bypass that).
 * - billing_cycle is derived from the plan itself (plan_code 'YEARLY' vs anything
 *   else), not sent by the client — a given plan row only ever has one of
 *   price_monthly/price_yearly populated.
 * - The Razorpay order is created before any DB write; if Razorpay is unreachable,
 *   no pending rows are left behind (plan §6 "gateway failure" handling).
 */
const createCheckoutOrder = async ({ planId, userId, companyId, referralCode }) => {
    try {
        const company = await companyRepository.getCompanyById(companyId);
        if (!company || company.kyc_status !== KYC_STATUS.APPROVED) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.KYC_NOT_APPROVED,
                statusCode: 403
            });
        }

        // Best-effort — a bad/unknown code should never block checkout itself.
        try {
            await redeemReferralCodeIfEligible({ referralCode, referredUserId: userId, referredCompanyId: companyId });
        } catch (referralError) {
            errorLogger.error(referralError);
        }

        const plan = await subscriptionPlanRepository.getPlanById(planId);
        if (!plan) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_NOT_FOUND,
                statusCode: 404
            });
        }

        const billingCycle = plan.plan_code === 'YEARLY' ? 'yearly' : 'monthly';

        // Server-side enforcement of the same rule the "Switch to annual" UI
        // guards client-side only (FRD/App Design: a paying member must not be
        // able to re-buy the cycle they're already on) — without this, a direct
        // API call bypasses the frontend's disabled Monthly card entirely.
        // Scoped to 'active' only: grace/suspended renewal ("Update payment"/
        // "Renew") deliberately re-pays the exact same plan_id and must keep working.
        //
        // Within EARLY_RENEWAL_WINDOW_DAYS of end_date, a same-cycle purchase is
        // allowed through — this is the FRD §3.9 "Renew now" button shown on the
        // active-and-expiring-soon banner (MembershipScreen's isActiveExpiringSoon),
        // which legitimately re-buys the exact same plan/cycle before it lapses.
        // Blocking that unconditionally would have been a regression of existing,
        // FRD-required renew functionality, not just a fix for the reported bug.
        const activeSubscription = await subscriptionRepository.getActiveSubscription(userId, companyId);
        if (activeSubscription && activeSubscription.billing_cycle === billingCycle) {
            const daysUntilEnd = Math.ceil((new Date(activeSubscription.end_date) - Date.now()) / (24 * 60 * 60 * 1000));
            const withinRenewalWindow = daysUntilEnd <= SUBSCRIPTION_CONFIG.EARLY_RENEWAL_WINDOW_DAYS;
            if (!withinRenewalWindow) {
                return ServiceResponse.error({
                    message: SUBSCRIPTION_PAYMENT_MESSAGES.ALREADY_ON_THIS_CYCLE,
                    statusCode: 400
                });
            }
        }

        const price = billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly;

        if (price === null || price === undefined) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.PLAN_PRICE_NOT_CONFIGURED,
                statusCode: 400
            });
        }

        const baseAmount = Number(price);
        const gstAmount = Math.round(baseAmount * (Number(plan.gst_percent) / 100) * 100) / 100;
        const totalAmount = Math.round((baseAmount + gstAmount) * 100) / 100;
        const amountInPaise = Math.round(totalAmount * 100);

        let razorpayOrder;
        try {
            // Razorpay caps `receipt` at 40 characters — a bare `sub_<uuid>_<timestamp>`
            // runs to ~54 and risks rejection in live mode (test mode didn't enforce
            // this when checked, but it's documented behavior, not something to rely
            // on). The actual user/company linkage lives in `notes` below and in our
            // own DB row, so this just needs to be short and good enough for a
            // merchant-facing reference, not a lookup key.
            const receipt = `sub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
            razorpayOrder = await razorpayClient.orders.create({
                amount: amountInPaise,
                currency: 'INR',
                receipt,
                notes: { plan_id: String(plan.id), user_id: userId, company_id: companyId }
            });
        } catch (gatewayError) {
            errorLogger.error(gatewayError);
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.GATEWAY_UNREACHABLE,
                statusCode: 502
            });
        }

        const transaction = await sequelize.transaction();
        try {
            const startDate = new Date();
            const endDate = addDays(startDate, plan.validity_days);

            const pendingSubscription = await subscriptionRepository.createSubscription(
                {
                    user_id: userId,
                    company_id: companyId,
                    plan_id: plan.id,
                    start_date: format(startDate, 'dd MMM yyyy'),
                    end_date: format(endDate, 'dd MMM yyyy'),
                    status: 'pending',
                    billing_cycle: billingCycle,
                    created_by: userId,
                    created_at: new Date()
                },
                { transaction }
            );

            const paymentTransaction = await subscriptionPaymentTransactionRepository.createTransaction(
                {
                    user_subscription_id: pendingSubscription.id,
                    user_id: userId,
                    company_id: companyId,
                    plan_id: plan.id,
                    amount: totalAmount,
                    base_amount: baseAmount,
                    gst_amount: gstAmount,
                    gst_percent_applied: Number(plan.gst_percent),
                    currency: 'INR',
                    billing_cycle: billingCycle,
                    payment_gateway: 'razorpay',
                    gateway_order_id: razorpayOrder.id,
                    status: 'pending',
                    created_by: userId,
                    created_at: new Date()
                },
                { transaction }
            );

            await transaction.commit();

            return ServiceResponse.success({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.ORDER_CREATE_SUCCESS,
                data: {
                    order_id: razorpayOrder.id,
                    amount: amountInPaise,
                    currency: 'INR',
                    key_id: process.env.RAZORPAY_TEST_API_KEY,
                    plan_name: plan.plan_name,
                    billing_cycle: billingCycle,
                    base_amount: baseAmount,
                    gst_amount: gstAmount,
                    total_amount: totalAmount,
                    subscription_id: pendingSubscription.id,
                    transaction_id: paymentTransaction.id
                },
                statusCode: 201
            });
        } catch (dbError) {
            await transaction.rollback();
            throw dbError;
        }
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.ORDER_CREATE_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Verifies the Razorpay checkout signature for a pending order and, on success,
 * activates the matching user_subscription (and cancels any other active
 * subscription the user may still have — e.g. a renewal while the old cycle is
 * still technically active).
 */
const verifyCheckoutPayment = async ({ razorpayOrderId, razorpayPaymentId, razorpaySignature, userId, companyId }) => {
    try {
        const paymentTransaction = await subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId(
            razorpayOrderId,
            userId,
            companyId
        );

        if (!paymentTransaction) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.TRANSACTION_NOT_FOUND,
                statusCode: 404
            });
        }

        // The webhook can win the race and activate this exact order before this
        // browser-side verify call lands — findPendingByGatewayOrderId now matches
        // 'success' too specifically so this can be detected and answered
        // idempotently, instead of 404ing a payment that actually went through.
        if (paymentTransaction.status === 'success') {
            // Defensive null-check — the row is already committed success at this
            // point, so a payment did go through; a null read here (a stray
            // concurrent delete, in practice near-impossible) must still answer
            // 200, not throw and have the outer catch report "payment failed" on
            // a payment that demonstrably succeeded.
            const activatedSubscription = await subscriptionRepository.findSubscriptionById(paymentTransaction.user_subscription_id);
            // Best-effort — a receipt detail missing must never turn an already-committed
            // success into an error response.
            const plan = await subscriptionPlanRepository.getPlanById(paymentTransaction.plan_id).catch(() => null);
            return ServiceResponse.success({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_VERIFY_SUCCESS,
                data: {
                    subscription_id: paymentTransaction.user_subscription_id,
                    status: activatedSubscription?.status ?? 'active',
                    billing_cycle: activatedSubscription?.billing_cycle ?? null,
                    start_date: activatedSubscription ? format(activatedSubscription.start_date, 'dd MMM yyyy') : null,
                    end_date: activatedSubscription ? format(activatedSubscription.end_date, 'dd MMM yyyy') : null,
                    transaction_id: paymentTransaction.id,
                    gateway_payment_id: paymentTransaction.gateway_payment_id,
                    plan_name: plan?.plan_name ?? null,
                    amount: Number(paymentTransaction.amount),
                    invoice_number: paymentTransaction.invoice_number ?? null,
                    payment_method: paymentTransaction.payment_method ?? null
                },
                statusCode: 200
            });
        }

        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_TEST_SECRET)
            .update(`${razorpayOrderId}|${razorpayPaymentId}`)
            .digest('hex');

        if (!safeCompareSignatures(expectedSignature, razorpaySignature)) {
            await subscriptionPaymentTransactionRepository.markFailed(paymentTransaction.id, {
                failureReason: 'Signature verification failed',
                gatewayPaymentId: razorpayPaymentId,
                updatedById: userId
            });

            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.SIGNATURE_INVALID,
                statusCode: 400
            });
        }

        const transaction = await sequelize.transaction();
        // Shared with assignInvoiceNumber below so the invoice's year always
        // matches the paid_at this same payment is actually stored with —
        // not a separately-computed "now" that could drift to the next
        // calendar year on a payment right at a year boundary.
        const paidAt = new Date();
        let claimed;
        // Populated inside the `claimed` block below; stays null if assigning it
        // failed (best-effort) or this call lost the claim race.
        let invoiceNumber = null;
        try {
            // Atomic claim first — mirrors the referral-credit fix above. If the
            // webhook's own delivery wins this exact race in the gap between our
            // read above and here, this UPDATE affects 0 rows and `claimed` is
            // falsy, so this call backs off instead of cancelling/activating a
            // second time and sending a duplicate "payment successful" notification.
            claimed = await subscriptionPaymentTransactionRepository.markSuccess(
                paymentTransaction.id,
                {
                    gatewayPaymentId: razorpayPaymentId,
                    gatewaySignature: razorpaySignature,
                    updatedById: userId,
                    paidAt
                },
                { transaction }
            );

            if (claimed) {
                await subscriptionRepository.cancelActiveSubscriptions(userId, companyId, userId, { transaction });
                await subscriptionRepository.activateSubscription(paymentTransaction.user_subscription_id, userId, { transaction });
            }

            await transaction.commit();
        } catch (dbError) {
            await transaction.rollback();
            throw dbError;
        }

        const activatedSubscription = await subscriptionRepository.findSubscriptionById(paymentTransaction.user_subscription_id);

        // Everything from here on is best-effort follow-up to an already-committed
        // payment — a failure in notifying or crediting a referral must never turn
        // into a response telling a successfully-paying user their payment failed
        // (the earlier version of this function could do exactly that: a null or
        // slow post-commit read here threw, and the generic catch below would have
        // reported PAYMENT_VERIFY_FAILED even though the DB write had succeeded).
        if (claimed) {
            // Each of these three is an independent best-effort follow-up — its own
            // try/catch so one failing (e.g. a transient notify error) can never
            // suppress the other two. They used to share one try/catch, which meant
            // a throw in the first swallowed the rest for this activation entirely;
            // a referrer's own pending-credit flush would then just wait for their
            // next activation instead of running anyway, right now, as it safely
            // could have.
            try {
                if (activatedSubscription) {
                    await notificationService.notifyUser({
                        userId,
                        companyId,
                        type: 'PAYMENT_SUCCESS',
                        title: 'Payment successful',
                        message: `Your payment was received and your membership is now active until ${format(activatedSubscription.end_date, 'dd MMM yyyy')}.`,
                        data: { subscription_id: activatedSubscription.id, gateway_payment_id: razorpayPaymentId }
                    });
                }
            } catch (notifyError) {
                errorLogger.error(notifyError);
            }

            try {
                await applyReferralCreditIfEligible(userId);
            } catch (referralError) {
                errorLogger.error(referralError);
            }

            try {
                if (activatedSubscription) {
                    await applyOwnPendingReferralCreditAsReferrer(userId, companyId, activatedSubscription.id);
                }
            } catch (ownReferralError) {
                errorLogger.error(ownReferralError);
            }

            // Same best-effort reasoning as above — a glitch assigning the
            // invoice number must never surface as a failed payment. Left
            // null here, it can be backfilled later; the activation above has
            // already committed regardless.
            try {
                invoiceNumber = await subscriptionPaymentTransactionRepository.assignInvoiceNumber(paymentTransaction.id, paidAt);
            } catch (invoiceError) {
                errorLogger.error(invoiceError);
            }
        }

        // Best-effort — a missing plan name must never turn an already-committed
        // payment into an error response (BRDG099 receipt details).
        const plan = await subscriptionPlanRepository.getPlanById(paymentTransaction.plan_id).catch(() => null);

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_VERIFY_SUCCESS,
            data: {
                subscription_id: paymentTransaction.user_subscription_id,
                status: activatedSubscription?.status ?? 'active',
                billing_cycle: activatedSubscription?.billing_cycle ?? null,
                start_date: activatedSubscription ? format(activatedSubscription.start_date, 'dd MMM yyyy') : null,
                end_date: activatedSubscription ? format(activatedSubscription.end_date, 'dd MMM yyyy') : null,
                transaction_id: paymentTransaction.id,
                gateway_payment_id: razorpayPaymentId,
                plan_name: plan?.plan_name ?? null,
                amount: Number(paymentTransaction.amount),
                invoice_number: invoiceNumber,
                payment_method: paymentTransaction.payment_method ?? null
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_VERIFY_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Marks a pending checkout as failed from the client itself — Razorpay's
 * payment.failed webhook is the authoritative source, but it only fires for
 * an actual declined payment attempt; a user who simply closes the Checkout.js
 * modal without attempting payment (or whose browser never gets a webhook,
 * e.g. this project's local/dev setups) would otherwise leave the transaction
 * at 'pending' forever, showing as "pending" in invoice history indefinitely.
 * Idempotent and scoped to the requesting user+company (same reasoning as
 * findPendingByGatewayOrderId) — a no-op if the transaction already resolved
 * to success (the webhook/verify-call race won) or doesn't exist/isn't theirs.
 *
 * `razorpayPaymentId` (only meaningful with `attempted: true`) is Razorpay's
 * own id for the declined attempt, from the client's payment.failed event —
 * stored for support/reconciliation, never trusted for any authorization
 * decision (see applyPaymentFailureEscalation/markFailed).
 */
const markCheckoutFailed = async ({ razorpayOrderId, userId, companyId, reason, attempted, razorpayPaymentId }) => {
    try {
        const paymentTransaction = await subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId(
            razorpayOrderId,
            userId,
            companyId
        );

        if (paymentTransaction && paymentTransaction.status === 'pending') {
            if (attempted) {
                // A genuine declined/failed payment attempt (Razorpay's own
                // payment.failed event) — same effects as the webhook would have
                // applied, so a fast client report can't silently skip the
                // "Payment failed" notification or grace-period escalation just
                // because it beat the webhook to marking this transaction failed.
                // razorpayPaymentId comes from Checkout.js's own failure event
                // (response.error.metadata.payment_id) — Razorpay does attach a
                // payment id to a declined attempt, unlike a bare modal dismiss.
                await applyPaymentFailureEscalation(paymentTransaction, reason || 'Payment failed', razorpayPaymentId);
            } else {
                // The user closed the checkout without ever attempting a payment —
                // nothing was actually declined, so no notification or grace-period
                // escalation; just record that this order didn't go through. A
                // distinct 'cancelled' status (not 'failed') so invoice history
                // doesn't read a voluntary close as a declined payment (BRDG105).
                await subscriptionPaymentTransactionRepository.markCancelled(paymentTransaction.id, {
                    reason: reason || 'Cancelled by user',
                    updatedById: userId
                });
            }
        }

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_FAILED_ACK_SUCCESS,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_FAILED_ACK_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Full payment history for the authenticated user+company — backs the
 * "History and invoices" table (FRD §3.9/S31). invoice_number is null for
 * any row that never succeeded (pending/failed/refunded) — the frontend
 * should only offer the invoice detail/PDF link when it's present. Same
 * reasoning for from_date/to_date: only a 'success' row shows the real
 * billing period; anything else is null.
 */
const getInvoices = async ({ userId, companyId }) => {
    try {
        const [transactions, everTrialSubscription] = await Promise.all([
            subscriptionPaymentTransactionRepository.listTransactions(userId, companyId),
            subscriptionRepository.findEverTrialSubscription(userId, companyId)
        ]);

        // The Discovery trial never creates a payment transaction (nothing was
        // charged), so it would otherwise be invisible on this screen — add one
        // synthetic row representing it, ahead of any real transactions. Looked
        // up independent of the *current* subscription/status: converting from
        // trial to a paid plan flips this same row to 'cancelled' (the trial is
        // over, not just no-longer-current), so gating this on "is the user
        // still on trial right now" would make the trial's own history entry
        // disappear the moment they become a paying member.
        const trialRow = everTrialSubscription
            ? [{
                transaction_id: -1,
                invoice_number: null,
                plan_name: 'Discovery Trial',
                billing_cycle: null,
                amount: 0,
                base_amount: null,
                gst_amount: null,
                currency: 'INR',
                status: 'trial',
                payment_method: null,
                paid_at: null,
                created_at: format(everTrialSubscription.start_date, 'dd MMM yyyy'),
                from_date: format(everTrialSubscription.start_date, 'dd MMM yyyy'),
                to_date: format(everTrialSubscription.end_date, 'dd MMM yyyy')
            }]
            : [];

        const data = [...trialRow, ...transactions.map((tx) => ({
            transaction_id: tx.id,
            invoice_number: tx.invoice_number,
            plan_name: tx.plan?.plan_name ?? null,
            billing_cycle: tx.billing_cycle,
            amount: Number(tx.amount),
            base_amount: tx.base_amount !== null ? Number(tx.base_amount) : null,
            gst_amount: tx.gst_amount !== null ? Number(tx.gst_amount) : null,
            currency: tx.currency,
            status: tx.status,
            payment_method: tx.payment_method,
            paid_at: tx.paid_at ? format(tx.paid_at, 'dd MMM yyyy') : null,
            created_at: format(tx.created_at, 'dd MMM yyyy'),
            // The billing period this row's plan covers — known from checkout
            // (see createCheckoutOrder), so it's set on the linked subscription
            // row even for a still-pending or failed transaction. But FRD §3.9
            // doesn't say what to show for a row that never actually succeeded,
            // and showing the real period would read as "you held this
            // membership" for a cycle the user never actually paid for — so
            // only a 'success' row gets real dates; anything else shows null
            // (rendered as "—" by the frontend), same as it already does for
            // invoice_number.
            from_date: tx.status === 'success' && tx.subscription?.start_date ? format(tx.subscription.start_date, 'dd MMM yyyy') : null,
            to_date: tx.status === 'success' && tx.subscription?.end_date ? format(tx.subscription.end_date, 'dd MMM yyyy') : null
        }))];

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICES_FETCH_SUCCESS,
            data,
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICES_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Full detail for a single invoice — "Billed to", line items and totals —
 * backing the invoice detail modal and the PDF download. Scoped to the
 * requesting user+company; only a successful transaction has an invoice.
 */
const getInvoiceDetail = async ({ transactionId, userId, companyId }) => {
    try {
        const tx = await subscriptionPaymentTransactionRepository.findTransactionForInvoice(transactionId, userId, companyId);

        if (!tx || !tx.invoice_number) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICE_NOT_FOUND,
                statusCode: 404
            });
        }

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICE_DETAIL_FETCH_SUCCESS,
            data: {
                invoice_number: tx.invoice_number,
                paid_at: tx.paid_at ? format(tx.paid_at, 'dd MMM yyyy') : null,
                seller: INVOICE_SELLER,
                billed_to: {
                    company_name: tx.company?.company_name ?? null,
                    address: tx.company?.kyc_address ?? null
                },
                // "Founding membership" is the same fixed marketing label used
                // unconditionally for every paying (non-trial) member elsewhere —
                // PaymentConfirmedScreen's "You're a founding member" and the
                // Membership screen's header — not the raw plan_name. An invoice
                // only ever exists for a successful payment, never a trial, so this
                // label always applies here.
                description: `Founding membership, ${tx.billing_cycle}`,
                base_amount: Number(tx.base_amount ?? 0),
                gst_percent_applied: tx.gst_percent_applied !== null ? Number(tx.gst_percent_applied) : null,
                gst_amount: Number(tx.gst_amount ?? 0),
                total_amount: Number(tx.amount),
                currency: tx.currency
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICE_DETAIL_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * "Cancel membership" — Interpretation A (plan §8 Q2, locked 2026-12-01):
 * access continues until end_date, no prorated refund, simply stops renewing.
 * Does not touch status; only flips cancel_at_period_end/auto_renew.
 */
const cancelSubscription = async ({ userId, companyId }) => {
    try {
        const subscription = await subscriptionRepository.getActiveSubscription(userId, companyId);

        if (!subscription) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.NO_ACTIVE_SUBSCRIPTION_TO_CANCEL,
                statusCode: 404
            });
        }

        if (subscription.cancel_at_period_end) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.ALREADY_CANCELLED,
                statusCode: 400
            });
        }

        await subscriptionRepository.setCancelAtPeriodEnd(subscription.id, userId);

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.CANCEL_SUCCESS,
            data: {
                subscription_id: subscription.id,
                end_date: format(subscription.end_date, 'dd MMM yyyy'),
                cancel_at_period_end: true
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.CANCEL_FAILED,
            statusCode: 500
        });
    }
};

/**
 * "Keep my membership" — undoes a cancelSubscription() while the current
 * period is still active (end_date hasn't passed, status is still 'active').
 * Once the period actually ends (status moves to 'suspended'/'cancelled')
 * there's nothing left to undo — the user would see the plan picker instead.
 */
const reactivateSubscription = async ({ userId, companyId }) => {
    try {
        const subscription = await subscriptionRepository.getActiveSubscription(userId, companyId);

        if (!subscription) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.NO_ACTIVE_SUBSCRIPTION_TO_REACTIVATE,
                statusCode: 404
            });
        }

        if (!subscription.cancel_at_period_end) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.NOT_PENDING_CANCELLATION,
                statusCode: 400
            });
        }

        await subscriptionRepository.clearCancelAtPeriodEnd(subscription.id, userId);

        return ServiceResponse.success({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REACTIVATE_SUCCESS,
            data: {
                subscription_id: subscription.id,
                end_date: format(subscription.end_date, 'dd MMM yyyy'),
                cancel_at_period_end: false
            },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REACTIVATE_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Activates (or idempotently no-ops) the subscription tied to a gateway order,
 * reusing the same cancel-other-actives + activate + mark-success sequence as
 * verifyCheckoutPayment. Used by the webhook for payment.captured/order.paid —
 * no signature param here because the whole webhook payload was already
 * HMAC-verified in handleRazorpayWebhook before this runs.
 */
const activateTransactionFromWebhook = async ({ gatewayOrderId, gatewayPaymentId, paymentMethod }) => {
    const paymentTransaction = await subscriptionPaymentTransactionRepository.findByGatewayOrderId(gatewayOrderId);

    // Nothing in our system for this order (e.g. a stray test-mode event) — nothing to do.
    if (!paymentTransaction) return;

    // Cheap early exit for the common case, but not the actual race guard —
    // the client's /checkout/verify call can still be mid-flight between this
    // check and the transaction below, so the real claim is markSuccess's
    // conditional UPDATE inside the transaction, same pattern as verifyCheckoutPayment.
    if (paymentTransaction.status === 'success') return;

    const transaction = await sequelize.transaction();
    // Shared with assignInvoiceNumber below — see the same reasoning in
    // verifyCheckoutPayment.
    const paidAt = new Date();
    let claimed;
    try {
        claimed = await subscriptionPaymentTransactionRepository.markSuccess(
            paymentTransaction.id,
            {
                gatewayPaymentId,
                gatewaySignature: null,
                paymentMethod,
                updatedById: paymentTransaction.user_id,
                paidAt
            },
            { transaction }
        );

        if (claimed) {
            await subscriptionRepository.cancelActiveSubscriptions(
                paymentTransaction.user_id,
                paymentTransaction.company_id,
                paymentTransaction.user_id,
                { transaction }
            );
            await subscriptionRepository.activateSubscription(paymentTransaction.user_subscription_id, paymentTransaction.user_id, { transaction });
        }

        await transaction.commit();
    } catch (dbError) {
        await transaction.rollback();
        throw dbError;
    }

    // Lost the race to /checkout/verify — that call already ran the
    // notify/referral follow-up for this same payment, so this delivery is done.
    if (!claimed) return;

    const activatedSubscription = await subscriptionRepository.findSubscriptionById(paymentTransaction.user_subscription_id);

    // Each of these three is an independent best-effort follow-up to an
    // already-committed payment — its own try/catch so one failing can never
    // suppress the other two (or, for notifyUser here, propagate uncaught out
    // of the webhook handler entirely) — same reasoning as verifyCheckoutPayment.
    try {
        if (activatedSubscription) {
            await notificationService.notifyUser({
                userId: paymentTransaction.user_id,
                companyId: paymentTransaction.company_id,
                type: 'PAYMENT_SUCCESS',
                title: 'Payment successful',
                message: `Your payment was received and your membership is now active until ${format(activatedSubscription.end_date, 'dd MMM yyyy')}.`,
                data: { subscription_id: paymentTransaction.user_subscription_id, gateway_payment_id: gatewayPaymentId }
            });
        }
    } catch (notifyError) {
        errorLogger.error(notifyError);
    }

    try {
        await applyReferralCreditIfEligible(paymentTransaction.user_id);
    } catch (referralError) {
        errorLogger.error(referralError);
    }

    try {
        if (activatedSubscription) {
            await applyOwnPendingReferralCreditAsReferrer(paymentTransaction.user_id, paymentTransaction.company_id, activatedSubscription.id);
        }
    } catch (ownReferralError) {
        errorLogger.error(ownReferralError);
    }

    // Best-effort, same reasoning as verifyCheckoutPayment — must never block
    // or retry-loop the webhook delivery over an invoicing glitch.
    try {
        await subscriptionPaymentTransactionRepository.assignInvoiceNumber(paymentTransaction.id, paidAt);
    } catch (invoiceError) {
        errorLogger.error(invoiceError);
    }
};

/**
 * "Payment unsuccessful" email. Never throws: a mail problem must not fail the
 * webhook or stop the grace-period handling.
 */
const sendPaymentFailedEmail = async (paymentTransaction, failureReason, gatewayPaymentId) => {
    try {
        const user = await userRepository.getUserById(paymentTransaction.user_id);
        await sendTemplatedEmail(user.company_email, 'SUBSCRIPTION_PAYMENT_FAILED', {
            userName: [user.first_name, user.last_name].filter(Boolean).join(' ') || 'User',
            amount: `${paymentTransaction.currency} ${Number(paymentTransaction.amount).toFixed(2)}`,
            transactionId: gatewayPaymentId || paymentTransaction.gateway_payment_id || 'Not available',
            failureReason: failureReason || 'Not available',
            paymentUrl: `${process.env.FRONTEND_BASE_URL}${REDIRECT_ROUTES.DASHBOARD.SUBSCRIPTION}`
        });
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Marks `paymentTransaction` failed (caller has already confirmed it's still
 * 'pending') and, if it actually won that write, sends the "Payment failed"
 * notification and email, and — for a renewal against an already-active-or-grace
 * subscription — advances the failure/grace state machine (FRD §3.4):
 * increments failed_attempt_count, and on the 2nd consecutive failure,
 * soft-locks that subscription into 'grace' for 48h.
 *
 * Shared by the webhook's payment.failed handler and the client-reported
 * "payment declined" path (markCheckoutFailed) — whichever one actually wins
 * the race to mark the transaction failed is the one that should carry these
 * effects, so a fast client report can no longer silently starve the webhook
 * (or vice versa) of the notification and grace-period escalation.
 *
 * `gatewayPaymentId` is optional (see markFailed) — passed through so the
 * declined attempt's Razorpay payment id is on record, not just its order id.
 */
const applyPaymentFailureEscalation = async (paymentTransaction, failureReason, gatewayPaymentId) => {
    const updatedCount = await subscriptionPaymentTransactionRepository.markFailed(paymentTransaction.id, {
        failureReason,
        gatewayPaymentId,
        updatedById: paymentTransaction.user_id
    });

    // Lost the race — e.g. a verify/webhook success landed between the
    // caller's own pending-check and this update. Nothing to notify or
    // escalate for a payment that didn't actually end up failed.
    if (!updatedCount) return;

    // Not awaited, so a slow mail server doesn't delay the response.
    sendPaymentFailedEmail(paymentTransaction, failureReason, gatewayPaymentId);

    await notificationService.notifyUser({
        userId: paymentTransaction.user_id,
        companyId: paymentTransaction.company_id,
        type: 'PAYMENT_FAILED',
        title: 'Payment failed',
        message: `We couldn't process your payment${failureReason ? `: ${failureReason}` : '.'}`,
        data: { transaction_id: paymentTransaction.id }
    });

    // A first-time purchase failing has no existing active/grace cycle to escalate —
    // nothing more to do than the failure notification above. Checks 'grace' too
    // (not just 'active') so a 3rd+ consecutive failure against an already-grace
    // subscription still escalates, instead of being invisible to this lookup.
    const currentSubscription = await subscriptionRepository.findActiveOrGraceSubscription(
        paymentTransaction.user_id,
        paymentTransaction.company_id
    );
    if (!currentSubscription || currentSubscription.id === paymentTransaction.user_subscription_id) return;

    // Only count this as a *renewal* failure — i.e. only escalate the existing
    // subscription's failure count — when the failed order was for the same
    // plan the user already holds. Without this, a failed attempt to switch
    // or upgrade to a *different* plan (a new pending subscription, hence the
    // id mismatch just above) would otherwise dock the failure count against
    // an unrelated, currently-paying membership and could suspend a member in
    // good standing over an unrelated declined card on an upgrade attempt.
    if (currentSubscription.plan_id !== paymentTransaction.plan_id) return;

    const newFailedCount = await subscriptionRepository.incrementFailedAttempt(currentSubscription.id, paymentTransaction.user_id);

    // Only the transition INTO grace (not already 'grace') sets the 48h
    // clock — without this guard, every further failed retry while already
    // in grace pushed grace_period_ends_at out another 48h from now, so a
    // user who keeps retrying and failing never actually reaches the
    // 48-hour cutoff and is never suspended by the hourly job.
    if (newFailedCount >= 2 && currentSubscription.status !== 'grace') {
        const graceEndsAt = new Date(Date.now() + SUBSCRIPTION_CONFIG.GRACE_PERIOD_HOURS * 60 * 60 * 1000);
        await subscriptionRepository.setGracePeriod(currentSubscription.id, graceEndsAt, paymentTransaction.user_id);

        await notificationService.notifyUser({
            userId: paymentTransaction.user_id,
            companyId: paymentTransaction.company_id,
            type: 'SUBSCRIPTION_GRACE',
            title: 'Membership in grace period',
            message: `Your last ${newFailedCount} renewal attempts failed. You can still view everything, but sending requests and messages is paused until ${format(graceEndsAt, 'dd MMM yyyy, h:mm a')} unless you renew sooner.`,
            data: { subscription_id: currentSubscription.id, grace_period_ends_at: graceEndsAt }
        });
    }
};

/** Called from Razorpay's payment.failed webhook — see applyPaymentFailureEscalation above. */
const markTransactionFailedFromWebhook = async ({ gatewayOrderId, failureReason, gatewayPaymentId }) => {
    const paymentTransaction = await subscriptionPaymentTransactionRepository.findByGatewayOrderId(gatewayOrderId);
    if (!paymentTransaction || paymentTransaction.status !== 'pending') return;
    await applyPaymentFailureEscalation(paymentTransaction, failureReason, gatewayPaymentId);
};

/**
 * Reconciliation job (BRDG098) — a transaction that's still 'pending' long
 * after creation got neither a webhook delivery nor a client-reported
 * dismiss/decline (e.g. the server was unreachable at that exact moment, or
 * the browser tab closed/crashed mid-payment). Left alone, it would show as
 * "pending" in invoice history forever.
 *
 * Deliberately does NOT call applyPaymentFailureEscalation (no "Payment
 * failed" notification, no grace-period escalation) — a stale row here could
 * just as easily be a renewal checkout the user opened and walked away from
 * without ever attempting a payment (createCheckoutOrder creates the
 * 'pending' row the moment checkout opens, before any attempt). Treating
 * every one of those as a declined renewal would be the exact bug BRDG105
 * exists to avoid, except at the scale of a whole abandoned-checkout cohort
 * instead of one dismiss click — two abandoned renewal opens could wrongly
 * push a paying member into grace. Marked 'cancelled' (markCancelled), same
 * as a voluntary checkout dismiss, and silently — if this was actually a
 * genuinely failed/abandoned payment, nothing is lost by staying quiet about
 * it; a real decline still gets its own notification via the webhook or the
 * client-reported path, whichever fires. `cancelled` also stays in
 * findPendingByGatewayOrderId's allowlist, so a genuinely late success
 * (e.g. slow UPI collect) still verifies/activates correctly after this runs.
 * Called from subscriptionJobs.js on the same hourly cadence as the other
 * subscription-maintenance jobs.
 *
 * Also cancels the transaction's linked user_subscription row if it's still
 * 'pending' — createCheckoutOrder creates that row the moment checkout
 * opens, but nothing on the decline/dismiss paths ever resolves it (see
 * claude_pr_reports/bug-admin-member-status-and-orphaned-pending-subscriptions.md,
 * Bug B), so without this step it stayed 'pending' forever even after this
 * job cancelled its transaction. The `status: 'pending'` guard on the
 * subscription update means this is a no-op if that row already resolved
 * some other way (e.g. a late webhook activated it first).
 *
 * Both writes run in one DB transaction per row: if the subscription update
 * failed after the transaction update had already committed on its own,
 * the payment would no longer be 'pending' and findStalePendingTransactions
 * would never pick that row up again — leaving the subscription orphaned
 * at 'pending' forever, the exact bug this job exists to fix. Committing
 * both together means a failure rolls both back, so the row stays 'pending'
 * and gets retried on the next hourly run instead.
 */
const expireStalePendingTransactions = async () => {
    const cutoff = new Date(Date.now() - SUBSCRIPTION_CONFIG.STALE_PENDING_TIMEOUT_MINUTES * 60 * 1000);
    const stale = await subscriptionPaymentTransactionRepository.findStalePendingTransactions(cutoff);

    let expiredCount = 0;
    for (const paymentTransaction of stale) {
        // Per-row try/catch — one bad row must never abort the rest of the batch.
        try {
            const rowTransaction = await sequelize.transaction();
            try {
                const updatedCount = await subscriptionPaymentTransactionRepository.markCancelled(
                    paymentTransaction.id,
                    {
                        reason: 'Timed out — no confirmation received',
                        updatedById: paymentTransaction.user_id
                    },
                    { transaction: rowTransaction }
                );
                if (updatedCount) {
                    await subscriptionRepository.markPendingSubscriptionCancelled(
                        paymentTransaction.user_subscription_id,
                        paymentTransaction.user_id,
                        { transaction: rowTransaction }
                    );
                }
                await rowTransaction.commit();
                if (updatedCount) expiredCount += 1;
            } catch (rowError) {
                await rowTransaction.rollback();
                throw rowError;
            }
        } catch (rowError) {
            errorLogger.error(rowError);
        }
    }
    return expiredCount;
};

/**
 * Dispatches a verified webhook event to the right handler. Unknown event
 * types are recorded (by the caller) but otherwise ignored.
 */
const processRazorpayEvent = async (eventType, payload) => {
    switch (eventType) {
        case 'payment.captured': {
            const paymentEntity = payload.payload?.payment?.entity;
            if (!paymentEntity?.order_id) return;
            await activateTransactionFromWebhook({
                gatewayOrderId: paymentEntity.order_id,
                gatewayPaymentId: paymentEntity.id,
                paymentMethod: paymentEntity.method ?? null
            });
            return;
        }
        case 'order.paid': {
            const orderEntity = payload.payload?.order?.entity;
            const paymentEntity = payload.payload?.payment?.entity;
            if (!orderEntity?.id) return;
            await activateTransactionFromWebhook({
                gatewayOrderId: orderEntity.id,
                gatewayPaymentId: paymentEntity?.id ?? null,
                paymentMethod: paymentEntity?.method ?? null
            });
            return;
        }
        case 'payment.failed': {
            const paymentEntity = payload.payload?.payment?.entity;
            if (!paymentEntity?.order_id) return;
            await markTransactionFailedFromWebhook({
                gatewayOrderId: paymentEntity.order_id,
                failureReason: paymentEntity.error_description ?? 'Payment failed',
                gatewayPaymentId: paymentEntity.id ?? null
            });
            return;
        }
        default:
            return;
    }
};

/**
 * Verifies the X-Razorpay-Signature over the raw request body, persists the
 * delivery (deduped on a synthesized event id so retries don't double-process),
 * and dispatches it to processRazorpayEvent.
 *
 * Returns 400 for a bad signature (Razorpay won't retry those), 200 once the
 * event is durably recorded and processed (or was already a duplicate), and
 * 500 if processing itself throws — so Razorpay retries and we get another
 * attempt against the same stored-but-unprocessed row next delivery.
 */
const handleRazorpayWebhook = async ({ rawBody, signature }) => {
    try {
        if (!razorpayWebhookSecret) {
            // Fail closed with a clear cause, instead of relying on createHmac's
            // uncaught throw (which would still reject the request, but as an
            // opaque 500 rather than a deliberate "misconfigured" signal).
            errorLogger.error(new Error('RAZORPAY_WEBHOOK_SECRET is not configured'));
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_SIGNATURE_INVALID,
                statusCode: 400
            });
        }

        // express.raw() only gives a Buffer for a matching content-type; an empty
        // body or the wrong content-type otherwise leaves this as the default `{}`
        // from the regular json() parser, which createHmac.update would throw on
        // (an object, not a string/Buffer) — treated the same as a bad signature
        // (400) rather than an uncaught throw surfacing as a 500.
        if (!Buffer.isBuffer(rawBody)) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_SIGNATURE_INVALID,
                statusCode: 400
            });
        }

        const expectedSignature = crypto.createHmac('sha256', razorpayWebhookSecret).update(rawBody).digest('hex');

        if (!signature || !safeCompareSignatures(expectedSignature, signature)) {
            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_SIGNATURE_INVALID,
                statusCode: 400
            });
        }

        const payload = JSON.parse(rawBody.toString('utf8'));
        const eventType = payload.event;
        const entityId = payload.payload?.payment?.entity?.id ?? payload.payload?.order?.entity?.id ?? 'unknown';
        // Deterministic per actual event occurrence — retried deliveries of the
        // same event carry the same entity id + created_at, so this collapses them.
        const eventId = `${eventType}:${entityId}:${payload.created_at}`;

        let webhookEventRow = await razorpayWebhookEventRepository.findByEventId(eventId);

        if (webhookEventRow?.processed_at) {
            return ServiceResponse.success({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_DUPLICATE,
                statusCode: 200
            });
        }

        if (!webhookEventRow) {
            try {
                webhookEventRow = await razorpayWebhookEventRepository.createEvent(eventId, eventType, payload);
            } catch (createError) {
                // Two near-simultaneous retries of the same delivery can both pass
                // the findByEventId check above and then race on the unique
                // constraint here — exactly the case the repository's own comment
                // says callers must handle. Re-fetch instead of letting this 500
                // (which would otherwise make Razorpay retry a delivery that was
                // actually received fine).
                if (createError.name !== 'SequelizeUniqueConstraintError') throw createError;
                webhookEventRow = await razorpayWebhookEventRepository.findByEventId(eventId);
                if (webhookEventRow?.processed_at) {
                    return ServiceResponse.success({
                        message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_DUPLICATE,
                        statusCode: 200
                    });
                }
            }
        }

        try {
            await processRazorpayEvent(eventType, payload);
            await razorpayWebhookEventRepository.markProcessed(webhookEventRow.id);

            return ServiceResponse.success({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_PROCESSED,
                statusCode: 200
            });
        } catch (processError) {
            errorLogger.error(processError);
            await razorpayWebhookEventRepository.markError(webhookEventRow.id, processError.message);

            return ServiceResponse.error({
                message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_PROCESSING_FAILED,
                statusCode: 500
            });
        }
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({
            message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_PROCESSING_FAILED,
            statusCode: 500
        });
    }
};

/**
 * Write-action gate (FRD §3.4/§3.9 grace-period read-only lock) — call this
 * from any endpoint that creates/sends something (connection requests,
 * deal-room messages) before the action is performed. Returns
 * { restricted: false } for everyone else (no subscription at all, active,
 * expired, cancelled — those are unaffected and keep today's free-tier
 * behavior), or { restricted: true, status, message } for 'grace'/'suspended'.
 */
const checkWriteRestriction = async ({ userId, companyId }) => {
    const subscription = await subscriptionRepository.findRestrictedSubscription(userId, companyId);

    if (!subscription) return { restricted: false };

    const message =
        subscription.status === 'suspended'
            ? SUBSCRIPTION_MESSAGES.SUBSCRIPTION_EXPIRED
            : 'Your membership is in a grace period after a failed renewal payment — renew to send requests or messages again.';

    return { restricted: true, status: subscription.status, message };
};

/**
 * Records a paywall-prompt impression (FRD §3.5.2, S39 — "is logged for
 * admin reporting") — fire-and-forget from the frontend whenever the modal
 * is shown to a gated user, so the admin revenue tile can report how often
 * each action is turning non-members away.
 */
const logPaywallPrompt = async ({ userId, companyId, action }) => {
    try {
        await paywallPromptLogRepository.create({ user_id: userId, company_id: companyId, action });
        return ServiceResponse.success({ message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYWALL_PROMPT_LOGGED, statusCode: 201 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYWALL_PROMPT_LOG_FAILED, statusCode: 500 });
    }
};

module.exports = {
    getPlans,
    selectPlan,
    getUserSubscription,
    findActivePrememiumSubscription,
    findRunningTrialSubscription,
    createCheckoutOrder,
    verifyCheckoutPayment,
    markCheckoutFailed,
    expireStalePendingTransactions,
    getInvoices,
    getInvoiceDetail,
    cancelSubscription,
    reactivateSubscription,
    handleRazorpayWebhook,
    checkWriteRestriction,
    getReferralOverview,
    createTrialOnApproval,
    logPaywallPrompt
};