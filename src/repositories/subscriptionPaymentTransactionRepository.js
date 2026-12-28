'use strict';

const { Op, fn, col } = require('sequelize');
const { SubscriptionPaymentTransaction, SubscriptionPlan, Company, UserSubscription, sequelize } = require('../models');

/**
 * Creates a pending payment transaction row inside the caller's transaction.
 */
const createTransaction = async (transactionData, { transaction } = {}) => {
    return await SubscriptionPaymentTransaction.create(transactionData, { transaction });
};

/**
 * Finds this gateway order's transaction, scoped to the requesting
 * user+company so one user cannot verify another user's payment. Matches
 * 'success' (the webhook may have already won the race and activated this
 * order before the browser's own verify call landed — the caller needs to
 * find it too, to answer idempotently rather than 404 on a payment that
 * actually succeeded) and 'failed' too — Razorpay allows several payment
 * attempts against the same order, so a first attempt that failed (and was
 * marked 'failed' by either a bad signature or a payment.failed webhook)
 * must still be found and re-verified when the user's retry on that same
 * order succeeds; excluding 'failed' here would 404 that legitimate retry.
 */
const findPendingByGatewayOrderId = async (gatewayOrderId, userId, companyId) => {
    return await SubscriptionPaymentTransaction.findOne({
        where: {
            gateway_order_id: gatewayOrderId,
            user_id: userId,
            company_id: companyId,
            status: { [Op.in]: ['pending', 'cancelled', 'failed', 'success'] },
            is_deleted: false
        }
    });
};

/**
 * Atomically claims the next invoice number for the given calendar year via a
 * single UPSERT — `ON CONFLICT (year) DO UPDATE` serializes concurrent
 * claimants on the same row, so two payments succeeding at the same instant
 * in the same year cannot be handed the same number. Must run inside the
 * caller's transaction so the claim rolls back with everything else if a
 * later step in that transaction fails.
 */
const generateInvoiceNumber = async (year, { transaction } = {}) => {
    const [[row]] = await sequelize.query(
        `INSERT INTO invoice_sequence (year, last_number) VALUES (:year, 1)
         ON CONFLICT (year) DO UPDATE SET last_number = invoice_sequence.last_number + 1
         RETURNING last_number;`,
        { replacements: { year }, transaction }
    );
    return `INV-${year}-${String(row.last_number).padStart(4, '0')}`;
};

/**
 * Marks a transaction as successfully paid. Runs inside the caller's
 * transaction. The `status != 'success'` guard makes this an atomic claim —
 * `/checkout/verify` and the webhook can both reach this for the same
 * transaction (one delivers while the other is mid-flight); whichever call's
 * UPDATE actually flips a row wins (truthy returned count) and should go on
 * to cancel other subscriptions/activate/notify, while the loser (0 rows
 * affected) must not repeat that work a second time.
 *
 * Deliberately does NOT assign an invoice number here (it did, briefly, in an
 * earlier version of this function) — that ran the sequence-table UPSERT
 * inside this same transaction, so any failure in it (e.g. the invoice_sequence
 * table missing in an environment, or any other hiccup) would abort the whole
 * transaction and roll back the subscription activation too, after Razorpay
 * had already charged the customer. Invoice numbering is assigned by
 * `assignInvoiceNumber` as a separate, best-effort, post-commit step instead —
 * see callers in subscriptionService.js.
 */
const markSuccess = async (transactionId, { gatewayPaymentId, gatewaySignature, paymentMethod, updatedById, paidAt = new Date() }, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionPaymentTransaction.update(
        {
            status: 'success',
            gateway_payment_id: gatewayPaymentId,
            gateway_signature: gatewaySignature,
            payment_method: paymentMethod ?? null,
            paid_at: paidAt,
            updated_at: paidAt,
            updated_by: updatedById
        },
        {
            where: { id: transactionId, status: { [Op.ne]: 'success' } },
            transaction
        }
    );

    return updatedCount;
};

