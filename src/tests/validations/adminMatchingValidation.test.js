'use strict';

const { validateIntroductionList, validateConnectionId, validateOutcome, validateExportRange } = require('../../validations/adminMatchingValidation');

/** The refusal ({ status, message }), or the request as the controller gets it. */
const check = (validate, req) => {
    const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
    const next = jest.fn();
    validate(req, res, next);
    return next.mock.calls.length ? req : { status: res.status.mock.calls[0][0], message: res.json.mock.calls[0][0].message };
};

describe('introduction list', () => {
    const list = (query) => check(validateIntroductionList, { query }).validatedQuery;

    test('fills in what is not sent', () => {
        const defaults = { status: null, search: '', page: 1, limit: 10 };
        expect(list({})).toEqual(defaults);
        expect(list({ status: '', search: '', page: '', limit: '', other: 'x' })).toEqual(defaults);
    });

    test('page, limit and search fall back or are cut instead of refused', () => {
        expect(list({ page: '-1', limit: 'abc', search: ['a'] })).toMatchObject({ page: 1, limit: 10, search: '' });
        expect(list({ page: '2', limit: '5000', search: ` ${'a'.repeat(150)} ` })).toMatchObject({ page: 2, limit: 100, search: 'a'.repeat(100) });
    });

    test.each([['Nope'], ['accepted'], [['Accepted']]])('refuses the status %j with one message', (status) => {
        expect(check(validateIntroductionList, { query: { status } })).toEqual({ status: 400, message: expect.any(String) });
    });
});

describe('introduction outcome', () => {
    test.each(['abc', '0', '1.5', '2147483648'])('the request %s is not found', (connectionId) => {
        expect(check(validateConnectionId, { params: { connectionId } }).status).toBe(404);
    });

    test('the request number is passed on as a number', () => {
        expect(check(validateConnectionId, { params: { connectionId: '7' } }).params).toEqual({ connectionId: 7 });
    });

    test('takes true, false and null, and drops other fields', () => {
        expect(check(validateOutcome, { body: { meetingHeld: false, progressed: null, adminId: 'x' } }).body).toEqual({ meetingHeld: false, progressed: null });
    });

    test.each([[undefined], [{}], [[]], [{ meetingHeld: 'true' }], [{ progressed: 1 }]])('refuses %j', (body) => {
        expect(check(validateOutcome, { body }).status).toBe(400);
    });
});

test('an export without days covers everything up to now', () => {
    const { from, to, range } = check(validateExportRange, { query: {} }).validatedQuery;
    expect([from, to]).toEqual([undefined, undefined]);
    expect(range.from.getUTCFullYear()).toBe(2000);
    expect(range.to.getTime()).toBeGreaterThan(range.now.getTime());
});
