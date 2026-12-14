'use strict';

const { DataTypes } = require('sequelize');

/** Matching-engine scoring values, one row per value. Read by matchingRepository.getScoringConfig. */
module.exports = (sequelize) => {

    const MatchingConfig = sequelize.define('MatchingConfig', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        config_group: {
            type: DataTypes.STRING,
            allowNull: false
        },
        config_key: {
            type: DataTypes.STRING,
            allowNull: false
        },
        config_value: {
            type: DataTypes.DECIMAL(10, 4),
            allowNull: false
        },
        description: {
            type: DataTypes.STRING,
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
        tableName: 'matching_config',
        timestamps: true,
        initialAutoIncrement: 1,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            {
                name: 'matching_config_group_key_unique',
                unique: true,
                fields: ['config_group', 'config_key'],
                where: { is_deleted: false }
            }
        ]
    });

    return MatchingConfig;
};
