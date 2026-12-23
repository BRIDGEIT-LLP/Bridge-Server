'use strict';

const Joi = require('joi');
const HttpResponse = require('../utils/HttpResponse');
const { NOTIFICATION_CATEGORY_VALUES } = require('../utils/notificationTypes');
const { NOTIFICATION_CONFIG } = require('../utils/constant');

const listQuerySchema = Joi.object({
    category: Joi.string().valid(...NOTIFICATION_CATEGORY_VALUES).optional(),
    unread: Joi.boolean().optional(),
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(NOTIFICATION_CONFIG.MAX_PAGE_SIZE).optional()
});

const readAllQuerySchema = Joi.object({
    category: Joi.string().valid(...NOTIFICATION_CATEGORY_VALUES).optional()
});

const updatePreferencesSchema = Joi.object({
    preferences: Joi.array().min(1).max(NOTIFICATION_CATEGORY_VALUES.length).items(
        Joi.object({
            category: Joi.string().valid(...NOTIFICATION_CATEGORY_VALUES).required(),
            in_app: Joi.boolean().optional(),
            email: Joi.boolean().optional()
        }).or('in_app', 'email')
    ).required()
});

const validateWith = (schema, source) => (req, res, next) => {
    const { error, value } = schema.validate(req[source], { abortEarly: false });
    if (error) {
        return HttpResponse.error(res, { message: error.details.map((d) => d.message), statusCode: 400 });
    }
    if (source === 'query') {
        // Express 5 makes req.query a getter — stash the coerced values separately.
        req.validatedQuery = value;
    } else {
        req[source] = value;
    }
    next();
};

module.exports = {
    listQuerySchema,
    readAllQuerySchema,
    updatePreferencesSchema,
    validateQuery: (schema) => validateWith(schema, 'query'),
    validateBody: (schema) => validateWith(schema, 'body')
};
