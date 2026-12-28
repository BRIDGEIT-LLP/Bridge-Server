'use strict';

const { stableId } = require('../utils/stableId');

const DAY_MS = 24 * 60 * 60 * 1000;
/** An outcome is settled this long after the first showing. */
const OUTCOME_AFTER_MS = 30 * DAY_MS;

const OUTCOMES = {
    ACCEPTED: 'accepted',
    DECLINED: 'declined',
    NO_REPLY: 'no_reply',
    WITHDRAWN: 'withdrawn',
    SKIPPED: 'skipped',
    IRRELEVANT: 'irrelevant',
    NO_ACTION: 'no_action'
};

const COLUMNS = [
    'suggestion_id', 'pair_id', 'member_a', 'member_b', 'a_answer', 'a_answer_at', 'b_answer', 'b_answer_at',
    'shown_at', 'position', 'match_score', 'algorithm_type', 'scorer_version', 'reason_shown', 'outcome_day_30'
];

const time = (value) => (value ? new Date(value).getTime() : null);

/** The same member always gets the same code. It is not their user id. */
const memberCode = (userId) => stableId('export_member', userId);

/** What the viewer last did with the card itself, up to `until`: 'skipped', 'irrelevant' or null. */
const cardAnswer = (signals, until) => {
    const seen = signals.filter((signal) => time(signal.at) <= until);
    const irrelevant = seen.filter((signal) => signal.action === 'irrelevant_flag').at(-1);
    if (irrelevant) return { outcome: OUTCOMES.IRRELEVANT, at: time(irrelevant.at) };
    const skip = seen.filter((signal) => signal.action !== 'irrelevant_flag').at(-1);
    return skip?.action === 'skipped' ? { outcome: OUTCOMES.SKIPPED, at: time(skip.at) } : null;
};

/** The request that counts, as it stood at `until`: an accepted one, else the latest. */
const requestAt = (requests, until) => {
    const by = (value) => (value !== null && value <= until ? value : null);
    const sent = requests
        .map((request) => ({
            fromViewer: request.from_viewer,
            sentAt: time(request.sent_at),
            acceptedAt: by(time(request.accepted_at)),
            declinedAt: by(time(request.declined_at)),
            withdrawnAt: by(time(request.withdrawn_at))
        }))
        .filter((request) => request.sentAt <= until)
        .sort((a, b) => a.sentAt - b.sentAt);
    return sent.find((request) => request.acceptedAt) ?? sent.at(-1) ?? null;
};

const outcomeAt = (suggestion, until) => {
    const request = requestAt(suggestion.requests, until);
    if (request) {
        if (request.acceptedAt) return OUTCOMES.ACCEPTED;
        if (request.declinedAt) return OUTCOMES.DECLINED;
        if (request.withdrawnAt) return OUTCOMES.WITHDRAWN;
        return OUTCOMES.NO_REPLY;
    }
    return cardAnswer(suggestion.signals, until)?.outcome ?? OUTCOMES.NO_ACTION;
};

/**
 * One export row, keyed by COLUMNS.
 *
 * Member a is the viewer, member b the suggested member. Sending a request or accepting one is a
 * yes, declining is a no; for the viewer so is skipping (unless undone) or "not relevant". The
 * answers are the latest known. The outcome is what stood 30 days after the first showing, and
 * is blank until then.
 *
 * @param {Object} suggestion - from matchingExportRepository.findShown
 * @param {Date} now
 */
const toExportRow = (suggestion, now) => {
    const latest = now.getTime();
    const settledAt = time(suggestion.first_shown_at) + OUTCOME_AFTER_MS;

    const request = requestAt(suggestion.requests, latest);
    const sender = request ? { answer: 'yes', at: request.sentAt } : null;
    let receiver = null;
    if (request?.acceptedAt) receiver = { answer: 'yes', at: request.acceptedAt };
    else if (request?.declinedAt) receiver = { answer: 'no', at: request.declinedAt };

    const card = cardAnswer(suggestion.signals, latest);
    const a = (request?.fromViewer ? sender : receiver) ?? (card ? { answer: 'no', at: card.at } : null);
    const b = request?.fromViewer ? receiver : sender;
    const iso = (value) => (value ? new Date(value).toISOString() : '');

    return {
        suggestion_id: suggestion.id,
        pair_id: suggestion.pair_id,
        member_a: memberCode(suggestion.viewer_user_id),
        member_b: memberCode(suggestion.candidate_user_id),
        a_answer: a?.answer ?? '',
        a_answer_at: iso(a?.at),
        b_answer: b?.answer ?? '',
        b_answer_at: iso(b?.at),
        shown_at: iso(suggestion.first_shown_at),
        position: suggestion.displayed_position,
        match_score: suggestion.compatibility_score,
        algorithm_type: suggestion.algorithm_type,
        scorer_version: suggestion.scorer_version,
        reason_shown: withoutContactDetails(suggestion.reason_shown ?? ''),
        outcome_day_30: latest >= settledAt ? outcomeAt(suggestion, settledAt) : ''
    };
};

/** The reason is built from profile fields, some typed by members, who may have put contact details in them. */
const withoutContactDetails = (text) => text
    .replace(/[^\s@]+@[^\s@]+/g, '[removed]')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[removed]')
    .replace(/\+?\d(?:[\s().-]*\d){8,}/g, '[removed]');

/** One CSV cell. A leading = + - @ tab or return would run as a formula in a spreadsheet, so it gets a quote in front. */
const csvCell = (value) => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
};

const csvLine = (values) => `${values.map(csvCell).join(',')}\r\n`;

module.exports = { COLUMNS, OUTCOMES, OUTCOME_AFTER_MS, toExportRow, memberCode, withoutContactDetails, csvLine };
