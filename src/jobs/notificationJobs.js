'use strict';

const cron = require('node-cron');
const { format } = require('date-fns');
const notificationService = require('../services/notificationService');
const notificationEvents = require('../services/notificationEvents');
const connectionRepository = require('../repositories/connectionRepository');
const subscriptionRepository = require('../repositories/subscriptionRepository');
const matchingService = require('../matching/matchingService');
const { errorLogger } = require('../configs/logger');

const DEFERRED_REMINDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const purgeOldNotifications = async () => {
    try {
        const count = await notificationService.purgeOldNotifications();
        if (count > 0) {
            console.info(`[notificationJobs] Purged ${count} read notification(s) past retention.`);
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Requests a member deferred 7+ days ago and still hasn't answered (BRD §17 event 12).
 * Delivered once per request — the (once) dedupe key survives the job running again.
 */
const sendDeferredRequestReminders = async () => {
    try {
        const due = await connectionRepository.findDeferredBefore(new Date(Date.now() - DEFERRED_REMINDER_DAYS * DAY_MS));
        for (const connection of due) {
            await notificationEvents.deferredRequestReminder(connection);
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

/**
 * Daily AI-match preview for Discovery (trial) users (BRD §17 event 31). Runs the same
 * matching pipeline the Introductions screen uses, once per user, and notifies only when
 * there is something to preview. One failing user never stops the batch.
 */
const sendAiMatchPreviews = async () => {
    try {
        const recipients = await subscriptionRepository.findActiveTrialRecipients();
        const dayKey = format(new Date(), 'yyyy-MM-dd');
        for (const { userId, companyId, roleCode } of recipients) {
            try {
                const result = await matchingService.getMatches(userId, roleCode);
                const matchCount = result.success ? (result.data?.matches?.length ?? 0) : 0;
                if (matchCount > 0) {
                    // AI-match preview notification is turned off for now.
                    // await notificationEvents.aiMatchPreview({ userId, companyId, matchCount, dayKey });
                }
            } catch (rowError) {
                errorLogger.error(rowError);
            }
        }
    } catch (error) {
        errorLogger.error(error);
    }
};

const registerNotificationJobs = () => {
    // Daily at 03:00 — keeps the notification table (and the list query) small.
    cron.schedule('0 3 * * *', purgeOldNotifications);
    // Daily at 09:30 — a week-old deferral doesn't need finer granularity.
    cron.schedule('30 9 * * *', sendDeferredRequestReminders);
    // Daily at 08:00 IST, per the notification matrix.
    cron.schedule('0 8 * * *', sendAiMatchPreviews, { timezone: 'Asia/Kolkata' });
    console.info('[notificationJobs] Registered retention purge (03:00), deferred-request reminders (09:30) and AI-match previews (08:00 IST).');
};

module.exports = { registerNotificationJobs, purgeOldNotifications, sendDeferredRequestReminders, sendAiMatchPreviews };
