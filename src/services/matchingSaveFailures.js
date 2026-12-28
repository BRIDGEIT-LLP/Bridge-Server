'use strict';

/**
 * Counts matching saves that failed, per day (India time), so gaps in the data can be seen. The
 * member is never told, because these saves must not get in the way of what they were doing.
 * Each failure is also a "[matching-save-failed]" line in the error log. The counts are in
 * Redis and not in the database, which may be what failed.
 */

const { errorLogger } = require('../configs/logger');

const KEEP_SECONDS = 90 * 24 * 60 * 60;
const READ_TIMEOUT_MS = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Loaded on first use: requiring it opens a connection.
const redis = () => require('../configs/redis');
const dayOf = (date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const keyOf = (day) => `matching:save_failures:${day}`;

/**
 * @param {'event'|'suggestion'|'link'} kind  what was not saved; 'link' is an event saved without its suggestion
 */
const recordSaveFailure = async (kind, error) => {
    errorLogger.error(`[matching-save-failed] ${kind}: ${error?.name}: ${error?.message}\n${error?.stack}`);
    try {
        const key = keyOf(dayOf(new Date()));
        await redis().incr(key);
        await redis().expire(key, KEEP_SECONDS);
    } catch (redisError) {
        errorLogger.error(redisError);
    }
};

/** The last `days` days, today first: [{ day, count }]. Null when Redis does not answer. */
const dailyCounts = async (days, now = new Date()) => {
    let timer;
    try {
        const list = Array.from({ length: days }, (_, i) => dayOf(new Date(now.getTime() - i * DAY_MS)));
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Redis did not answer in time')), READ_TIMEOUT_MS);
        });
        const counts = await Promise.race([Promise.all(list.map((day) => redis().get(keyOf(day)))), timeout]);
        return list.map((day, i) => ({ day, count: Number(counts[i]) || 0 }));
    } catch (error) {
        errorLogger.error(error);
        return null;
    } finally {
        clearTimeout(timer);
    }
};

module.exports = { recordSaveFailure, dailyCounts };
