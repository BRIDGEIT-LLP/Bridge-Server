'use strict';

const { DataTypes } = require('sequelize');

/** The scoring values behind each matching_suggestion.scorer_version. Written once per version, never changed. */
module.exports = (sequelize) => {
    const MatchingScorerVersion = sequelize.define('MatchingScorerVersion', {
        scorer_version: { type: DataTypes.STRING(50), primaryKey: true, allowNull: false },

        // As matchingRepository.getScoringConfig returned it: { config_group: { config_key: number } }.
        scoring_config: { type: DataTypes.JSONB, allowNull: false },

        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
    }, {
        tableName: 'matching_scorer_version',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false
    });

    return MatchingScorerVersion;
};
