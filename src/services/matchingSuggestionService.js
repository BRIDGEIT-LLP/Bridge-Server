'use strict';

const crypto = require('crypto');
const { sequelize } = require('../models');
const { ALGORITHM_TYPES, MATCHING_EVENT_ACTIONS } = require('../models/MatchingEvent');
const matchingSuggestionRepository = require('../repositories/matchingSuggestionRepository');
const matchingEventRepository = require('../repositories/matchingEventRepository');
const { snapshotProfile } = require('../matching/suggestionSnapshot');
const { getPairWeights } = require('../matching/scoringService');
const { stableId } = require('../utils/stableId');
const { recordSaveFailure } = require('./matchingSaveFailures');
const { SHOWN_REPEAT_MS } = require('../matching/matchingConfig');
const { EVENT_ACTORS } = require('../utils/constant');

const pairId = (userA, roleA, userB, roleB) => stableId('pair', ...[`${userA}:${roleA}`, `${userB}:${roleB}`].sort());

const matchKey = (match) => `${match.profileId}:${match.roleId}`;

/** The scorer's points per factor with the most each could give. A max of 0 means the factor does not count for this pair. */
const factorPoints = (match, context) => {
    const weights = getPairWeights(context.sourceRole, match.role, context.scoringConfig);
    return Object.fromEntries(
        Object.entries(match.breakdown).map(([factor, points]) => [factor, { points, max: weights[factor] || 0 }])
    );
};

/**
 * Records the matches sent to a screen and returns them with their suggestionId.
 * Never throws: when recording fails the error is logged and suggestionId is null.
 *
 * @param {Object[]} matches  - in the order they are displayed
 * @param {Object} context    - from matchingService.getMatchesWithContext
 * @param {Object} viewer     - { userId, roleId, companyId } the member is signed in under
 */
const recordSuggestions = async ({ matches, context, viewer, scope, surface }) => {
    if (matches.length === 0) return matches;
    try {
        const servedAt = new Date();
        const viewerSnapshot = snapshotProfile(context.sourceProfile, context.sourceRole);
        const rows = matches.map((match, index) => ({
            id: crypto.randomUUID(),
            pair_id: pairId(viewer.userId, viewer.roleId, match.profileId, match.roleId),
            viewer_user_id: viewer.userId,
            viewer_role_id: viewer.roleId,
            viewer_company_id: viewer.companyId ?? null,
            candidate_user_id: match.profileId,
            candidate_role_id: match.roleId,
            candidate_company_id: match.companyId ?? null,
            rank: context.rankByKey.get(matchKey(match)),
            displayed_position: index + 1,
            compatibility_score: match.compatibility,
            algorithm_type: ALGORITHM_TYPES.RULE_BASED,
            scorer_version: context.scorerVersion,
            reason_shown: match.rationale,
            factor_points: factorPoints(match, context),
            scope,
            surface,
            served_at: servedAt,
            profile_snapshot: {
                viewer: viewerSnapshot,
                candidate: snapshotProfile(context.candidatesByKey.get(matchKey(match)), match.role)
            }
        }));
        const ids = await matchingSuggestionRepository.saveServed({
            viewerUserId: viewer.userId,
            viewerRoleId: viewer.roleId,
            rows,
            scorer: { scorer_version: context.scorerVersion, scoring_config: context.scoringConfig }
        });
        return matches.map((match) => ({ ...match, suggestionId: ids.get(matchKey(match)) ?? null }));
    } catch (error) {
        recordSaveFailure('suggestion', error);
        return matches.map((match) => ({ ...match, suggestionId: null }));
    }
};

/** Adds the suggestionId of an earlier suggestion where there is one. Creates nothing, never throws. */
const attachExistingSuggestions = async ({ matches, viewer }) => {
    if (matches.length === 0) return matches;
    try {
        const open = await matchingSuggestionRepository.findOpenForViewer({
            viewerUserId: viewer.userId,
            viewerRoleId: viewer.roleId,
            candidateUserIds: matches.map((match) => match.profileId)
        });
        const ids = new Map(open.map((row) => [`${row.candidate_user_id}:${row.candidate_role_id}`, row.id]));
        return matches.map((match) => ({ ...match, suggestionId: ids.get(matchKey(match)) ?? null }));
    } catch (error) {
        recordSaveFailure('link', error);
        return matches.map((match) => ({ ...match, suggestionId: null }));
    }
};

/**
 * The suggestion a reported event is about.
 * @returns {{ valid: boolean, suggestion: Object|null }} valid is false when a suggestionId was
 *   sent that is not this member's suggestion of this profile.
 */
const resolveForEvent = async ({ suggestionId, viewer, matchProfileId, matchRoleId }) => {
    if (suggestionId) {
        const suggestion = await matchingSuggestionRepository.findById(suggestionId);
        const valid = !!suggestion
            && suggestion.viewer_user_id === viewer.userId
            && suggestion.viewer_role_id === viewer.roleId
            && suggestion.candidate_user_id === matchProfileId
            && suggestion.candidate_role_id === matchRoleId;
        return { valid, suggestion: valid ? suggestion : null };
    }
    try {
        const suggestion = await matchingSuggestionRepository.findOpen({
            viewerUserId: viewer.userId,
            viewerRoleId: viewer.roleId,
            candidateUserId: matchProfileId,
            candidateRoleId: matchRoleId
        });
        return { valid: true, suggestion };
    } catch (error) {
        // The member's action still counts without its link.
        recordSaveFailure('link', error);
        return { valid: true, suggestion: null };
    }
};

/** What an event takes from its stored suggestion, for matchingEventRepository.logMatchingEvent. */
const eventFieldsFrom = (suggestion) => ({
    suggestionId: suggestion.id,
    algorithmType: suggestion.algorithm_type,
    compatibilityScore: suggestion.compatibility_score,
    matchSector: suggestion.profile_snapshot?.candidate?.primary_sector?.[0] ?? null
});

/** Same id for reports of one card in the same SHOWN_REPEAT_MS, so only the first is saved. For cards without a suggestion to count on. */
const unlinkedShownId = ({ userId, userRoleId, matchProfileId, matchRoleId }) =>
    stableId('shown', userId, userRoleId, matchProfileId, matchRoleId, Math.floor(Date.now() / SHOWN_REPEAT_MS));

/** Logs a showing and counts it on its suggestion, both or neither. A quick repeat does neither. */
const logShown = async ({ event, suggestion }) => {
    const shown = { ...event, action: MATCHING_EVENT_ACTIONS.SHOWN, actorType: EVENT_ACTORS.VIEWER };
    if (!suggestion) {
        await matchingEventRepository.logMatchingEvent({ ...shown, id: unlinkedShownId(event) });
        return;
    }
    await sequelize.transaction(async (transaction) => {
        const counted = await matchingSuggestionRepository.recordShown(suggestion.id, { displayedPosition: event.displayedPosition, transaction });
        if (!counted) return;
        await matchingEventRepository.logMatchingEvent({ ...shown, ...eventFieldsFrom(suggestion) }, { transaction });
    });
};

module.exports = { recordSuggestions, attachExistingSuggestions, resolveForEvent, eventFieldsFrom, logShown, pairId };
