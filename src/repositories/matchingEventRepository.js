'use strict';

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
    action           = 'shown'
}) => {
    return await MatchingEvent.create({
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
        action_at: new Date(),
        created_by: userId
    });
};

module.exports = { logMatchingEvent };