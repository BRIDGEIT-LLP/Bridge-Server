'use strict';

const { QueryTypes } = require('sequelize');
const { sequelize, IntroductionOutcome } = require('../models');
const { CONNECTION_STATUS } = require('../utils/constant');

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

/** One page of connection requests, newest first, with their recorded outcome. `total` counts every match. */
const findPage = async ({ status, search, limit, offset }) => {
    const from = `
        FROM user_connection c
        JOIN "user" req ON req.id = c.requester_user_id
        JOIN "user" rec ON rec.id = c.recipient_user_id
        LEFT JOIN company req_co ON req_co.id = c.requester_company_id
        LEFT JOIN company rec_co ON rec_co.id = c.recipient_company_id
        LEFT JOIN company_role_master req_role ON req_role.id = c.requester_role_id
        LEFT JOIN company_role_master rec_role ON rec_role.id = c.recipient_role_id
        LEFT JOIN introduction_outcome o ON o.connection_id = c.id
        LEFT JOIN "admin" a ON a.id = o.updated_by
        WHERE c.is_deleted IS NOT TRUE
          ${status ? 'AND c.status = :status' : ''}
          ${search ? `AND CONCAT_WS(' ', req.first_name, req.last_name, req_co.company_name, '|', rec.first_name, rec.last_name, rec_co.company_name) ILIKE :search` : ''}`;
    const replacements = { status, search: search ? `%${escapeLike(search)}%` : null, limit, offset, accepted: CONNECTION_STATUS.ACCEPTED };

    const [rows, [{ total }]] = await Promise.all([
        sequelize.query(
            `SELECT c.id, c.status, c.created_at, c.match_percentage,
                    (SELECT MIN(l.created_at) FROM user_connection_status_log l
                     WHERE l.connection_id = c.id AND l.status = :accepted) AS accepted_at,
                    CONCAT_WS(' ', req.first_name, req.last_name) AS requester_name,
                    req_co.company_name AS requester_company, req_role.role_code AS requester_role,
                    CONCAT_WS(' ', rec.first_name, rec.last_name) AS recipient_name,
                    rec_co.company_name AS recipient_company, rec_role.role_code AS recipient_role,
                    o.meeting_held, o.progressed, o.updated_at AS outcome_updated_at,
                    a.name AS outcome_updated_by
             ${from}
             ORDER BY c.created_at DESC, c.id DESC
             LIMIT :limit OFFSET :offset`,
            { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(`SELECT COUNT(*)::int AS total ${from}`, { replacements, type: QueryTypes.SELECT })
    ]);
    return { rows, total };
};

/**
 * The recorded outcome, or null. Others who want to change it wait until the transaction ends, also
 * when there is no row yet, so the old value in the activity log is always the one that was replaced.
 */
const findOutcomeForUpdate = async (connectionId, { transaction }) => {
    await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:lockKey))', {
        replacements: { lockKey: `introduction_outcome:${connectionId}` },
        transaction
    });
    return await IntroductionOutcome.findByPk(connectionId, { transaction });
};

/** `changes` holds only the fields to change (meeting_held, progressed); the other one keeps its value. */
const saveOutcome = async ({ connectionId, changes, adminId }, options = {}) => {
    const [saved] = await IntroductionOutcome.upsert(
        { connection_id: connectionId, ...changes, updated_by: adminId },
        { fields: ['connection_id', ...Object.keys(changes), 'updated_by', 'updated_at'], returning: true, ...options }
    );
    return saved;
};

module.exports = { findPage, findOutcomeForUpdate, saveOutcome };