/**
 * Assigns this transaction its invoice number, in its own independent
 * transaction — deliberately separate from the activation transaction (see
 * markSuccess's comment). Genuinely safe to call any number of times for the
 * same transaction, including concurrently: the row is locked and checked
 * FIRST, and the sequence is only ever touched once a number is actually
 * about to be assigned. (An earlier version of this function generated the
 * number before checking, so a no-op retry still burned a sequence slot and
 * left a gap — exactly what matters for a GST-numbered document. The
 * `FOR UPDATE` lock serializes a genuinely concurrent double-call the same
 * way the earlier `WHERE invoice_number IS NULL` guard only did for
 * sequential ones.)
 */
const assignInvoiceNumber = async (transactionId, paidAt) => {
    const ownTransaction = await sequelize.transaction();
    try {
        const existing = await SubscriptionPaymentTransaction.findOne({
            where: { id: transactionId },
            attributes: ['id', 'invoice_number'],
            transaction: ownTransaction,
            lock: ownTransaction.LOCK.UPDATE
        });

        if (!existing || existing.invoice_number) {
            await ownTransaction.commit();
            return null;
        }

        const invoiceNumber = await generateInvoiceNumber(paidAt.getFullYear(), { transaction: ownTransaction });
        await SubscriptionPaymentTransaction.update(
            { invoice_number: invoiceNumber },
            { where: { id: transactionId }, transaction: ownTransaction }
        );
        await ownTransaction.commit();
        return invoiceNumber;
    } catch (error) {
        await ownTransaction.rollback();
        throw error;
    }
};

/**
 * Full invoice detail for a single transaction, scoped to the requesting
 * user+company (same reasoning as findPendingByGatewayOrderId — one user must
 * not be able to fetch another user's invoice by guessing a transaction id).
 * Only a 'success' transaction has an invoice at all.
 */
const findTransactionForInvoice = async (transactionId, userId, companyId) => {
    return await SubscriptionPaymentTransaction.findOne({
        where: {
            id: transactionId,
            user_id: userId,
            company_id: companyId,
            status: 'success',
            is_deleted: false
        },
        include: [
            { model: SubscriptionPlan, as: 'plan', attributes: ['plan_name'] },
            { model: Company, as: 'company', attributes: ['company_name', 'kyc_address'] }
        ]
    });
};

/**
 * Marks a transaction as failed (e.g. signature mismatch, an abandoned
 * checkout, or a Razorpay-reported decline). Runs inside the caller's
 * transaction when one is passed.
 *
 * `WHERE status = 'pending'` makes this an atomic claim, same reasoning as
 * markSuccess's `status != 'success'` guard — without it, a caller that reads
 * 'pending' and then writes 'failed' could race a concurrent verify/webhook
 * call that commits 'success' in between, overwriting a paid transaction's
 * status with 'failed'. A lost race (0 rows affected) means the transaction
 * already resolved some other way and this call correctly becomes a no-op.
 *
 * `gatewayPaymentId` is optional — Razorpay attaches a payment id to a
 * declined/failed attempt the same as a successful one (unlike a bare modal
 * dismiss with no attempt made, where there's genuinely no payment id yet),
 * so callers that have one (the webhook, a signature mismatch, or the
 * client's own reported failure) should pass it through for support/
 * reconciliation against the Razorpay dashboard.
 */
const markFailed = async (transactionId, { failureReason, gatewayPaymentId, updatedById }, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionPaymentTransaction.update(
        {
            status: 'failed',
            failure_reason: failureReason,
            ...(gatewayPaymentId ? { gateway_payment_id: gatewayPaymentId } : {}),
            updated_at: new Date(),
            updated_by: updatedById
        },
        {
            where: { id: transactionId, status: 'pending' },
            transaction
        }
    );
    return updatedCount;
};

/**
 * Marks a pending transaction 'cancelled' — the user closed Razorpay Checkout
 * without ever attempting a payment, so nothing was actually declined.
 * Distinct from markFailed: same atomic `WHERE status='pending'` claim, but a
 * different terminal status so this never shows as "failed" in invoice
 * history for a payment that was never actually tried (BRDG105).
 */
const markCancelled = async (transactionId, { reason, updatedById }, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionPaymentTransaction.update(
        {
            status: 'cancelled',
            failure_reason: reason,
            updated_at: new Date(),
            updated_by: updatedById
        },
        {
            where: { id: transactionId, status: 'pending' },
            transaction
        }
    );
    return updatedCount;
};

