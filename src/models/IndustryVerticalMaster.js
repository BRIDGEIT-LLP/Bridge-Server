'use strict';

const { DataTypes } = require('sequelize');

// One row per industry vertical + segment.
module.exports = (sequelize) => {
    const IndustryVerticalMaster = sequelize.define('IndustryVerticalMaster', {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },
        // Same codes as the values saved in user.primary_sector
        vertical_code: {
            type: DataTypes.STRING,
            allowNull: false
        },
        vertical_name: {
            type: DataTypes.STRING,
            allowNull: false
        },
        segment_name: {
            type: DataTypes.STRING,
            allowNull: false
        },
        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        updated_at: {
            type: DataTypes.DATE,
            allowNull: true
        }
    }, {
        tableName: 'industry_vertical_master',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            {
                name: 'industry_vertical_master_code_segment_unique',
                unique: true,
                fields: ['vertical_code', 'segment_name']
            }
        ]
    });

    return IndustryVerticalMaster;
};
