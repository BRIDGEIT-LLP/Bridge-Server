'use strict';

process.env.RAZORPAY_TEST_SECRET = 'test-checkout-secret';

jest.mock('../../models', () => ({ sequelize: { transaction: jest.fn() } }));
jest.mock('../../repositories/subscriptionPlanRepository', () => ({}));
jest.mock('../../repositories/subscriptionRepository', () => ({
    findActiveOrGraceSubscription: jest.fn(() => Promise.resolve(null))
}));
jest.mock('../../repositories/subscriptionPaymentTransactionRepository', () => ({
    findPendingByGatewayOrderId: jest.fn(),
    findByGatewayOrderId: jest.fn(),
    markFailed: jest.fn(() => Promise.resolve(1)),
    markCancelled: jest.fn(() => Promise.resolve(1))
}));
jest.mock('../../repositories/subscriptionReferralCreditRepository', () => ({}));
jest.mock('../../repositories/paywallPromptLogRepository', () => ({}));
jest.mock('../../repositories/razorpayWebhookEventRepository', () => ({
    findByEventId: jest.fn(() => Promise.resolve(null)),
    createEvent: jest.fn(() => Promise.resolve({ id: 'webhook-event-1' })),
    markProcessed: jest.fn(() => Promise.resolve())
}));
jest.mock('../../repositories/companyRepository', () => ({}));
jest.mock('../../repositories/userRepository', () => ({}));
jest.mock('../../repositories/subscriptoinRepository', () => ({}));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/razorpay', () => ({ razorpayClient: {}, razorpayWebhookSecret: 'test-webhook-secret' }));
jest.mock('../../services/notificationService', () => ({ notifyUser: jest.fn(() => Promise.resolve()) }));

const crypto = require('crypto');
const subscriptionPaymentTransactionRepository = require('../../repositories/subscriptionPaymentTransactionRepository');
const subscriptionService = require('../../services/subscriptionService');

describe('subscriptionService payment-failure paths carry the Razorpay payment id through', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('the payment.failed webhook passes paymentEntity.id through to markFailed', async () => {
        subscriptionPaymentTransactionRepository.findByGatewayOrderId.mockResolvedValue({
            id: 'txn-webhook-1',
            status: 'pending',
            user_id: 'user-1',
            company_id: 'company-1',
            plan_id: 5,
            user_subscription_id: 'sub-1'
        });

        const body = JSON.stringify({
            event: 'payment.failed',
            created_at: 1735000000,
            payload: {
                payment: {
                    entity: {
                        id: 'pay_webhookDeclined',
                        order_id: 'order_webhook_1',
                        error_description: 'Insufficient funds'
                    }
                }
            }
        });
        const rawBody = Buffer.from(body, 'utf8');
        const signature = crypto.createHmac('sha256', 'test-webhook-secret').update(rawBody).digest('hex');

        const result = await subscriptionService.handleRazorpayWebhook({ rawBody, signature });

        expect(result.success).toBe(true);
        expect(subscriptionPaymentTransactionRepository.markFailed).toHaveBeenCalledWith(
            'txn-webhook-1',
            expect.objectContaining({ failureReason: 'Insufficient funds', gatewayPaymentId: 'pay_webhookDeclined' })
        );
    });

    test('a signature mismatch on verifyCheckoutPayment passes razorpayPaymentId through to markFailed', async () => {
        subscriptionPaymentTransactionRepository.findPendingByGatewayOrderId.mockResolvedValue({
            id: 'txn-sigmismatch-1',
            status: 'pending',
            user_subscription_id: 'sub-1',
            plan_id: 5
        });

        await subscriptionService.verifyCheckoutPayment({
            razorpayOrderId: 'order_sigmismatch_1',
            razorpayPaymentId: 'pay_claimedByClient',
            razorpaySignature: 'not-a-real-signature',
            userId: 'user-1',
            companyId: 'company-1'
        });

        expect(subscriptionPaymentTransactionRepository.markFailed).toHaveBeenCalledWith(
            'txn-sigmismatch-1',
            expect.objectContaining({ failureReason: 'Signature verification failed', gatewayPaymentId: 'pay_claimedByClient' })
        );
    });
});
