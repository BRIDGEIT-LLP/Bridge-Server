'use strict';

const { DataTypes } = require('sequelize');

/**
 * Document vault of a deal room. Kept apart from deal_room_media (files sent in the chat):
 * a vault upload never creates a chat message, and a chat attachment never lands here.
 */
module.exports = (sequelize) => {

    const DealRoomDocument = sequelize.define('DealRoomDocument', {

        id: {
            type: DataTypes.UUID,
            primaryKey: true,
            defaultValue: DataTypes.UUIDV4,
            allowNull: false
        },

        deal_room_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'deal_room', key: 'id' }
        },

        // Who uploaded it, and under which role / company.
        uploaded_by_user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: 'user', key: 'id' }
        },

        uploaded_by_role_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'company_role_master', key: 'id' }
        },

        uploaded_by_company_id: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'company', key: 'id' }
        },

        s3_key: {
            type: DataTypes.STRING,
            allowNull: false
        },

        file_name: {
            type: DataTypes.STRING,
            allowNull: false
        },

        mime_type: {
            type: DataTypes.STRING,
            allowNull: false
        },

        file_size: {
            type: DataTypes.INTEGER,
            allowNull: false
        },

        // Uploader's restriction: false = the other party can only view it, true = they may also download it.
        download_allowed: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },

        // Deal room stage at upload time.
        stage: {
            type: DataTypes.STRING(50),
            allowNull: true
        },

        // Upload time is created_at.
        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        },
        created_by: { type: DataTypes.UUID, allowNull: true },
        updated_at: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
        updated_by: { type: DataTypes.UUID, allowNull: true },
        is_deleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        deleted_at: { type: DataTypes.DATE, allowNull: true },
        deleted_by: { type: DataTypes.UUID, allowNull: true }

    }, {
        tableName: 'deal_room_document',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            { fields: ['deal_room_id', 'created_at'], name: 'deal_room_document_room_created_idx' }
        ],
        hooks: {
            beforeCreate: (record) => {
                record.updated_at = null;
            }
        }
    });

    DealRoomDocument.associate = (models) => {
        DealRoomDocument.belongsTo(models.DealRoom, { foreignKey: 'deal_room_id', as: 'dealRoom' });
        DealRoomDocument.belongsTo(models.User, { foreignKey: 'uploaded_by_user_id', as: 'uploader' });
        DealRoomDocument.belongsTo(models.CompanyRoleMaster, { foreignKey: 'uploaded_by_role_id', as: 'uploaderRole' });
        DealRoomDocument.belongsTo(models.Company, { foreignKey: 'uploaded_by_company_id', as: 'uploaderCompany' });
    };

    return DealRoomDocument;
};
