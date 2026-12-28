'use strict';

const matchingService      = require('./matchingService');
const matchingSuggestionService = require('../services/matchingSuggestionService');
const { SUGGESTION_SURFACES } = require('../models/MatchingSuggestion');
const HttpResponse         = require('../utils/HttpResponse');
const { MATCHING_MESSAGES } = require('../utils/constant');
const { errorLogger }      = require('../configs/logger');

/**
 * GET /api/v1/matching/:profileId
 *
 * Returns a ranked list of compatible profiles for the given profileId.
 */
const getMatches = async (req, res) => {
    try {
        const userId = req.userId;
        const userRole = req.role;

        const scope = req.query.scope === 'strict' ? 'strict' : 'flexible';

        const result = await matchingService.getMatchesWithContext(userId, userRole, scope);

        if (!result.success) {
            return HttpResponse.error(res, {
                message: result.message,
                statusCode: result.statusCode
            });
        }

        const viewer = { userId, roleId: req.roleId, companyId: req.companyId };
        const matches = await matchingSuggestionService.recordSuggestions({
            matches: result.data.matches,
            context: result.context,
            viewer,
            scope,
            surface: SUGGESTION_SURFACES.INTRODUCTIONS
        });
        const skippedMatches = await matchingSuggestionService.attachExistingSuggestions({
            matches: result.data.skippedMatches,
            viewer
        });

        return HttpResponse.success(res, {
            message: result.message,
            data: { ...result.data, matches, skippedMatches },
            statusCode: result.statusCode
        });

    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res, {
            message: MATCHING_MESSAGES.MATCH_FAILED,
            statusCode: 500
        });
    }
};

module.exports = { getMatches };
