'use strict';

process.env.MATCHING_EXPORT_KEY = 'made-up-key-for-the-tests-only-0123456789';

const { toExportRow } = require('../../matching/exportRow');
const { USES, COLUMN_GUIDE, TRAINING_COLUMNS, toTrainingRow } = require('../../matching/trainingRow');

const DAY = 24 * 60 * 60 * 1000;
const SHOWN = Date.parse('2026-11-01T10:00:00.000Z');
const day = (n) => new Date(SHOWN + n * DAY);

const STARTUP = {
    role: 'STARTUP', country: 'India', continent: 'Asia', state: 'Maharashtra', primary_sector: ['fintech', 'saas'],
    funding_stage: 'seed', funding_currency: 'INR', funding_ask_amt_min: null, funding_ask_amt_max: 200000000,
    startup_intent: 'seed_investment', profile_completeness: 0.9
};
const INVESTOR = {
    role: 'INVESTOR', country: 'India', continent: 'Asia', state: 'Goa', primary_sector: ['SaaS', 'agritech'],
    prefrerred_investment_stage: ['pre_seed', 'seed'], ticket_currency: 'INR', ticket_size_amt_min: 100000000,
    ticket_size_amt_max: 400000000, geographic_investment_preference: ['west_india'], investor_intent: 'actively_deploying',
    profile_completeness: 1
};
const POINTS = { sector: { points: 13, max: 25 }, geo: { points: 0, max: 10 } };

const request = (sent, answers = {}, fromViewer = true) => ({
    from_viewer: fromViewer, sent_at: day(sent), accepted_at: null, declined_at: null, withdrawn_at: null,
    ...Object.fromEntries(Object.entries(answers).map(([key, n]) => [`${key}_at`, day(n)]))
});
const shown = ({ requests = [], signals = [] } = {}) => ({
    id: 'sug-1', pair_id: 'pair-1', viewer_user_id: 'user-a', candidate_user_id: 'user-b', first_shown_at: day(0),
    displayed_position: 3, compatibility_score: '81.00', algorithm_type: 'rule_based', scorer_version: 'v1',
    reason_shown: 'Shared sector', requests, signals
});
const fields = (viewer = STARTUP, candidate = INVESTOR, rest = {}) => ({
    id: 'sug-1', rank: 4, surface: 'home', scope: 'flexible', factor_points: POINTS, profile_snapshot: { viewer, candidate }, ...rest
});

describe('columns', () => {
    test('every column has one known use and appears once', () => {
        expect(new Set(TRAINING_COLUMNS).size).toBe(TRAINING_COLUMNS.length);
        COLUMN_GUIDE.forEach(([, use, type, meaning]) => {
            expect(Object.values(USES)).toContain(use);
            expect(['text', 'number', 'category', 'date']).toContain(type);
            expect(meaning).toBeTruthy();
        });
        expect(Object.keys(toTrainingRow(shown(), fields()))).toEqual(TRAINING_COLUMNS);
    });

    test('nothing that gives the outcome away, and no names, contact details or user ids', () => {
        const banned = /answer|accepted_at|declined|withdrawn|last_shown|shown_count|meeting|progressed|deal_room|document|user_id|name|email|phone|mobile|address|reason/;
        expect(TRAINING_COLUMNS.filter((column) => banned.test(column))).toEqual([]);
        expect(JSON.stringify(toTrainingRow(shown(), fields()))).not.toMatch(/user-[ab]/);
    });

    test('what happens after the showing changes only the label columns', () => {
        const quiet = toTrainingRow(shown(), fields());
        const busy = toTrainingRow(shown({
            requests: [request(1, { accepted: 2 })], signals: [{ action: 'skipped', at: day(1) }]
        }), fields());
        const labels = COLUMN_GUIDE.filter(([, use]) => use === USES.LABEL).map(([name]) => name);
        expect(TRAINING_COLUMNS.filter((column) => quiet[column] !== busy[column]).sort()).toEqual([...labels].sort());
    });
});

