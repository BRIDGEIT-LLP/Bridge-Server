'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const SubscriptionReferralCredit = sequelize.define('SubscriptionReferralCredit', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        referrer_user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'user',
                key: 'id'
            }
        },

        referrer_company_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'company',
                key: 'id'
            }
        },

        referred_user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'user',
                key: 'id'
            }
        },

        referred_company_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'company',
                key: 'id'
            }
        },

        // Denormalized for display on the referrer's "Vouch for someone" card.
        referral_code: {
            type: DataTypes.STRING(50),
            allowNull: false
        },

        status: {
            type: DataTypes.ENUM('pending', 'applied'),
            allowNull: false,
            defaultValue: 'pending'
        },

        // The referrer's billing cycle the free month was applied to.
        credited_subscription_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
                model: 'user_subscription',
                key: 'id'
            }
        },

        applied_at: {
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
        }

    }, {
        tableName: 'subscription_referral_credit',
        timestamps: true,
        initialAutoIncrement: 1,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    SubscriptionReferralCredit.associate = (models) => {

        SubscriptionReferralCredit.belongsTo(models.User, {
            foreignKey: 'referrer_user_id',
            as: 'referrer_user'
        });

        SubscriptionReferralCredit.belongsTo(models.Company, {
            foreignKey: 'referrer_company_id',
            as: 'referrer_company'
        });

        SubscriptionReferralCredit.belongsTo(models.User, {
            foreignKey: 'referred_user_id',
            as: 'referred_user'
        });

        SubscriptionReferralCredit.belongsTo(models.Company, {
            foreignKey: 'referred_company_id',
            as: 'referred_company'
        });

        SubscriptionReferralCredit.belongsTo(models.UserSubscription, {
            foreignKey: 'credited_subscription_id',
            as: 'credited_subscription'
        });

    };

    return SubscriptionReferralCredit;
};
