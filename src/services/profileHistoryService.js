'use strict';

const { User, Company, ProfileChangeHistory } = require('../models');

// Profile fields kept on the company row; everything else comes from "user".
const COMPANY_FIELDS = ['mobile_number', 'country_code'];

// Secrets, login identity, account flags and audit columns are never copied into history.
const IGNORED_USER_FIELDS = new Set([
    'id', 'password', 'company_email', 'referral_code', 'is_active', 'is_user_suspended',
    'created_at', 'created_by', 'updated_at', 'updated_by', 'is_deleted', 'deleted_at', 'deleted_by'
]);

/**
 * Current profile values. Call before and after a save, inside its transaction.
 * The first call locks the user row, so two saves at once cannot record the same "old" value.
 */
const takeSnapshot = async (userId, companyId, { transaction }) => {
    const user = await User.findOne({ where: { id: userId }, transaction, lock: transaction.LOCK.UPDATE, raw: true });
    const company = companyId
        ? await Company.findOne({ where: { id: companyId }, attributes: COMPANY_FIELDS, transaction, raw: true })
        : null;
    return { user: user ?? {}, company: company ?? {} };
};

// An empty string, empty list and null all mean "not filled in".
const normalize = (value) => (value === undefined || value === '' || (Array.isArray(value) && value.length === 0) ? null : value);

const findChanges = (before, after) => {
    const changes = {};
    const compare = (field, oldValue, newValue) => {
        const from = normalize(oldValue);
        const to = normalize(newValue);
        if (JSON.stringify(from) !== JSON.stringify(to)) changes[field] = { old: from, new: to };
    };
    for (const field of Object.keys(after.user)) {
        if (!IGNORED_USER_FIELDS.has(field)) compare(field, before.user[field], after.user[field]);
    }
    for (const field of COMPANY_FIELDS) compare(field, before.company[field], after.company[field]);
    return changes;
};

/**
 * Saves what changed since `before`. Only for users who had finished onboarding
 * (is_active is set on KYC approval) when the save started.
 */
const recordChanges = async (before, { userId, companyId, roleId }, { transaction }) => {
    if (!before.user.is_active) return null;

    const changes = findChanges(before, await takeSnapshot(userId, companyId, { transaction }));
    if (Object.keys(changes).length === 0) return null;

    return await ProfileChangeHistory.create(
        { user_id: userId, company_id: companyId ?? null, role_id: roleId ?? null, changes, created_by: userId },
        { transaction }
    );
};

module.exports = { takeSnapshot, recordChanges, findChanges };
