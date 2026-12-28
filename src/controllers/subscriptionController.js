'use strict';

const { errorLogger } = require('../configs/logger');
const subscriptionService = require('../services/subscriptionService');
const { generateInvoicePdf } = require('../services/invoicePdfService');
const { SUBSCRIPTION_PLAN_MESSAGES, SUBSCRIPTION_PAYMENT_MESSAGES } = require('../utils/constant');
const HttpResponse = require('../utils/HttpResponse');

/**
 * GET /api/v1/subscriptions/plans
 * Returns all active subscription plans with a "valid till preview" date.
 * Accessible by any authenticated user.
 */
const getPlans = async (req, res, next) => {
    try {
        const result = await subscriptionService.getPlans();

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PLAN_MESSAGES.PLANS_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/select
 * Body: { plan_id: number }
 * Selects the specified plan for the authenticated user.  Any existing active
 * subscription is cancelled first; the new one starts today.
 */
const selectPlan = async (req, res, next) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;
        const { plan_id } = req.body;

        if (!plan_id || isNaN(parseInt(plan_id, 10)) || parseInt(plan_id, 10) <= 0) {
            return HttpResponse.error(res, {
                message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_ID_REQUIRED,
                statusCode: 400
            });
        }

        const result = await subscriptionService.selectPlan({
            planId: parseInt(plan_id, 10),
            userId,
            companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PLAN_MESSAGES.PLAN_SELECT_FAILED,
            statusCode: 500
        });
    }
};

/**
 * GET /api/v1/subscriptions/my
 * Returns the authenticated user's current active subscription with plan details.
 */
const getUserSubscription = async (req, res, next) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;

        const result = await subscriptionService.getUserSubscription({ userId, companyId });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PLAN_MESSAGES.SUBSCRIPTION_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/checkout/order
 * Body: { plan_id: number }
 * Creates a Razorpay order for the given plan and a matching pending
 * subscription + transaction pair. Returns the Razorpay order details
 * the frontend needs to open Checkout.js.
 */
const createCheckoutOrder = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;
        const { plan_id, referral_code } = req.body;

        const result = await subscriptionService.createCheckoutOrder({
            planId: parseInt(plan_id, 10),
            userId,
            companyId,
            referralCode: referral_code || null
        });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.ORDER_CREATE_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/checkout/verify
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Verifies the Razorpay signature and, on success, activates the pending
 * subscription tied to that order.
 */
const verifyCheckoutPayment = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        const result = await subscriptionService.verifyCheckoutPayment({
            razorpayOrderId: razorpay_order_id,
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            userId,
            companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_VERIFY_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/checkout/fail
 * Body: { razorpay_order_id, reason?, attempted?, razorpay_payment_id? }
 * Called by the frontend when Checkout.js reports a failed payment attempt or
 * the user closes the modal without paying — marks the still-pending
 * transaction as failed so it doesn't sit at "pending" waiting on a webhook
 * that may never arrive (e.g. the user never attempted a payment at all).
 */
const markCheckoutFailed = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;
        const { razorpay_order_id, reason, attempted, razorpay_payment_id } = req.body;

        const result = await subscriptionService.markCheckoutFailed({
            razorpayOrderId: razorpay_order_id,
            userId,
            companyId,
            reason: reason || null,
            attempted: !!attempted,
            razorpayPaymentId: razorpay_payment_id || null
        });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            statusCode: result.statusCode
        });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYMENT_FAILED_ACK_FAILED,
            statusCode: 500
        });
    }
};

/**
 * GET /api/v1/subscriptions/invoices
 * Returns the authenticated user's full payment transaction history.
 */
const getInvoices = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;

        const result = await subscriptionService.getInvoices({ userId, companyId });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICES_FETCH_FAILED,
            statusCode: 500
        });
    }
};

const parseTransactionId = (req, res) => {
    const transactionId = Number(req.params.transactionId);
    if (!Number.isInteger(transactionId) || transactionId <= 0) {
        HttpResponse.error(res, { message: 'transactionId must be a positive integer', statusCode: 400 });
        return null;
    }
    return transactionId;
};

/**
 * GET /api/v1/subscriptions/invoices/:transactionId
 * Full detail for a single invoice (seller, billed-to, line items, totals).
 */
