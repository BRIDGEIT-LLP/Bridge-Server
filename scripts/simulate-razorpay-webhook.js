'use strict';

/**
 * Simulates a signed Razorpay webhook delivery against a running local dev server —
 * stands in for a real Razorpay-delivered webhook, which needs a public URL (ngrok +
 * Dashboard registration) we don't have yet. Signs the exact payload the way
 * subscriptionService.handleRazorpayWebhook verifies it (HMAC-SHA256 over the raw
 * JSON body, using RAZORPAY_WEBHOOK_SECRET).
 *
 * Usage:
 *   node scripts/simulate-razorpay-webhook.js payment.captured <order_id> [payment_id]
 *   node scripts/simulate-razorpay-webhook.js payment.failed <order_id> [failure_reason]
 *
 * <order_id> is the gateway_order_id of a PENDING subscription_payment_transaction
 * row — i.e. you must have clicked "Pay" (or "Update payment"/"Renew") and then
 * closed/cancelled the Razorpay popup without completing it, so the order exists in
 * our DB but was never verified via checkout/verify.
 */

require('dotenv').config({ path: process.env.APP_ENV === 'uat' ? '.env.uat' : '.env' });
const crypto = require('crypto');
const http = require('http');

const [, , eventType, orderId, extra] = process.argv;

if (!eventType || !orderId) {
    console.error('Usage: node scripts/simulate-razorpay-webhook.js <payment.captured|payment.failed|order.paid> <order_id> [payment_id|failure_reason]');
    process.exit(1);
}

const now = Math.floor(Date.now() / 1000);
const paymentId = eventType === 'payment.failed' ? `pay_SIM${now}` : (extra || `pay_SIM${now}`);

const basePaymentEntity = {
    id: paymentId,
    order_id: orderId,
    method: 'upi',
    ...(eventType === 'payment.failed' ? { error_description: extra || 'Simulated failure' } : {})
};

const payload = {
    event: eventType,
    created_at: now,
    payload: {
        payment: { entity: basePaymentEntity },
        ...(eventType === 'order.paid' ? { order: { entity: { id: orderId } } } : {})
    }
};

const rawBody = JSON.stringify(payload);
const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
if (!secret) {
    console.error('RAZORPAY_WEBHOOK_SECRET is not set in .env');
    process.exit(1);
}
const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

const port = process.env.PORT || 3003;
const req = http.request(
    {
        hostname: 'localhost',
        port,
        path: '/api/v1/subscriptions/webhook',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(rawBody),
            'X-Razorpay-Signature': signature
        }
    },
    (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
            console.log('Status:', res.statusCode);
            console.log('Response:', body);
        });
    }
);

req.on('error', (err) => console.error('Request failed:', err.message));
req.write(rawBody);
req.end();
