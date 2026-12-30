'use strict';

const { Op } = require('sequelize');
const { UserSubscription, SubscriptionPlan, User, SubscriptionPaymentTransaction, SubscriptionAdminAction, CompanyUserRole, CompanyRoleMaster, SubscriptionHistory, sequelize } = require('../models');

// Every write to user_subscription goes through one of the two helpers below, so
// that a subscription_history row is saved with it, in the same transaction.
const inTransaction = (transaction, work) => (transaction ? work(transaction) : sequelize.transaction(work));

const recordHistory = (subscriptions, { changedBy, reason, transaction }) => SubscriptionHistory.bulkCreate(
    subscriptions.map((s) => ({
        user_subscription_id: s.id,
        status: s.status,
        plan_id: s.plan_id,
        changed_by: changedBy ?? null,
        reason
    })),
    { transaction }
);

const updateWithHistory = (values, where, { changedBy, reason, transaction } = {}) =>
    inTransaction(transaction, async (t) => {
        const [updatedCount, rows] = await UserSubscription.update(values, { where, transaction: t, returning: true });
        if (updatedCount) await recordHistory(rows, { changedBy, reason, transaction: t });
        return updatedCount;
    });

/**
 * Creates a new user_subscription row inside a sequelize transaction.
 */
const createSubscription = async (subscriptionData, { transaction, changedBy } = {}) => {
    return await inTransaction(transaction, async (t) => {
        const created = await UserSubscription.create(subscriptionData, { transaction: t });
        await recordHistory([created], {
            changedBy: changedBy ?? subscriptionData.created_by,
            reason: 'Subscription created',
            transaction: t
        });
        return created;
    });
};

/**
 * Returns the active (non-expired, non-deleted) subscription for a user+company,
 * including the joined plan details.
 */
const getActiveSubscription = async (userId, companyId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: 'active',
            is_deleted: false
        },
        include: [
            {
                model: SubscriptionPlan,
                as: 'plan',
                attributes: ['id', 'plan_name', 'plan_benefits', 'validity_days']
            }
        ]
    });
};

/**
 * The subscription the membership screen (S31/S40/S41) should render,
 * whatever state it's in — unlike getActiveSubscription (status==='active'
 * only), this also surfaces 'grace' (read-only lock) and 'suspended'
 * (membership ended) so the UI can show the right banner/CTA instead of
 * falling through to "no subscription" and showing the plan picker.
 * Deliberately excludes 'pending' (an in-flight/abandoned checkout order,
 * not a real current cycle) and 'cancelled' (fully ended, user should see
 * the plan picker again).
 */
const findCurrentSubscription = async (userId, companyId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['active', 'trial', 'grace', 'suspended'] },
            is_deleted: false
        },
        order: [['created_at', 'DESC']],
        include: [
            {
                model: SubscriptionPlan,
                as: 'plan',
                attributes: ['id', 'plan_name', 'plan_benefits', 'validity_days']
            }
        ]
    });
};

/**
 * Marks any existing active/trial/grace/suspended subscriptions for a
 * user+company as 'cancelled' before activating a new one. Includes
 * 'suspended' so a user who renews after being fully locked out still gets
 * that old row closed out — without this, the old 'suspended' row would
 * stay behind and findRestrictedSubscription would keep blocking their
 * writes even though they just paid (the exact bug the code review flagged:
 * renewal never actually clears the block). Includes 'grace' and 'trial' for
 * the same reason (a renewal mid-grace, or converting from trial, must
 * close the old row out too), so there's never more than one non-cancelled
 * row per user+company after this runs. Runs inside the caller's transaction.
 */
const cancelActiveSubscriptions = async (userId, companyId, cancelledById, { transaction } = {}) => {
    const updatedCount = await updateWithHistory(
        {
            status: 'cancelled',
            updated_at: new Date(),
            updated_by: cancelledById
        },
        {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['active', 'trial', 'grace', 'suspended'] },
            is_deleted: false
        },
        { changedBy: cancelledById, reason: 'Replaced by a new subscription', transaction }
    );
    return updatedCount;
};

