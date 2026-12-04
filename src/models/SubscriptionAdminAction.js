'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const SubscriptionAdminAction = sequelize.define('SubscriptionAdminAction', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        // Target of the action — at most one of these is set depending on `action`
        // (a subscription-level action vs. a referral-credit-level action).
        user_subscription_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
                model: 'user_subscription',
                key: 'id'
            }
        },

        referral_credit_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
                model: 'subscription_referral_credit',
                key: 'id'
            }
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: true,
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

        // 'MANUAL_ACTIVATE' | 'EXTEND_TRIAL' | 'REFERRAL_CREDIT_FORCE_APPLY'
        action: {
            type: DataTypes.STRING(50),
            allowNull: false
        },

        reason: {
            type: DataTypes.STRING,
            allowNull: false
        },

        metadata: {
            type: DataTypes.JSONB,
            allowNull: true
        },

        created_by: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'admin',
                key: 'id'
            }
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        }

    }, {
        tableName: 'subscription_admin_action_history',
        timestamps: false,
        initialAutoIncrement: 1
    });

    SubscriptionAdminAction.associate = (models) => {

        SubscriptionAdminAction.belongsTo(models.UserSubscription, {
            foreignKey: 'user_subscription_id',
            as: 'subscription'
        });

        SubscriptionAdminAction.belongsTo(models.SubscriptionReferralCredit, {
            foreignKey: 'referral_credit_id',
            as: 'referral_credit'
        });

        SubscriptionAdminAction.belongsTo(models.User, {
            foreignKey: 'user_id',
            as: 'user'
        });

        SubscriptionAdminAction.belongsTo(models.Company, {
            foreignKey: 'company_id',
            as: 'company'
        });

        SubscriptionAdminAction.belongsTo(models.Admin, {
            foreignKey: 'created_by',
            as: 'performed_by_admin'
        });

    };

    return SubscriptionAdminAction;
};
