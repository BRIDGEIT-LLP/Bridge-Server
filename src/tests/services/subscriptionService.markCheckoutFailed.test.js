'use strict';

jest.mock('../../services/otp.service', () => ({ sendTemplatedEmail: jest.fn(() => Promise.resolve()) }));
jest.mock('../../models', () => ({ sequelize: { transaction: jest.fn() } }));
jest.mock('../../repositories/subscriptionPlanRepository', () => ({}));
jest.mock('../../repositories/subscriptionRepository', () => ({
    findActiveOrGraceSubscription: jest.fn(() => Promise.resolve(null))
}));
jest.mock('../../repositories/subscriptionPaymentTransactionRepository', () => ({
    findPendingByGatewayOrderId: jest.fn(),
    markFailed: jest.fn(() => Promise.resolve(1)),
    markCancelled: jest.fn(() => Promise.resolve(1))
}));
jest.mock('../../repositories/subscriptionReferralCreditRepository', () => ({}));
jest.mock('../../repositories/paywallPromptLogRepository', () => ({}));
jest.mock('../../repositories/razorpayWebhookEventRepository', () => ({}));
jest.mock('../../repositories/companyRepository', () => ({}));
jest.mock('../../repositories/userRepository', () => ({}));
jest.mock('../../repositories/subscriptoinRepository', () => ({}));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/razorpay', () => ({ razorpayClient: {}, razorpayWebhookSecret: 'secret' }));
jest.mock('../../services/notificationService', () => ({ notifyUser: jest.fn(() => Promise.resolve()) }));

const subscriptionPaymentTransactionRepository = require('../../repositories/subscriptionPaymentTransactionRepository');
const notificationService = require('../../services/notificationService');
const subscriptionService = require('../../services/subscriptionService');

describe('subscriptionService.markCheckoutFailed', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('a genuine declined attempt passes razorpayPaymentId through to markFailed', async () => {
        subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId.mockResolvedValue({
            id: 'txn-1',
            status: 'pending',
            user_id: 'user-1',
            company_id: 'company-1',
            plan_id: 5,
            user_subscription_id: 'sub-1'
        });

        await subscriptionService.markCheckoutFailed({
            razorpayOrderId: 'order_1',
            userId: 'user-1',
            companyId: 'company-1',
            reason: 'Card declined',
            attempted: true,
            razorpayPaymentId: 'pay_declined123'
        });

        expect(subscriptionPaymentTransactionRepository.markFailed).toHaveBeenCalledWith(
            'txn-1',
            expect.objectContaining({ failureReason: 'Card declined', gatewayPaymentId: 'pay_declined123' })
        );
        expect(notificationService.notifyUser).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'PAYMENT_FAILED' })
        );
    });

    test('a bare modal dismiss (attempted: false) cancels instead, with no payment id involved', async () => {
        subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId.mockResolvedValue({
            id: 'txn-2',
            status: 'pending',
            user_id: 'user-1',
            company_id: 'company-1',
            plan_id: 5,
            user_subscription_id: 'sub-1'
        });

        await subscriptionService.markCheckoutFailed({
            razorpayOrderId: 'order_2',
            userId: 'user-1',
            companyId: 'company-1',
            reason: 'Cancelled by user',
            attempted: false
        });

        expect(subscriptionPaymentTransactionRepository.markCancelled).toHaveBeenCalledWith(
            'txn-2',
            expect.objectContaining({ reason: 'Cancelled by user' })
        );
        expect(subscriptionPaymentTransactionRepository.markFailed).not.toHaveBeenCalled();
    });

    test('is a no-op when the transaction already resolved (not pending anymore)', async () => {
        subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId.mockResolvedValue({
            id: 'txn-3',
            status: 'success'
        });

        await subscriptionService.markCheckoutFailed({
            razorpayOrderId: 'order_3',
            userId: 'user-1',
            companyId: 'company-1',
            attempted: true,
            razorpayPaymentId: 'pay_whatever'
        });

        expect(subscriptionPaymentTransactionRepository.markFailed).not.toHaveBeenCalled();
        expect(subscriptionPaymentTransactionRepository.markCancelled).not.toHaveBeenCalled();
    });
});
