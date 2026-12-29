'use strict';

const fs = require('fs');
const { trainingChunks, columnGuideCsv, getTrainingCounts } = require('./matchingTrainingService');
const { hasExportKey } = require('../matching/exportCode');
const { ADMIN_MATCHING_EXPORT_MESSAGES: MESSAGES } = require('../utils/constant');

const writeRows = async (path, range) => {
    const file = await fs.promises.open(path, 'wx');
    let rows = 0;
    try {
        for await (const chunk of trainingChunks(range)) {
            await file.write(chunk.text);
            rows += chunk.rows;
        }
    } finally {
        await file.close();
    }
    return rows;
};

/**
 * Writes the training file and, next to it, the file that explains its columns. Both are written under
 * a temporary name first and get their own name only when complete, so a failed run leaves nothing
 * behind and a file with the final name is always a finished one. Existing files are never touched.
 *
 * @param {Object} options
 * @param {string} options.out - path ending in .csv
 * @param {Object} options.range - { from, to, now }
 * @returns {{ shown: number, settled: number, rows: number, guide: string }}
 */
const writeTrainingFile = async ({ out, range }) => {
    if (!hasExportKey()) throw new Error(MESSAGES.KEY_MISSING);
    const guide = out.replace(/\.csv$/, '-columns.csv');
    for (const path of [out, guide]) {
        if (fs.existsSync(path)) throw new Error(`${path} already exists`);
    }
    const unfinished = (path) => `${path}.${process.pid}.unfinished`;
    const removeUnfinished = () => [out, guide].forEach((path) => fs.rmSync(unfinished(path), { force: true }));
    const stop = () => {
        removeUnfinished();
        process.exit(130);
    };
    process.once('SIGINT', stop);
    let guideDone = false;
    try {
        const { shown, settled } = await getTrainingCounts(range);
        const rows = await writeRows(unfinished(out), range);
        if (rows !== settled) throw new Error(`${rows} rows written, but the database has ${settled}. No file was made.`);
        fs.writeFileSync(unfinished(guide), columnGuideCsv(), { flag: 'wx' });
        // A link fails when the name is taken by now; a rename would replace that file.
        fs.linkSync(unfinished(guide), guide);
        guideDone = true;
        fs.linkSync(unfinished(out), out);
        return { shown, settled, rows, guide };
    } catch (error) {
        if (guideDone) fs.rmSync(guide, { force: true });
        throw error;
    } finally {
        process.removeListener('SIGINT', stop);
        removeUnfinished();
    }
};

module.exports = { writeTrainingFile };
