'use strict';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../repositories/matchingExportRepository', () => ({}));
jest.mock('../../repositories/adminManagementRepository', () => ({}));
jest.mock('../../services/matchingSaveFailures', () => ({}));

const crypto = require('crypto');

const KEY = 'made-up-key-for-the-tests-only-0123456789';

/** The modules as they load on a server with this key. */
const withKey = (key) => {
    jest.resetModules();
    if (key === undefined) delete process.env.MATCHING_EXPORT_KEY;
    else process.env.MATCHING_EXPORT_KEY = key;
    return { ...require('../../matching/exportCode'), service: require('../../services/matchingExportService') };
};

test('the same id gives the same code after a restart, and another code with another key', () => {
    const code = withKey(KEY).exportCode('member', 'user-a');
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(withKey(KEY).exportCode('member', 'user-a')).toBe(code);
    expect(withKey(KEY).exportCode('member', 'user-b')).not.toBe(code);
    expect(withKey(KEY).exportCode('pair', 'user-a')).not.toBe(code);
    expect(withKey(`${KEY}x`).exportCode('member', 'user-a')).not.toBe(code);
    expect(crypto.createHash('sha256').update('member|user-a').digest('hex')).not.toContain(code);
});

test.each([[undefined], [''], ['too-short']])('with the key %j the modules still load and only the export refuses', async (key) => {
    const { exportCode, hasExportKey, service } = withKey(key);
    expect(hasExportKey()).toBe(false);
    expect(() => exportCode('member', 'user-a')).toThrow('MATCHING_EXPORT_KEY');
    expect(service.refuseWithoutKey()).toMatchObject({ success: false, statusCode: 503, message: expect.stringContaining('MATCHING_EXPORT_KEY') });
    expect(await service.runChecks({})).toMatchObject({ success: false, statusCode: 503 });
});
