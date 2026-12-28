/**
 * Writes the training file for the matching model: one row per suggestion that was shown and whose
 * 30 days are over. Next to it goes a second file that says what each column may be used for.
 * Reads the database only. See docs/phase2/training-file.md.
 *
 *   npx cross-env APP_ENV=local node scripts/export-matching-training-file.js --out ../ml/data/training.csv
 *   Optional: --from 2027-01-01 --to 2027-07-01   (first shown from / before, UTC)
 *
 * The file holds coded member ids and profile values. Treat it as personal data.
 */
process.env.APP_ENV = process.env.APP_ENV || 'local';
require('dotenv').config({ path: process.env.APP_ENV === 'uat' ? '.env.uat' : '.env' });

const fs = require('fs');
const { parseArgs } = require('util');
const { sequelize } = require('../src/models');
const { trainingChunks, columnGuideCsv, getTrainingCounts } = require('../src/services/matchingTrainingService');

const readDate = (name, value, otherwise) => {
    if (value === undefined) return otherwise;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime())) throw new Error(`--${name} must be a date like 2027-01-31`);
    return date;
};

const readOptions = () => {
    const { values } = parseArgs({ options: { out: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } });
    if (!values.out || !values.out.endsWith('.csv')) throw new Error('--out must name a .csv file');
    const now = new Date();
    return { out: values.out, range: { now, from: readDate('from', values.from, new Date(0)), to: readDate('to', values.to, now) } };
};

const writeFile = async (out, range) => {
    const file = await fs.promises.open(out, 'wx');
    let rows = -1;
    try {
        for await (const chunk of trainingChunks(range)) {
            await file.write(chunk);
            rows += chunk.split('\r\n').length - 1;
        }
    } finally {
        await file.close();
    }
    return rows;
};

(async () => {
    try {
        const { out, range } = readOptions();
        const guide = out.replace(/\.csv$/, '-columns.csv');
        for (const path of [out, guide]) {
            if (fs.existsSync(path)) throw new Error(`${path} already exists`);
        }
        console.info(`source  ${process.env.DB_HOST} / ${process.env.DB_NAME}  (APP_ENV=${process.env.APP_ENV})`);
        const { shown, settled } = await getTrainingCounts(range);
        const rows = await writeFile(out, range);
        fs.writeFileSync(guide, columnGuideCsv(), { flag: 'wx' });
        console.info(`shown ${shown}, 30 days over ${settled}, still open ${shown - settled}, rows written ${rows}`);
        if (rows !== settled) throw new Error('the number of rows does not match the database. Do not use this file.');
        console.info(`${out}\n${guide}`);
    } catch (err) {
        console.error('FAILED:', err.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
