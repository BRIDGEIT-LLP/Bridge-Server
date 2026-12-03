const Razorpay = require('razorpay');

const razorpayClient = new Razorpay({
    key_id: process.env.RAZORPAY_TEST_API_KEY,
    key_secret: process.env.RAZORPAY_TEST_SECRET
});

// Separate from key_secret — this is the secret configured against the webhook
// URL in the Razorpay Dashboard (Settings > Webhooks), used to verify the
// X-Razorpay-Signature header on incoming webhook deliveries.
const razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

module.exports = { razorpayClient, razorpayWebhookSecret };
