'use strict';

const { DataTypes } = require('sequelize');

/**
 * One row per document in each KYC submission; rows of one submission share a submission_id.
 * Never updated: kyc_info holds the current upload, this holds what was sent each time.
 */
module.exports = (sequelize) => {

    const KycSubmissionHistory = sequelize.define('KycSubmissionHistory', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        submission_id: {
            type: DataTypes.UUID,
            allowNull: false
        },

        company_id: {
            type: DataTypes.UUID,
            allowNull: true
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: false
        },

        role_id: {
            type: DataTypes.INTEGER,
            allowNull: true
        },

        document_type: {
            type: DataTypes.TEXT,
            allowNull: false
        },

        front_s3_key: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        front_file_name: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        back_s3_key: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        back_file_name: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }

    }, {
        tableName: 'kyc_submission_history',
        timestamps: false,
        indexes: [
            { fields: ['company_id', 'id'], name: 'kyc_submission_history_company_idx' }
        ]
    });

    return KycSubmissionHistory;
};
