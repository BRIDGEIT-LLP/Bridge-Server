'use strict';

const {
    INTENT_COMPATIBILITY,
    REVENUE_BAND_ORDER,
    FUNDING_STAGE_ORDER,
    COMPLETENESS_FIELDS
} = require('./matchingConfig');
const { calculateLocationScore } = require('./geoFilterService');

/**
 * Returns the sector array for a profile. Every role stores its sectors in the
 * shared `primary_sector` column (one common sector list for all roles).
 */
const getSectorValues = (profile, roleCode) => {
    if (!['STARTUP', 'INVESTOR', 'B2B'].includes(roleCode)) return [];
    return (profile.primary_sector || []).filter(Boolean);
};

/**
 * Returns the intent value for a profile based on its role.
 */
const getIntentValue = (profile, roleCode) => {
    switch (roleCode) {
        case 'STARTUP':  return profile.startup_intent;
        case 'INVESTOR': return profile.investor_intent;
        case 'B2B':      return profile.b2b_intent;
        default:         return null;
    }
};

/**
 * Calculates Jaccard similarity between two arrays.
 * Returns 0.0 – 1.0.
 */
const jaccardSimilarity = (arrA, arrB) => {
    if (!arrA.length || !arrB.length) return 0;
    const setA = new Set(arrA.map(s => (s || '').toLowerCase()));
    const setB = new Set(arrB.map(s => (s || '').toLowerCase()));
    const intersection = [...setA].filter(x => setB.has(x));
    const union = new Set([...setA, ...setB]);
    return union.size > 0 ? intersection.length / union.size : 0;
};

/**
 * SECTOR MATCH (0.0 – 1.0)
 * 
 * All roles share one sector list stored in `primary_sector`, so every pair is
 * scored with Jaccard similarity on those arrays.
 * B2B↔B2B: a matching (free-text) sub-sector adds a bonus when sectors overlap.
 */
const SUB_SECTOR_BONUS = 0.3;

const normalizeText = (v) => (v || '').toString().trim().toLowerCase();

const calculateSectorScore = (source, candidate, sourceRole, candidateRole) => {
    const sourceSectors    = getSectorValues(source, sourceRole);
    const candidateSectors = getSectorValues(candidate, candidateRole);

    const score = jaccardSimilarity(sourceSectors, candidateSectors);

    if (score > 0 && sourceRole === 'B2B' && candidateRole === 'B2B') {
        const srcSub  = normalizeText(source.b2b_sub_sector);
        const candSub = normalizeText(candidate.b2b_sub_sector);
        if (srcSub && srcSub === candSub) {
            return Math.min(score + SUB_SECTOR_BONUS, 1.0);
        }
    }
    return score;
};

/**
 * INTENT MATCH (0.0 – 1.0)
 * 
 * Enum-based compatibility using INTENT_COMPATIBILITY matrix.
 * Full score (1.0) if compatible, 0.0 if not.
 */
const calculateIntentScore = (source, candidate, sourceRole, candidateRole) => {
    const sourceIntent    = getIntentValue(source, sourceRole);
    const candidateIntent = getIntentValue(candidate, candidateRole);

    if (!sourceIntent || !candidateIntent) return 0;

    const compatible = INTENT_COMPATIBILITY[sourceIntent] || [];
    if (compatible.includes(candidateIntent)) return 1.0;

    // Check reverse — is the candidate's intent compatible with the source?
    const reverseCompatible = INTENT_COMPATIBILITY[candidateIntent] || [];
    if (reverseCompatible.includes(sourceIntent)) return 0.8;

    return 0;
};

/**
 * Returns { startup, investor } for a Startup↔Investor pair in either direction, otherwise null.
 */
const getStartupAndInvestor = (source, candidate, sourceRole, candidateRole) => {
    if (sourceRole === 'STARTUP' && candidateRole === 'INVESTOR') return { startup: source, investor: candidate };
    if (sourceRole === 'INVESTOR' && candidateRole === 'STARTUP') return { startup: candidate, investor: source };
    return null;
};

