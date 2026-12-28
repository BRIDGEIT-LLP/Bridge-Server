'use strict';

const { Op } = require('sequelize');
const { MatchingEvent } = require('../models');

/**
 * Write one matching lifecycle event to the matching_events table.
 *
 * @param {object} params
 * @param {string} params.userId            UUID of the user who received the match
 * @param {string|null} [params.userCompanyId]   Company the user is signed in under
 * @param {number|null} [params.userRoleId]      Role the user is signed in under
 * @param {string} params.matchProfileId    UUID of the profile that was recommended
 * @param {string|null} [params.matchCompanyId]  Company of the recommended profile
 * @param {number|null} [params.matchRoleId]     Role of the recommended profile
 * @param {string} [params.algorithmType]   'rule_based' | 'ml_model'  (default: 'rule_based')
 * @param {number|null} [params.compatibilityScore]  0–100 score from matching engine
 * @param {string|null} [params.matchSector]         Primary sector of the matched profile
 * @param {string|null} [params.suggestionId]      Suggestion the event came from
 * @param {number|null} [params.connectionId]      Connection request the event is about
 * @param {number|null} [params.displayedPosition] Place of the card on screen, from 1
 * @param {string|null} [params.actorType]         one of EVENT_ACTORS (models/MatchingEvent.js)
 * @param {string|null} [params.irrelevantReason]  one of IRRELEVANT_REASONS, with 'irrelevant_flag'
 * @param {Date} [params.actionAt]          When it happened (default: now)
 * @param {string} [params.createdBy]       Who did it (default: userId)
 * @param {string} [params.id]              Fixed id: logging the same id again adds nothing
 * @param {string} [params.action]          one of MATCHING_EVENT_ACTIONS (models/MatchingEvent.js)
 */
const logMatchingEvent = async ({
    userId,
    userCompanyId    = null,
    userRoleId       = null,
    matchProfileId,
    matchCompanyId   = null,
    matchRoleId      = null,
    algorithmType    = 'rule_based',
    compatibilityScore = null,
    matchSector      = null,
    suggestionId     = null,
    connectionId     = null,
    displayedPosition = null,
    actorType        = null,
    irrelevantReason = null,
    actionAt         = new Date(),
    createdBy        = userId,
    id,
    action           = 'shown'
}, { transaction } = {}) => {
    const event = {
        user_id: userId,
        user_company_id: userCompanyId,
        user_role_id: userRoleId,
        match_profile_id: matchProfileId,
        match_company_id: matchCompanyId,
        match_role_id: matchRoleId,
        algorithm_type: algorithmType,
        compatibility_score: compatibilityScore,
        match_sector: matchSector,
        action,
        suggestion_id: suggestionId,
        connection_id: connectionId,
        displayed_position: displayedPosition,
        actor_type: actorType,
        irrelevant_reason: irrelevantReason,
        action_at: actionAt,
        created_by: createdBy
    };
    if (id) {
        return await MatchingEvent.bulkCreate([{ ...event, id }], { ignoreDuplicates: true, transaction });
    }
    return await MatchingEvent.create(event, { transaction });
};

const findById = async (id) => {
    return await MatchingEvent.findByPk(id);
};

const findByIds = async (ids) => {
    if (ids.length === 0) return [];
    return await MatchingEvent.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id'] });
};

module.exports = { logMatchingEvent, findById, findByIds };
