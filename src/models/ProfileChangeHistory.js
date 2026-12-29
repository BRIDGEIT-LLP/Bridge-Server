'use strict';

const { DataTypes } = require('sequelize');

/**
 * What a user changed on their profile after onboarding: changes = { field: { old, new } }.
 * Never updated; one row per save that changed something.
 */
module.exports = (sequelize) => {

    const ProfileChangeHistory = sequelize.define('ProfileChangeHistory', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: false
        },

        company_id: {
            type: DataTypes.UUID,
            allowNull: true
        },

        role_id: {
            type: DataTypes.INTEGER,
            allowNull: true
        },

        changes: {
            type: DataTypes.JSONB,
            allowNull: false
        },

        created_by: {
            type: DataTypes.UUID,
            allowNull: false
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }

    }, {
        tableName: 'profile_change_history',
        timestamps: false,
        indexes: [
            { fields: ['user_id', 'company_id', 'role_id', 'id'], name: 'profile_change_history_user_idx' }
        ]
    });

    return ProfileChangeHistory;
};
