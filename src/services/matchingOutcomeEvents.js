'use strict';

/**
 * Matching events the server logs itself: what became of a connection request. Call them after
 * the member's action has been saved, without awaiting. They never throw: failures are logged.
 *
 * Events are written from the side of the member who sent the request (user_id is the requester,
 * match_profile_id the recipient), so they line up with that member's suggestion. actor_type
 * says which of the two acted, and is empty for no_reply. Each has a fixed id, so logging one again adds nothing.
 */

const { MATCHING_EVENT_ACTIONS: ACTIONS, EVENT_ACTORS } = require('../models/MatchingEvent');
const matchingEventRepository = require('../repositories/matchingEventRepository');
const matchingSuggestionRepository = require('../repositories/matchingSuggestionRepository');
const connectionRepository = require('../repositories/connectionRepository');
const dealRoomRepository = require('../repositories/dealRoomRepository');
const dealRoomDocumentRepository = require('../repositories/dealRoomDocumentRepository');
const { eventFieldsFrom, resolveForEvent } = require('./matchingSuggestionService');
const { stableId } = require('../utils/stableId');
const { recordSaveFailure } = require('./matchingSaveFailures');

/** A request neither accepted nor declined this long after it was sent has had no reply. */
const NO_REPLY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const safe = (fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (error) {
        recordSaveFailure('event', error);
    }
};

const eventId = (action, ...parts) => stableId(action, ...parts);

/** The requester's suggestion that was open when the request was sent, or null. */
const findSuggestionAt = (connection, at) => matchingSuggestionRepository.findOpen({
    viewerUserId: connection.requester_user_id,
    viewerRoleId: connection.requester_role_id,
    candidateUserId: connection.recipient_user_id,
    candidateRoleId: connection.recipient_role_id,
    at
});

/** The suggestion the request came from: the one linked when it was sent, however long ago that was. */
const findRequestSuggestion = async (connectionId) => {
    const sent = await matchingEventRepository.findById(eventId(ACTIONS.CONNECTION_SENT, connectionId));
    if (sent) {
        return sent.suggestion_id ? await matchingSuggestionRepository.findById(sent.suggestion_id) : null;
    }
    const connection = await connectionRepository.findById(connectionId);
    return connection ? await findSuggestionAt(connection, new Date(connection.created_at)) : null;
};

const actorTypeOf = (parties, actorUserId) => {
    if (!actorUserId) return null;
    return actorUserId === parties.requester_user_id ? EVENT_ACTORS.VIEWER : EVENT_ACTORS.CANDIDATE;
};

/** `parties` is a connection or a deal room: both hold the same requester_* and recipient_* columns. */
const log = async ({ id, action, parties, connectionId, actorUserId, suggestion, actionAt, displayedPosition, fallbackScore = null }) => {
    await matchingEventRepository.logMatchingEvent({
        id,
        action,
        actionAt,
        connectionId,
        userId: parties.requester_user_id,
        userCompanyId: parties.requester_company_id,
        userRoleId: parties.requester_role_id,
        matchProfileId: parties.recipient_user_id,
        matchCompanyId: parties.recipient_company_id,
        matchRoleId: parties.recipient_role_id,
        actorType: actorTypeOf(parties, actorUserId),
        createdBy: actorUserId,
        displayedPosition,
        compatibilityScore: fallbackScore,
        ...(suggestion ? eventFieldsFrom(suggestion) : {})
    });
};

/** suggestionId is the card the request was sent from; without a usable one, the open suggestion is looked up. */
const connectionSent = safe(async ({ connection, matchPercentage, suggestionId, displayedPosition }) => {
    let suggestion = null;
    try {
        const resolved = await resolveForEvent({
            suggestionId,
            viewer: { userId: connection.requester_user_id, roleId: connection.requester_role_id },
            matchProfileId: connection.recipient_user_id,
            matchRoleId: connection.recipient_role_id
        });
        suggestion = resolved.valid ? resolved.suggestion : await findSuggestionAt(connection, new Date());
    } catch (error) {
        // The request is still logged, without its link.
        recordSaveFailure('link', error);
    }
    await log({
        id: eventId(ACTIONS.CONNECTION_SENT, connection.id),
        action: ACTIONS.CONNECTION_SENT,
        parties: connection,
        connectionId: connection.id,
        actorUserId: connection.requester_user_id,
        suggestion,
        displayedPosition: displayedPosition ?? null,
        fallbackScore: matchPercentage ?? null
    });
});

