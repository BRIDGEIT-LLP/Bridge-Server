'use strict';

jest.mock('../../services/otp.service', () => ({ sendTemplatedEmail: jest.fn() }));
jest.mock('../../models', () => ({ sequelize: {}, Sequelize: {} }));
jest.mock('../../configs/logger', () => ({
    errorLogger: { error: jest.fn(), info: jest.fn() },
    accessLogger: { info: jest.fn() }
}));
jest.mock('../../repositories/connectionRepository', () => ({}));
jest.mock('../../repositories/connectionStatusLogRepository', () => ({}));
jest.mock('../../repositories/userRepository', () => ({ getUserById: jest.fn() }));
jest.mock('../../repositories/userLimitConfigRepository', () => ({ findByUserId: jest.fn() }));
jest.mock('../../services/dealRoomService', () => ({}));
jest.mock('../../services/adminConfigService', () => ({
    getTrialConfigValue: jest.fn(async (_lookup, fallback) => fallback)
}));

const userLimitConfigRepository = require('../../repositories/userLimitConfigRepository');
const { getConnectionBillingWindow, getConnectionRequestLimit, validateConnectionLimit } = require('../../services/connectionService');

describe('connection limit for trial and premium users', () => {
    beforeEach(() => {
        userLimitConfigRepository.findByUserId.mockResolvedValue({ allowed_connections: 3 });
    });

    test('no subscription and no running trial allows nothing, even with a per-user limit', async () => {
        expect(await getConnectionRequestLimit('user-1', false, false)).toBe(0);
        expect((await validateConnectionLimit('user-1', 0, false, false)).statusCode).toBe(403);
    });

    test('a running trial allows the trial quota', async () => {
        expect(await getConnectionRequestLimit('user-1', false, true)).toBe(3);
        expect((await validateConnectionLimit('user-1', 2, false, true)).success).toBe(true);
        expect((await validateConnectionLimit('user-1', 3, false, true)).statusCode).toBe(403);
    });

    test('premium keeps the premium quota', async () => {
        expect(await getConnectionRequestLimit('user-1', true)).toBe(50);
    });

    test('the trial is a single window from its start to its end', async () => {
        const trial = { start_date: '2026-03-10T00:00:00Z', end_date: '2026-03-17T00:00:00Z' };
        const { data } = await getConnectionBillingWindow('user-1', null, trial);
        expect(data.windowStart).toEqual(new Date(trial.start_date));
        expect(data.windowEnd).toEqual(new Date(trial.end_date));
    });
});
