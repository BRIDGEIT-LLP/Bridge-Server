'use strict';

const matchingExportRepository = require('../repositories/matchingExportRepository');
const { shownBatches } = require('./matchingExportService');
const { csvLine } = require('../matching/exportRow');
const { SUGGESTION_WINDOW_MS } = require('../matching/matchingConfig');
const { COLUMN_GUIDE, TRAINING_COLUMNS, toTrainingRow } = require('../matching/trainingRow');

/** The part of the range whose 30 days are over at range.now. */
const settledRange = (range) => {
    const lastSettled = new Date(range.now.getTime() - SUGGESTION_WINDOW_MS + 1);
    return { ...range, to: range.to < lastSettled ? range.to : lastSettled };
};

/** The training file as chunks of { text, rows }: one row per shown suggestion whose 30 days are over. */
async function* trainingChunks(range) {
    yield { text: csvLine(TRAINING_COLUMNS), rows: 0 };
    for await (const suggestions of shownBatches(settledRange(range))) {
        const fields = await matchingExportRepository.findTrainingFields(suggestions.map((suggestion) => suggestion.id));
        const byId = new Map(fields.map((row) => [row.id, row]));
        const text = suggestions
            .map((suggestion) => toTrainingRow(suggestion, byId.get(suggestion.id)))
            .map((row) => csvLine(TRAINING_COLUMNS.map((column) => row[column])))
            .join('');
        yield { text, rows: suggestions.length };
    }
}

/** What each column is and what it may be used for, as a CSV. */
const columnGuideCsv = () => [['column', 'use', 'type', 'meaning'], ...COLUMN_GUIDE].map(csvLine).join('');

const getTrainingCounts = async (range) => {
    const [shown, settled] = await Promise.all([
        matchingExportRepository.countShown(range),
        matchingExportRepository.countShown(settledRange(range))
    ]);
    return { shown, settled };
};

module.exports = { trainingChunks, columnGuideCsv, getTrainingCounts };
