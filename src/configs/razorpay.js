const Razorpay = require('razorpay');

// Lazily constructed on first actual use (not at require-time) — the Razorpay SDK
// throws synchronously if key_id/key_secret are missing, which would otherwise crash
// any module that merely requires subscriptionService (e.g. kycService, after Phase 9's
// trial-on-approval hook) in an environment/test run that doesn't have these env vars
// set, even if that code path never touches Razorpay at all.
let realClient = null;
const razorpayClient = new Proxy({}, {
    get(_target, prop) {
        if (!realClient) {
            realClient = new Razorpay({
                key_id: process.env.RAZORPAY_TEST_API_KEY,
                key_secret: process.env.RAZORPAY_TEST_SECRET
            });
        }
        return realClient[prop];
    }
});

// Separate from key_secret — this is the secret configured against the webhook
// URL in the Razorpay Dashboard (Settings > Webhooks), used to verify the
// X-Razorpay-Signature header on incoming webhook deliveries.
const razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

module.exports = { razorpayClient, razorpayWebhookSecret };
