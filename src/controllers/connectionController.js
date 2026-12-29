'use strict';

const { errorLogger } = require('../configs/logger');
const connectionService = require('../services/connectionService');
const subscriptionService = require('../services/subscriptionService');
const matchingEventRepository = require('../repositories/matchingEventRepository');
const HttpResponse = require('../utils/HttpResponse');
const { MATCHING_EVENT_ACTIONS } = require('../models/MatchingEvent');
const { CONNECTION_STATUS, CONNECTION_MESSAGES } = require('../utils/constant');

const sendConnectionRequest = async (req, res, next) => {
    try {
        const { recipientUserId, recipientRoleId, recipientCompanyId, personalMessage, bussinessIntent, expectedDealSize, productServiceDetails, matchRationale, matchPercentage } = req.body;
        const { userId, roleId, companyId, role } = req;

        // 0. Grace/suspended membership lock (FRD §3.4/§3.9) — read access stays,
        // but new connection requests are blocked until renewal.
        const writeRestriction = await subscriptionService.checkWriteRestriction({ userId, companyId });
        if (writeRestriction.restricted) {
            return HttpResponse.error(res, { message: writeRestriction.message, statusCode: 403 });
        }

        // 1. Find whether user has an active subscription
        const subscriptionResult = await subscriptionService.findActivePrememiumSubscription(companyId, userId);
        if (!subscriptionResult.success) {
            return HttpResponse.error(res, { message: subscriptionResult.message, statusCode: subscriptionResult.statusCode });
        }

        const userSubscriptions = subscriptionResult.data; // userSubscriptions
        const hasActiveSubscription = userSubscriptions ? true : false;

        // Without an active subscription, requests are allowed only while the trial runs.
        let trial = null;
        if (!hasActiveSubscription) {
            const trialResult = await subscriptionService.findRunningTrialSubscription(companyId, userId);
            if (!trialResult.success) {
                return HttpResponse.error(res, { message: trialResult.message, statusCode: trialResult.statusCode });
            }
            trial = trialResult.data;
            if (!trial) {
                return HttpResponse.error(res, { message: CONNECTION_MESSAGES.TRIAL_ENDED, statusCode: 403 });
            }
        }

        // 2. Find the billing window. Active subscription resets the epoch to start_date
        // so requests sent during the trial no longer count against this window.
        const windowResult = await connectionService.getConnectionBillingWindow(
            userId,
            userSubscriptions?.start_date ?? null,
            trial
        );
        if (!windowResult.success) {
            return HttpResponse.error(res, { message: windowResult.message, statusCode: windowResult.statusCode });
        }

        // 3. Find all connection requests sent by the user in the billing window
        const { windowStart, windowEnd } = windowResult.data;
        const countResult = await connectionService.getConnectionRequestsInWindow(userId, windowStart, windowEnd);
        if (!countResult.success) {
            return HttpResponse.error(res, { message: countResult.message, statusCode: countResult.statusCode });
        }

        const requestCount = countResult.data.count

        // 4. Validate the limit — return message if exceeded
        const limitResult = await connectionService.validateConnectionLimit(userId, requestCount, hasActiveSubscription, Boolean(trial));
        if (!limitResult.success) {
            return HttpResponse.error(res, { message: limitResult.message, statusCode: limitResult.statusCode });
        }

        // 5. Send the connection request
        const result = await connectionService.sendRequest({
            requesterUserId: userId,
            requesterRoleId: roleId,
            requesterCompanyId: companyId,
            requesterRoleCode: role,
            recipientUserId,
            recipientRoleId,
            recipientCompanyId,
            personalMessage, 
            bussinessIntent, 
            expectedDealSize, 
            productServiceDetails,
            matchRationale,
            matchPercentage
        });
        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        // Not awaited, and errors are only logged: a failed or slow email must not break a sent request.
        connectionService.sendConnectionRequestEmail(result.data)
            .catch((error) => errorLogger.error('Connection request email failed:', error));

        // 6. Log the matching event. Not awaited — a logging failure must not fail a sent request.
        matchingEventRepository.logMatchingEvent({
            userId,
            userCompanyId: companyId,
            userRoleId: roleId,
            matchProfileId: recipientUserId,
            matchCompanyId: result.data.recipient_company_id,
            matchRoleId: result.data.recipient_role_id,
            compatibilityScore: matchPercentage ?? null,
            action: MATCHING_EVENT_ACTIONS.CONNECTION_SENT
        }).catch((error) => errorLogger.error(error));

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });

    } catch (error) {
        errorLogger.error(error);
        return HttpResponse.error(res);
    }
};

