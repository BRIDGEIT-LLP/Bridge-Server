'use strict';

const matchingExportRepository = require('../repositories/matchingExportRepository');
const adminManagementRepository = require('../repositories/adminManagementRepository');
const matchingSaveFailures = require('./matchingSaveFailures');
const { COLUMNS, toExportRow, csvLine } = require('../matching/exportRow');
const { hasExportKey } = require('../matching/exportCode');
const ServiceResponse = require('../utils/ServiceResponse');
const { errorLogger } = require('../configs/logger');
const { ADMIN_ACTIVITY_ACTIONS, ADMIN_MATCHING_EXPORT_MESSAGES: MESSAGES, SUGGESTION_OUTCOMES: OUTCOMES } = require('../utils/constant');

const BATCH_SIZE = 500;
const FAILURE_DAYS = 14;

/**
 * Shown suggestions in the range, a batch at a time, so a large export is never in memory at once.
 * range.now is fixed at the start: suggestions shown later are not included.
 */
async function* shownBatches(range) {
    let cursor = null;
    for (;;) {
        const suggestions = await matchingExportRepository.findShown({ ...range, cursor, limit: BATCH_SIZE });
        if (suggestions.length > 0) {
            yield suggestions;
        }
        if (suggestions.length < BATCH_SIZE) return;
        const last = suggestions.at(-1);
        cursor = { shownAt: last.shown_cursor, id: last.id };
    }
}

async function* exportBatches(range) {
    for await (const suggestions of shownBatches(range)) {
        yield suggestions.map((suggestion) => toExportRow(suggestion, range.now));
    }
}

/** The CSV as text chunks. The byte order mark makes Excel read it as UTF-8. */
async function* csvChunks(range) {
    yield `\uFEFF${csvLine(COLUMNS)}`;
    for await (const rows of exportBatches(range)) {
        yield rows.map((row) => csvLine(COLUMNS.map((column) => row[column]))).join('');
    }
}

const getCounts = async (range) => {
    const [rows, requestsWithoutSuggestion] = await Promise.all([
        matchingExportRepository.countShown(range),
        matchingExportRepository.countRequestsWithoutSuggestion(range)
    ]);
    return { rows, requestsWithoutSuggestion };
};

const getSummary = async (range) => {
    try {
        const [counts, failedSaves] = await Promise.all([getCounts(range), matchingSaveFailures.dailyCounts(FAILURE_DAYS)]);
        return ServiceResponse.success({ message: MESSAGES.SUMMARY_SUCCESS, data: { ...counts, failedSaves }, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: MESSAGES.FAILED, statusCode: 500 });
    }
};

/** Records who exports what. Must succeed before any data is sent. */
const logExport = async ({ adminId, from, to, range }) => {
    await adminManagementRepository.logAdminActivity({
        admin_id: adminId,
        performed_by: adminId,
        action: ADMIN_ACTIVITY_ACTIONS.MATCHING_EXPORTED,
        metadata: { from: from ?? null, to: to ?? null, ...(await getCounts(range)) }
    });
};

/** Builds the export without sending it and compares it with the tables it comes from. */
const compareWithTables = async (range) => {
    const ids = new Set();
    const outcomes = Object.fromEntries([...Object.values(OUTCOMES), 'not_settled'].map((outcome) => [outcome, 0]));
    let exported = 0;
    let acceptedWithoutBothYes = 0;
    for await (const rows of exportBatches(range)) {
        for (const row of rows) {
            exported += 1;
            ids.add(row.suggestion_id);
            outcomes[row.outcome_day_30 || 'not_settled'] += 1;
            if (row.outcome_day_30 === OUTCOMES.ACCEPTED && (row.a_answer !== 'yes' || row.b_answer !== 'yes')) acceptedWithoutBothYes += 1;
        }
    }
    const [shown, acceptedByEvents, mismatches] = await Promise.all([
        matchingExportRepository.countShown(range),
        matchingExportRepository.countAcceptedByEvents(range),
        matchingExportRepository.countMismatches(range)
    ]);
    const equal = (key, label, actual, expected) => ({ key, label, actual, expected, ok: actual === expected });
    return {
        outcomes,
        checks: [
            equal('rows', 'Export rows match shown suggestions', exported, shown),
            equal('unique', 'Each suggestion appears once', ids.size, exported),
            equal('accepted', 'Accepted outcomes match the accepted events', outcomes[OUTCOMES.ACCEPTED], acceptedByEvents),
            equal('both_yes', 'Accepted rows without a yes from both members', acceptedWithoutBothYes, 0),
            equal('showing_counts', 'Suggestions whose showing count differs from their events', mismatches.showing_counts, 0),
            equal('acted_but_not_shown', 'Cards acted on but never recorded as shown', mismatches.acted_but_not_shown, 0),
            equal('requests_without_event', 'Requests without a sent event', mismatches.requests_without_event, 0),
            equal('accepts_without_event', 'Accepted requests without an accepted event', mismatches.accepts_without_event, 0),
            equal('declines_without_event', 'Declined requests without a declined event', mismatches.declines_without_event, 0)
        ]
    };
};

/** An error result when the server has no key for the member codes, else null. */
const refuseWithoutKey = () => (hasExportKey() ? null : ServiceResponse.error({ message: MESSAGES.KEY_MISSING, statusCode: 503 }));

const runChecks = async (range) => {
    const refused = refuseWithoutKey();
    if (refused) return refused;
    try {
        return ServiceResponse.success({ message: MESSAGES.CHECKS_SUCCESS, data: await compareWithTables(range), statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: MESSAGES.FAILED, statusCode: 500 });
    }
};

module.exports = { shownBatches, csvChunks, getSummary, logExport, refuseWithoutKey, runChecks };