/**
 * The user's current active-OR-grace subscription — used by the webhook
 * failure path to find the renewal cycle to escalate. Using
 * getActiveSubscription (status==='active' only) there meant a 3rd+
 * consecutive failure against a subscription already in 'grace' was
 * invisible to the escalation check, since it only ever looked for
 * 'active'. Deliberately excludes 'suspended' — once a subscription is
 * fully suspended there's nothing left to escalate.
 */
const findActiveOrGraceSubscription = async (userId, companyId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['active', 'grace'] },
            is_deleted: false
        }
    });
};

/**
 * The subscription a write-gate should block on — a current paid cycle that
 * has fallen into 'grace' (read-only lock, FRD §3.4) or 'suspended' (full
 * lock, past the grace window). A row with no subscription or an 'active'
 * one is unaffected — this only ever adds a restriction, never removes one.
 */
const findRestrictedSubscription = async (userId, companyId) => {
    return await UserSubscription.findOne({
        where: {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['grace', 'suspended'] },
            is_deleted: false
        }
    });
};

/**
 * Marks a single 'pending' user_subscription row 'cancelled' — used by the
 * stale-pending reconciliation job (BRDG098) right after it cancels that
 * row's payment_transaction, so an abandoned/declined/timed-out checkout
 * doesn't leave its subscription row stuck at 'pending' forever (it was
 * never otherwise resolved — see subscriptionService.js's
 * expireStalePendingTransactions). The `status: 'pending'` guard means this
 * is a no-op if the row already resolved some other way (e.g. a late
 * webhook activated it) between the transaction being cancelled and this
 * call running.
 */
const markPendingSubscriptionCancelled = async (subscriptionId, cancelledById, { transaction } = {}) => {
    const updatedCount = await updateWithHistory(
        {
            status: 'cancelled',
            updated_at: new Date(),
            updated_by: cancelledById
        },
        {
            id: subscriptionId,
            status: 'pending',
            is_deleted: false
        },
        { changedBy: cancelledById, reason: 'Checkout not completed', transaction }
    );
    return updatedCount;
};

/**
 * Fetch a user_subscription row by its primary key, optionally within a transaction.
 */
const findSubscriptionById = async (subscriptionId, { transaction } = {}) => {
    return await UserSubscription.findOne({
        where: { id: subscriptionId, is_deleted: false },
        transaction
    });
};

/**
 * Flips a pending subscription to active after a verified payment, resetting the
 * failure/grace tracking columns. Runs inside the caller's transaction.
 */
const activateSubscription = async (subscriptionId, updatedById, { transaction } = {}) => {
    const updatedCount = await updateWithHistory(
        {
            status: 'active',
            failed_attempt_count: 0,
            grace_period_ends_at: null,
            updated_at: new Date(),
            updated_by: updatedById
        },
        { id: subscriptionId },
        { changedBy: updatedById, reason: 'Payment verified', transaction }
    );
    return updatedCount;
};

/**
 * Flags the active subscription to stop renewing at period end (Interpretation A —
 * access continues until end_date, no immediate cutoff, no prorated refund).
 */
const setCancelAtPeriodEnd = async (subscriptionId, updatedById) => {
    const updatedCount = await updateWithHistory(
        {
            cancel_at_period_end: true,
            auto_renew: false,
            updated_at: new Date(),
            updated_by: updatedById
        },
        { id: subscriptionId },
        { changedBy: updatedById, reason: 'Cancellation requested' }
    );
    return updatedCount;
};

/**
 * Undoes a pending cancellation — flips cancel_at_period_end/auto_renew back,
 * so the subscription keeps renewing. Only meaningful while status is still
 * 'active' (the period hasn't ended yet); the caller checks that first.
 */
