'use strict';

const { calculateCompletenessScore } = require('./scoringService');
const { USER_ROLES_CODE } = require('../utils/constant');

/**
 * Profile fields kept with a suggestion: only the structured ones the scorer reads.
 * This is an allow-list. Never add names, contact details, address, KYC, tax or identity
 * numbers, documents, or free-text descriptions (members can type any of those into them).
 */
const COMMON_FIELDS = ['country', 'continent', 'state', 'primary_sector'];
const ROLE_FIELDS = {
    [USER_ROLES_CODE.STARTUP]: ['funding_stage', 'funding_currency', 'funding_ask_amt_min', 'funding_ask_amt_max', 'startup_intent'],
    [USER_ROLES_CODE.INVESTOR]: [
        'prefrerred_investment_stage', 'ticket_currency', 'ticket_size_amt_min', 'ticket_size_amt_max',
        'geographic_investment_preference', 'investor_intent'
    ],
    [USER_ROLES_CODE.B2B]: [
        'b2b_sub_sector', 'revenue_band', 'min_order_quantity', 'export_rediness',
        'b2b_geography_country', 'b2b_intent'
    ]
};

const snapshotProfile = (profile, roleCode) => {
    const snapshot = { role: roleCode };
    for (const field of [...COMMON_FIELDS, ...(ROLE_FIELDS[roleCode] || [])]) {
        snapshot[field] = profile[field] ?? null;
    }
    // Stands in for the fields that count towards completeness but are not kept.
    snapshot.profile_completeness = Math.round(calculateCompletenessScore(profile, roleCode) * 100) / 100;
    return snapshot;
};

module.exports = { COMMON_FIELDS, ROLE_FIELDS, snapshotProfile };
