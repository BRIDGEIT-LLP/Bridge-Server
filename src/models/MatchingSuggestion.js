'use strict';

const { DataTypes } = require('sequelize');

/** Screens that create suggestion records. */
const SUGGESTION_SURFACES = {
    INTRODUCTIONS: 'introductions',
    HOME: 'home'
};

/**
 * One suggestion of a candidate to a member (the viewer), per role pair, per 30 days from its
 * first showing. matching_events.suggestion_id points here.
 *
 * Until it is first shown, a row follows the latest serving. After that its score, version,
 * reason and snapshot stay as the member first saw them.
 */
module.exports = (sequelize) => {

    const MatchingSuggestion = sequelize.define('MatchingSuggestion', {

        id: {
            type: DataTypes.UUID,
            primaryKey: true,
            defaultValue: DataTypes.UUIDV4,
            allowNull: false
        },

        // Same value whichever of the two members is the viewer.
        pair_id: { type: DataTypes.UUID, allowNull: false },

        viewer_user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },
        viewer_role_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'company_role_master', key: 'id' }
        },
        viewer_company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'company', key: 'id' }
        },

        candidate_user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },
        candidate_role_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'company_role_master', key: 'id' }
        },
        candidate_company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'company', key: 'id' }
        },

        // Place in the engine's ranking, and place in the list sent to the screen. Both from 1.
        rank: { type: DataTypes.INTEGER, allowNull: false },
        displayed_position: { type: DataTypes.INTEGER, allowNull: false },

        compatibility_score: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
        algorithm_type: { type: DataTypes.STRING(50), allowNull: false },
        scorer_version: { type: DataTypes.STRING(50), allowNull: false },
        reason_shown: { type: DataTypes.TEXT, allowNull: true },

        // { factor: { points, max } } as the scorer gave them. The points add up to compatibility_score,
        // which stops at 100. Null on rows saved before this was recorded.
        factor_points: { type: DataTypes.JSONB, allowNull: true },

        scope: { type: DataTypes.STRING(20), allowNull: false },
        surface: { type: DataTypes.STRING(20), allowNull: false },

        served_at: { type: DataTypes.DATE, allowNull: false },
        first_shown_at: { type: DataTypes.DATE, allowNull: true },
        last_shown_at: { type: DataTypes.DATE, allowNull: true },
        shown_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

        // { viewer, candidate }: matching fields only (matching/suggestionSnapshot.js).
        profile_snapshot: { type: DataTypes.JSONB, allowNull: false },

        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        updated_at: { type: DataTypes.DATE, allowNull: true }

    }, {
        tableName: 'matching_suggestion',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            {
                name: 'matching_suggestion_viewer_candidate_idx',
                fields: ['viewer_user_id', 'viewer_role_id', 'candidate_user_id', 'candidate_role_id', 'served_at']
            },
            { name: 'matching_suggestion_pair_id_idx', fields: ['pair_id'] },
            { name: 'matching_suggestion_first_shown_idx', fields: ['first_shown_at', 'id'] }
        ]
    });

    return MatchingSuggestion;
};

module.exports.SUGGESTION_SURFACES = SUGGESTION_SURFACES;
