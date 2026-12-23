'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const Notification = sequelize.define('Notification', {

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

        // e.g. 'PAYMENT_FAILED', 'PAYMENT_SUCCESS', 'SUBSCRIPTION_GRACE',
        // 'SUBSCRIPTION_SUSPENDED', 'SUBSCRIPTION_EXPIRY_REMINDER'.
        type: {
            type: DataTypes.STRING(50),
            allowNull: false
        },

        // UI tab the notification is filed under (requests / messages / offers /
        // account / introductions). Derived from `type` — see utils/notificationTypes.js.
        category: {
            type: DataTypes.STRING(30),
            allowNull: false,
            defaultValue: 'account'
        },

        // At most one UNREAD notification per (user, dedupe_key): repeat events
        // (e.g. 5 chat messages in the same deal room) update that row instead
        // of piling up. Enforced by a partial unique index.
        dedupe_key: {
            type: DataTypes.STRING(150),
            allowNull: true
        },

        title: {
            type: DataTypes.STRING(255),
            allowNull: false
        },

        message: {
            type: DataTypes.TEXT,
            allowNull: false
        },

        // Arbitrary structured context (subscription_id, amount, etc.) for the
        // frontend to deep-link off of, without needing a per-type payload shape.
        data: {
            type: DataTypes.JSONB,
            allowNull: true
        },

        is_read: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },

        read_at: {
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
        tableName: 'notification',
        timestamps: true,
        initialAutoIncrement: 1,
        indexes: [
            { name: 'notification_user_company_read_created_idx', fields: ['user_id', 'company_id', 'is_read', 'created_at'] },
            { name: 'notification_user_category_created_idx', fields: ['user_id', 'category', 'created_at'] }
        ],
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    Notification.associate = (models) => {

        Notification.belongsTo(models.User, {
            foreignKey: 'user_id',
            as: 'user'
        });

        Notification.belongsTo(models.Company, {
            foreignKey: 'company_id',
            as: 'company'
        });

    };

    return Notification;
};
