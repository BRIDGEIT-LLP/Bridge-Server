'use strict';

const { DataTypes } = require('sequelize');

/** What an admin recorded about an accepted introduction. Null means not recorded. */
module.exports = (sequelize) => {
    const IntroductionOutcome = sequelize.define('IntroductionOutcome', {
        connection_id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            allowNull: false,
            references: { model: 'user_connection', key: 'id' }
        },
        meeting_held: { type: DataTypes.BOOLEAN, allowNull: true },
        progressed: { type: DataTypes.BOOLEAN, allowNull: true },
        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        updated_at: { type: DataTypes.DATE, allowNull: true },
        updated_by: {
            type: DataTypes.UUID,
            allowNull: true,
            references: { model: 'admin', key: 'id' }
        }
    }, {
        tableName: 'introduction_outcome',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    IntroductionOutcome.associate = (models) => {
        IntroductionOutcome.belongsTo(models.UserConnection, { foreignKey: 'connection_id', as: 'connection' });
        IntroductionOutcome.belongsTo(models.Admin, { foreignKey: 'updated_by', as: 'updatedByAdmin' });
    };

    return IntroductionOutcome;
};
