'use strict';

const cron = require('node-cron');
const connectionRepository = require('../repositories/connectionRepository');
const matchingOutcomeEvents = require('../services/matchingOutcomeEvents');
const matchingSaveFailures = require('../services/matchingSaveFailures');
const { errorLogger } = require('../configs/logger');

// How far back each run looks, so days the server was down are caught up.
const LOOK_BACK_MS = 60 * 24 * 60 * 60 * 1000;

/** Logs a no_reply event for every request that went 7 days without being accepted or declined. */
const logUnansweredRequests = async (now = new Date()) => {
    try {
        const connections = await connectionRepository.findUnansweredAfter({
            openForMs: matchingOutcomeEvents.NO_REPLY_AFTER_MS,
            sentAfter: new Date(now.getTime() - LOOK_BACK_MS),
            sentBefore: new Date(now.getTime() - matchingOutcomeEvents.NO_REPLY_AFTER_MS)
        });
        const count = await matchingOutcomeEvents.logNoReplies(connections);
        if (count > 0) {
            console.info(`[matchingJobs] Logged ${count} request(s) with no reply after 7 days.`);
        }
        return count;
    } catch (error) {
        errorLogger.error(error);
        return 0;
    }
};

/** Writes yesterday's number of failed matching saves to the error log, when there were any. */
const reportSaveFailures = async () => {
    const days = await matchingSaveFailures.dailyCounts(2);
    if (days && days[1].count > 0) {
        errorLogger.error(`[matching-save-failed] ${days[1].count} matching event or suggestion save(s) failed on ${days[1].day}`);
    }
};

const registerMatchingJobs = () => {
    // Daily at 02:30. Each event is dated when the 7 days ran out, not when the job ran.
    cron.schedule('30 2 * * *', () => logUnansweredRequests());
    // Daily at 00:10 IST, the time zone the failures are counted in.
    cron.schedule('10 0 * * *', () => reportSaveFailures(), { timezone: 'Asia/Kolkata' });
    console.info('[matchingJobs] Registered no-reply logging (02:30) and the failed-save report (00:10 IST).');
};

module.exports = { registerMatchingJobs, logUnansweredRequests, reportSaveFailures };
