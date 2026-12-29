'use strict';

process.env.MATCHING_EXPORT_KEY = 'made-up-key-for-the-tests-only-0123456789';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../repositories/matchingExportRepository', () => ({ findShown: jest.fn(), findTrainingFields: jest.fn(), countShown: jest.fn() }));
jest.mock('../../repositories/adminManagementRepository', () => ({}));
jest.mock('../../services/matchingSaveFailures', () => ({}));

const repository = require('../../repositories/matchingExportRepository');
const { TRAINING_COLUMNS } = require('../../matching/trainingRow');
const { trainingChunks, columnGuideCsv, getTrainingCounts } = require('../../services/matchingTrainingService');

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-28T00:00:00.000Z');
const ago = (days) => new Date(now.getTime() - days * DAY);
const range = { from: new Date(0), to: now, now };
const shown = (n) => ({ id: `s${n}`, shown_cursor: `t${n}`, first_shown_at: ago(40), requests: [], signals: [] });
const page = (from, count) => Array.from({ length: count }, (_, i) => shown(from + i));

beforeEach(() => {
    jest.resetAllMocks();
    repository.countShown.mockResolvedValue(3);
    // Returned in another order than asked for, as a database may.
    repository.findTrainingFields.mockImplementation(async (ids) => [...ids].reverse().map((id) => ({
        id, rank: Number(id.slice(1)), profile_snapshot: { viewer: {}, candidate: {} }
    })));
});

const readAll = async () => {
    let text = '';
    for await (const chunk of trainingChunks(range)) text += chunk.text;
    return text.trimEnd().split('\r\n').map((line) => line.slice(1, -1).split('","'));
};

test('one row per suggestion over all batches, each with its own fields', async () => {
    repository.findShown.mockResolvedValueOnce(page(0, 500)).mockResolvedValueOnce(page(500, 2));
    const [header, ...rows] = await readAll();
    expect(header).toEqual(TRAINING_COLUMNS);
    expect(rows).toHaveLength(502);
    const [id, rank] = ['suggestion_id', 'rank'].map((column) => header.indexOf(column));
    expect(rows.every((row) => row[id] === `s${row[rank]}`)).toBe(true);
});

test('reads only suggestions whose 30 days are over', async () => {
    repository.findShown.mockResolvedValue([]);
    expect(await readAll()).toHaveLength(1);
    expect(repository.findShown.mock.calls[0][0].to.getTime()).toBe(ago(30).getTime() + 1);
    await getTrainingCounts({ ...range, to: ago(50) });
    expect(repository.countShown.mock.calls.map(([call]) => call.to)).toEqual([ago(50), ago(50)]);
});

test('the guide has a line for each column', () => {
    expect(columnGuideCsv().trimEnd().split('\r\n')).toHaveLength(TRAINING_COLUMNS.length + 1);
});