const clearCancelAtPeriodEnd = async (subscriptionId, updatedById) => {
    const updatedCount = await updateWithHistory(
        {
            cancel_at_period_end: false,
            auto_renew: true,
            updated_at: new Date(),
            updated_by: updatedById
        },
        { id: subscriptionId },
        { changedBy: updatedById, reason: 'Cancellation withdrawn' }
    );
    return updatedCount;
};

/**
 * Increments the consecutive-failure counter for a subscription and returns
 * the new count. Runs outside any caller transaction — a failed webhook
 * delivery shouldn't be blocked by an unrelated DB transaction elsewhere.
 */
const incrementFailedAttempt = async (subscriptionId, updatedById) => {
    await UserSubscription.increment('failed_attempt_count', {
        by: 1,
        where: { id: subscriptionId }
    });
    const updated = await UserSubscription.findOne({ where: { id: subscriptionId } });
    await UserSubscription.update(
        { updated_by: updatedById, updated_at: new Date() },
        { where: { id: subscriptionId } }
    );
    return updated?.failed_attempt_count ?? null;
};

/**
 * Soft-locks a subscription into the grace period (FRD §3.4/§3.9) — access
 * continues, but write actions (connection requests, deal-room messages) are
 * blocked until either a successful renewal or the scheduled job suspends it.
 */
const setGracePeriod = async (subscriptionId, graceEndsAt, updatedById) => {
    const updatedCount = await updateWithHistory(
        {
            status: 'grace',
            grace_period_ends_at: graceEndsAt,
            updated_at: new Date(),
            updated_by: updatedById
        },
        { id: subscriptionId },
        { changedBy: updatedById, reason: 'Payment failed, grace period started' }
    );
    return updatedCount;
};

/**
 * Pushes a subscription's end_date out by the given number of days — the
 * referral credit's "your next month free" (FRD §3.7): the referrer's
 * current cycle simply runs longer, rather than minting a separate free
 * period to track.
 */
const extendEndDate = async (subscriptionId, extraDays, { transaction, updatedBy } = {}) => {
    const subscription = await UserSubscription.findOne({ where: { id: subscriptionId }, transaction });
    if (!subscription) return null;
    // Extends from max(now, current end_date), not blindly from the stored
    // end_date — admin "extend trial" can target a trial whose end_date has
    // already passed but the expiry job hasn't caught up to yet. Extending
    // from that stale past date would grant fewer days than requested (e.g.
    // a trial that lapsed 5 days ago, extended by 7, would land 2 days from
    // now instead of 7).
    const now = new Date();
    const base = subscription.end_date > now ? new Date(subscription.end_date) : now;
    const newEndDate = new Date(base);
    newEndDate.setDate(newEndDate.getDate() + extraDays);
    await updateWithHistory(
        { end_date: newEndDate, updated_at: new Date(), ...(updatedBy && { updated_by: updatedBy }) },
        { id: subscriptionId },
        { changedBy: updatedBy, reason: 'End date extended', transaction }
    );
    return newEndDate;
};

/**
 * Whether this user+company has ever had any subscription row at all —
 * guards the auto-trial-on-KYC-approval hook (FRD §3.5/Phase 9) so a
 * re-approval, or a company that already has real subscription history,
 * never gets a trial row stapled on top.
 */
const hasAnySubscription = async (userId, companyId, { transaction } = {}) => {
    const count = await UserSubscription.count({
        where: { user_id: userId, company_id: companyId, is_deleted: false },
        transaction
    });
    return count > 0;
};

/**
 * The user's current 'trial' subscription, if any — admin "extend trial"
 * extends this one instead of creating a duplicate.
 */
const findTrialSubscription = async (userId, companyId) => {
    return await UserSubscription.findOne({
        where: { user_id: userId, company_id: companyId, status: 'trial', is_deleted: false }
    });
};

