'use strict';

const { Op, fn, col } = require('sequelize');
const { SubscriptionPaymentTransaction, SubscriptionPlan } = require('../models');

/**
 * Creates a pending payment transaction row inside the caller's transaction.
 */
const createTransaction = async (transactionData, { transaction } = {}) => {
    return await SubscriptionPaymentTransaction.create(transactionData, { transaction });
};

/**
 * Finds a pending transaction for this gateway order, scoped to the requesting
 * user+company so one user cannot verify another user's payment.
 */
const findPendingByGatewayOrderId = async (gatewayOrderId, userId, companyId) => {
    return await SubscriptionPaymentTransaction.findOne({
        where: {
            gateway_order_id: gatewayOrderId,
            user_id: userId,
            company_id: companyId,
            status: 'pending',
            is_deleted: false
        }
    });
};

/**
 * Marks a transaction as successfully paid. Runs inside the caller's transaction.
 */
const markSuccess = async (transactionId, { gatewayPaymentId, gatewaySignature, paymentMethod, updatedById }, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionPaymentTransaction.update(
        {
            status: 'success',
            gateway_payment_id: gatewayPaymentId,
            gateway_signature: gatewaySignature,
            payment_method: paymentMethod ?? null,
            paid_at: new Date(),
            updated_at: new Date(),
            updated_by: updatedById
        },
        {
            where: { id: transactionId },
            transaction
        }
    );
    return updatedCount;
};

/**
 * Marks a transaction as failed (e.g. signature mismatch). Runs inside the
 * caller's transaction.
 */
const markFailed = async (transactionId, { failureReason, updatedById }, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionPaymentTransaction.update(
        {
            status: 'failed',
            failure_reason: failureReason,
            updated_at: new Date(),
            updated_by: updatedById
        },
        {
            where: { id: transactionId },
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
            }
        ],
        order: [['created_at', 'DESC']]
    });
};

module.exports = {
    createTransaction,
    findPendingByGatewayOrderId,
    findByGatewayOrderId,
    markSuccess,
    markFailed,
    countSuccessfulByUser,
    getRevenueSummary,
    listTransactions
};
