'use strict';

/**
 * Schema for matching suggestions, used by apply-/rollback-matching-suggestions-migration.js.
 * Keep in sync with src/models/MatchingSuggestion.js, MatchingScorerVersion.js, MatchingEvent.js and IntroductionOutcome.js.
 * Every statement can be run again safely.
 */
const UP = [
    `CREATE TABLE IF NOT EXISTS matching_suggestion (
        id UUID PRIMARY KEY,
        pair_id UUID NOT NULL,
        viewer_user_id UUID NOT NULL REFERENCES "user" (id),
        viewer_role_id INTEGER NOT NULL REFERENCES company_role_master (id),
        viewer_company_id UUID REFERENCES company (id),
        candidate_user_id UUID NOT NULL REFERENCES "user" (id),
        candidate_role_id INTEGER NOT NULL REFERENCES company_role_master (id),
        candidate_company_id UUID REFERENCES company (id),
        rank INTEGER NOT NULL,
        displayed_position INTEGER NOT NULL,
        compatibility_score NUMERIC(5, 2) NOT NULL,
        algorithm_type VARCHAR(50) NOT NULL,
        scorer_version VARCHAR(50) NOT NULL,
        reason_shown TEXT,
        scope VARCHAR(20) NOT NULL,
        surface VARCHAR(20) NOT NULL,
        served_at TIMESTAMPTZ NOT NULL,
        first_shown_at TIMESTAMPTZ,
        last_shown_at TIMESTAMPTZ,
        shown_count INTEGER NOT NULL DEFAULT 0,
        profile_snapshot JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ
    )`,
    `CREATE INDEX IF NOT EXISTS matching_suggestion_viewer_candidate_idx
        ON matching_suggestion (viewer_user_id, viewer_role_id, candidate_user_id, candidate_role_id, served_at)`,
    `CREATE INDEX IF NOT EXISTS matching_suggestion_pair_id_idx ON matching_suggestion (pair_id)`,
    `ALTER TABLE matching_events
        ADD COLUMN IF NOT EXISTS suggestion_id UUID REFERENCES matching_suggestion (id) ON DELETE SET NULL`,
    `ALTER TABLE matching_events ADD COLUMN IF NOT EXISTS displayed_position INTEGER`,
    `ALTER TABLE matching_events ADD COLUMN IF NOT EXISTS actor_type VARCHAR(20)`,
    `ALTER TABLE matching_events ADD COLUMN IF NOT EXISTS irrelevant_reason VARCHAR(50)`,
    `CREATE INDEX IF NOT EXISTS matching_events_suggestion_id_action_idx ON matching_events (suggestion_id, action)`,
    `ALTER TABLE matching_events ADD COLUMN IF NOT EXISTS connection_id INTEGER REFERENCES user_connection (id)`,
    `CREATE INDEX IF NOT EXISTS matching_events_connection_id_idx ON matching_events (connection_id)`,
    `CREATE INDEX IF NOT EXISTS matching_suggestion_first_shown_idx ON matching_suggestion (first_shown_at, id)`,
    `CREATE INDEX IF NOT EXISTS user_connection_pair_idx ON user_connection (requester_user_id, recipient_user_id)`,
    `CREATE INDEX IF NOT EXISTS user_connection_status_log_connection_idx ON user_connection_status_log (connection_id)`,
    `CREATE TABLE IF NOT EXISTS introduction_outcome (
        connection_id INTEGER PRIMARY KEY REFERENCES user_connection (id),
        meeting_held BOOLEAN,
        progressed BOOLEAN,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ,
        updated_by UUID REFERENCES "admin" (id)
    )`,
    `ALTER TABLE matching_suggestion ADD COLUMN IF NOT EXISTS factor_points JSONB`,
    `CREATE TABLE IF NOT EXISTS matching_scorer_version (
        scorer_version VARCHAR(50) PRIMARY KEY,
        scoring_config JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`
];

/** Removes only the points per factor and the scoring values, and keeps every suggestion. */
const SCORING_DETAIL_DOWN = [
    `DROP TABLE IF EXISTS matching_scorer_version`,
    `ALTER TABLE IF EXISTS matching_suggestion DROP COLUMN IF EXISTS factor_points`
];

const DOWN = [
    ...SCORING_DETAIL_DOWN,
    `DROP TABLE IF EXISTS introduction_outcome`,
    `DROP INDEX IF EXISTS user_connection_status_log_connection_idx`,
    `DROP INDEX IF EXISTS user_connection_pair_idx`,
    `DROP INDEX IF EXISTS matching_events_connection_id_idx`,
    `ALTER TABLE matching_events DROP COLUMN IF EXISTS connection_id`,
    `DROP INDEX IF EXISTS matching_events_suggestion_id_action_idx`,
    `ALTER TABLE matching_events DROP COLUMN IF EXISTS irrelevant_reason`,
    `ALTER TABLE matching_events DROP COLUMN IF EXISTS actor_type`,
    `ALTER TABLE matching_events DROP COLUMN IF EXISTS displayed_position`,
    `ALTER TABLE matching_events DROP COLUMN IF EXISTS suggestion_id`,
    `DROP TABLE IF EXISTS matching_suggestion`
];

/** Runs the statements in one transaction: all of them apply, or none. */
const run = async (sequelize, statements) => {
    await sequelize.transaction(async (transaction) => {
        for (const sql of statements) {
            await sequelize.query(sql, { transaction });
        }
    });
};

module.exports = { UP, DOWN, SCORING_DETAIL_DOWN, run };
