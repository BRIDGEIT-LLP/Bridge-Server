'use strict';

const { DataTypes } = require('sequelize');

/**
 * One row each time a subscription is created or changed.
 * changed_by is a user or admin id; NULL means the system.
 */
module.exports = (sequelize) => {

    const SubscriptionHistory = sequelize.define('SubscriptionHistory', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        user_subscription_id: {
            type: DataTypes.INTEGER,
            allowNull: false
        },

        status: {
            type: DataTypes.TEXT,
            allowNull: false
        },

        plan_id: {
            type: DataTypes.INTEGER,
            allowNull: false
        },

        changed_by: {
            type: DataTypes.UUID,
            allowNull: true
        },

        reason: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }

    }, {
        tableName: 'subscription_history',
        timestamps: false,
        indexes: [
            { fields: ['user_subscription_id', 'id'], name: 'subscription_history_subscription_idx' }
        ]
    });

    return SubscriptionHistory;
};
