'use strict';

const Joi = require('joi');
const HttpResponse = require('../utils/HttpResponse');

const createCheckoutOrderSchema = Joi.object({
    plan_id: Joi.number().integer().positive().required().messages({
        'number.base': 'plan_id must be a number',
        'number.integer': 'plan_id must be an integer',
        'number.positive': 'plan_id must be a positive number',
        'any.required': 'plan_id is required'
    }),
    referral_code: Joi.string().trim().max(50).optional().allow('', null)
});

const verifyCheckoutPaymentSchema = Joi.object({
    razorpay_order_id: Joi.string().required().messages({
        'string.base': 'razorpay_order_id must be a string',
        'any.required': 'razorpay_order_id is required'
    }),
    razorpay_payment_id: Joi.string().required().messages({
        'string.base': 'razorpay_payment_id must be a string',
        'any.required': 'razorpay_payment_id is required'
    }),
    razorpay_signature: Joi.string().required().messages({
        'string.base': 'razorpay_signature must be a string',
        'any.required': 'razorpay_signature is required'
    })
});

const markCheckoutFailedSchema = Joi.object({
    razorpay_order_id: Joi.string().trim().max(255).required().messages({
        'string.base': 'razorpay_order_id must be a string',
        'any.required': 'razorpay_order_id is required'
    }),
    reason: Joi.string().trim().max(255).optional().allow('', null),
    // Distinguishes a genuine declined/failed payment attempt (Razorpay's
    // payment.failed event) from a bare modal dismiss with no attempt made —
    // only the former should notify the user and escalate the grace-period
    // failure count (see subscriptionService.markCheckoutFailed).
    attempted: Joi.boolean().optional(),
    // Razorpay's own payment.failed JS event (response.error.metadata.payment_id)
    // attaches a payment id to a declined attempt — optional since a bare modal
    // dismiss (attempted: false) never had one to report.
    razorpay_payment_id: Joi.string().trim().max(255).optional().allow('', null)
});

const validate = (schema) => (req, res, next) => {
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
        const messages = error.details.map((d) => d.message);
        return HttpResponse.error(res, { message: messages, statusCode: 400 });
    }
    next();
};

module.exports = { createCheckoutOrderSchema, verifyCheckoutPaymentSchema, markCheckoutFailedSchema, validate };
