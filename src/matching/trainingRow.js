'use strict';

const { toExportRow, withoutContactDetails } = require('./exportRow');
const { SUGGESTION_WINDOW_MS } = require('./matchingConfig');
const { COMMON_FIELDS, ROLE_FIELDS } = require('./suggestionSnapshot');
const { SUGGESTION_OUTCOMES: OUTCOMES, TRAINING_COLUMN_USES: USES, USER_ROLES_CODE } = require('../utils/constant');

const FACTORS = ['sector', 'intent', 'stage', 'geo', 'revenue', 'moq', 'completeness', 'exportReady'];
const SIDES = ['viewer', 'candidate'];
const AMOUNT_FIELDS = ['funding_ask_amt_min', 'funding_ask_amt_max', 'ticket_size_amt_min', 'ticket_size_amt_max'];
const NUMBER_FIELDS = ['min_order_quantity', 'profile_completeness'];
const CURRENCY_OF = { funding: 'funding_currency', ticket: 'ticket_currency' };
/** Amounts are written in this currency only. There is no exchange rate in the data. */
const AMOUNT_CURRENCY = 'INR';

const PROFILE_FIELDS = ['role', 'profile_completeness', ...COMMON_FIELDS, ...Object.values(ROLE_FIELDS).flat()];
const profileColumn = (side, field) => `${side}_${field}${AMOUNT_FIELDS.includes(field) ? `_${AMOUNT_CURRENCY.toLowerCase()}` : ''}`;

const describeProfileField = (side, field) => {
    const whose = `Of the ${side === 'viewer' ? 'member who saw the card' : 'suggested member'}, when it was loaded`;
    if (AMOUNT_FIELDS.includes(field)) return `${whose}. Only filled when the amount is in ${AMOUNT_CURRENCY}`;
    return `${whose}. Several values are separated by |`;
};

/** Every column in order: [name, use, type, meaning]. */
const COLUMN_GUIDE = [
    ['suggestion_id', USES.SPLIT, 'text', 'Finds the row again in matching_suggestion'],
    ['pair_id', USES.SPLIT, 'text', 'The same two members, whoever saw the card. Keep a pair on one side of the split'],
    ['member_a', USES.SPLIT, 'text', 'Code of the member who saw the card'],
    ['member_b', USES.SPLIT, 'text', 'Code of the suggested member'],
    ['shown_at', USES.SPLIT, 'date', 'First showing. Train on earlier rows, test on later ones'],
    ['algorithm_type', USES.SPLIT, 'text', 'What ranked the card'],
    ['scorer_version', USES.SPLIT, 'text', 'Scoring values in use, see matching_scorer_version'],
    ['position', USES.POSITION, 'number', 'Place on screen at the first showing'],
    ['rank', USES.POSITION, 'number', 'Place in the ranking of the engine'],
    ['surface', USES.POSITION, 'category', 'Screen it was loaded for'],
    ['compatibility_score', USES.FEATURE, 'number', 'Score of today\'s rules, 0 to 100'],
    ['scope', USES.FEATURE, 'category', 'Location search: strict or flexible'],
    ...FACTORS.map((factor) => [`points_${factor}`, USES.FEATURE, 'number', 'Points of this factor in the score. Empty on rows saved before points were recorded']),
    ['shared_sectors', USES.FEATURE, 'number', 'Number of sectors both members have'],
    ['same_state', USES.FEATURE, 'number', '1 or 0. Empty when one is missing'],
    ['same_country', USES.FEATURE, 'number', '1 or 0. Empty when one is missing'],
    ['stage_backed', USES.FEATURE, 'number', 'Startup and investor only: 1 when the investor backs the startup\'s stage, else 0'],
    ['same_currency', USES.FEATURE, 'number', 'Startup and investor only: 1 or 0. Empty when a currency is missing'],
    ['ask_in_ticket_range', USES.FEATURE, 'number', 'Funding ask within the ticket size: 1 or 0. Empty unless both are in the same currency'],
    ['ask_to_ticket_max', USES.FEATURE, 'number', 'Funding ask divided by the largest ticket. Empty unless both are in the same currency'],
    ['same_revenue_band', USES.FEATURE, 'number', 'B2B only: 1 or 0'],
    ['min_order_ratio', USES.FEATURE, 'number', 'B2B only: smaller minimum order divided by the larger'],
    ...SIDES.flatMap((side) => PROFILE_FIELDS.map((field) => [
        profileColumn(side, field), USES.FEATURE,
        AMOUNT_FIELDS.includes(field) || NUMBER_FIELDS.includes(field) ? 'number' : 'category',
        describeProfileField(side, field)
    ])),
    ['label_accepted', USES.LABEL, 'number', '1 when a request between the two was accepted within 30 days of the first showing, else 0'],
    ['label_requested', USES.LABEL, 'number', '1 when the member who saw the card sent a request within those 30 days, else 0'],
    ['outcome_day_30', USES.LABEL, 'category', 'The same outcome as in the admin export']
];
const TRAINING_COLUMNS = COLUMN_GUIDE.map(([name]) => name);

