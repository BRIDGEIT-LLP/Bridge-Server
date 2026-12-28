'use strict';

jest.mock('../../models', () => ({
    SubscriptionPaymentTransaction: { update: jest.fn() },
    SubscriptionPlan: {},
    Company: {},
    UserSubscription: {},
    sequelize: { query: jest.fn() }
}));

const { SubscriptionPaymentTransaction } = require('../../models');
const subscriptionPaymentTransactionRepository = require('../../repositories/subscriptionPaymentTransactionRepository');

describe('subscriptionPaymentTransactionRepository.markFailed', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        SubscriptionPaymentTransaction.update.mockResolvedValue([1]);
    });

    test('writes gateway_payment_id when one is given', async () => {
        await subscriptionPaymentTransactionRepository.markFailed('txn-1', {
            failureReason: 'Payment failed',
            gatewayPaymentId: 'pay_abc123',
            updatedById: 'user-1'
        });

        const written = SubscriptionPaymentTransaction.update.mock.calls[0][0];
        expect(written.status).toBe('failed');
        expect(written.failure_reason).toBe('Payment failed');
        expect(written.gateway_payment_id).toBe('pay_abc123');
    });

    test('omits gateway_payment_id entirely when none is given (e.g. a bare modal dismiss)', async () => {
        await subscriptionPaymentTransactionRepository.markFailed('txn-1', {
            failureReason: 'Cancelled by user',
            updatedById: 'user-1'
        });

        const written = SubscriptionPaymentTransaction.update.mock.calls[0][0];
        expect(written).not.toHaveProperty('gateway_payment_id');
    });

    test('still claims atomically on status = pending, same as before', async () => {
        await subscriptionPaymentTransactionRepository.markFailed('txn-1', {
            failureReason: 'Signature verification failed',
            gatewayPaymentId: 'pay_xyz789',
            updatedById: 'user-1'
        });

        const options = SubscriptionPaymentTransaction.update.mock.calls[0][1];
        expect(options.where).toEqual({ id: 'txn-1', status: 'pending' });
    });
});
