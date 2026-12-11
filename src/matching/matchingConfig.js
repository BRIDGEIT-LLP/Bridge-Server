'use strict';

/**
 * Matching Engine Configuration
 * 
 * All weights, rules, and mappings are centralized here for easy maintenance.
 * Future goal: store in DB and configure from admin panel.
 */

// Scoring weights per role pair. Each set must sum to 100; a factor that is not listed does not apply to the pair.
const PAIR_WEIGHTS = {
    STARTUP_INVESTOR: {
        sector: 25,
        intent: 20,
        stage: 20,
        revenue: 20,
        geo: 10,
        completeness: 5
    },
    B2B_B2B: {
        sector: 25,
        intent: 20,
        geo: 15,
        revenue: 15,
        moq: 10,
        completeness: 10,
        exportReady: 5
    }
};

// Limit of profiles to return in the API response (based on score)
const MATCHES_LIMIT = 10;


// Valid role-pair combinations for matching eligibility
const ELIGIBLE_ROLE_PAIRS = [
    { source: 'STARTUP', target: 'INVESTOR' },
    { source: 'INVESTOR', target: 'STARTUP' },
    { source: 'B2B', target: 'B2B' },
];

// Who search may show, and who POST /connections may create a row for.
// Broader than matching: a Startup can find/connect to a B2B even if the
// matching engine does not recommend that pair.
const CONNECTABLE_ROLE_PAIRS = [
    { source: 'STARTUP', target: 'INVESTOR' },
    { source: 'STARTUP', target: 'B2B' },
    { source: 'INVESTOR', target: 'STARTUP' },
    { source: 'B2B', target: 'STARTUP' },
    { source: 'B2B', target: 'B2B' },
];

// Revenue bands ordered by size for proximity comparison
const REVENUE_BAND_ORDER = ['lt_1cr', '1_10cr', '10_50cr', '50_250cr', 'gt_250cr'];

// Funding stages in order, shared by user.funding_stage and user.prefrerred_investment_stage
const FUNDING_STAGE_ORDER = ['pre_seed', 'seed', 'series_a', 'series_b', 'growth'];

// Funding rounds are shared, so an investor's largest cheque only has to cover this share of the ask
const MIN_ROUND_SHARE = 0.1;

// Geographic proximity scoring tiers
const GEO_SCORES = {
    sameCountry: 1.0,
    sameContinent: 0.6,
    international: 0.3
};

// Region scoring for two profiles in the same country
const REGION_SCORES = {
    match: 1.0,
    oneWay: 0.7,        // B2B: only one side sells where the other is based
    unknown: 0.5,       // state or regions not filled in
    b2bMismatch: 0.3,
    mismatch: 0.0
};

// user.state (registration state list) -> region chip stored in geographic_investment_preference / b2b_geography_country
const STATES_BY_REGION = {
    north_india: [
        'Delhi', 'Haryana', 'Punjab', 'Himachal Pradesh', 'Jammu and Kashmir', 'Ladakh', 'Chandigarh',
        'Uttar Pradesh', 'Uttarakhand', 'Rajasthan'
    ],
    west_india: ['Maharashtra', 'Gujarat', 'Goa', 'Dadra and Nagar Haveli and Daman and Diu', 'Madhya Pradesh'],
    south_india: [
        'Karnataka', 'Kerala', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh', 'Puducherry', 'Lakshadweep'
    ],
    east_india: [
        'West Bengal', 'Bihar', 'Jharkhand', 'Odisha', 'Chhattisgarh', 'Andaman and Nicobar Islands',
        'Arunachal Pradesh', 'Assam', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Sikkim', 'Tripura'
    ]
};
const STATE_TO_REGION = Object.fromEntries(
    Object.entries(STATES_BY_REGION).flatMap(([region, states]) => states.map((state) => [state.toLowerCase(), region]))
);

// Explicit intent compatibility rules (enum-based matching)
const INTENT_COMPATIBILITY = {
    // Startup intents → compatible Investor/B2B intents
    seed_investment:     ['actively_deploying', 'selectively_investing'],
    angel_investor:      ['actively_deploying', 'open_to_co_investment'],
    strategic_partner:   ['open_to_alliance', 'open_to_co_investment'],
    open_to_acquisition: ['actively_deploying', 'selectively_investing', 'open_to_co_investment'],

    // Investor intents → compatible Startup intents
    actively_deploying:    ['seed_investment', 'angel_investor', 'open_to_acquisition'],
    selectively_investing: ['seed_investment', 'open_to_acquisition'],
    open_to_co_investment: ['angel_investor', 'strategic_partner', 'open_to_acquisition'],

    // B2B intents → compatible B2B/Startup intents
    seeking_distributor:           ['seeking_supplier', 'open_to_alliance', 'strategic_partner'],
    seeking_supplier:              ['seeking_distributor', 'open_to_alliance', 'seeking_manufacturing_partner'],
    seeking_export_buyer:          ['seeking_supplier', 'open_to_alliance'],
    seeking_manufacturing_partner: ['seeking_supplier', 'open_to_alliance', 'strategic_partner'],
    open_to_alliance:              ['strategic_partner', 'seeking_distributor', 'seeking_supplier',
                                    'seeking_export_buyer', 'seeking_manufacturing_partner']
};

// Fields used to calculate profile completeness, per role. Keep to what the registration form asks for.
const COMPLETENESS_FIELDS = {
    STARTUP: [
        'first_name', 'last_name', 'organization_name',
        'short_bio', 'state', 'city', 'primary_sector',
        'funding_stage', 'funding_ask_amt_max', 'use_of_funds',
        'startup_intent', 'linkedin_profile_url'
    ],
    INVESTOR: [
        'first_name', 'last_name', 'organization_name',
        'short_bio', 'state', 'city', 'primary_sector',
        'prefrerred_investment_stage', 'ticket_size_amt_min', 'ticket_size_amt_max',
        'investor_type', 'investment_thesis', 'geographic_investment_preference',
        'investor_intent', 'linkedin_profile_url'
    ],
    B2B: [
        'first_name', 'last_name', 'organization_name',
        'short_bio', 'state', 'city', 'primary_sector', 'b2b_sub_sector',
        'revenue_band', 'min_order_quantity', 'export_rediness',
        'products_ervice_Offered', 'business_requirements', 'b2b_geography_country',
        'b2b_intent', 'linkedin_profile_url'
    ]
};

module.exports = {
    PAIR_WEIGHTS,
    MATCHES_LIMIT,
    ELIGIBLE_ROLE_PAIRS,
    CONNECTABLE_ROLE_PAIRS,
    REVENUE_BAND_ORDER,
    FUNDING_STAGE_ORDER,
    MIN_ROUND_SHARE,
    GEO_SCORES,
    REGION_SCORES,
    STATE_TO_REGION,
    INTENT_COMPATIBILITY,
    COMPLETENESS_FIELDS
};
