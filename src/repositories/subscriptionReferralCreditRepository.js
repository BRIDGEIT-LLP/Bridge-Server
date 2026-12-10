'use strict';

const { SubscriptionReferralCredit, User } = require('../models');

/**
 * Any existing credit row (pending or applied) for this referred user — a
 * referral code can only ever be redeemed once per account, regardless of
 * how many checkout attempts follow.
 */
const findByReferredUserId = async (referredUserId) => {
    return await SubscriptionReferralCredit.findOne({
        where: { referred_user_id: referredUserId }
    });
};

const createCredit = async (creditData) => {
    return await SubscriptionReferralCredit.create(creditData);
};

const findById = async (creditId) => {
    return await SubscriptionReferralCredit.findOne({ where: { id: creditId } });
};

/**
 * Every referral credit in the system, newest first, with both sides'
 * names joined in — backs the admin referral-credit management list.
 */
const listAll = async () => {
    return await SubscriptionReferralCredit.findAll({
        include: [
            { model: User, as: 'referrer_user', attributes: ['first_name', 'last_name', 'organization_name'] },
            { model: User, as: 'referred_user', attributes: ['first_name', 'last_name', 'organization_name'] }
        ],
        order: [['created_at', 'DESC']]
    });
};

/**
 * Marks a pending credit as applied once the referred user's first payment
 * succeeds. Runs inside the caller's transaction.
 */
const markApplied = async (creditId, creditedSubscriptionId, { transaction } = {}) => {
    const [updatedCount] = await SubscriptionReferralCredit.update(
        {
            status: 'applied',
            credited_subscription_id: creditedSubscriptionId,
            applied_at: new Date(),
            updated_at: new Date()
        },
        {
            where: { id: creditId, status: 'pending' },
            transaction
        }
    );
    return updatedCount;
};

/**
 * The oldest still-unapplied credit owed to this user as a referrer — used to
 * flush a credit that couldn't be applied when the referred user paid (the
 * referrer had no active subscription to extend yet, e.g. still on trial).
 * FIFO so credits are applied in the order they were earned if more than one
 * is ever pending at once.
 */
const findOldestPendingForReferrer = async (referrerUserId) => {
    return await SubscriptionReferralCredit.findOne({
        where: { referrer_user_id: referrerUserId, status: 'pending' },
        order: [['created_at', 'ASC']]
    });
};

/**
 * Everyone this user has referred, for the "Vouch for someone" widget's list —
 * newest first, with the referred user's name/org joined in for display.
 */
const listForReferrer = async (referrerUserId) => {
    return await SubscriptionReferralCredit.findAll({
        where: { referrer_user_id: referrerUserId },
        include: [
            {
                model: User,
                as: 'referred_user',
                attributes: ['first_name', 'last_name', 'organization_name']
            }
        ],
        order: [['created_at', 'DESC']]
    });
};

module.exports = {
    findByReferredUserId,
    findById,
    createCredit,
    markApplied,
    findOldestPendingForReferrer,
    listForReferrer,
    listAll
};
