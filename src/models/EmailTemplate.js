'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const EmailTemplate = sequelize.define('EmailTemplate', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        template_key: { type: DataTypes.STRING, allowNull: false },
        subject: { type: DataTypes.STRING, allowNull: false },
        html_body: { type: DataTypes.TEXT, allowNull: false },
        text_body: { type: DataTypes.TEXT, allowNull: false },
        description: { type: DataTypes.STRING, allowNull: true },
        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        created_by: { type: DataTypes.UUID, allowNull: true },
        updated_at: { type: DataTypes.DATE, allowNull: true },
        updated_by: { type: DataTypes.UUID, allowNull: true },
        is_deleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        deleted_at: { type: DataTypes.DATE, allowNull: true },
        deleted_by: { type: DataTypes.UUID, allowNull: true }
    }, {
        tableName: 'email_template',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            {
                name: 'email_template_active_key_unique',
                unique: true,
                fields: ['template_key'],
                where: { is_deleted: false }
            }
        ]
    });
    return EmailTemplate;
};
