'use strict';

const subscriptionService = require('./subscriptionService');

/**
 * Shared write-gate for every deal-room mutation (FRD §3.4/§3.9 grace-period
 * read-only lock) — chat messages/media already call checkWriteRestriction
 * directly (chatService.js), but stage requests, funding offers and term
 * sheet edits were originally ungated, letting a 'grace'/'suspended' user
 * bypass the read-only lock entirely through any write path other than
 * sending a chat message. Callers pass the already-fetched `dealRoom` row
 * (it carries both sides' company ids) and the acting user's id; this
 * resolves which side of the room that user is on, exactly like
 * chatService's own resolveSenderCompanyId.
 */
const checkDealRoomWriteRestriction = async (dealRoom, userId) => {
    const companyId = dealRoom.requester_user_id === userId
        ? dealRoom.requester_company_id
        : dealRoom.recipient_company_id;
    return subscriptionService.checkWriteRestriction({ userId, companyId });
};

module.exports = { checkDealRoomWriteRestriction };