const isMissing = (value) => value === null || value === undefined || value === '';
const amount = (value) => (isMissing(value) || !Number.isFinite(Number(value)) ? null : Number(value));
const list = (value) => (Array.isArray(value) ? value : [value]).filter((item) => !isMissing(item)).map((item) => String(item).trim().toLowerCase());
const sameValue = (a, b) => (isMissing(a) || isMissing(b) ? null : Number(list(a)[0] === list(b)[0]));
const currency = (value) => (isMissing(value) ? null : String(value).trim().toUpperCase());
const ratio = (a, b) => (a === null || !b ? null : Math.round((a / b) * 10000) / 10000);

/** Members can type into some fields, so text is cleaned the same way as the reason in the admin export. */
const cleanText = (value) => withoutContactDetails((Array.isArray(value) ? value : [value]).join('|'));

const profileValue = (profile, field) => {
    const value = profile[field];
    if (isMissing(value)) return null;
    if (AMOUNT_FIELDS.includes(field)) {
        return currency(profile[CURRENCY_OF[field.split('_')[0]]]) === AMOUNT_CURRENCY ? amount(value) : null;
    }
    return NUMBER_FIELDS.includes(field) ? amount(value) : cleanText(value);
};

/** Funding ask against ticket size. Amounts are compared only when both currencies are known and the same. */
const compareFunding = (startup, investor) => {
    const sameCurrency = sameValue(currency(startup.funding_currency), currency(investor.ticket_currency));
    const result = {
        stage_backed: startup.funding_stage && investor.prefrerred_investment_stage
            ? Number(list(investor.prefrerred_investment_stage).includes(list(startup.funding_stage)[0])) : null,
        same_currency: sameCurrency
    };
    if (sameCurrency !== 1) return result;
    const ask = amount(startup.funding_ask_amt_max) ?? amount(startup.funding_ask_amt_min);
    const [smallest, largest] = [amount(investor.ticket_size_amt_min), amount(investor.ticket_size_amt_max)];
    if (ask === null || smallest === null || largest === null) return result;
    return { ...result, ask_in_ticket_range: Number(ask >= smallest && ask <= largest), ask_to_ticket_max: ratio(ask, largest) };
};

const comparePair = (viewer, candidate) => {
    const shared = list(viewer.primary_sector).filter((sector) => list(candidate.primary_sector).includes(sector));
    const result = {
        shared_sectors: new Set(shared).size,
        same_state: sameValue(viewer.state, candidate.state),
        same_country: sameValue(viewer.country, candidate.country)
    };
    const { STARTUP, INVESTOR, B2B } = USER_ROLES_CODE;
    const between = (viewerRole, candidateRole) => viewer.role === viewerRole && candidate.role === candidateRole;
    if (between(STARTUP, INVESTOR)) return { ...result, ...compareFunding(viewer, candidate) };
    if (between(INVESTOR, STARTUP)) return { ...result, ...compareFunding(candidate, viewer) };
    if (!between(B2B, B2B)) return result;
    const orders = [amount(viewer.min_order_quantity), amount(candidate.min_order_quantity)];
    return {
        ...result,
        same_revenue_band: sameValue(viewer.revenue_band, candidate.revenue_band),
        min_order_ratio: orders.includes(null) ? null : ratio(Math.min(...orders), Math.max(...orders))
    };
};

/**
 * One training row, keyed by TRAINING_COLUMNS. The outcome comes from the admin export's own rules,
 * as it stood 30 days after the first showing.
 *
 * @param {Object} suggestion - from matchingExportRepository.findShown; its 30 days must be over
 * @param {Object} fields - the same suggestion, from matchingExportRepository.findTrainingFields
 */
const toTrainingRow = (suggestion, fields) => {
    const settledAt = new Date(new Date(suggestion.first_shown_at).getTime() + SUGGESTION_WINDOW_MS);
    const exported = toExportRow(suggestion, settledAt);
    const { viewer, candidate } = fields.profile_snapshot;
    const profiles = { viewer, candidate };

    const row = {
        ...exported,
        rank: fields.rank,
        surface: fields.surface,
        compatibility_score: Number(suggestion.compatibility_score),
        scope: fields.scope,
        ...Object.fromEntries(FACTORS.map((factor) => [`points_${factor}`, fields.factor_points?.[factor]?.points])),
        ...comparePair(viewer, candidate),
        ...Object.fromEntries(SIDES.flatMap((side) => PROFILE_FIELDS.map((field) => [profileColumn(side, field), profileValue(profiles[side], field)]))),
        label_accepted: Number(exported.outcome_day_30 === OUTCOMES.ACCEPTED),
        label_requested: Number(suggestion.requests.some((request) => request.from_viewer && new Date(request.sent_at) <= settledAt))
    };
    // Only the listed columns: the answers and their dates would give the outcome away.
    return Object.fromEntries(TRAINING_COLUMNS.map((column) => [column, row[column] ?? '']));
};

module.exports = { USES, COLUMN_GUIDE, TRAINING_COLUMNS, toTrainingRow };
