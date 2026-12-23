'use strict';

const cron = require('node-cron');
const { addDays, format } = require('date-fns');
const subscriptionRepository = require('../repositories/subscriptionRepository');
const subscriptionService = require('../services/subscriptionService');
const notificationService = require('../services/notificationService');
const { errorLogger } = require('../configs/logger');

/**
 * Grace → suspended (FRD §3.4): a subscription that's been in 'grace' for
 * 48h with no successful renewal loses access entirely. Run frequently
 * enough that the 48h cutoff feels prompt, not exact-to-the-second.
 */
const suspendExpiredGraceSubscriptions = async () => {
    try {
        const expired = await subscriptionRepository.findExpiredGraceSubscriptions();
        let suspendedCount = 0;

        for (const subscription of expired) {
            // Per-row try/catch — one failing row (bad data, a transient DB
            // hiccup) must not abort the rest of the batch.
            try {
                // suspendSubscription's own WHERE guards against a renewal that
                // landed between findExpiredGraceSubscriptions' SELECT and here —
                // 0 means the row is no longer 'grace' (the user renewed), so
                // sending "your membership is now suspended" would be flatly
                // wrong for someone who just paid.
                const updatedCount = await subscriptionRepository.suspendSubscription(subscription.id);
                if (!updatedCount) continue;

                await notificationService.notifyUser({
                    userId: subscription.user_id,
                    companyId: subscription.company_id,
                    type: 'SUBSCRIPTION_SUSPENDED',
                    title: 'Membership suspended',
                    message: 'Your grace period ended without a successful renewal, so your membership is now suspended. Renew to restore access.',
                    data: { subscription_id: subscription.id }
                });
                suspendedCount += 1;
            } catch (rowError) {
                errorLogger.error(rowError);
            }
        }

        if (suspendedCount > 0) {
            console.info(`[subscriptionJobs] Suspended ${suspendedCount} subscription(s) past their grace period.`);
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Trial/active expiry (FRD §3.5/§3.9) — a subscription whose end_date has
 * passed with no renewal (never attempted, so never failed into grace) just
 * ends. Without this job, a 'trial' or 'active' row keeps granting access
 * forever past its own end_date, since nothing else ever revisits it.
 */
const expireEndedSubscriptions = async () => {
    try {
        const ended = await subscriptionRepository.findEndedSubscriptions();
        let expiredCount = 0;

        for (const subscription of ended) {
            try {
                // Same race guard as suspendSubscription above — 0 means a
                // renewal already moved this row off active/trial, so skip
                // the "your membership expired" notification entirely.
                const updatedCount = await subscriptionRepository.expireSubscription(subscription.id);
                if (!updatedCount) continue;

                await notificationService.notifyUser({
                    userId: subscription.user_id,
                    companyId: subscription.company_id,
                    type: 'SUBSCRIPTION_EXPIRED',
                    title: subscription.status === 'trial' ? 'Your trial has ended' : 'Membership expired',
                    message: subscription.status === 'trial'
                        ? 'Your Discovery trial has ended. Become a member to keep full access.'
                        : 'Your membership period ended without a renewal. Renew to restore access.',
                    data: { subscription_id: subscription.id }
                });
                expiredCount += 1;
            } catch (rowError) {
                errorLogger.error(rowError);
            }
        }

        if (expiredCount > 0) {
            console.info(`[subscriptionJobs] Expired ${expiredCount} subscription(s) past their end date.`);
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Expiry reminders (BRD §17 events 21/23/24/34). Paid memberships are warned 7 and 1
 * day(s) before end_date; Discovery trials 2 days before. Each (subscription, day-mark)
 * is delivered exactly once, so a re-run of the job never duplicates a reminder.
 */
const EXPIRY_REMINDER_DAYS = { active: [7, 1], trial: [2] };

const sendExpiryReminders = async () => {
    try {
        for (const daysAhead of [...new Set(Object.values(EXPIRY_REMINDER_DAYS).flat())]) {
            const targetDate = addDays(new Date(), daysAhead);
            const expiring = await subscriptionRepository.findSubscriptionsExpiringOn(targetDate);

            for (const subscription of expiring) {
                try {
                    const kind = subscription.status === 'trial' ? 'trial' : 'active';
                    if (!EXPIRY_REMINDER_DAYS[kind]?.includes(daysAhead)) continue;

                    const dayWord = daysAhead === 1 ? 'tomorrow' : `in ${daysAhead} days`;
                    const endsOn = format(subscription.end_date, 'dd MMM yyyy');
                    await notificationService.notifyUser({
                        userId: subscription.user_id,
                        companyId: subscription.company_id,
                        type: kind === 'trial' ? 'TRIAL_EXPIRY_REMINDER' : 'SUBSCRIPTION_EXPIRY_REMINDER',
                        title: kind === 'trial' ? `Discovery trial ends ${dayWord}` : `Membership expires ${dayWord}`,
                        message: kind === 'trial'
                            ? `Your Discovery trial ends on ${endsOn}. Become a member to keep full access.`
                            : `Your ${subscription.plan?.plan_name ?? 'membership'} ends on ${endsOn}. Renew to keep uninterrupted access.`,
                        data: { subscription_id: subscription.id, days_ahead: daysAhead },
                        dedupeKey: `expiry-reminder:${subscription.id}:${daysAhead}`,
                        once: true
                    });
                } catch (rowError) {
                    errorLogger.error(rowError);
                }
            }
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Stale-pending reconciliation (BRDG098) — a checkout stuck 'pending' past
 * SUBSCRIPTION_CONFIG.STALE_PENDING_TIMEOUT_MINUTES (no webhook, no
 * client-reported dismiss/decline) gets marked 'cancelled' instead of
 * staying "pending" in invoice history forever. Quiet by design — no
 * notification, no grace-period escalation — since a stale row this old
 * can't be told apart from a renewal checkout the user simply opened and
 * walked away from; see the full reasoning on
 * subscriptionService.expireStalePendingTransactions.
 */
const expireStalePendingTransactions = async () => {
    try {
        const expiredCount = await subscriptionService.expireStalePendingTransactions();
        if (expiredCount > 0) {
            console.info(`[subscriptionJobs] Expired ${expiredCount} stale pending transaction(s).`);
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Registers both jobs on node-cron schedules. Called once from app.js at
 * process startup — this runs inside the same process as the API server,
 * there's no separate worker process in this codebase.
 */
const registerSubscriptionJobs = () => {
    // Hourly — keeps the 48h grace cutoff reasonably prompt without hammering the DB.
    cron.schedule('0 * * * *', suspendExpiredGraceSubscriptions);

    // Hourly too — a trial/active subscription past end_date should stop
    // granting access reasonably promptly, same cadence as the grace cutoff.
    cron.schedule('0 * * * *', expireEndedSubscriptions);

    // Once daily — reminders only need calendar-day granularity.
    cron.schedule('0 9 * * *', sendExpiryReminders);

    // Hourly — same cadence as the grace/expiry jobs; a 30-minute timeout
    // doesn't need tighter polling than that.
    cron.schedule('0 * * * *', expireStalePendingTransactions);

    console.info('[subscriptionJobs] Registered grace-suspend (hourly), expiry (hourly), expiry-reminder (daily 09:00) and stale-pending (hourly) jobs.');
};

module.exports = {
    registerSubscriptionJobs,
    suspendExpiredGraceSubscriptions,
    expireEndedSubscriptions,
    sendExpiryReminders,
    expireStalePendingTransactions
};
