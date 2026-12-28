'use strict';

const { sequelize } = require('../models');
const introductionRepository = require('../repositories/introductionRepository');
const connectionRepository = require('../repositories/connectionRepository');
const adminManagementRepository = require('../repositories/adminManagementRepository');
const ServiceResponse = require('../utils/ServiceResponse');
const { ADMIN_ACTIVITY_ACTIONS, ADMIN_INTRODUCTION_MESSAGES: MESSAGES, CONNECTION_STATUS } = require('../utils/constant');
const { errorLogger } = require('../configs/logger');

const party = (row, side) => ({
    name: row[`${side}_name`] || null,
    company: row[`${side}_company`] ?? null,
    role: row[`${side}_role`] ?? null
});

const listIntroductions = async ({ status, search, page, limit }) => {
    try {
        const { rows, total } = await introductionRepository.findPage({ status, search, limit, offset: (page - 1) * limit });
        const introductions = rows.map((row) => ({
            connectionId: row.id,
            status: row.status,
            requestedAt: row.created_at,
            acceptedAt: row.accepted_at,
            matchPercentage: row.match_percentage,
            requester: party(row, 'requester'),
            recipient: party(row, 'recipient'),
            meetingHeld: row.meeting_held,
            progressed: row.progressed,
            outcomeUpdatedAt: row.outcome_updated_at,
            outcomeUpdatedBy: row.outcome_updated_by ?? null
        }));
        return ServiceResponse.success({ message: MESSAGES.LIST_SUCCESS, data: { introductions, total, page, limit }, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: MESSAGES.LIST_FAILED, statusCode: 500 });
    }
};

/** Saves the answers and, in the same transaction, who changed which one from what to what. */
const saveWithHistory = async ({ connectionId, changes, adminId }) => {
    return await sequelize.transaction(async (transaction) => {
        const before = await introductionRepository.findOutcomeForUpdate(connectionId, { transaction });
        const saved = await introductionRepository.saveOutcome({ connectionId, changes, adminId }, { transaction });
        const changed = Object.keys(changes)
            .map((field) => [field, { from: before?.[field] ?? null, to: changes[field] }])
            .filter(([, { from, to }]) => from !== to);
        if (changed.length > 0) {
            await adminManagementRepository.logAdminActivity({
                admin_id: adminId,
                performed_by: adminId,
                action: ADMIN_ACTIVITY_ACTIONS.INTRODUCTION_OUTCOME_UPDATED,
                metadata: { connection_id: connectionId, ...Object.fromEntries(changed) }
            }, { transaction });
        }
        return saved;
    });
};

/** meetingHeld and progressed: true, false, null to clear, or undefined to leave as it is. */
const updateOutcome = async ({ connectionId, meetingHeld, progressed, adminId }) => {
    try {
        const connection = await connectionRepository.findById(connectionId);
        if (!connection || connection.is_deleted) {
            return ServiceResponse.error({ message: MESSAGES.NOT_FOUND, statusCode: 404 });
        }
        if (connection.status !== CONNECTION_STATUS.ACCEPTED) {
            return ServiceResponse.error({ message: MESSAGES.NOT_ACCEPTED, statusCode: 409 });
        }
        const changes = {
            ...(meetingHeld !== undefined ? { meeting_held: meetingHeld } : {}),
            ...(progressed !== undefined ? { progressed } : {})
        };
        const saved = await saveWithHistory({ connectionId, changes, adminId });
        return ServiceResponse.success({
            message: MESSAGES.UPDATE_SUCCESS,
            data: { connectionId, meetingHeld: saved.meeting_held, progressed: saved.progressed, outcomeUpdatedAt: saved.updated_at },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: MESSAGES.UPDATE_FAILED, statusCode: 500 });
    }
};

module.exports = { listIntroductions, updateOutcome };
