'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const PaywallPromptLog = sequelize.define('PaywallPromptLog', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'user',
                key: 'id'
            }
        },

        company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: {
                model: 'company',
                key: 'id'
            }
        },

        // e.g. 'request_introduction' — the gated action that triggered the
        // paywall prompt (FRD §3.5.2 S39: "is logged for admin reporting").
        action: {
            type: DataTypes.STRING(100),
            allowNull: false
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        }

    }, {
        tableName: 'paywall_prompt_log',
        timestamps: false,
        initialAutoIncrement: 1
    });

    PaywallPromptLog.associate = (models) => {

        PaywallPromptLog.belongsTo(models.User, {
            foreignKey: 'user_id',
            as: 'user'
        });

        PaywallPromptLog.belongsTo(models.Company, {
            foreignKey: 'company_id',
            as: 'company'
        });

    };

    return PaywallPromptLog;
};
