'use strict';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../services/matchingExportService', () => ({ csvChunks: jest.fn(), getSummary: jest.fn(), logExport: jest.fn(), refuseWithoutKey: jest.fn(() => null), runChecks: jest.fn() }));

const { PassThrough } = require('stream');
const service = require('../../services/matchingExportService');
const controller = require('../../controllers/adminMatchingExportController');
const { validateExportRange } = require('../../validations/adminMatchingValidation');

/** The handler behind its input check, like on the route. */
const checked = (handler) => async (req, res) => {
    let passed = false;
    validateExportRange(req, res, () => { passed = true; });
    if (passed) await handler(req, res);
};
const download = checked(controller.download);
const getSummary = checked(controller.getSummary);

const respond = () => Object.assign(new PassThrough(), {
    headers: {}, setHeader(name, value) { this.headers[name] = value; },
    status: jest.fn(function status() { return this; }), json: jest.fn()
});

beforeEach(() => jest.resetAllMocks());

test('days are taken as days in India, both included', async () => {
    service.getSummary.mockResolvedValue({ success: true });
    await getSummary({ query: { from: '2026-12-01', to: '2026-12-02' } }, respond());
    expect(service.getSummary.mock.calls[0][0]).toMatchObject({
        from: new Date('2026-11-30T18:30:00Z'), to: new Date('2026-12-02T18:30:00Z')
    });
});

test.each([{ from: '2026-02-30' }, { to: 'today' }, { from: ['2026-01-01'] }, { from: '2026-12-02', to: '2026-12-01' }])('refuses %j', async (query) => {
    const res = respond();
    res.status.mockReturnThis();
    await download({ query }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(service.logExport).not.toHaveBeenCalled();
});

test('without a key the export is refused with its message, and nothing is logged', async () => {
    service.refuseWithoutKey.mockReturnValue({ success: false, message: 'not set up', statusCode: 503 });
    const res = respond();
    res.status.mockReturnThis();
    await download({ query: {}, adminId: 'admin-1' }, res);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json.mock.calls[0][0].message).toBe('not set up');
    expect(service.logExport).not.toHaveBeenCalled();
});

test('sends nothing when the export cannot be logged', async () => {
    service.logExport.mockRejectedValue(new Error('down'));
    const res = respond();
    res.status.mockReturnThis();
    await download({ query: {}, adminId: 'admin-1' }, res);
    expect(service.csvChunks).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
});

test('streams the file', async () => {
    service.csvChunks.mockImplementation(async function* chunks() { yield 'a\r\n'; yield 'b\r\n'; });
    const res = respond();
    await download({ query: { from: '2026-12-01', to: '2026-12-02' }, adminId: 'admin-1' }, res);
    expect(res.read().toString()).toBe('a\r\nb\r\n');
    expect(res.headers['Content-Disposition']).toContain('matching-export-2026-12-01-to-2026-12-02.csv');
});
