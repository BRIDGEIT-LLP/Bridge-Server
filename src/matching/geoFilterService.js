'use strict';

const { STATE_TO_REGION } = require('./matchingConfig');

/**
 * Calculates a geographic proximity score (0.0 – 1.0) between two profiles.
 * Uses country and continent fields (no city/state available in current schema).
 *
 * Scoring tiers (GEO_SCORES in the matching_config table):
 *   Same country   → 1.0
 *   Same continent → 0.6
 *   International  → 0.3
 *   Export-ready + international → 0.5 (B2B bonus)
 */
const calculateGeoScore = (sourceProfile, candidateProfile, config) => {
    const { GEO_SCORES } = config;
    const srcCountry   = (sourceProfile.country || '').trim().toLowerCase();
    const candCountry  = (candidateProfile.country || '').trim().toLowerCase();
    const srcContinent = (sourceProfile.continent || '').trim().toLowerCase();
    const candContinent = (candidateProfile.continent || '').trim().toLowerCase();

    // If either profile has no geo data, return a neutral mid-score
    if (!srcCountry && !srcContinent) return 0.5;
    if (!candCountry && !candContinent) return 0.5;

    // Same country
    if (srcCountry && candCountry && srcCountry === candCountry) {
        return GEO_SCORES.sameCountry;
    }

    // Same continent
    if (srcContinent && candContinent && srcContinent === candContinent) {
        return GEO_SCORES.sameContinent;
    }

    // International — check for export readiness bonus (B2B)
    const candidateExportReady = (candidateProfile.export_rediness || '').toLowerCase();
    const sourceExportReady    = (sourceProfile.export_rediness || '').toLowerCase();

    if (candidateExportReady === 'yes' || sourceExportReady === 'yes') {
        return 0.5; // Export-ready bonus for international
    }

    return GEO_SCORES.international;
};

const normalize = (v) => (v || '').toString().trim().toLowerCase();

/**
 * Whether a profile is based in one of the chosen regions: true / false, or null when it cannot be told
 * (no regions chosen, or the state is missing or unknown). Older profiles stored country codes in the same
 * column, so the profile's own country counts as well.
 */
const isBasedIn = (profile, regions) => {
    const chosen = (Array.isArray(regions) ? regions : []).map(normalize).filter(Boolean);
    if (chosen.length === 0) return null;

    const country = normalize(profile.country);
    if (country && chosen.includes(country)) return true;

    const region = STATE_TO_REGION[normalize(profile.state)];
    return region ? chosen.includes(region) : null;
};

/**
 * LOCATION MATCH (0.0 – 1.0)
 *
 * Different countries: the country/continent tiers above.
 * Startup↔Investor: is the startup in a region the investor invests in?
 * B2B↔B2B: does each side sell where the other is based?
 */
const calculateLocationScore = (source, candidate, sourceRole, candidateRole, config) => {
    const { REGION_SCORES } = config;
    const sourceCountry = normalize(source.country);
    const candidateCountry = normalize(candidate.country);
    if (sourceCountry && candidateCountry && sourceCountry !== candidateCountry) {
        return calculateGeoScore(source, candidate, config);
    }

    if (sourceRole === 'B2B' && candidateRole === 'B2B') {
        const directions = [
            isBasedIn(candidate, source.b2b_geography_country),
            isBasedIn(source, candidate.b2b_geography_country)
        ];
        const matches = directions.filter((d) => d === true).length;
        if (matches === 2) return REGION_SCORES.match;
        if (matches === 1) return REGION_SCORES.oneWay;
        return directions.includes(null) ? REGION_SCORES.unknown : REGION_SCORES.b2bMismatch;
    }

    const startup = sourceRole === 'STARTUP' ? source : candidate;
    const investor = sourceRole === 'STARTUP' ? candidate : source;
    const based = isBasedIn(startup, investor.geographic_investment_preference);
    if (based === null) return REGION_SCORES.unknown;
    return based ? REGION_SCORES.match : REGION_SCORES.mismatch;
};

module.exports = {
    calculateGeoScore,
    calculateLocationScore
};
