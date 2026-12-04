'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const UserSubscription = sequelize.define('UserSubscription', {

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
            allowNull: false,
            references: {
                model: 'company',
                key: 'id'
            }
        },

        plan_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: 'subscription_plan',
                key: 'id'
            }
        },

        start_date: {
            type: DataTypes.DATE,
            allowNull: false
        },

        end_date: {
            type: DataTypes.DATE,
            allowNull: false
        },

        // 'pending' kept for compatibility with findActivePrememiumSubscription
        // in the connection service. 'trial'/'grace'/'suspended' back the Razorpay
        // payment-failure state machine (FRD §3.4/§3.9).
        status: {
            type: DataTypes.ENUM('pending', 'trial', 'active', 'grace', 'suspended', 'expired', 'cancelled'),
            allowNull: false,
            defaultValue: 'active'
        },

        billing_cycle: {
            type: DataTypes.ENUM('monthly', 'yearly'),
            allowNull: false,
            defaultValue: 'monthly'
        },

        auto_renew: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },

        // User hit "Cancel membership" — stays active until end_date, then does not renew.
        cancel_at_period_end: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },

        // Consecutive failed renewal charges for the current cycle; reset to 0 on success.
        failed_attempt_count: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },

        // Set on the 2nd failure (now + 48h); cleared on success or final suspension.
        grace_period_ends_at: {
            type: DataTypes.DATE,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        },
        created_by: {
            type: DataTypes.UUID,
            allowNull: true
        },
        updated_at: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'updated_at'
        },
        updated_by: {
            type: DataTypes.UUID,
            allowNull: true
        },
        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: true,
            defaultValue: false
        },
        deleted_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        deleted_by: {
            type: DataTypes.UUID,
            allowNull: true
        }

    }, {
        tableName: 'user_subscription',
        timestamps: true,
        initialAutoIncrement: 1,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    UserSubscription.associate = (models) => {

        UserSubscription.belongsTo(models.User, {
            foreignKey: 'user_id',
            as: 'user'
        });

        UserSubscription.belongsTo(models.Company, {
            foreignKey: 'company_id',
            as: 'company'
        });

        UserSubscription.belongsTo(models.SubscriptionPlan, {
            foreignKey: 'plan_id',
            as: 'plan'
        });

        UserSubscription.hasMany(models.SubscriptionPaymentTransaction, {
            foreignKey: 'user_subscription_id',
            as: 'payment_transactions'
        });

    };

    return UserSubscription;
};