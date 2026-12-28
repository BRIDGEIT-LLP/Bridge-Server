'use strict';

const { DataTypes } = require('sequelize');

/** Valid action types for matching_events.action */
const MATCHING_EVENT_ACTIONS = {
    SHOWN:            'shown',
    SKIPPED:          'skipped',
    UNSKIPPED:        'unskipped',
    IRRELEVANT_FLAG:  'irrelevant_flag',
    INTERESTED_FLAG: 'interested_flag',
    CONNECTION_SENT:  'connection_sent',
    CONNECTION_REJECTED: 'connection_rejected',
    CONNECTION_ACCEPTED: 'connection_accepted',
    CONNECTION_DECLINED: 'connection_declined',
    FIRST_RESPONSE: 'first_response',
    NO_REPLY: 'no_reply',
    DEAL_ROOM_OPENED: 'deal_room_opened',
    DEAL_ROOM_CLOSED: 'deal_room_closed',
    DOCUMENT_OPENED: 'document_opened',
    PROFILE_VIEWED: 'profile_viewed'
};

/** Optional reasons a member can give with irrelevant_flag */
const IRRELEVANT_REASONS = ['sector', 'location', 'size_or_stage', 'already_know', 'other'];

/** Algorithm types — tracks cold-start vs. ML ratio (FRD 12.3) */
const ALGORITHM_TYPES = {
    RULE_BASED: 'rule_based',
    ML_MODEL:   'ml_model'
};

/** Who did it: the member the profile was suggested to (user_id), or the suggested member (match_profile_id). */
const EVENT_ACTORS = {
    VIEWER:    'viewer',
    CANDIDATE: 'candidate'
};

module.exports = (sequelize) => {

    const MatchingEvent = sequelize.define('MatchingEvent', {

        id: {
            type: DataTypes.UUID,
            primaryKey: true,
            defaultValue: DataTypes.UUIDV4,
            allowNull: false
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },

        // Company / role the acting user was signed in under at the time of the event.
        user_company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'company', key: 'id' }
        },

        user_role_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: { model: 'company_role_master', key: 'id' }
        },

        match_profile_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },

        // Company / role of the suggested profile (a user can hold several roles).
        match_company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'company', key: 'id' }
        },

        match_role_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: { model: 'company_role_master', key: 'id' }
        },

        algorithm_type: {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: ALGORITHM_TYPES.RULE_BASED
        },

        compatibility_score: {
            type: DataTypes.DECIMAL(5, 2),
            allowNull: true
        },

        match_sector: {
            type: DataTypes.STRING(100),
            allowNull: true
        },

        action: {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: MATCHING_EVENT_ACTIONS.SHOWN
        },

        // The suggestion this event came from. Null when there was none, or on older events.
        suggestion_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'matching_suggestion', key: 'id' }
        },

        // The connection request an outcome event is about (connection_sent and everything after it)
        connection_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: { model: 'user_connection', key: 'id' }
        },

        // Place of the card on the member's screen, from 1, as their browser reported it
        displayed_position: {
            type: DataTypes.INTEGER,
            allowNull: true
        },

        // One of EVENT_ACTORS. Null for no_reply: nobody acted.
        actor_type: {
            type: DataTypes.STRING(20),
            allowNull: true
        },

        // One of IRRELEVANT_REASONS, when the member gave a reason with irrelevant_flag
        irrelevant_reason: {
            type: DataTypes.STRING(50),
            allowNull: true
        },

        action_at: {
            type: DataTypes.DATE,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        },

        updated_at: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'updated_at'
        },

        is_deleted:  { type: DataTypes.BOOLEAN,  allowNull: true, defaultValue: false },
        deleted_at:  { type: DataTypes.DATE,     allowNull: true },
        created_by:  { type: DataTypes.UUID,     allowNull: true },
        updated_by:  { type: DataTypes.UUID,     allowNull: true },
        deleted_by:  { type: DataTypes.UUID,     allowNull: true }

    }, {
        tableName:  'matching_events',
        timestamps: true,
        createdAt:  'created_at',
        updatedAt:  'updated_at',
        indexes: [
            { fields: ['user_id'], name: 'matching_events_user_id_idx' },
            { fields: ['action', 'created_at'], name: 'matching_events_action_created_at_idx' },
            { fields: ['suggestion_id', 'action'], name: 'matching_events_suggestion_id_action_idx' },
            { fields: ['connection_id'], name: 'matching_events_connection_id_idx' }
        ]
    });

    MatchingEvent.associate = (models) => {
        MatchingEvent.belongsTo(models.User, {
            foreignKey: 'user_id',
            as: 'user'
        });
        MatchingEvent.belongsTo(models.User, {
            foreignKey: 'match_profile_id',
            as: 'matchProfile'
        });
        MatchingEvent.belongsTo(models.Company, {
            foreignKey: 'user_company_id',
            as: 'userCompany'
        });
        MatchingEvent.belongsTo(models.CompanyRoleMaster, {
            foreignKey: 'user_role_id',
            as: 'userRole'
        });
        MatchingEvent.belongsTo(models.Company, {
            foreignKey: 'match_company_id',
            as: 'matchCompany'
        });
        MatchingEvent.belongsTo(models.CompanyRoleMaster, {
            foreignKey: 'match_role_id',
            as: 'matchRole'
        });
        MatchingEvent.belongsTo(models.MatchingSuggestion, {
            foreignKey: 'suggestion_id',
            as: 'suggestion'
        });
    };

    return MatchingEvent;
};

module.exports.MATCHING_EVENT_ACTIONS = MATCHING_EVENT_ACTIONS;
module.exports.IRRELEVANT_REASONS     = IRRELEVANT_REASONS;
module.exports.ALGORITHM_TYPES        = ALGORITHM_TYPES;
module.exports.EVENT_ACTORS           = EVENT_ACTORS;
