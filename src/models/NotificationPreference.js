'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const NotificationPreference = sequelize.define('NotificationPreference', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },

        // One of NOTIFICATION_CATEGORY_VALUES. A missing row means "all channels on".
        category: {
            type: DataTypes.STRING(30),
            allowNull: false
        },

        in_app: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },

        // Stored now so the future email channel is a drop-in; not acted on yet.
        email: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },

        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
        created_by: { type: DataTypes.UUID, allowNull: true },
        updated_at: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
        updated_by: { type: DataTypes.UUID, allowNull: true },
        is_deleted: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: false },
        deleted_at: { type: DataTypes.DATE, allowNull: true },
        deleted_by: { type: DataTypes.UUID, allowNull: true }

    }, {
        tableName: 'notification_preference',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            { name: 'notification_preference_user_category_uniq', unique: true, fields: ['user_id', 'category'] }
        ]
    });

    NotificationPreference.associate = (models) => {
        NotificationPreference.belongsTo(models.User, { foreignKey: 'user_id', as: 'user' });
    };

    return NotificationPreference;
};
