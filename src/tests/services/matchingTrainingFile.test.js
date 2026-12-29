'use strict';

process.env.MATCHING_EXPORT_KEY = 'made-up-key-for-the-tests-only-0123456789';

jest.mock('../../services/matchingTrainingService', () => ({
    trainingChunks: jest.fn(), getTrainingCounts: jest.fn(), columnGuideCsv: jest.fn()
}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const training = require('../../services/matchingTrainingService');
const env = require('../../configs/env_configs');
const { writeTrainingFile } = require('../../services/matchingTrainingFile');

let folder;
let out;
const files = () => fs.readdirSync(folder).sort();
const chunks = (...list) => async function* generate() {
    for (const item of list) {
        if (item instanceof Error) throw item;
        yield item;
    }
};
const write = () => writeTrainingFile({ out, range: {} });

beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'training-file-'));
    out = path.join(folder, 'training.csv');
    training.getTrainingCounts.mockResolvedValue({ shown: 3, settled: 2 });
    training.columnGuideCsv.mockReturnValue('guide');
    // A line break inside a value must not be counted as a row.
    training.trainingChunks.mockImplementation(chunks({ text: 'head\r\n', rows: 0 }, { text: '"a\r\nb"\r\n"c"\r\n', rows: 2 }));
});
afterEach(() => fs.rmSync(folder, { recursive: true }));

test('writes both files and leaves nothing else', async () => {
    expect(await write()).toEqual({ shown: 3, settled: 2, rows: 2, guide: path.join(folder, 'training-columns.csv') });
    expect(files()).toEqual(['training-columns.csv', 'training.csv']);
    expect(fs.readFileSync(out, 'utf8')).toBe('head\r\n"a\r\nb"\r\n"c"\r\n');
});

test('a run that fails half way leaves nothing, and the next one works', async () => {
    training.trainingChunks.mockImplementationOnce(chunks({ text: 'head\r\n', rows: 0 }, new Error('db down')));
    await expect(write()).rejects.toThrow('db down');
    expect(files()).toEqual([]);
    await write();
    expect(files()).toHaveLength(2);
});

test('a wrong number of rows makes no file', async () => {
    training.getTrainingCounts.mockResolvedValue({ shown: 3, settled: 3 });
    await expect(write()).rejects.toThrow('2 rows written, but the database has 3');
    expect(files()).toEqual([]);
});

test.each(['training.csv', 'training-columns.csv'])('an existing %s stays as it is', async (name) => {
    fs.writeFileSync(path.join(folder, name), 'mine');
    await expect(write()).rejects.toThrow('already exists');
    expect(files()).toEqual([name]);
    expect(fs.readFileSync(path.join(folder, name), 'utf8')).toBe('mine');
});

test('a file that appears during the run is not replaced', async () => {
    training.trainingChunks.mockImplementation(async function* generate() {
        yield { text: 'x', rows: 2 };
        fs.writeFileSync(out, 'mine');
    });
    await expect(write()).rejects.toThrow('EEXIST');
    expect(files()).toEqual(['training.csv']);
    expect(fs.readFileSync(out, 'utf8')).toBe('mine');
});

test('refuses without the key', async () => {
    const key = env.MATCHING_EXPORT_KEY;
    env.MATCHING_EXPORT_KEY = undefined;
    await expect(write()).rejects.toThrow('MATCHING_EXPORT_KEY');
    env.MATCHING_EXPORT_KEY = key;
    expect(files()).toEqual([]);
});