const changeConnectionStatus = async (req, res, next) => {
    try {
        const { connectionId, status, reason } = req.body;
        const { userId } = req;

        const result = await connectionService.changeStatus({ connectionId, status, reason, userId });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        // A Deal Room id is only returned on acceptance. Not awaited, and errors are only logged.
        if (result.data.deal_room_id) {
            connectionService.sendConnectionAcceptedEmail({ connectionId, dealRoomId: result.data.deal_room_id })
                .catch((error) => errorLogger.error('Connection accepted email failed:', error));
        }

        if (status === CONNECTION_STATUS.DECLINED) {
            connectionService.sendConnectionDeclinedEmail({ connectionId })
                .catch((error) => errorLogger.error('Connection declined email failed:', error));
        }

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });

    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

const getSentConnections = async (req, res, next) => {
    try {
        const { userId, roleId } = req;

        const result = await connectionService.getSentConnections(userId, roleId);

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });

    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

/**
 * GET /api/v1/connections/usage — "requests used this month" for the
 * Membership screen (FRD App Design S31). Mirrors the same resolution used by
 * sendConnectionRequest/matchingService.getMatches (subscription → billing
 * window → count → limit) without running the full matching pipeline, since
 * only the numbers are needed here.
 */
const getConnectionUsage = async (req, res, next) => {
    try {
        const { userId, companyId } = req;

        const subscriptionResult = await subscriptionService.findActivePrememiumSubscription(companyId, userId);
        if (!subscriptionResult.success) {
            return HttpResponse.error(res, { message: subscriptionResult.message, statusCode: subscriptionResult.statusCode });
        }
        const hasActiveSubscription = subscriptionResult.data ? true : false;

        let trial = null;
        if (!hasActiveSubscription) {
            const trialResult = await subscriptionService.findRunningTrialSubscription(companyId, userId);
            if (!trialResult.success) {
                return HttpResponse.error(res, { message: trialResult.message, statusCode: trialResult.statusCode });
            }
            trial = trialResult.data;
        }

        const windowResult = await connectionService.getConnectionBillingWindow(
            userId,
            subscriptionResult.data?.start_date ?? null,
            trial
        );
        if (!windowResult.success) {
            return HttpResponse.error(res, { message: windowResult.message, statusCode: windowResult.statusCode });
        }

        const { windowStart, windowEnd } = windowResult.data;
        const countResult = await connectionService.getConnectionRequestsInWindow(userId, windowStart, windowEnd);
        if (!countResult.success) {
            return HttpResponse.error(res, { message: countResult.message, statusCode: countResult.statusCode });
        }

        const requestLimit = await connectionService.getConnectionRequestLimit(userId, hasActiveSubscription, Boolean(trial));
        // With no subscription and no trial there is no quota to have used.
        const requestsUsed = requestLimit === 0 ? 0 : countResult.data.count;
        const requestsRemaining = Math.max(requestLimit - requestsUsed, 0);

        return HttpResponse.success(res, {
            data: { requests_used: requestsUsed, requests_limit: requestLimit, requests_remaining: requestsRemaining },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

const getReceivedConnections = async (req, res, next) => {
    try {
        const { userId, roleId } = req;

        const result = await connectionService.getReceivedConnections(userId, roleId);

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });

    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

module.exports = { sendConnectionRequest, changeConnectionStatus, getSentConnections, getReceivedConnections, getConnectionUsage };
