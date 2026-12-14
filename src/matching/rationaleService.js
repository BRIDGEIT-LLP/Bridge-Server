'use strict';

/**
 * Human-readable labels for each scoring factor.
 */
const FACTOR_LABELS = {
    sector:      'Sector Match',
    intent:      'Intent Match',
    stage:       'Funding Stage Match',
    geo:         'Geography Match',
    revenue:     'Revenue Compatibility',
    moq:         'MOQ Compatibility',
    completeness:'Profile Completeness',
    exportReady: 'Export Readiness'
};

/**
 * Generates per-factor rationale sentences based on actual profile data.
 */
const buildFactorSentence = (factor, score, maxWeight, sourceProfile, candidateProfile, isFundingPair) => {
    const earned = score;
    const pct = maxWeight > 0 ? earned / maxWeight : 0;

    if (pct === 0) return null;

    switch (factor) {
        case 'sector': {
            const candidateSectors = candidateProfile.primary_sector || [];
            const sourceSectors = (sourceProfile.primary_sector || []).map(s => (s || '').toLowerCase());
            const sector = candidateSectors.find(s => sourceSectors.includes((s || '').toLowerCase()))
                || candidateSectors[0];
            if (sector && pct >= 0.8) return `Strong ${sector} sector alignment.`;
            if (sector && pct >= 0.4) return `Partial ${sector} sector overlap.`;
            return 'Related industry sectors identified.';
        }
        case 'intent': {
            const intent = candidateProfile.b2b_intent
                || candidateProfile.startup_intent
                || candidateProfile.investor_intent;
            const readableIntent = intent ? intent.replace(/_/g, ' ') : 'business';
            if (pct >= 0.8) return `Intent alignment: ${readableIntent}.`;
            if (pct >= 0.4) return `Partially compatible ${readableIntent} intent.`;
            return null;
        }
        case 'stage': {
            const stage = candidateProfile.funding_stage || sourceProfile.funding_stage;
            const readableStage = stage ? stage.replace(/_/g, ' ') : 'funding';
            if (pct >= 0.8) return `Investor backs ${readableStage} stage startups.`;
            return 'Close to the investor\'s preferred funding stage.';
        }
        case 'geo': {
            const norm = (v) => (v || '').trim().toLowerCase();
            const srcCountry  = norm(sourceProfile.country);
            const candCountry = norm(candidateProfile.country);
            if (srcCountry && candCountry && srcCountry !== candCountry) {
                const srcCont = norm(sourceProfile.continent);
                if (srcCont && srcCont === norm(candidateProfile.continent)) return 'Based on the same continent.';
                return 'International reach potential.';
            }
            if (pct >= 0.9) return 'Strong regional fit.';
            if (pct >= 0.6) return 'Good regional fit.';
            return null;
        }
        case 'revenue': {
            if (isFundingPair) {
                if (pct >= 0.8) return 'Funding ask fits the investor\'s cheque size.';
                if (pct >= 0.5) return 'Funding ask is close to the investor\'s cheque size.';
                return null;
            }
            if (pct >= 0.8) return 'Compatible revenue scale.';
            if (pct >= 0.5) return 'Broadly similar revenue band.';
            return null;
        }
        case 'moq': {
            if (pct >= 0.8) return 'Well-matched order quantities.';
            if (pct >= 0.5) return 'Reasonable MOQ compatibility.';
            return null;
        }
        case 'completeness': {
            if (pct >= 0.8) return 'Highly complete profile increases confidence.';
            return null;
        }
        case 'exportReady': {
            const exportVal = candidateProfile.export_rediness;
            if (exportVal === 'yes') return 'Export-ready business.';
            if (exportVal === 'in_progress') return 'Export readiness in progress.';
            return null;
        }
        default:
            return null;
    }
};

/**
 * Generates the rationale string and top factors list from the score breakdown.
 *
 * @param {Object} breakdown - Score breakdown keyed by factor
 * @param {Object} sourceProfile
 * @param {Object} candidateProfile
 * @param {Object} weights - Maximum points per factor for this role pair (from calculateScore)
 * @returns {{ rationale: string, topFactors: string[] }}
 */
const generateRationale = (breakdown, sourceProfile, candidateProfile, weights) => {
    // Sort factors by earned score (descending) and pick top 3
    const sorted = Object.entries(breakdown)
        .filter(([, score]) => score > 0)
        .sort(([, a], [, b]) => b - a);

    const topFactors = sorted
        .slice(0, 3)
        .map(([key]) => FACTOR_LABELS[key])
        .filter(Boolean);

    // Only Startup↔Investor weights have a stage factor
    const isFundingPair = weights.stage !== undefined;

    // Build rationale sentences for top factors
    const sentences = sorted
        .slice(0, 3)
        .map(([key, score]) => {
            const maxWeight = weights[key] || 0;
            return buildFactorSentence(key, score, maxWeight, sourceProfile, candidateProfile, isFundingPair);
        })
        .filter(Boolean);

    const rationale = sentences.length > 0
        ? sentences.join(' ')
        : 'Some compatibility found between profiles.';

    return { rationale, topFactors };
};

module.exports = {
    generateRationale,
    FACTOR_LABELS
};
