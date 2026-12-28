'use strict';

const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const authorize = require('../middleware/authorize');
const { PERMISSIONS } = require('../utils/constant');
const subscriptionController = require('../controllers/subscriptionController');
const { createCheckoutOrderSchema, verifyCheckoutPaymentSchema, markCheckoutFailedSchema, validate } = require('../validations/subscriptionValidation');

// GET /api/v1/subscriptions/plans — list all active plans (requires valid JWT)
router.get('/plans', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_PLANS), subscriptionController.getPlans);

// NOTE: POST /select (direct-activate, no payment) has been removed from this router —
// it would let a paying user skip Razorpay entirely. The underlying
// subscriptionService.selectPlan/controller.selectPlan are kept, unrouted, for reuse by
// the admin-only promo/pilot activation endpoint planned for Phase 8 (FRD §12.6).

// POST /api/v1/subscriptions/checkout/order — create a Razorpay order for a plan
// Body: { plan_id: number }
router.post('/checkout/order', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.SELECT_PLAN), validate(createCheckoutOrderSchema), subscriptionController.createCheckoutOrder);

// POST /api/v1/subscriptions/checkout/verify — verify payment and activate the subscription
// Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
router.post('/checkout/verify', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.SELECT_PLAN), validate(verifyCheckoutPaymentSchema), subscriptionController.verifyCheckoutPayment);

// POST /api/v1/subscriptions/checkout/fail — mark a still-pending checkout as failed
// (Checkout.js reported failure, or the user closed the modal without paying)
// Body: { razorpay_order_id, reason?, attempted?, razorpay_payment_id? } — attempted
// distinguishes a genuine declined payment (notifies + escalates grace-period failures)
// from a bare dismiss; razorpay_payment_id (only meaningful with attempted: true) is
// Razorpay's own id for the declined attempt, stored for support/reconciliation.
router.post('/checkout/fail', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.SELECT_PLAN), validate(markCheckoutFailedSchema), subscriptionController.markCheckoutFailed);

// GET /api/v1/subscriptions/my — fetch the authenticated user's active subscription
router.get('/my', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_MY_SUBSCRIPTION), subscriptionController.getUserSubscription);

// GET /api/v1/subscriptions/invoices — fetch the authenticated user's payment history
router.get('/invoices', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_INVOICES), subscriptionController.getInvoices);

// GET /api/v1/subscriptions/invoices/:transactionId — full detail for one invoice
router.get('/invoices/:transactionId', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_INVOICES), subscriptionController.getInvoiceDetail);

// GET /api/v1/subscriptions/invoices/:transactionId/pdf — download that invoice as a PDF
router.get('/invoices/:transactionId/pdf', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_INVOICES), subscriptionController.downloadInvoicePdf);

// POST /api/v1/subscriptions/cancel — stop auto-renewal at the end of the current period
router.post('/cancel', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.CANCEL_SUBSCRIPTION), subscriptionController.cancelSubscription);

// POST /api/v1/subscriptions/reactivate — "Keep my membership", undoes a pending cancellation
router.post('/reactivate', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.CANCEL_SUBSCRIPTION), subscriptionController.reactivateSubscription);

// GET /api/v1/subscriptions/referral — the authenticated user's referral code + who they've referred
router.get('/referral', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.VIEW_REFERRAL), subscriptionController.getReferral);

// POST /api/v1/subscriptions/paywall-prompt — log a paywall-modal impression. Body: { action }
router.post('/paywall-prompt', authMiddleware, authorize(PERMISSIONS.SUBSCRIPTION.LOG_PAYWALL_PROMPT), subscriptionController.logPaywallPrompt);

// POST /api/v1/subscriptions/webhook — Razorpay server-to-server callback.
// No authMiddleware/authorize: Razorpay has no user session; authenticity comes
// from the X-Razorpay-Signature HMAC verified inside the controller/service.
// Requires the raw-body exception registered for this exact path in app.js
// (before express.json()) so the signature can be computed over the exact bytes.
router.post('/webhook', subscriptionController.handleWebhook);

module.exports = router;