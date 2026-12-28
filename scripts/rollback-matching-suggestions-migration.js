/**
 * Undoes scripts/apply-matching-suggestions-migration.js. This permanently deletes every
 * suggestion record, the scoring values, every recorded introduction outcome (meeting held, progressed) and the
 * suggestion link, actor and reason on matching events; the events
 * themselves stay. Go back to a server version without the MatchingSuggestion model first.
 *
 * Does nothing without --delete-suggestion-data:
 *   npx cross-env APP_ENV=local node scripts/rollback-matching-suggestions-migration.js --delete-suggestion-data
 *
 * --delete-scoring-detail removes only the points per factor (matching_suggestion.factor_points) and
 * the scoring values (matching_scorer_version). Stop the server first, and go back to a version
 * without the MatchingScorerVersion model before starting it again.
 */
process.env.APP_ENV = process.env.APP_ENV || 'local';
require('dotenv').config({ path: process.env.APP_ENV === 'uat' ? '.env.uat' : '.env' });

const { sequelize } = require('../src/models');
const { DOWN, SCORING_DETAIL_DOWN, run } = require('./lib/matching-suggestions-schema');

(async () => {
    console.info(`target  ${process.env.DB_HOST} / ${process.env.DB_NAME}  (APP_ENV=${process.env.APP_ENV})`);
    const everything = process.argv.includes('--delete-suggestion-data');
    if (!everything && !process.argv.includes('--delete-scoring-detail')) {
        console.error('Nothing changed. This deletes all suggestion records and introduction outcomes; add --delete-suggestion-data to go ahead, or --delete-scoring-detail for only the points per factor and scoring values.');
        process.exitCode = 1;
        return;
    }
    try {
        await run(sequelize, everything ? DOWN : SCORING_DETAIL_DOWN);
        console.info(!everything ? 'matching_scorer_version and matching_suggestion.factor_points are removed.' : 'matching_suggestion, introduction_outcome, matching_scorer_version and the added matching_events columns are removed.');
    } catch (err) {
        console.error('FAILED (rolled back):', err.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