/**
 * Accepting or declining is also the recipient's first response to the request. Viewing or
 * deferring it is not an answer.
 */
const connectionAnswered = (action) => safe(async (connection) => {
    const suggestion = await findRequestSuggestion(connection.id);
    const actionAt = new Date();
    for (const answer of [action, ACTIONS.FIRST_RESPONSE]) {
        await log({
            id: eventId(answer, connection.id),
            action: answer,
            actionAt,
            parties: connection,
            connectionId: connection.id,
            actorUserId: connection.recipient_user_id,
            suggestion
        });
    }
});
const connectionAccepted = connectionAnswered(ACTIONS.CONNECTION_ACCEPTED);
const connectionDeclined = connectionAnswered(ACTIONS.CONNECTION_DECLINED);

/**
 * Logs no_reply, dated the moment the 7 days ran out, for the requests that still need it. Safe to run
 * again. Requests without a connection_sent event are left out: they predate outcome logging, so an
 * answer to them was not logged either.
 * @returns {number} how many were logged
 */
const logNoReplies = async (connections) => {
    const known = new Set((await matchingEventRepository.findByIds(
        connections.flatMap(({ id }) => [eventId(ACTIONS.CONNECTION_SENT, id), eventId(ACTIONS.NO_REPLY, id)])
    )).map((event) => event.id));
    let count = 0;
    for (const connection of connections) {
        const id = eventId(ACTIONS.NO_REPLY, connection.id);
        if (known.has(id) || !known.has(eventId(ACTIONS.CONNECTION_SENT, connection.id))) continue;
        try {
            await log({
                id,
                action: ACTIONS.NO_REPLY,
                actionAt: new Date(new Date(connection.created_at).getTime() + NO_REPLY_AFTER_MS),
                parties: connection,
                connectionId: connection.id,
                actorUserId: null,
                suggestion: await findRequestSuggestion(connection.id)
            });
            count += 1;
        } catch (error) {
            // One failure must not stop the rest; the next run tries it again.
            recordSaveFailure('event', error);
        }
    }
    return count;
};

/** Logged once per member per room: the first time they open it. */
const dealRoomOpened = safe(async ({ dealRoom, userId }) => {
    const id = eventId(ACTIONS.DEAL_ROOM_OPENED, dealRoom.id, userId);
    if (await matchingEventRepository.findById(id)) return;
    await log({
        id,
        action: ACTIONS.DEAL_ROOM_OPENED,
        parties: dealRoom,
        connectionId: dealRoom.connection_id,
        actorUserId: userId,
        suggestion: await findRequestSuggestion(dealRoom.connection_id)
    });
});

/**
 * Logged once per document, when the member it was shared with first opens or downloads it.
 * The uploader opening their own file is not an outcome.
 */
const documentOpened = safe(async ({ document, userId }) => {
    if (!document || document.uploaded_by_user_id === userId) return;
    const dealRoom = await dealRoomRepository.findById(document.deal_room_id);
    if (!dealRoom || ![dealRoom.requester_user_id, dealRoom.recipient_user_id].includes(userId)) return;
    const id = eventId(ACTIONS.DOCUMENT_OPENED, document.id, userId);
    if (await matchingEventRepository.findById(id)) return;
    await log({
        id,
        action: ACTIONS.DOCUMENT_OPENED,
        parties: dealRoom,
        connectionId: dealRoom.connection_id,
        actorUserId: userId,
        suggestion: await findRequestSuggestion(dealRoom.connection_id)
    });
});

const documentOpenedByKey = safe(async ({ s3Key, userId }) => {
    await documentOpened({ document: await dealRoomDocumentRepository.findByS3Key(s3Key), userId });
});

module.exports = {
    NO_REPLY_AFTER_MS, logNoReplies, connectionSent, connectionAccepted, connectionDeclined,
    dealRoomOpened, documentOpened, documentOpenedByKey
};