/** Amount column → number, or null when it is not filled in (0 is a valid amount). */
const toAmount = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
};

/**
 * FUNDING FIT (0.0 – 1.0): can this investor take part in the startup's round?
 *
 * Registration collects one ask amount (funding_ask_amt_max), so that is compared with the cheque range:
 *   - ask below the smallest cheque → ask / smallest cheque
 *   - largest cheque below minRoundShare (scoring config) of the ask → largest cheque / that share
 *   - otherwise 1.0; the largest cheque may be below the ask, because rounds are shared
 * Amounts in different currencies cannot be compared → 0.5. Missing amounts → 0.
 */
const calculateFundingFit = (startup, investor, config) => {
    const ask = toAmount(startup.funding_ask_amt_max) ?? toAmount(startup.funding_ask_amt_min);
    const ticketMin = toAmount(investor.ticket_size_amt_min);
    const ticketMax = toAmount(investor.ticket_size_amt_max);
    if (!ask || ask < 0 || ticketMin === null || !ticketMax) return 0;

    if ((startup.funding_currency || 'INR') !== (investor.ticket_currency || 'INR')) return 0.5;

    if (ask < ticketMin) return ask / ticketMin;
    return Math.min(ticketMax / (ask * config.GENERAL.minRoundShare), 1.0);
};

/**
 * FUNDING STAGE MATCH (0.0 – 1.0)
 *
 * Startup↔Investor only: the startup's stage is one the investor backs = 1.0, one step away = 0.5.
 * Returns null if not applicable.
 */
const calculateStageScore = (source, candidate, sourceRole, candidateRole) => {
    const pair = getStartupAndInvestor(source, candidate, sourceRole, candidateRole);
    if (!pair) return null;

    const stageIdx = FUNDING_STAGE_ORDER.indexOf(normalizeText(pair.startup.funding_stage));
    const backed = (pair.investor.prefrerred_investment_stage || [])
        .map(s => FUNDING_STAGE_ORDER.indexOf(normalizeText(s)))
        .filter(idx => idx !== -1);
    if (stageIdx === -1 || backed.length === 0) return 0;

    const distance = Math.min(...backed.map(idx => Math.abs(idx - stageIdx)));
    if (distance === 0) return 1.0;
    return distance === 1 ? 0.5 : 0;
};

/**
 * REVENUE COMPATIBILITY (0.0 – 1.0)
 *
 * B2B↔B2B: Ordinal proximity on REVENUE_BAND_ORDER.
 * Startup↔Investor: funding ask vs cheque size (calculateFundingFit).
 */
const calculateRevenueScore = (source, candidate, sourceRole, candidateRole, config) => {
    // B2B↔B2B: revenue band proximity
    if (sourceRole === 'B2B' && candidateRole === 'B2B') {
        const srcBand  = source.revenue_band;
        const candBand = candidate.revenue_band;
        if (!srcBand || !candBand) return 0;

        const srcIdx  = REVENUE_BAND_ORDER.indexOf(srcBand);
        const candIdx = REVENUE_BAND_ORDER.indexOf(candBand);
        if (srcIdx === -1 || candIdx === -1) return 0;

        const distance = Math.abs(srcIdx - candIdx);
        const maxDist  = REVENUE_BAND_ORDER.length - 1;
        return Math.max(0, 1 - (distance / maxDist));
    }

    const pair = getStartupAndInvestor(source, candidate, sourceRole, candidateRole);
    return pair ? calculateFundingFit(pair.startup, pair.investor, config) : 0;
};

/**
 * MOQ COMPATIBILITY (0.0 – 1.0)
 * 
 * B2B↔B2B only: ratio-based — min(a,b)/max(a,b).
 * Returns null if not applicable.
 */