/**
 * Finds a transaction by gateway order id with no user/company scoping —
 * used by the webhook handler, which authenticates via the Razorpay signature
 * on the whole payload rather than a requesting user's session.
 */
const findByGatewayOrderId = async (gatewayOrderId) => {
    return await SubscriptionPaymentTransaction.findOne({
        where: {
            gateway_order_id: gatewayOrderId,
            is_deleted: false
        }
    });
};

/**
 * How many of this user's payments have ever succeeded — used to detect
 * "this was their first successful payment" (referral credit, FRD §3.7)
 * right after marking the current one a success.
 */
const countSuccessfulByUser = async (userId) => {
    return await SubscriptionPaymentTransaction.count({
        where: { user_id: userId, status: 'success', is_deleted: false }
    });
};

/**
 * The `paid_at` of this user's earliest successful payment, or null if
 * they've never paid — used alongside a referral credit's `created_at` to
 * confirm the credit was actually redeemed before (not after) that first
 * payment, not just that the user happens to have paid at some point since
 * (see `applyOwnPendingReferralCreditAsReferrer` in subscriptionService.js).
 */
const findEarliestSuccessfulPaidAt = async (userId) => {
    const tx = await SubscriptionPaymentTransaction.findOne({
        where: { user_id: userId, status: 'success', is_deleted: false },
        attributes: ['paid_at'],
        order: [['paid_at', 'ASC']]
    });
    return tx?.paid_at ?? null;
};

/**
 * Transactions still 'pending' past the given cutoff — a checkout that never
 * resolved either way (no webhook delivery, and the client never reported a
 * dismiss/decline, e.g. the server was down at that moment or the tab was
 * closed/crashed mid-payment). Backs the stale-pending reconciliation job
 * (BRDG098) that would otherwise leave these stuck "pending" forever.
 */
const findStalePendingTransactions = async (olderThan) => {
    return await SubscriptionPaymentTransaction.findAll({
        where: {
            status: 'pending',
            created_at: { [Op.lt]: olderThan },
            is_deleted: false
        }
    });
};

/**
 * Total successful revenue, all-time and for the given month-start — backs
 * the admin revenue summary. A single aggregate query rather than two, since
 * both numbers come off the same `status='success'` row set.
 */
const getRevenueSummary = async (monthStart) => {
    const [totalRow] = await SubscriptionPaymentTransaction.findAll({
        where: { status: 'success', is_deleted: false },
        attributes: [[fn('COALESCE', fn('SUM', col('amount')), 0), 'total']],
        raw: true
    });
    const [monthRow] = await SubscriptionPaymentTransaction.findAll({
        where: { status: 'success', is_deleted: false, paid_at: { [Op.gte]: monthStart } },
        attributes: [[fn('COALESCE', fn('SUM', col('amount')), 0), 'total']],
        raw: true
    });
    return {
        totalRevenue: Number(totalRow?.total ?? 0),
        monthRevenue: Number(monthRow?.total ?? 0)
    };
};

/**
 * Full payment history for a user+company, newest first, with the plan name
 * joined in — backs the "History and invoices" table (FRD §3.9/S31).
 */
const listTransactions = async (userId, companyId) => {
    return await SubscriptionPaymentTransaction.findAll({
        where: {
            user_id: userId,
            company_id: companyId,
            is_deleted: false
        },
        include: [
            {
                model: SubscriptionPlan,
                as: 'plan',
                attributes: ['plan_name']
            },
            {
                // The billing period this transaction's plan/order actually covers
                // (set when the order was created — see createCheckoutOrder), as
                // opposed to `created_at`/`paid_at` which are order-process
                // timestamps. FRD §3.9's "subscription history log (previous plan
                // and dates)" means this period, not when the order was placed/paid.
                model: UserSubscription,
                as: 'subscription',
                attributes: ['start_date', 'end_date']
            }
        ],
        order: [['created_at', 'DESC']]
    });
};

module.exports = {
    createTransaction,
    findPendingByGatewayOrderId,
    findByGatewayOrderId,
    generateInvoiceNumber,
    assignInvoiceNumber,
    markSuccess,
    markFailed,
    markCancelled,
    countSuccessfulByUser,
    findEarliestSuccessfulPaidAt,
    findStalePendingTransactions,
    getRevenueSummary,
    listTransactions,
    findTransactionForInvoice
};
