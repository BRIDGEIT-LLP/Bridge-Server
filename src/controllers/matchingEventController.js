'use strict';

const matchingEventRepository = require('../repositories/matchingEventRepository');
const connectionRepository = require('../repositories/connectionRepository');
const HttpResponse = require('../utils/HttpResponse');
const { errorLogger } = require('../configs/logger');
const { isValidUUID } = require('../utils/Helper');
const { MATCHING_EVENT_ACTIONS } = require('../models/MatchingEvent');

// Only the card actions a client may report. connection_sent is logged by the
// server when the request is actually created, so it is not accepted here.
const VALID_ACTIONS = [
    MATCHING_EVENT_ACTIONS.SKIPPED,
    MATCHING_EVENT_ACTIONS.UNSKIPPED,
    MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG,
    MATCHING_EVENT_ACTIONS.INTERESTED_FLAG,
    MATCHING_EVENT_ACTIONS.PROFILE_VIEWED,
];

/**
 * POST /api/v1/matching/events
 * Log a single matching lifecycle event — called fire-and-forget from the
 * frontend explore page whenever the user takes an action on a match card.
 *
 * Body: {
 *   matchProfileId:    string (UUID)  — required
 *   matchRoleId:       number         — required; role of the matched profile
 *   action:            string         — required; one of VALID_ACTIONS
 *   algorithmType?:    string         — 'rule_based' | 'ml_model'
 *   compatibilityScore?: number       — 0–100
 *   matchSector?:      string         — primary sector of the matched profile
 * }
 */
const logMatchEvent = async (req, res, next) => {
    try {
        const { userId, companyId, roleId } = req;
        const { matchProfileId, matchRoleId, action, algorithmType, compatibilityScore, matchSector } = req.body;

        if (!matchProfileId || !isValidUUID(matchProfileId)) {
            return HttpResponse.error(res, {
                message: 'matchProfileId must be a valid UUID.',
                statusCode: 400,
            });
        }

        if (!action || !VALID_ACTIONS.includes(action)) {
            return HttpResponse.error(res, {
                message: `action must be one of: ${VALID_ACTIONS.join(', ')}`,
                statusCode: 400,
            });
        }

        // The matched company comes from the database, not the client; this also
        // confirms the profile really holds that role.
        const matchRole = Number.isInteger(matchRoleId)
            ? await connectionRepository.findRecipientCompanyUserRole(matchProfileId, matchRoleId)
            : null;
        if (!matchRole) {
            return HttpResponse.error(res, {
                message: 'matchRoleId must be a valid role of the matched profile.',
                statusCode: 400,
            });
        }

        await matchingEventRepository.logMatchingEvent({
            userId,
            userCompanyId: companyId,
            userRoleId: roleId,
            matchProfileId,
            matchCompanyId: matchRole.company_id,
            matchRoleId: matchRole.role_id,
            algorithmType,
            compatibilityScore: compatibilityScore != null ? Number(compatibilityScore) : null,
            matchSector: matchSector || null,
            action,
        });

        return HttpResponse.success(res, { message: 'Event logged.', data: {}, statusCode: 200 });

    } catch (error) {
        errorLogger.error(error);
        // "Not relevant" changes what the user sees, so a failed save must be reported.
        if (req.body?.action === MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG) {
            return HttpResponse.error(res, { message: 'Could not mark this profile as not relevant.', statusCode: 500 });
        }
        // 200 with empty body so the frontend fire-and-forget never blocks UX on failure
        return HttpResponse.success(res, { message: 'Event skipped.', data: {}, statusCode: 200 });
    }
};

module.exports = { logMatchEvent };