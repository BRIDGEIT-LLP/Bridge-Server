'use strict';

const matchingEventRepository = require('../repositories/matchingEventRepository');
const connectionRepository = require('../repositories/connectionRepository');
const matchingSuggestionService = require('../services/matchingSuggestionService');
const HttpResponse = require('../utils/HttpResponse');
const { recordSaveFailure } = require('../services/matchingSaveFailures');
const { isValidUUID } = require('../utils/Helper');
const { MATCHING_EVENT_ACTIONS, EVENT_ACTORS, IRRELEVANT_REASONS } = require('../models/MatchingEvent');

// Only the card actions a client may report. connection_sent and every later outcome are
// logged by the server when they happen (services/matchingOutcomeEvents.js), never accepted here.
const VALID_ACTIONS = [
    MATCHING_EVENT_ACTIONS.SHOWN,
    MATCHING_EVENT_ACTIONS.SKIPPED,
    MATCHING_EVENT_ACTIONS.UNSKIPPED,
    MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG,
    MATCHING_EVENT_ACTIONS.INTERESTED_FLAG,
    MATCHING_EVENT_ACTIONS.PROFILE_VIEWED,
];

const MAX_POSITION = 1000;
const isPosition = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_POSITION;

/**
 * POST /api/v1/matching/events
 * Log a single matching lifecycle event — called fire-and-forget from the
 * frontend explore page whenever the user takes an action on a match card.
 *
 * Body: {
 *   matchProfileId:    string (UUID)  — required
 *   matchRoleId:       number         — required; role of the matched profile
 *   action:            string         — required; one of VALID_ACTIONS
 *   suggestionId?:     string (UUID)  — from the match; must be this member's suggestion of this profile
 *   displayedPosition?: number        — place of the card on screen, from 1
 *   irrelevantReason?: string         — with irrelevant_flag only; one of IRRELEVANT_REASONS
 *   algorithmType?:    string         — 'rule_based' | 'ml_model'
 *   compatibilityScore?: number       — 0–100
 *   matchSector?:      string         — primary sector of the matched profile
 * }
 * When the event belongs to a stored suggestion, algorithm, score and sector come from that
 * suggestion and the values sent are ignored. They are always ignored for `shown`.
 */
const logMatchEvent = async (req, res, next) => {
    try {
        const { userId, companyId, roleId } = req;
        const { matchProfileId, matchRoleId, action, algorithmType, compatibilityScore, matchSector } = req.body;
        const { suggestionId, displayedPosition, irrelevantReason } = req.body;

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

        if (suggestionId != null && !isValidUUID(suggestionId)) {
            return HttpResponse.error(res, {
                message: 'suggestionId must be a valid UUID.',
                statusCode: 400,
            });
        }

        if (irrelevantReason != null && (action !== MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG || !IRRELEVANT_REASONS.includes(irrelevantReason))) {
            return HttpResponse.error(res, {
                message: `irrelevantReason is only for irrelevant_flag and must be one of: ${IRRELEVANT_REASONS.join(', ')}`,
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

        const { valid, suggestion } = await matchingSuggestionService.resolveForEvent({
            suggestionId,
            viewer: { userId, roleId },
            matchProfileId,
            matchRoleId: matchRole.role_id,
        });
        if (!valid) {
            return HttpResponse.error(res, {
                message: 'suggestionId must be your own suggestion of the matched profile.',
                statusCode: 400,
            });
        }

        const event = {
            userId,
            userCompanyId: companyId,
            userRoleId: roleId,
            matchProfileId,
            matchCompanyId: matchRole.company_id,
            matchRoleId: matchRole.role_id,
            displayedPosition: isPosition(displayedPosition) ? displayedPosition : null,
        };

        if (action === MATCHING_EVENT_ACTIONS.SHOWN) {
            await matchingSuggestionService.logShown({ event, suggestion });
        } else {
            await matchingEventRepository.logMatchingEvent({
                ...event,
                algorithmType,
                compatibilityScore: compatibilityScore != null ? Number(compatibilityScore) : null,
                matchSector: matchSector || null,
                ...(suggestion ? matchingSuggestionService.eventFieldsFrom(suggestion) : {}),
                actorType: EVENT_ACTORS.VIEWER,
                irrelevantReason: irrelevantReason ?? null,
                action,
            });
        }

        return HttpResponse.success(res, { message: 'Event logged.', data: {}, statusCode: 200 });

    } catch (error) {
        recordSaveFailure('event', error);
        // "Not relevant" changes what the user sees, so a failed save must be reported.
        if (req.body?.action === MATCHING_EVENT_ACTIONS.IRRELEVANT_FLAG) {
            return HttpResponse.error(res, { message: 'Could not mark this profile as not relevant.', statusCode: 500 });
        }
        // 200 with empty body so the frontend fire-and-forget never blocks UX on failure
        return HttpResponse.success(res, { message: 'Event skipped.', data: {}, statusCode: 200 });
    }
};

module.exports = { logMatchEvent };