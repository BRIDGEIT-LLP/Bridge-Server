'use strict';

process.env.MATCHING_EXPORT_KEY = 'made-up-key-for-the-tests-only-0123456789';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../repositories/matchingExportRepository', () => ({
    findShown: jest.fn(), countShown: jest.fn(), countRequestsWithoutSuggestion: jest.fn(), countMismatches: jest.fn(), countAcceptedByEvents: jest.fn()
}));
jest.mock('../../repositories/adminManagementRepository', () => ({ logAdminActivity: jest.fn() }));
jest.mock('../../services/matchingSaveFailures', () => ({ dailyCounts: jest.fn() }));

const repository = require('../../repositories/matchingExportRepository');
const { logAdminActivity } = require('../../repositories/adminManagementRepository');
const { csvChunks, logExport, runChecks } = require('../../services/matchingExportService');

const range = { from: new Date('2026-01-01'), to: new Date('2026-12-31'), now: new Date('2026-12-27') };
const shown = (n) => ({ id: `s${n}`, shown_cursor: `t${n}`, first_shown_at: new Date('2026-12-20'), requests: [], signals: [] });
const page = (from, count) => Array.from({ length: count }, (_, i) => shown(from + i));

beforeEach(() => {
    jest.resetAllMocks();
    repository.countShown.mockResolvedValue(3);
    repository.countRequestsWithoutSuggestion.mockResolvedValue(2);
    repository.countAcceptedByEvents.mockResolvedValue(0);
    repository.countMismatches.mockResolvedValue({
        showing_counts: 0, acted_but_not_shown: 0, requests_without_event: 0, accepts_without_event: 0, declines_without_event: 0
    });
});

test('reads batch after batch, each starting after the last row of the one before', async () => {
    repository.findShown.mockResolvedValueOnce(page(0, 500)).mockResolvedValueOnce(page(500, 2));
    let text = '';
    for await (const chunk of csvChunks(range)) text += chunk;
    expect(text.startsWith('\uFEFF"suggestion_id"')).toBe(true);
    expect(text.trimEnd().split('\r\n')).toHaveLength(503);
    expect(repository.findShown.mock.calls.map(([call]) => call.cursor)).toEqual([null, { shownAt: 't499', id: 's499' }]);
});

test('an empty export still has its header', async () => {
    repository.findShown.mockResolvedValue([]);
    const chunks = [];
    for await (const chunk of csvChunks(range)) chunks.push(chunk);
    expect(chunks).toHaveLength(1);
});

test('the log says who exported which dates, and a failed log is not hidden', async () => {
    await logExport({ adminId: 'admin-1', from: '2026-01-01', range });
    expect(logAdminActivity).toHaveBeenCalledWith({
        admin_id: 'admin-1', performed_by: 'admin-1', action: 'MATCHING_EXPORTED',
        metadata: { from: '2026-01-01', to: null, rows: 3, requestsWithoutSuggestion: 2 }
    });
    logAdminActivity.mockRejectedValue(new Error('down'));
    await expect(logExport({ adminId: 'admin-1', range })).rejects.toThrow('down');
});

test('the checks report a missing row and a repeated one', async () => {
    repository.findShown.mockResolvedValue([shown(1), shown(1)]);
    const { data: { checks, outcomes } } = await runChecks(range);
    expect(checks.filter((check) => !check.ok).map((check) => check.key)).toEqual(['rows', 'unique']);
    expect(outcomes.not_settled).toBe(2);
});
