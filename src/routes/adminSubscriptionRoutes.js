'use strict';
const express = require('express');
const router = express.Router();

const adminMiddleware = require('../middleware/adminMiddleware');
const authorize = require('../middleware/authorize');
const adminSubscriptionController = require('../controllers/adminSubscriptionController');
const { PERMISSIONS } = require('../utils/constant');

// GET /api/v1/admin/subscriptions/plans — bare plan list for the Activate/Extend-trial dropdowns
router.get('/plans', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.LIST), adminSubscriptionController.getPlans);

// GET /api/v1/admin/subscriptions — every subscription, client-side filtered
router.get('/', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.LIST), adminSubscriptionController.getSubscriptions);

// GET /api/v1/admin/subscriptions/revenue — revenue + membership-mix KPIs
router.get('/revenue', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.VIEW_REVENUE), adminSubscriptionController.getRevenueSummary);

// POST /api/v1/admin/subscriptions/activate — promo/pilot activation, no payment. Body: { userId, planId, reason }
router.post('/activate', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.ACTIVATE), adminSubscriptionController.activateSubscription);

// POST /api/v1/admin/subscriptions/extend-trial — Body: { userId, planId, days, reason }
router.post('/extend-trial', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.EXTEND_TRIAL), adminSubscriptionController.extendTrial);

// GET /api/v1/admin/subscriptions/referral-credits
router.get('/referral-credits', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.MANAGE_REFERRAL_CREDIT), adminSubscriptionController.getReferralCredits);

// POST /api/v1/admin/subscriptions/referral-credits/:creditId/force-apply — Body: { reason }
router.post('/referral-credits/:creditId/force-apply', adminMiddleware, authorize(PERMISSIONS.ADMIN_SUBSCRIPTION.MANAGE_REFERRAL_CREDIT), adminSubscriptionController.forceApplyReferralCredit);

module.exports = router;
