'use strict';

process.env.MATCHING_EXPORT_KEY = 'made-up-key-for-the-tests-only-0123456789';

const { COLUMNS, toExportRow, memberCode, csvLine } = require('../../matching/exportRow');

const { exportCode } = require('../../matching/exportCode');

const DAY = 24 * 60 * 60 * 1000;
const SHOWN = Date.parse('2026-11-01T10:00:00.000Z');
const day = (n) => new Date(SHOWN + n * DAY);
const iso = (n) => day(n).toISOString();
const NOW = day(60);

const request = (sent, answers = {}, fromViewer = true) => ({
    from_viewer: fromViewer, sent_at: iso(sent),
    accepted_at: null, declined_at: null, withdrawn_at: null,
    ...Object.fromEntries(Object.entries(answers).map(([key, n]) => [`${key}_at`, iso(n)]))
});
const signal = (action, n) => ({ action, at: iso(n) });
const row = ({ requests = [], signals = [], ...rest } = {}, now = NOW) => toExportRow({
    id: 'sug-1', pair_id: 'pair-1', viewer_user_id: 'user-a', candidate_user_id: 'user-b',
    first_shown_at: day(0), displayed_position: 3, compatibility_score: '81.00', algorithm_type: 'rule_based',
    scorer_version: 'v1', reason_shown: 'Shared sector', requests, signals, ...rest
}, now);
const outcome = (input, now) => row(input, now).outcome_day_30;

test('has exactly the agreed columns, with coded members and the stored score', () => {
    const result = row();
    expect(Object.keys(result)).toEqual(COLUMNS);
    expect(result).toMatchObject({
        suggestion_id: 'sug-1', pair_id: exportCode('pair', 'pair-1'), member_a: memberCode('user-a'), member_b: memberCode('user-b'),
        shown_at: iso(0), position: 3, match_score: '81.00', scorer_version: 'v1'
    });
    expect(JSON.stringify(result)).not.toMatch(/user-[ab]|pair-1/);
    expect(memberCode('user-a')).toBe(memberCode('user-a'));
});

test.each([
    ['accepted', { requests: [request(1, { accepted: 5 })] }],
    ['accepted', { requests: [request(1, { accepted: 5 }, false)] }],
    ['declined', { requests: [request(1, { declined: 5 })] }],
    ['withdrawn', { requests: [request(1, { withdrawn: 2 })] }],
    ['withdrawn', { requests: [request(1, { withdrawn: 20 })] }],
    ['no_reply', { requests: [request(1)] }],
    ['skipped', { signals: [signal('skipped', 2)] }],
    ['no_action', { signals: [signal('skipped', 2), signal('unskipped', 3)] }],
    ['skipped', { signals: [signal('skipped', 2), signal('unskipped', 3), signal('skipped', 4)] }],
    ['irrelevant', { signals: [signal('irrelevant_flag', 2)] }],
    ['no_action', {}],
    ['accepted', { signals: [signal('skipped', 2)], requests: [request(3, { accepted: 4 })] }],
    ['declined', { requests: [request(1, { withdrawn: 2 }), request(3, { declined: 6 })] }]
])('outcome %s', (expected, input) => {
    expect(outcome(input)).toBe(expected);
});

test('the outcome is blank until day 30 and set from then on', () => {
    const input = { requests: [request(1, { accepted: 2 })] };
    expect(outcome(input, new Date(day(30).getTime() - 1))).toBe('');
    expect(outcome(input, day(30))).toBe('accepted');
});

test('what happens after day 30 leaves the outcome alone but is still exported', () => {
    expect(row({ requests: [request(1, { accepted: 31 })] })).toMatchObject({
        outcome_day_30: 'no_reply', a_answer: 'yes', a_answer_at: iso(1), b_answer: 'yes', b_answer_at: iso(31)
    });
    expect(row({ signals: [signal('skipped', 31)] })).toMatchObject({ outcome_day_30: 'no_action', a_answer: 'no', a_answer_at: iso(31) });
    expect(outcome({ requests: [request(1, { accepted: 30 })] })).toBe('accepted');
});

test('the answers follow who sent the request', () => {
    expect(row({ requests: [request(1, { declined: 2 })] })).toMatchObject({ a_answer: 'yes', b_answer: 'no', b_answer_at: iso(2) });
    expect(row({ requests: [request(1, { declined: 2 }, false)] })).toMatchObject({ a_answer: 'no', a_answer_at: iso(2), b_answer: 'yes', b_answer_at: iso(1) });
    expect(row({ requests: [request(1)] })).toMatchObject({ a_answer: 'yes', b_answer: '', b_answer_at: '' });
    expect(row({ requests: [request(3, {}, false)], signals: [signal('skipped', 2)] })).toMatchObject({ a_answer: 'no', a_answer_at: iso(2), b_answer: 'yes' });
    expect(row()).toMatchObject({ a_answer: '', a_answer_at: '', b_answer: '', b_answer_at: '' });
});

test('contact details typed into a profile field are taken out of the reason', () => {
    const { reason_shown: reason } = row({ reason_shown: 'Both in AI, me@x.example or +91 98765-43210, see www.x.example. Raised 2026.' });
    expect(reason).toBe('Both in AI, [removed] or [removed], see [removed] Raised 2026.');
});

test('cells are quoted, and none can run as a formula', () => {
    expect(csvLine(['a', 'say "hi", ok', null, 0])).toBe('"a","say ""hi"", ok","","0"\r\n');
    for (const text of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', ' =1']) {
        expect(csvLine([text])).toBe(`"'${text}"\r\n`);
    }
});
