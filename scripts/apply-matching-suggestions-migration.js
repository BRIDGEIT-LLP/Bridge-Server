/**
 * Adds the matching_suggestion, introduction_outcome and matching_scorer_version tables, the suggestion_id, connection_id, displayed_position,
 * actor_type and irrelevant_reason columns of matching_events, and indexes on them and on the connection tables. Run it BEFORE starting a server that has the MatchingSuggestion
 * model: that server writes the new columns on every matching event.
 *
 * Only additions, and safe to re-run. Like the other apply-* scripts it does not go through
 * `migrate:run`, because migrations/ is gitignored. It records nothing in "SequelizeMeta",
 * as there is no migration file for a recorded name to point to.
 *
 *   npx cross-env APP_ENV=local node scripts/apply-matching-suggestions-migration.js
 *
 * Undo: scripts/rollback-matching-suggestions-migration.js
 */
process.env.APP_ENV = process.env.APP_ENV || 'local';
require('dotenv').config({ path: process.env.APP_ENV === 'uat' ? '.env.uat' : '.env' });

const { sequelize } = require('../src/models');
const { UP, run } = require('./lib/matching-suggestions-schema');

(async () => {
    console.info(`target  ${process.env.DB_HOST} / ${process.env.DB_NAME}  (APP_ENV=${process.env.APP_ENV})`);
    try {
        await run(sequelize, UP);
        console.info('matching_suggestion, introduction_outcome, matching_scorer_version and the new matching_events columns are in place.');
    } catch (err) {
        console.error('FAILED (rolled back):', err.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
