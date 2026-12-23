'use strict';

/**
 * Domain-event -> in-app notification mapping. Business services call one of
 * these after their own transaction has COMMITTED (never inside it); each is
 * fire-and-forget safe — failures are logged, never thrown.
 *
 * `data` always carries the ids the frontend needs to deep-link from the row
 * (connection_id / deal_room_id / offer_id) plus the actor's display name.
 */

const userRepository = require('../repositories/userRepository');
const companyRepository = require('../repositories/companyRepository');
const notificationService = require('./notificationService');
const { errorLogger } = require('../configs/logger');
const { NOTIFICATION_TYPES } = require('../utils/notificationTypes');
const { DEAL_ROOM_OFFER_STATUS, DEAL_ROOM_STAGE_REQUEST_STATUS } = require('../utils/constant');

const MESSAGE_PREVIEW_LENGTH = 120;
const T = NOTIFICATION_TYPES;

const fullName = (user) => [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'A Bridge member';

const describeActor = async (userId, companyId) => {
    const [user, company] = await Promise.all([
        userRepository.getUserById(userId),
        companyId ? companyRepository.getCompanyById(companyId) : null
    ]);
    return { name: fullName(user), company: company?.company_name || null };
};

const safe = (fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (error) {
        errorLogger.error(error);
    }
};

/** Recipient of a new introduction request: "<Name> would like an introduction". */
const connectionRequestReceived = safe(async (connection) => {
    const actor = await describeActor(connection.requester_user_id, connection.requester_company_id);
    await notificationService.notifyUser({
        userId: connection.recipient_user_id,
        companyId: connection.recipient_company_id,
        type: NOTIFICATION_TYPES.CONNECTION_REQUEST_RECEIVED,
        title: `${actor.name} would like an introduction`,
        message: actor.company ? `${actor.name} from ${actor.company} sent you a connection request.` : `${actor.name} sent you a connection request.`,
        data: { connection_id: connection.id, actor_user_id: connection.requester_user_id, actor_name: actor.name, actor_company: actor.company }
    });
});

const CONNECTION_OUTCOME_COPY = {
    accepted: { type: T.CONNECTION_REQUEST_ACCEPTED, title: (n) => `${n} accepted your request`, message: 'A deal room has been created for you both.' },
    declined: { type: T.CONNECTION_REQUEST_DECLINED, title: (n) => `${n} declined your request`, message: 'You can keep exploring other matches.' },
    deferred: { type: T.CONNECTION_REQUEST_DEFERRED, title: (n) => `${n} deferred your request`, message: 'They will get back to you later.' },
    viewed: { type: T.CONNECTION_REQUEST_VIEWED, title: (n) => `${n} viewed your request`, message: 'Your request has been seen.' }
};

/** Requester hears what the recipient did: accepted / declined / deferred / viewed. */
const connectionResponded = safe(async ({ connection, outcome, dealRoomId }) => {
    const copy = CONNECTION_OUTCOME_COPY[outcome];
    if (!copy) return;
    const actor = await describeActor(connection.recipient_user_id, connection.recipient_company_id);
    await notificationService.notifyUser({
        userId: connection.requester_user_id,
        companyId: connection.requester_company_id,
        type: copy.type,
        title: copy.title(actor.name),
        message: copy.message,
        data: { connection_id: connection.id, deal_room_id: dealRoomId || null, actor_user_id: connection.recipient_user_id, actor_name: actor.name },
        // "Viewed" fires on every open of the request — tell the sender once.
        ...(outcome === 'viewed' ? { dedupeKey: `connection-viewed:${connection.id}`, once: true } : {})
    });
});

/** 7 days after a request was deferred: nudge the recipient who deferred it (sent once per request). */
const deferredRequestReminder = safe(async (connection) => {
    const actor = await describeActor(connection.requester_user_id, connection.requester_company_id);
    await notificationService.notifyUser({
        userId: connection.recipient_user_id,
        companyId: connection.recipient_company_id,
        type: T.DEFERRED_REQUEST_REMINDER,
        title: `Reminder: ${actor.name}'s request is still waiting`,
        message: 'You deferred this request a week ago. Accept or decline it when you are ready.',
        data: { connection_id: connection.id, actor_user_id: connection.requester_user_id, actor_name: actor.name },
        dedupeKey: `deferred-reminder:${connection.id}`,
        once: true
    });
});

/** Both parties hear that the deal room now exists (created when a request is accepted). */
const dealRoomCreated = safe(async ({ connection, dealRoomId }) => {
    const [requester, recipient] = await Promise.all([
        describeActor(connection.requester_user_id, connection.requester_company_id),
        describeActor(connection.recipient_user_id, connection.recipient_company_id)
    ]);
    const base = { type: T.DEAL_ROOM_CREATED, data: { deal_room_id: dealRoomId, connection_id: connection.id } };
    await Promise.all([
        notificationService.notifyUser({
            ...base, userId: connection.requester_user_id, companyId: connection.requester_company_id,
            title: `Deal room created with ${recipient.name}`, message: 'You can now chat, share documents and negotiate.',
            data: { ...base.data, actor_name: recipient.name }
        }),
        notificationService.notifyUser({
            ...base, userId: connection.recipient_user_id, companyId: connection.recipient_company_id,
            title: `Deal room created with ${requester.name}`, message: 'You can now chat, share documents and negotiate.',
            data: { ...base.data, actor_name: requester.name }
        })
    ]);
});

const OFFER_COPY = {
    [NOTIFICATION_TYPES.OFFER_RECEIVED]: { title: (n) => `${n} sent you an offer`, message: 'Review the terms in the deal room.' },
    [NOTIFICATION_TYPES.OFFER_COUNTERED]: { title: (n) => `${n} countered your offer`, message: 'A revised offer is waiting for your response.' },
    [NOTIFICATION_TYPES.OFFER_ACCEPTED]: { title: (n) => `${n} accepted your offer`, message: 'The offer terms are now settled.' },
    [NOTIFICATION_TYPES.OFFER_REJECTED]: { title: (n) => `${n} rejected your offer`, message: 'The offer was declined.' }
};

/**
 * `offer` is the row the OTHER party must see: for send/counter it is the new
 * Pending row (recipient is notified); for accept/reject it is the responded
 * row (its original sender, offered_by, is notified).
 */
const offerEvent = safe(async ({ type, offer, actorUserId, actorCompanyId }) => {
    const notifyOfferedBy = type === NOTIFICATION_TYPES.OFFER_ACCEPTED || type === NOTIFICATION_TYPES.OFFER_REJECTED;
    const actor = await describeActor(actorUserId, actorCompanyId);
    await notificationService.notifyUser({
        userId: notifyOfferedBy ? offer.offered_by_user_id : offer.recipient_user_id,
        companyId: notifyOfferedBy ? offer.offered_by_company_id : offer.recipient_company_id,
        type,
        title: OFFER_COPY[type].title(actor.name),
        message: OFFER_COPY[type].message,
        data: { offer_id: offer.id, deal_room_id: offer.deal_room_id, version: offer.version, actor_user_id: actorUserId, actor_name: actor.name }
    });
});

const offerSent = ({ offer, actorUserId, actorCompanyId }) => offerEvent({ type: NOTIFICATION_TYPES.OFFER_RECEIVED, offer, actorUserId, actorCompanyId });
const offerCountered = ({ offer, actorUserId, actorCompanyId }) => offerEvent({ type: NOTIFICATION_TYPES.OFFER_COUNTERED, offer, actorUserId, actorCompanyId });
const offerResponded = ({ offer, decision, actorUserId, actorCompanyId }) => offerEvent({
    type: decision === DEAL_ROOM_OFFER_STATUS.ACCEPTED ? NOTIFICATION_TYPES.OFFER_ACCEPTED : NOTIFICATION_TYPES.OFFER_REJECTED,
    offer, actorUserId, actorCompanyId
});

/**
 * New chat message. Collapsed per deal room (dedupeKey) so a burst of messages
 * is one unread row showing the latest text, not one notification per message.
 */
const newChatMessage = safe(async ({ dealRoom, senderUserId, text }) => {
    const senderIsRequester = dealRoom.requester_user_id === senderUserId;
    const actor = await describeActor(senderUserId, senderIsRequester ? dealRoom.requester_company_id : dealRoom.recipient_company_id);
    const preview = typeof text === 'string' ? text.slice(0, MESSAGE_PREVIEW_LENGTH) : '';
    await notificationService.notifyUser({
        userId: senderIsRequester ? dealRoom.recipient_user_id : dealRoom.requester_user_id,
        companyId: senderIsRequester ? dealRoom.recipient_company_id : dealRoom.requester_company_id,
        type: NOTIFICATION_TYPES.NEW_MESSAGE,
        title: `New message from ${actor.name}`,
        message: preview || 'Sent an attachment.',
        data: { deal_room_id: dealRoom.id, actor_user_id: senderUserId, actor_name: actor.name },
        dedupeKey: `message:${dealRoom.id}`
    });
});

/* ---- deal room helpers ---- */

const otherParty = (dealRoom, actorUserId) => (dealRoom.requester_user_id === actorUserId
    ? { userId: dealRoom.recipient_user_id, companyId: dealRoom.recipient_company_id, actorCompanyId: dealRoom.requester_company_id }
    : { userId: dealRoom.requester_user_id, companyId: dealRoom.requester_company_id, actorCompanyId: dealRoom.recipient_company_id });

/** Document dropped into the deal room vault — tells the other party. */
const documentUploaded = safe(async ({ dealRoom, actorUserId, fileName }) => {
    const target = otherParty(dealRoom, actorUserId);
    const actor = await describeActor(actorUserId, target.actorCompanyId);
    await notificationService.notifyUser({
        userId: target.userId,
        companyId: target.companyId,
        type: T.DOCUMENT_UPLOADED,
        title: `${actor.name} uploaded a document`,
        message: fileName || 'A new document is available in the deal room.',
        data: { deal_room_id: dealRoom.id, actor_user_id: actorUserId, actor_name: actor.name }
    });
});

/** Stage-change request: the other party is asked to respond. */
const stageRequested = safe(async ({ dealRoom, stageRequest, actorUserId }) => {
    const target = otherParty(dealRoom, actorUserId);
    const actor = await describeActor(actorUserId, target.actorCompanyId);
    await notificationService.notifyUser({
        userId: target.userId,
        companyId: target.companyId,
        type: T.DEAL_STAGE_REQUESTED,
        title: `${actor.name} requested a stage update`,
        message: `Move this deal room from ${stageRequest.current_stage} to ${stageRequest.requested_stage}?`,
        data: { deal_room_id: dealRoom.id, request_id: stageRequest.id, actor_user_id: actorUserId, actor_name: actor.name }
    });
});

/**
 * Stage-change answered. Accepted = the milestone moved, so BOTH parties are told;
 * Rejected = only the requester needs to hear it.
 */
const stageResponded = safe(async ({ dealRoom, stageRequest, decision, actorUserId }) => {
    const accepted = decision === DEAL_ROOM_STAGE_REQUEST_STATUS.ACCEPTED;
    const requesterIsActor = dealRoom.requester_user_id === actorUserId;
    const actor = await describeActor(actorUserId, requesterIsActor ? dealRoom.requester_company_id : dealRoom.recipient_company_id);
    const data = { deal_room_id: dealRoom.id, request_id: stageRequest.id, actor_user_id: actorUserId, actor_name: actor.name };
    const { current_stage: from, requested_stage: to } = stageRequest;

    const target = otherParty(dealRoom, actorUserId);
    const sends = [notificationService.notifyUser({
        userId: target.userId, companyId: target.companyId, data,
        type: accepted ? T.DEAL_STAGE_UPDATED : T.DEAL_STAGE_DECLINED,
        title: accepted ? `Deal moved to ${to}` : `${actor.name} declined the stage update`,
        message: accepted ? `${actor.name} accepted: ${from} → ${to}.` : `The deal room stays at ${from}.`
    })];
    if (accepted) {
        sends.push(notificationService.notifyUser({
            userId: actorUserId, companyId: target.actorCompanyId, data, type: T.DEAL_STAGE_UPDATED,
            title: `Deal moved to ${to}`, message: `You accepted the move: ${from} → ${to}.`
        }));
    }
    await Promise.all(sends);
});

/** Deal room closed (for everyone) or archived by one party — tells the other party. action: 'Closed' | 'Archived'. */
const dealRoomClosedOrArchived = safe(async ({ dealRoom, actorUserId, action, reason }) => {
    const target = otherParty(dealRoom, actorUserId);
    const actor = await describeActor(actorUserId, target.actorCompanyId);
    const closed = action === 'Closed';
    await notificationService.notifyUser({
        userId: target.userId,
        companyId: target.companyId,
        type: closed ? T.DEAL_ROOM_CLOSED : T.DEAL_ROOM_ARCHIVED,
        title: closed ? `${actor.name} closed the deal room` : `${actor.name} archived the deal room`,
        message: closed ? (reason ? `Reason: ${reason}` : 'This deal room is now closed.') : 'They moved this deal room to their archive.',
        data: { deal_room_id: dealRoom.id, actor_user_id: actorUserId, actor_name: actor.name }
    });
});

/* ---- account: onboarding / KYC ---- */

const primaryUserOfCompany = async (companyId) => {
    const users = await companyRepository.getCompanyUser(companyId);
    return users[0] || null;
};

const welcome = safe(async ({ userId, companyId }) => {
    await notificationService.notifyUser({
        userId, companyId, type: T.WELCOME,
        title: 'Welcome to Bridge',
        message: 'Complete your profile and verification to start getting introductions.',
        data: {}, dedupeKey: `welcome:${userId}`, once: true
    });
});

const kycSubmitted = safe(async ({ userId, companyId }) => {
    await notificationService.notifyUser({
        userId, companyId, type: T.KYC_SUBMITTED,
        title: 'Verification submitted',
        message: 'We received your documents. Our team will review them shortly.',
        data: {}
    });
});

/** Approval also switches on the Discovery trial, so the user gets both events. */
const kycApproved = safe(async ({ companyId, trialDays }) => {
    const user = await primaryUserOfCompany(companyId);
    if (!user) return;
    await notificationService.notifyUser({
        userId: user.id, companyId, type: T.KYC_APPROVED,
        title: 'Verification approved',
        message: 'Your account is verified. You now have full access to Bridge.',
        data: {}
    });
    await notificationService.notifyUser({
        userId: user.id, companyId, type: T.DISCOVERY_MODE_ACTIVATED,
        title: 'Discovery mode activated',
        message: trialDays ? `Your ${trialDays}-day Discovery trial has started. Explore matches and send introductions.` : 'Your Discovery trial has started. Explore matches and send introductions.',
        data: { trial_days: trialDays || null }
    });
});

const kycRejected = safe(async ({ companyId, reason }) => {
    const user = await primaryUserOfCompany(companyId);
    if (!user) return;
    await notificationService.notifyUser({
        userId: user.id, companyId, type: T.KYC_REJECTED,
        title: 'Verification unsuccessful',
        message: reason ? `Reason: ${reason}. Please correct this and resubmit your documents.` : 'Please review your documents and resubmit.',
        data: { reason: reason || null }
    });
});

/** Daily AI-match digest for Discovery (trial) users. */
const aiMatchPreview = safe(async ({ userId, companyId, matchCount, dayKey }) => {
    await notificationService.notifyUser({
        userId, companyId, type: T.AI_MATCH_PREVIEW,
        title: `${matchCount} AI-matched profile${matchCount === 1 ? '' : 's'} ready to preview`,
        message: 'See who fits your goals best today.',
        data: { match_count: matchCount },
        dedupeKey: `ai-match:${userId}:${dayKey}`, once: true
    });
});

/** The user opened/read the deal room chat — clear its "new message" notification. */
const chatOpened = safe(async ({ dealRoomId, userId }) => {
    await notificationService.markReadByDedupeKey({ userId, dedupeKey: `message:${dealRoomId}` });
});

module.exports = {
    welcome, kycSubmitted, kycApproved, kycRejected, aiMatchPreview,
    deferredRequestReminder, dealRoomCreated,
    documentUploaded, stageRequested, stageResponded, dealRoomClosedOrArchived,
    chatOpened, connectionRequestReceived, connectionResponded, offerSent, offerCountered, offerResponded, newChatMessage
};
