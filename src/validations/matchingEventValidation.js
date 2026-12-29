'use strict';

const Joi = require('joi');
const HttpResponse = require('../utils/HttpResponse');
const { isValidUUID } = require('../utils/Helper');
const { MATCHING_EVENT_ACTIONS } = require('../models/MatchingEvent');
const { MAX_DISPLAYED_POSITION } = require('../matching/matchingConfig');
const { IRRELEVANT_REASONS, MATCHING_EVENT_MESSAGES: MESSAGES } = require('../utils/constant');

// Only the card actions a client may report. connection_sent and every later outcome are
// logged by the server when they happen (services/matchingOutcomeEvents.js), never accepted here.
const CLIENT_ACTIONS = [
    MATCHING_EVENT_ACTIONS.SHOWN,
    MATCHING_EVENT_ACTIONS.SKIPPED,
    MATCHING_EVENT_ACTIONS.UNSKIPPED,
    MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG,
    MATCHING_EVENT_ACTIONS.INTERESTED_FLAG,
    MATCHING_EVENT_ACTIONS.PROFILE_VIEWED
];

const uuid = Joi.any().custom((value, helpers) => (isValidUUID(value) ? value : helpers.error('any.invalid')));

/** A place on screen that cannot be used is dropped: the action itself still counts. */
const usablePosition = (value) => (Number.isInteger(value) && value >= 1 && value <= MAX_DISPLAYED_POSITION ? value : null);

/** The role is checked against the database in the controller. Other fields are passed on as they are. */
const matchEventSchema = Joi.object({
    matchProfileId: uuid.required().messages({ '*': MESSAGES.INVALID_PROFILE }),
    action: Joi.any().valid(...CLIENT_ACTIONS).required().messages({ '*': `${MESSAGES.INVALID_ACTION} ${CLIENT_ACTIONS.join(', ')}` }),
    suggestionId: uuid.allow(null).messages({ '*': MESSAGES.INVALID_SUGGESTION_ID }),
    irrelevantReason: Joi.any().when('action', {
        is: MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG,
        then: Joi.valid(...IRRELEVANT_REASONS, null),
        otherwise: Joi.valid(null)
    }).messages({ '*': `${MESSAGES.INVALID_REASON} ${IRRELEVANT_REASONS.join(', ')}` }),
    displayedPosition: Joi.any().custom(usablePosition)
}).unknown(true);

const validateMatchEvent = (req, res, next) => {
    const { error, value } = matchEventSchema.validate(req.body ?? {});
    if (error) {
        return HttpResponse.error(res, { message: error.details[0].message, statusCode: 400 });
    }
    req.body = value;
    next();
};

module.exports = { validateMatchEvent };