const getInvoiceDetail = async (req, res) => {
    try {
        const transactionId = parseTransactionId(req, res);
        if (transactionId === null) return;

        const result = await subscriptionService.getInvoiceDetail({
            transactionId,
            userId: req.userId,
            companyId: req.companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICE_DETAIL_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * GET /api/v1/subscriptions/invoices/:transactionId/pdf
 * Streams the invoice as a downloadable PDF, generated on-demand from the
 * same data as getInvoiceDetail — no PDF is stored; nothing to clean up if
 * the seller details or layout ever change.
 */
const downloadInvoicePdf = async (req, res) => {
    try {
        const transactionId = parseTransactionId(req, res);
        if (transactionId === null) return;

        const result = await subscriptionService.getInvoiceDetail({
            transactionId,
            userId: req.userId,
            companyId: req.companyId
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        const pdfBuffer = await generateInvoicePdf(result.data);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${result.data.invoice_number}.pdf"`);
        return res.send(pdfBuffer);
    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.INVOICE_PDF_GENERATE_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/cancel
 * Flags the authenticated user's active subscription to stop renewing at
 * the end of the current period.
 */
const cancelSubscription = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;

        const result = await subscriptionService.cancelSubscription({ userId, companyId });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.CANCEL_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/reactivate
 * "Keep my membership" — undoes a pending cancellation while the current
 * period is still active.
 */
const reactivateSubscription = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;

        const result = await subscriptionService.reactivateSubscription({ userId, companyId });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REACTIVATE_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/webhook
 * No auth middleware — Razorpay calls this directly with no session cookie.
 * Authenticity comes entirely from the X-Razorpay-Signature HMAC, verified in
 * the service against the raw request body (req.body is a Buffer here; see
 * the express.raw() exception registered for this path in app.js).
 */
const handleWebhook = async (req, res) => {
    try {
        const result = await subscriptionService.handleRazorpayWebhook({
            rawBody: req.body,
            signature: req.headers['x-razorpay-signature']
        });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.WEBHOOK_PROCESSING_FAILED,
            statusCode: 500
        });
    }
};

/**
 * GET /api/v1/subscriptions/referral
 * "Vouch for someone" widget data (FRD §3.7) — the user's own referral code
 * plus everyone they've referred so far and whether the free-month credit
 * has applied.
 */
const getReferral = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;

        const result = await subscriptionService.getReferralOverview({ userId, companyId });

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        return HttpResponse.success(res, {
            message: result.message,
            data: result.data,
            statusCode: result.statusCode
        });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.REFERRAL_FETCH_FAILED,
            statusCode: 500
        });
    }
};

/**
 * POST /api/v1/subscriptions/paywall-prompt
 * Body: { action } — e.g. 'request_introduction'. Fire-and-forget logging
 * call from the frontend paywall modal (FRD §3.5.2/S39).
 */
const logPaywallPrompt = async (req, res) => {
    try {
        const userId = req.userId;
        const companyId = req.companyId;
        const { action } = req.body;

        if (!action || typeof action !== 'string' || !action.trim()) {
            return HttpResponse.error(res, { message: 'action is required', statusCode: 400 });
        }
        // Matches the paywall_prompt_log.action column (STRING(100)) — reject
        // rather than let an oversized value 500 on insert.
        if (action.length > 100) {
            return HttpResponse.error(res, { message: 'action must be 100 characters or fewer', statusCode: 400 });
        }

        const result = await subscriptionService.logPaywallPrompt({ userId, companyId, action });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { message: result.message, statusCode: result.statusCode });
    } catch (error) {
        console.error(error);
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: SUBSCRIPTION_PAYMENT_MESSAGES.PAYWALL_PROMPT_LOG_FAILED,
            statusCode: 500
        });
    }
};

module.exports = {
    getPlans,
    selectPlan,
    getUserSubscription,
    createCheckoutOrder,
    verifyCheckoutPayment,
    markCheckoutFailed,
    getInvoices,
    getInvoiceDetail,
    downloadInvoicePdf,
    cancelSubscription,
    reactivateSubscription,
    handleWebhook,
    getReferral,
    logPaywallPrompt
};