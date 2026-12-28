'use strict';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/redis', () => ({ incr: jest.fn(), expire: jest.fn(), get: jest.fn() }));

const redis = require('../../configs/redis');
const { errorLogger } = require('../../configs/logger');
const { recordSaveFailure, dailyCounts } = require('../../services/matchingSaveFailures');

beforeEach(() => jest.resetAllMocks());

test('a failure is logged and counted, and never throws', async () => {
    await recordSaveFailure('event', new Error('no table'));
    expect(errorLogger.error.mock.calls[0][0]).toMatch(/^\[matching-save-failed\] event: Error: no table/);
    expect(redis.incr).toHaveBeenCalledWith(expect.stringMatching(/^matching:save_failures:\d{4}-\d\d-\d\d$/));
    redis.incr.mockRejectedValue(new Error('redis down'));
    await expect(recordSaveFailure('event', new Error('x'))).resolves.toBeUndefined();
});

test('counts are per day in India, today first', async () => {
    redis.get.mockImplementation(async (key) => (key.endsWith('2026-12-27') ? '4' : null));
    expect(await dailyCounts(2, new Date('2026-12-26T19:00:00Z'))).toEqual([{ day: '2026-12-27', count: 4 }, { day: '2026-12-26', count: 0 }]);
});

test('unreadable counts are null, not zero', async () => {
    redis.get.mockRejectedValue(new Error('redis down'));
    expect(await dailyCounts(2)).toBeNull();
});