const calculateMoqScore = (source, candidate, sourceRole, candidateRole) => {
    if (sourceRole !== 'B2B' || candidateRole !== 'B2B') return null;

    const srcMoq  = source.min_order_quantity;
    const candMoq = candidate.min_order_quantity;

    if (!srcMoq || !candMoq) return 0.5; // Neutral if either is missing

    const minVal = Math.min(srcMoq, candMoq);
    const maxVal = Math.max(srcMoq, candMoq);
    return maxVal > 0 ? minVal / maxVal : 0;
};

/**
 * PROFILE COMPLETENESS (0.0 – 1.0)
 * 
 * Counts non-empty fields from the role-specific completeness field list.
 */
const calculateCompletenessScore = (profile, roleCode) => {
    const fields = COMPLETENESS_FIELDS[roleCode] || [];
    if (fields.length === 0) return 0;

    let filled = 0;
    for (const field of fields) {
        const value = profile[field];
        if (value !== null && value !== undefined && value !== '') {
            if (Array.isArray(value) && value.length === 0) continue;
            filled++;
        }
    }
    return filled / fields.length;
};

/**
 * EXPORT READINESS (0.0 – 1.0)
 * 
 * B2B only: yes = 1.0, in_progress = 0.5, no = 0.0.
 * Returns null if not applicable.
 */
const calculateExportScore = (source, candidate, sourceRole, candidateRole) => {
    if (sourceRole !== 'B2B' && candidateRole !== 'B2B') return null;

    // Score the candidate's export readiness
    const exportValue = (candidate.export_rediness || '').toLowerCase();

    switch (exportValue) {
        case 'yes':         return 1.0;
        case 'in_progress': return 0.5;
        case 'no':          return 0.0;
        default:            return 0.0;
    }
};

/**
 * Weights for a role pair. Pairs without their own set use the B2B one.
 */
const getPairWeights = (sourceRole, candidateRole, config) => (
    getStartupAndInvestor(null, null, sourceRole, candidateRole)
        ? config.STARTUP_INVESTOR_WEIGHTS
        : config.B2B_B2B_WEIGHTS
);

/**
 * Main scoring function.
 * Calculates all factor scores and returns a total + breakdown, plus the weights used.
 * The breakdown lists every factor; one that does not apply to the pair is 0.
 * `config` holds the values from the matching_config table.
 */
const calculateScore = (sourceProfile, candidateProfile, sourceRole, candidateRole, config) => {
    // Calculate raw scores for each factor
    const rawScores = {
        sector:      calculateSectorScore(sourceProfile, candidateProfile, sourceRole, candidateRole),
        intent:      calculateIntentScore(sourceProfile, candidateProfile, sourceRole, candidateRole),
        stage:       calculateStageScore(sourceProfile, candidateProfile, sourceRole, candidateRole),
        geo:         calculateLocationScore(sourceProfile, candidateProfile, sourceRole, candidateRole, config),
        revenue:     calculateRevenueScore(sourceProfile, candidateProfile, sourceRole, candidateRole, config),
        moq:         calculateMoqScore(sourceProfile, candidateProfile, sourceRole, candidateRole),
        completeness: calculateCompletenessScore(candidateProfile, candidateRole),
        exportReady: calculateExportScore(sourceProfile, candidateProfile, sourceRole, candidateRole)
    };

    const weights = getPairWeights(sourceRole, candidateRole, config);

    // Calculate weighted scores and total
    const breakdown = {};
    let totalScore = 0;

    for (const [key, score] of Object.entries(rawScores)) {
        const weighted = Math.round((score ?? 0) * (weights[key] || 0));
        breakdown[key] = weighted;
        totalScore += weighted;
    }

    return {
        totalScore: Math.min(totalScore, 100),
        breakdown,
        weights
    };
};

module.exports = {
    calculateScore,
    // Export individual calculators for unit testing
    calculateSectorScore,
    calculateIntentScore,
    calculateStageScore,
    calculateRevenueScore,
    calculateMoqScore,
    calculateCompletenessScore,
    calculateExportScore,
    calculateLocationScore,
    getPairWeights,
    jaccardSimilarity,
    getSectorValues,
    getIntentValue
};
