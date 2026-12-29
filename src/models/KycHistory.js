'use strict';

const { DataTypes } = require('sequelize');

/**
 * One row each time a company's KYC status is set.
 * changed_by is a user or admin id; NULL means the system.
 */
module.exports = (sequelize) => {

    const KycHistory = sequelize.define('KycHistory', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        company_id: {
            type: DataTypes.UUID,
            allowNull: false
        },

        status: {
            type: DataTypes.TEXT,
            allowNull: false
        },

        reason: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        changed_by: {
            type: DataTypes.UUID,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }

    }, {
        tableName: 'kyc_history',
        timestamps: false,
        indexes: [
            { fields: ['company_id', 'id'], name: 'kyc_history_company_idx' }
        ]
    });

    return KycHistory;
};
