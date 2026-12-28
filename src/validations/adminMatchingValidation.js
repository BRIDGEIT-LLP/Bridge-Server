'use strict';

const Joi = require('joi');
const HttpResponse = require('../utils/HttpResponse');
const { ADMIN_INTRODUCTION_MESSAGES, ADMIN_MATCHING_EXPORT_MESSAGES, CONNECTION_STATUS } = require('../utils/constant');

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const MAX_PAGE = 100000;
const MAX_SEARCH_LENGTH = 100;
const MAX_ID = 2147483647;
const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST = new Date('2000-01-01T00:00:00Z');

// ── Introductions ─────────────────────────────────────────────────────────────

/** A page number or size. Anything else falls back instead of being refused. */
const wholeNumber = (fallback, max) => Joi.any().custom((value) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 ? Math.min(number, max) : fallback;
}).default(fallback);

const listIntroductionsSchema = Joi.object({
    status: Joi.string().valid(...Object.values(CONNECTION_STATUS)).empty('').default(null),
    search: Joi.any().custom((value) => (typeof value === 'string' ? value.trim().slice(0, MAX_SEARCH_LENGTH) : '')).default(''),
    page: wholeNumber(1, MAX_PAGE),
    limit: wholeNumber(DEFAULT_LIMIT, MAX_LIMIT)
});

const connectionIdSchema = Joi.object({
    connectionId: Joi.any().custom((value, helpers) => {
        const id = Number(value);
        return Number.isInteger(id) && id >= 1 && id <= MAX_ID ? id : helpers.error('any.invalid');
    }).required()
});

/** true, false or null to clear. A field that is not sent keeps its value, but one of them must be. */
const updateOutcomeSchema = Joi.object({
    meetingHeld: Joi.boolean().strict().allow(null),
    progressed: Joi.boolean().strict().allow(null)
}).or('meetingHeld', 'progressed').required();

// ── Matching export ───────────────────────────────────────────────────────────

/** Start of a YYYY-MM-DD day in India, undefined when not given, null when it is not a date. */
const startOfDay = (value) => {
    if (value === undefined || value === '') return undefined;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const utc = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== value) return null;
    return new Date(`${value}T00:00:00+05:30`);
};

/** ?from=&to= (days, both included, by first showing). Adds `range`: { from, to, now } as times. */
const exportRangeSchema = Joi.object({ from: Joi.any(), to: Joi.any() }).custom(({ from, to }, helpers) => {
    const start = startOfDay(from);
    const end = startOfDay(to);
    if (start === null || end === null || (start && end && start > end)) return helpers.error('any.invalid');
    const now = new Date();
    return {
        from,
        to,
        range: { from: start ?? EARLIEST, to: end ? new Date(end.getTime() + DAY_MS) : new Date(now.getTime() + DAY_MS), now }
    };
});

const validateWith = (schema, source, { message, statusCode = 400 }) => (req, res, next) => {
    const { error, value } = schema.validate(req[source], { stripUnknown: true });
    if (error) {
        return HttpResponse.error(res, { message, statusCode });
    }
    if (source === 'query') {
        // Express 5 makes req.query a getter, so the checked values are kept separately.
        req.validatedQuery = value;
    } else {
        req[source] = value;
    }
    next();
};

module.exports = {
    validateIntroductionList: validateWith(listIntroductionsSchema, 'query', { message: ADMIN_INTRODUCTION_MESSAGES.INVALID_STATUS }),
    validateConnectionId: validateWith(connectionIdSchema, 'params', { message: ADMIN_INTRODUCTION_MESSAGES.NOT_FOUND, statusCode: 404 }),
    validateOutcome: validateWith(updateOutcomeSchema, 'body', { message: ADMIN_INTRODUCTION_MESSAGES.INVALID_OUTCOME }),
    validateExportRange: validateWith(exportRangeSchema, 'query', { message: ADMIN_MATCHING_EXPORT_MESSAGES.INVALID_RANGE })
};
