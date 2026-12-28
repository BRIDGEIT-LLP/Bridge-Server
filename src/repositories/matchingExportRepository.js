'use strict';

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const { CONNECTION_STATUS } = require('../utils/constant');

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const IN_RANGE = `s.first_shown_at >= :from AND s.first_shown_at < :to AND s.first_shown_at <= :now`;

/** Request `c` is between the two members of suggestion `s`, in the same roles, whichever of them sent it. */
const SAME_PAIR = `(
    (c.requester_user_id = s.viewer_user_id AND c.requester_role_id = s.viewer_role_id
     AND c.recipient_user_id = s.candidate_user_id AND c.recipient_role_id = s.candidate_role_id)
    OR
    (c.requester_user_id = s.candidate_user_id AND c.requester_role_id = s.candidate_role_id
     AND c.recipient_user_id = s.viewer_user_id AND c.recipient_role_id = s.viewer_role_id)
)`;

/**
 * Request `c` belongs to suggestion `s` when it was sent from it, or when either member sent it
 * within the suggestion's 30 days. The exception is a request the viewer sent from another of
 * their suggestions of the same member.
 */
const BELONGS = `(
    EXISTS (
        SELECT 1 FROM matching_events e
        WHERE e.connection_id = c.id AND e.action = 'connection_sent' AND e.suggestion_id = s.id
    )
    OR (
        c.created_at >= s.served_at
        AND c.created_at <= s.first_shown_at + INTERVAL '30 days'
        AND NOT EXISTS (
            SELECT 1 FROM matching_events e
            JOIN matching_suggestion other ON other.id = e.suggestion_id
            WHERE e.connection_id = c.id AND e.action = 'connection_sent'
              AND other.id <> s.id AND other.viewer_user_id = s.viewer_user_id
        )
    )
)`;

const FIRST_LOG = (status) => `(SELECT MIN(l.created_at) FROM user_connection_status_log l WHERE l.connection_id = c.id AND l.status = :${status})`;

const STATUSES = {
    accepted: CONNECTION_STATUS.ACCEPTED,
    declined: CONNECTION_STATUS.DECLINED,
    withdrawn: CONNECTION_STATUS.WITHDRAWN
};

/**
 * The next `limit` shown suggestions after `cursor`, oldest first, each with the requests that
 * belong to it and what the viewer did with the card. The cursor is text because a JS Date
 * would round the database's microseconds.
 */
const findShown = ({ from, to, now, cursor, limit }) => select(
    `SELECT s.id, s.pair_id, s.viewer_user_id, s.candidate_user_id, s.first_shown_at, s.first_shown_at::text AS shown_cursor,
            s.displayed_position, s.compatibility_score, s.algorithm_type, s.scorer_version, s.reason_shown,
            COALESCE((
                SELECT json_agg(json_build_object(
                    'from_viewer', c.requester_user_id = s.viewer_user_id,
                    'sent_at', c.created_at,
                    'accepted_at', ${FIRST_LOG('accepted')},
                    'declined_at', ${FIRST_LOG('declined')},
                    'withdrawn_at', ${FIRST_LOG('withdrawn')}
                ))
                FROM user_connection c
                WHERE ${SAME_PAIR} AND ${BELONGS}
            ), '[]'::json) AS requests,
            COALESCE((
                SELECT json_agg(json_build_object('action', e.action, 'at', COALESCE(e.action_at, e.created_at)) ORDER BY e.created_at)
                FROM matching_events e
                WHERE e.suggestion_id = s.id AND e.action IN ('skipped', 'unskipped', 'irrelevant_flag')
            ), '[]'::json) AS signals
     FROM matching_suggestion s
     WHERE ${IN_RANGE}
       ${cursor ? 'AND (s.first_shown_at, s.id) > (CAST(:shownAt AS TIMESTAMPTZ), CAST(:lastId AS UUID))' : ''}
     ORDER BY s.first_shown_at, s.id
     LIMIT :limit`,
    { from, to, now, limit, shownAt: cursor?.shownAt ?? null, lastId: cursor?.id ?? null, ...STATUSES }
);

