'use strict';

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');

const ACTIVITY_LIMIT = 200;

// One timeline for the deal room's Activity tab: every notable event from the tables
// that already record them, merged by the database (UNION ALL) and sorted newest first.
// `detail` is a short, type-specific string (stage name, amount, file name, ...).
const findByDealRoomId = async (dealRoomId) => {
    return await sequelize.query(
        `SELECT ev.type, ev.at, ev.actor_user_id, ev.detail,
                u.first_name AS actor_first_name, u.last_name AS actor_last_name
        FROM (
            SELECT 'ROOM_CREATED' AS type, dr.created_at AS at, NULL::uuid AS actor_user_id, NULL::text AS detail
            FROM deal_room dr
            WHERE dr.id = :dealRoomId

            UNION ALL
            SELECT 'STAGE_REQUESTED', sr.created_at, sr.requested_by_user_id, sr.requested_stage::text
            FROM deal_room_stage_request sr
            WHERE sr.deal_room_id = :dealRoomId AND sr.is_deleted = false

            UNION ALL
            SELECT CASE WHEN sr.status = 'Accepted' THEN 'STAGE_ACCEPTED' ELSE 'STAGE_REJECTED' END,
                   sr.responded_at, sr.responded_by_user_id, sr.requested_stage::text
            FROM deal_room_stage_request sr
            WHERE sr.deal_room_id = :dealRoomId AND sr.is_deleted = false
              AND sr.responded_at IS NOT NULL AND sr.status IN ('Accepted', 'Rejected')

            UNION ALL
            SELECT CASE WHEN o.is_counter_offer THEN 'OFFER_COUNTERED' ELSE 'OFFER_SENT' END,
                   o.sent_at, o.offered_by_user_id,
                   o.currency || ' ' || o.investment_amount::text || ' · ' || o.equity_percentage::text || '%'
            FROM deal_room_offer o
            WHERE o.deal_room_id = :dealRoomId AND o.is_deleted = false AND o.sent_at IS NOT NULL

            UNION ALL
            SELECT CASE WHEN o.status = 'Accepted' THEN 'OFFER_ACCEPTED' ELSE 'OFFER_REJECTED' END,
                   o.responded_at, o.responded_by_user_id,
                   o.currency || ' ' || o.investment_amount::text || ' · ' || o.equity_percentage::text || '%'
            FROM deal_room_offer o
            WHERE o.deal_room_id = :dealRoomId AND o.is_deleted = false
              AND o.responded_at IS NOT NULL AND o.status IN ('Accepted', 'Rejected')

            UNION ALL
            SELECT 'TERM_SHEET_UPDATED', ts.created_at, ts.updated_by_user_id, 'Version ' || ts.version::text
            FROM deal_room_term_sheet ts
            WHERE ts.deal_room_id = :dealRoomId AND ts.is_deleted = false

            UNION ALL
            SELECT 'MEETING_SCHEDULED', m.created_at, m.requester_user_id, m.title
            FROM meeting m
            WHERE m.deal_room_id = :dealRoomId AND m.is_deleted = false

            UNION ALL
            SELECT 'FILE_SHARED', dm.created_at, dm.sender_user_id, dm.attachment_file_name
            FROM deal_room_media dm
            WHERE dm.deal_room_id = :dealRoomId AND dm.is_deleted = false

            UNION ALL
            SELECT 'ROOM_CLOSED', dr.closed_at, dr.closed_by, dr.closed_reason
            FROM deal_room dr
            WHERE dr.id = :dealRoomId AND dr.closed_at IS NOT NULL
        ) ev
        LEFT JOIN "user" u ON u.id = ev.actor_user_id
        WHERE ev.at IS NOT NULL
        ORDER BY ev.at DESC
        LIMIT ${ACTIVITY_LIMIT}`,
        {
            replacements: { dealRoomId },
            type: QueryTypes.SELECT
        }
    );
};

module.exports = { findByDealRoomId };
