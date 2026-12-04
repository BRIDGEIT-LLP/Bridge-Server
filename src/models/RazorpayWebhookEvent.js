'use strict';

const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {

    const RazorpayWebhookEvent = sequelize.define('RazorpayWebhookEvent', {

        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
        },

        // Razorpay's own event id — unique, used to dedupe retried webhook deliveries.
        razorpay_event_id: {
            type: DataTypes.STRING(100),
            allowNull: false,
            unique: true
        },

        event_type: {
            type: DataTypes.STRING(100),
            allowNull: false
        },

        payload: {
            type: DataTypes.JSONB,
            allowNull: false
        },

        processed_at: {
            type: DataTypes.DATE,
            allowNull: true
        },

        processing_error: {
            type: DataTypes.TEXT,
            allowNull: true
        },

        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            field: 'created_at'
        }

    }, {
        tableName: 'razorpay_webhook_event',
        timestamps: true,
        initialAutoIncrement: 1,
        createdAt: 'created_at',
        updatedAt: false
    });

    return RazorpayWebhookEvent;
};