/**
 * The user's Discovery trial row, if they ever had one — regardless of its
 * *current* status. Converting from trial to a paid plan flips this row's
 * status to 'cancelled' (cancelActiveSubscriptions runs ahead of
 * activateSubscription on checkout), the same status a real cancellation
 * uses, so `status: 'trial'` alone stops finding it the moment a user
 * converts. A trial row is identified structurally instead: createTrialOnApproval
 * creates it directly, never through checkout, so unlike every real
 * purchase/renewal attempt (even a failed or still-pending one), it never has
 * a linked payment_transactions row.
 *
 * "No payment transaction" alone isn't quite enough, though: an admin's
 * "Activate" action (adminSubscriptionService.activateSubscription ->
 * subscriptionService.selectPlan) also creates a subscription row directly,
 * with status 'active' and no transaction — if that row is later cancelled
 * (e.g. the user independently buys a real plan afterward), it would also
 * match "status cancelled + zero transactions" and get wrongly shown as a
 * "Discovery Trial". That admin action is logged as a SubscriptionAdminAction
 * row with action 'MANUAL_ACTIVATE', so those rows are excluded explicitly.
 * (The 'EXTEND_TRIAL' admin action is NOT excluded — that one genuinely
 * extends a real trial, so it should still count as one.)
 */
const findEverTrialSubscription = async (userId, companyId) => {
    const candidates = await UserSubscription.findAll({
        where: {
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['trial', 'cancelled'] },
            is_deleted: false
        },
        include: [
            {
                model: SubscriptionPaymentTransaction,
                as: 'payment_transactions',
                attributes: ['id'],
                required: false
            }
        ],
        order: [['created_at', 'ASC']]
    });
    const withoutPayment = candidates.filter((row) => row.payment_transactions.length === 0);
    if (withoutPayment.length === 0) return null;

    const manualActivations = await SubscriptionAdminAction.findAll({
        where: {
            user_subscription_id: { [Op.in]: withoutPayment.map((row) => row.id) },
            action: 'MANUAL_ACTIVATE'
        },
        attributes: ['user_subscription_id']
    });
    const manuallyActivatedIds = new Set(manualActivations.map((a) => a.user_subscription_id));

    return withoutPayment.find((row) => !manuallyActivatedIds.has(row.id)) ?? null;
};

/**
 * Every subscription in the system, newest first, with the plan + owning
 * user/company joined in — backs the admin subscription list (no
 * server-side filtering/pagination, per this codebase's existing admin-list
 * convention of returning everything and filtering client-side).
 */
const listAllSubscriptions = async () => {
    return await UserSubscription.findAll({
        where: { is_deleted: false },
        include: [
            { model: SubscriptionPlan, as: 'plan', attributes: ['id', 'plan_name', 'plan_code'] },
            { model: User, as: 'user', attributes: ['id', 'first_name', 'last_name', 'organization_name', 'company_email'] }
        ],
        order: [['created_at', 'DESC']]
    });
};

/**
 * All subscriptions whose grace window has expired with no successful
 * renewal — the scheduled job flips these to 'suspended'.
 */
const findExpiredGraceSubscriptions = async () => {
    return await UserSubscription.findAll({
        where: {
            status: 'grace',
            grace_period_ends_at: { [Op.lte]: new Date() },
            is_deleted: false
        }
    });
};

/**
 * Flips an expired-grace subscription to 'suspended' (full lock — Phase 6's
 * "membership ended" screen reads this state).
 */
/**
 * `status: 'grace'` in the WHERE guards against the gap between the cron
 * job's SELECT (findExpiredGraceSubscriptions) and this UPDATE — if the user
 * renews in that window, their subscription is already back to 'active' and
 * this becomes a no-op (0 rows updated) instead of clobbering a just-paid
 * renewal back into 'suspended'.
 */
const suspendSubscription = async (subscriptionId) => {
    const updatedCount = await updateWithHistory(
        {
            status: 'suspended',
            updated_at: new Date()
        },
        { id: subscriptionId, status: 'grace' },
        { reason: 'Grace period ended' }
    );
    return updatedCount;
};

