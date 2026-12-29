'use strict';

const { Op } = require('sequelize');
const { sequelize, MatchingSuggestion, MatchingScorerVersion, MatchingEvent } = require('../models');
const { SUGGESTION_WINDOW_MS, SHOWN_REPEAT_MS } = require('../matching/matchingConfig');

/** Suggestions whose 30-day window contains `at`. The window starts at the first showing, or at the last serving if never shown. */
const openAt = (at) => {
    const since = new Date(at.getTime() - SUGGESTION_WINDOW_MS);
    return {
        served_at: { [Op.lte]: at },
        [Op.or]: [
            { first_shown_at: { [Op.gt]: since } },
            { first_shown_at: null, served_at: { [Op.gt]: since } }
        ]
    };
};

const findOpenForViewer = async ({ viewerUserId, viewerRoleId, candidateUserIds, at = new Date() }, { transaction } = {}) => {
    return await MatchingSuggestion.findAll({
        where: {
            viewer_user_id: viewerUserId,
            viewer_role_id: viewerRoleId,
            candidate_user_id: { [Op.in]: candidateUserIds },
            ...openAt(at)
        },
        attributes: ['id', 'candidate_user_id', 'candidate_role_id', 'first_shown_at'],
        order: [['served_at', 'ASC']],
        transaction
    });
};

const findOpen = async ({ viewerUserId, viewerRoleId, candidateUserId, candidateRoleId, at = new Date() }) => {
    return await MatchingSuggestion.findOne({
        where: {
            viewer_user_id: viewerUserId,
            viewer_role_id: viewerRoleId,
            candidate_user_id: candidateUserId,
            candidate_role_id: candidateRoleId,
            ...openAt(at)
        },
        order: [['served_at', 'DESC']]
    });
};

const findById = async (id) => {
    return await MatchingSuggestion.findByPk(id);
};

const candidateKey = (row) => `${row.candidate_user_id}:${row.candidate_role_id}`;

/**
 * Saves one serving of suggestions to one viewer and returns a Map of
 * "candidateUserId:candidateRoleId" to suggestion id. A candidate with an open suggestion keeps
 * it; its details follow this serving only while nobody has seen or acted on it.
 * `scorer` is the version these rows were scored with and its values, kept the first time it is seen.
 */
const saveServed = async ({ viewerUserId, viewerRoleId, rows, scorer }) => {
    return await sequelize.transaction(async (transaction) => {
        // Home and Introductions can load at the same moment: one at a time per viewer, so they
        // cannot both create a row for the same candidate. Give up rather than hold up the page.
        await sequelize.query(`SET LOCAL lock_timeout = '2s'`, { transaction });
        await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:lockKey))', {
            replacements: { lockKey: `matching_suggestion:${viewerUserId}:${viewerRoleId}` },
            transaction
        });

        const open = await findOpenForViewer(
            { viewerUserId, viewerRoleId, candidateUserIds: rows.map((row) => row.candidate_user_id) },
            { transaction }
        );
        const openByKey = new Map(open.map((row) => [candidateKey(row), row]));

        // The web app reports showings, but a report can be lost: an action also proves the card was seen.
        const unshownIds = open.filter((row) => !row.first_shown_at).map((row) => row.id);
        const acted = unshownIds.length === 0 ? [] : await MatchingEvent.findAll({
            where: { suggestion_id: { [Op.in]: unshownIds } },
            attributes: ['suggestion_id'],
            transaction
        });
        const actedIds = new Set(acted.map((event) => event.suggestion_id));

        const ids = new Map();
        const created = [];
        for (const row of rows) {
            const existing = openByKey.get(candidateKey(row));
            ids.set(candidateKey(row), existing ? existing.id : row.id);
            if (!existing) {
                created.push(row);
            } else if (!existing.first_shown_at && !actedIds.has(existing.id)) {
                const { id: _newId, ...latest } = row;
                await MatchingSuggestion.update(latest, {
                    where: { id: existing.id, first_shown_at: null },
                    transaction
                });
            }
        }
        if (created.length > 0) {
            await MatchingSuggestion.bulkCreate(created, { transaction });
        }
        await MatchingScorerVersion.bulkCreate([scorer], { ignoreDuplicates: true, transaction });
        return ids;
    });
};

/**
 * Counts one showing. Done in the database, so showings reported together are all counted.
 * The first one also settles the displayed position, when the screen reported it.
 * A repeat within SHOWN_REPEAT_MS changes nothing. Of two that arrive together, the second waits for
 * the first one's row lock and then sees its last_shown_at.
 * @returns {boolean} whether it was counted
 */
const recordShown = async (id, { displayedPosition = null, transaction } = {}) => {
    const [counted] = await sequelize.query(
        `UPDATE matching_suggestion
         SET displayed_position = CASE
                 WHEN first_shown_at IS NULL THEN COALESCE(CAST(:displayedPosition AS INTEGER), displayed_position)
                 ELSE displayed_position
             END,
             first_shown_at = COALESCE(first_shown_at, NOW()),
             last_shown_at = NOW(),
             shown_count = shown_count + 1,
             updated_at = NOW()
         WHERE id = :id
           AND (last_shown_at IS NULL OR last_shown_at <= NOW() - :repeatMs * INTERVAL '1 millisecond')
         RETURNING id`,
        { replacements: { id, displayedPosition, repeatMs: SHOWN_REPEAT_MS }, transaction }
    );
    return counted.length > 0;
};

module.exports = { findOpenForViewer, findOpen, findById, saveServed, recordShown };