/** What the training file needs of these suggestions besides findShown. */
const findTrainingFields = (ids) => select(
    `SELECT id, rank, surface, scope, factor_points, profile_snapshot
     FROM matching_suggestion
     WHERE id IN (:ids)`,
    { ids }
);

const countShown = async ({ from, to, now }) => {
    const [{ count }] = await select(`SELECT COUNT(*)::int AS count FROM matching_suggestion s WHERE ${IN_RANGE}`, { from, to, now });
    return count;
};

/** Requests sent in the range that belong to no shown suggestion, so appear in no export row. */
const countRequestsWithoutSuggestion = async ({ from, to, now }) => {
    const [{ count }] = await select(
        `SELECT COUNT(*)::int AS count
         FROM user_connection c
         WHERE c.created_at >= :from AND c.created_at < :to AND c.created_at <= :now
           AND NOT EXISTS (
               SELECT 1 FROM matching_suggestion s
               WHERE s.first_shown_at <= :now AND ${SAME_PAIR} AND ${BELONGS}
           )`,
        { from, to, now }
    );
    return count;
};

/** Counts of rows that do not agree between the suggestion, event and connection tables. All should be 0. */
const countMismatches = async ({ from, to, now }) => {
    // Requests older than the first server-logged one were sent before outcomes were logged.
    const LOGGED = `c.created_at >= :from AND c.created_at < :to AND c.created_at <= :now
        AND c.created_at >= (SELECT MIN(f.action_at) - INTERVAL '1 minute' FROM matching_events f WHERE f.connection_id IS NOT NULL)`;
    const missing = (action, status) => `
        SELECT COUNT(*)::int FROM user_connection c
        WHERE ${LOGGED}
          ${status ? `AND EXISTS (SELECT 1 FROM user_connection_status_log l WHERE l.connection_id = c.id AND l.status = :${status})` : ''}
          AND NOT EXISTS (SELECT 1 FROM matching_events e WHERE e.connection_id = c.id AND e.action = '${action}')`;
    // acted_but_not_shown: only what is done on the card itself. A request can also come from elsewhere.
    const [row] = await select(
        `SELECT
            (SELECT COUNT(*)::int FROM matching_suggestion s
             WHERE ${IN_RANGE}
               AND s.shown_count <> (SELECT COUNT(*) FROM matching_events e WHERE e.suggestion_id = s.id AND e.action = 'shown')
            ) AS showing_counts,
            (SELECT COUNT(DISTINCT e.suggestion_id)::int FROM matching_events e
             JOIN matching_suggestion s ON s.id = e.suggestion_id
             WHERE e.created_at >= :from AND e.created_at < :to AND s.first_shown_at IS NULL
               AND (e.action IN ('skipped', 'irrelevant_flag', 'interested_flag') OR e.displayed_position IS NOT NULL)
            ) AS acted_but_not_shown,
            (${missing('connection_sent')}) AS requests_without_event,
            (${missing('connection_accepted', 'accepted')}) AS accepts_without_event,
            (${missing('connection_declined', 'declined')}) AS declines_without_event`,
        { from, to, now, ...STATUSES }
    );
    return row;
};

/**
 * Suggestions settled by `now` whose own request was accepted in time, going only by the events:
 * a second way to count, to compare the export with.
 */
const countAcceptedByEvents = async ({ from, to, now }) => {
    const [{ count }] = await select(
        `SELECT COUNT(*)::int AS count FROM matching_suggestion s
         WHERE ${IN_RANGE} AND s.first_shown_at + INTERVAL '30 days' <= :now
           AND EXISTS (
               SELECT 1 FROM matching_events sent
               JOIN matching_events yes ON yes.connection_id = sent.connection_id AND yes.action = 'connection_accepted'
               JOIN user_connection c ON c.id = sent.connection_id
               WHERE sent.action = 'connection_sent' AND ${SAME_PAIR} AND ${BELONGS}
                 AND yes.action_at <= s.first_shown_at + INTERVAL '30 days'
           )`,
        { from, to, now }
    );
    return count;
};

module.exports = { findShown, findTrainingFields, countShown, countRequestsWithoutSuggestion, countMismatches, countAcceptedByEvents };