describe('labels', () => {
    test.each([
        ['accepted', 1, 1, { requests: [request(1, { accepted: 5 })] }],
        ['accepted', 1, 0, { requests: [request(1, { accepted: 5 }, false)] }],
        ['declined', 0, 1, { requests: [request(1, { declined: 5 })] }],
        ['withdrawn', 0, 1, { requests: [request(1, { withdrawn: 5 })] }],
        ['no_reply', 0, 1, { requests: [request(1)] }],
        ['no_reply', 0, 1, { requests: [request(1, { accepted: 31 })] }],
        ['no_action', 0, 0, { requests: [request(31, { accepted: 32 })] }],
        ['irrelevant', 0, 0, { signals: [{ action: 'irrelevant_flag', at: day(1) }] }],
        ['skipped', 0, 0, { signals: [{ action: 'skipped', at: day(1) }] }]
    ])('%s: accepted %i, requested %i, the same as the admin export', (outcome, accepted, requested, input) => {
        const row = toTrainingRow(shown(input), fields());
        expect(row).toMatchObject({ outcome_day_30: outcome, label_accepted: accepted, label_requested: requested });
        expect(row.outcome_day_30).toBe(toExportRow(shown(input), day(60)).outcome_day_30);
    });

    test('accepted after the 7 days of no reply still counts, up to day 30', () => {
        expect(toTrainingRow(shown({ requests: [request(1, { accepted: 12 })] }), fields()).label_accepted).toBe(1);
        expect(toTrainingRow(shown({ requests: [request(1, { accepted: 30 })] }), fields()).label_accepted).toBe(1);
    });
});

describe('features', () => {
    test('compares the two profiles, whoever saw the card', () => {
        const expected = { shared_sectors: 1, same_state: 0, same_country: 1, stage_backed: 1, same_currency: 1, ask_in_ticket_range: 1, ask_to_ticket_max: 0.5 };
        expect(toTrainingRow(shown(), fields())).toMatchObject(expected);
        expect(toTrainingRow(shown(), fields(INVESTOR, STARTUP))).toMatchObject(expected);
    });

    test('amounts in different or unknown currencies are never compared or mixed', () => {
        const dollars = toTrainingRow(shown(), fields(STARTUP, { ...INVESTOR, ticket_currency: 'USD' }));
        expect(dollars).toMatchObject({
            same_currency: 0, ask_in_ticket_range: '', ask_to_ticket_max: '', candidate_ticket_currency: 'USD',
            candidate_ticket_size_amt_max_inr: '', viewer_funding_ask_amt_max_inr: 200000000
        });
        const unknown = toTrainingRow(shown(), fields({ ...STARTUP, funding_currency: null }));
        expect(unknown).toMatchObject({ same_currency: '', ask_in_ticket_range: '', viewer_funding_ask_amt_max_inr: '' });
        const bothDollars = toTrainingRow(shown(), fields({ ...STARTUP, funding_currency: 'usd' }, { ...INVESTOR, ticket_currency: 'USD' }));
        expect(bothDollars).toMatchObject({ same_currency: 1, ask_in_ticket_range: 1, viewer_funding_ask_amt_max_inr: '' });
    });

    test('a row without points per factor stays, with those fields empty; 0 points stay 0', () => {
        expect(toTrainingRow(shown(), fields())).toMatchObject({ points_sector: 13, points_geo: 0, compatibility_score: 81 });
        const row = toTrainingRow(shown(), fields(STARTUP, INVESTOR, { factor_points: null }));
        expect(row).toMatchObject({ points_sector: '', points_geo: '', compatibility_score: 81 });
    });

    test('B2B pairs get their own comparisons', () => {
        const b2b = (rest) => ({ role: 'B2B', country: 'India', state: 'Goa', primary_sector: ['fmcg'], revenue_band: '1_10cr', min_order_quantity: 100, ...rest });
        expect(toTrainingRow(shown(), fields(b2b(), b2b({ min_order_quantity: 400 })))).toMatchObject({
            same_revenue_band: 1, min_order_ratio: 0.25, stage_backed: '', same_currency: '', same_state: 1
        });
    });

    test('contact details typed into a profile field are removed', () => {
        const row = toTrainingRow(shown(), fields({ ...STARTUP, state: 'call +91 98765 43210', primary_sector: ['me@example.com', 'saas'] }));
        expect(JSON.stringify(row)).not.toMatch(/98765|example\.com/);
        expect(row.shared_sectors).toBe(1);
    });
});
