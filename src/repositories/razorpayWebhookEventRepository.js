'use strict';

const { RazorpayWebhookEvent } = require('../models');

/**
 * Inserts the webhook delivery row. Relies on the unique constraint on
 * razorpay_event_id to reject retried/duplicate deliveries — callers should
 * catch a SequelizeUniqueConstraintError and treat it as "already handled".
 */
const createEvent = async (eventId, eventType, payload) => {
    return await RazorpayWebhookEvent.create({
        razorpay_event_id: eventId,
        event_type: eventType,
        payload
    });
};

const findByEventId = async (eventId) => {
    return await RazorpayWebhookEvent.findOne({ where: { razorpay_event_id: eventId } });
};

const markProcessed = async (id) => {
    return await RazorpayWebhookEvent.update(
        { processed_at: new Date() },
        { where: { id } }
    );
};

const markError = async (id, errorMessage) => {
    return await RazorpayWebhookEvent.update(
        { processing_error: errorMessage },
        { where: { id } }
    );
};

module.exports = { createEvent, findByEventId, markProcessed, markError };