/**
 * Every 'active' or 'trial' subscription whose end_date has already passed
 * with no renewal — the scheduled job flips these to 'expired'. Without
 * this, a trial (or a cancel_at_period_end=true subscription) keeps
 * granting access forever past its own end_date, since nothing else ever
 * revisits a subscription once it's 'active'/'trial'.
 */
const findEndedSubscriptions = async () => {
    return await UserSubscription.findAll({
        where: {
            status: { [Op.in]: ['active', 'trial'] },
            end_date: { [Op.lte]: new Date() },
            is_deleted: false
        }
    });
};

/**
 * Flips an ended subscription (past end_date, never renewed) to 'expired'.
 */
/**
 * Same race guard as suspendSubscription above — `status IN ('active','trial')`
 * means a renewal landing between findEndedSubscriptions' SELECT and this
 * UPDATE (which flips the row to something other than active/trial) makes
 * this a no-op instead of expiring a subscription the user just paid for.
 */
const expireSubscription = async (subscriptionId) => {
    const updatedCount = await updateWithHistory(
        { status: 'expired', updated_at: new Date() },
        { id: subscriptionId, status: { [Op.in]: ['active', 'trial'] } },
        { reason: 'End date reached' }
    );
    return updatedCount;
};

/**
 * Active (not already cancelled-at-period-end) subscriptions whose end_date
 * falls on the given calendar day — backs the 3-day/1-day expiry reminders
 * (FRD §3.9). Includes the plan + user for the reminder notification/email.
 */
/**
 * Users currently in their Discovery trial, with the role code the matching engine needs —
 * the audience of the daily AI-match digest.
 */
const findActiveTrialRecipients = async () => {
    const trials = await UserSubscription.findAll({
        where: { status: 'trial', end_date: { [Op.gt]: new Date() }, is_deleted: false },
        attributes: ['user_id', 'company_id']
    });
    const recipients = [];
    for (const trial of trials) {
        const userRole = await CompanyUserRole.findOne({
            where: { user_id: trial.user_id, company_id: trial.company_id, is_deleted: false },
            include: [{ model: CompanyRoleMaster, as: 'role', attributes: ['role_code'] }],
            order: [['is_default_role', 'DESC']]
        });
        if (userRole?.role?.role_code) {
            recipients.push({ userId: trial.user_id, companyId: trial.company_id, roleCode: userRole.role.role_code });
        }
    }
    return recipients;
};

const findSubscriptionsExpiringOn = async (targetDate) => {
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    return await UserSubscription.findAll({
        where: {
            // 'trial' included too — a trial ending soon needs the same
            // "becomes locked out in N days" reminder as a paid renewal, and
            // without it the entire trial cohort (this feature's whole first
            // touchpoint) never got a reminder at all.
            status: { [Op.in]: ['active', 'trial'] },
            cancel_at_period_end: false,
            end_date: { [Op.between]: [startOfDay, endOfDay] },
            is_deleted: false
        },
        include: [
            {
                model: SubscriptionPlan,
                as: 'plan',
                attributes: ['plan_name']
            }
        ]
    });
};

module.exports = {
    createSubscription,
    getActiveSubscription,
    findCurrentSubscription,
    cancelActiveSubscriptions,
    findRestrictedSubscription,
    findSubscriptionById,
    activateSubscription,
    setCancelAtPeriodEnd,
    clearCancelAtPeriodEnd,
    extendEndDate,
    incrementFailedAttempt,
    setGracePeriod,
    findExpiredGraceSubscriptions,
    suspendSubscription,
    findSubscriptionsExpiringOn,
    findActiveTrialRecipients,
    findTrialSubscription,
    findEverTrialSubscription,
    listAllSubscriptions,
    hasAnySubscription,
    findActiveOrGraceSubscription,
    findEndedSubscriptions,
    expireSubscription,
    markPendingSubscriptionCancelled
};