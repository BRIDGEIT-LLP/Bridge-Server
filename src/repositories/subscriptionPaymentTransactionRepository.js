'use strict';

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
    listTransactions
};
