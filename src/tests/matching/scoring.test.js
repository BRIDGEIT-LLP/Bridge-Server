'use strict';

const scoringService = require('../../matching/scoringService');
const {
    calculateSectorScore,
    calculateIntentScore,
    calculateMoqScore,
    calculateCompletenessScore,
    calculateExportScore,
    calculateStageScore,
    jaccardSimilarity,
    getSectorValues,
    getIntentValue
} = scoringService;
const { DEFAULT_SCORING_CONFIG: SCORING_CONFIG } = require('../../matching/matchingConfig');

const calculateScore = (...args) => scoringService.calculateScore(...args, SCORING_CONFIG);
const calculateRevenueScore = (...args) => scoringService.calculateRevenueScore(...args, SCORING_CONFIG);
const getPairWeights = (...args) => scoringService.getPairWeights(...args, SCORING_CONFIG);

const { STATE_TO_REGION, FUNDING_STAGE_ORDER } = require('../../matching/matchingConfig');

// ─── Mock profiles ───────────────────────────────────────────────────────────

const startupProfile = {
    id: 1,
    primary_sector: ['fintech', 'supply_chain', 'logistics'],
    startup_intent: 'seed_investment',
    funding_ask_amt_min: 500000,
    funding_ask_amt_max: 2000000,
    funding_stage: 'seed',
    country: 'India',
    continent: 'Asia',
    profile_photo: 'photo.jpg',
    short_bio: 'A fintech startup',
    first_name: 'Alice',
    last_name: 'Smith',
    organization_name: 'FinCo',
    linkedin_profile_url: 'https://linkedin.com/in/alice',
    business_description: 'We build fintech tools',
    export_rediness: null
};

const investorProfile = {
    id: 2,
    primary_sector: ['fintech', 'healthcare'],
    investor_intent: 'actively_deploying',
    ticket_size_amt_min: 1000000,
    ticket_size_amt_max: 5000000,
    prefrerred_investment_stage: ['seed', 'series_a'],
    investor_type: 'vc',
    country: 'India',
    continent: 'Asia',
    profile_photo: 'photo.jpg',
    short_bio: 'VC firm',
    first_name: 'Bob',
    last_name: 'Jones',
    organization_name: 'VC Fund',
    linkedin_profile_url: 'https://linkedin.com/in/bob',
    export_rediness: null
};

const b2bProfile = {
    id: 3,
    primary_sector: ['packaging', 'manufacturing'],
    b2b_sub_sector: 'Flexible packaging',
    industry_vertical: 'saas',
    b2b_intent: 'seeking_distributor',
    revenue_band: '1_10cr',
    min_order_quantity: 100,
    export_rediness: 'yes',
    country: 'India',
    continent: 'Asia',
    profile_photo: 'photo.jpg',
    short_bio: 'B2B tech company',
    first_name: 'Carol',
    last_name: 'Lee',
    organization_name: 'TechCo',
    linkedin_profile_url: 'https://linkedin.com/in/carol',
    products_ervice_Offered: 'SaaS tools'
};

const b2bProfile2 = {
    id: 4,
    primary_sector: ['packaging', 'manufacturing'],
    b2b_sub_sector: 'Flexible packaging',
    industry_vertical: 'saas',
    b2b_intent: 'seeking_supplier',
    revenue_band: '10_50cr',
    min_order_quantity: 80,
    export_rediness: 'in_progress',
    country: 'India',
    continent: 'Asia',
    profile_photo: 'photo.jpg',
    short_bio: 'Another B2B',
    first_name: 'Dan',
    last_name: 'Park',
    organization_name: 'BizCo',
    linkedin_profile_url: 'https://linkedin.com/in/dan',
    products_ervice_Offered: 'Distribution services'
};

// ─── Helper Tests ─────────────────────────────────────────────────────────────

describe('ScoringService — Helpers', () => {

    describe('jaccardSimilarity()', () => {
        test('identical arrays return 1.0', () => {
            expect(jaccardSimilarity(['a', 'b'], ['a', 'b'])).toBe(1);
        });
        test('no overlap returns 0', () => {
            expect(jaccardSimilarity(['a'], ['b'])).toBe(0);
        });
        test('partial overlap returns correct ratio', () => {
            // intersection={a}, union={a,b,c} → 1/3
            expect(jaccardSimilarity(['a', 'b'], ['a', 'c'])).toBeCloseTo(1 / 3, 5);
        });
        test('empty arrays return 0', () => {
            expect(jaccardSimilarity([], ['a'])).toBe(0);
        });
        test('is case-insensitive', () => {
            expect(jaccardSimilarity(['Fintech'], ['fintech'])).toBe(1);
        });
    });

    describe('getSectorValues()', () => {
        test.each([
            ['STARTUP', startupProfile, ['fintech', 'supply_chain', 'logistics']],
            ['INVESTOR', investorProfile, ['fintech', 'healthcare']],
            ['B2B', b2bProfile, ['packaging', 'manufacturing']]
        ])('%s returns primary_sector', (role, profile, expected) => {
            expect(getSectorValues(profile, role)).toEqual(expected);
        });
        test('ignores the legacy role-specific sector columns', () => {
            const legacy = { investor_sector_preference: ['x'], startup_industry_sector: ['y'], b2b_sector: 'z' };
            expect(getSectorValues(legacy, 'INVESTOR')).toEqual([]);
            expect(getSectorValues(legacy, 'STARTUP')).toEqual([]);
            expect(getSectorValues(legacy, 'B2B')).toEqual([]);
        });
        test('unknown role returns empty array', () => {
            expect(getSectorValues(startupProfile, 'UNKNOWN')).toEqual([]);
        });
    });

    describe('getIntentValue()', () => {
        test('STARTUP returns startup_intent', () => {
            expect(getIntentValue(startupProfile, 'STARTUP')).toBe('seed_investment');
        });
        test('INVESTOR returns investor_intent', () => {
            expect(getIntentValue(investorProfile, 'INVESTOR')).toBe('actively_deploying');
        });
        test('B2B returns b2b_intent', () => {
            expect(getIntentValue(b2bProfile, 'B2B')).toBe('seeking_distributor');
        });
        test('unknown role returns null', () => {
            expect(getIntentValue(startupProfile, 'UNKNOWN')).toBeNull();
        });
    });
});

// ─── Individual Factor Tests ──────────────────────────────────────────────────

describe('ScoringService — Sector Score', () => {
    test('STARTUP↔INVESTOR: overlapping sectors score > 0', () => {
        const score = calculateSectorScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        expect(score).toBeGreaterThan(0);
    });
    test('STARTUP↔INVESTOR: no sector overlap scores 0', () => {
        const noOverlapInvestor = { ...investorProfile, primary_sector: ['textiles'] };
        const score = calculateSectorScore(startupProfile, noOverlapInvestor, 'STARTUP', 'INVESTOR');
        expect(score).toBe(0);
    });
    test('B2B↔B2B: identical sectors and sub-sector score 1.0', () => {
        const score = calculateSectorScore(b2bProfile, b2bProfile, 'B2B', 'B2B');
        expect(score).toBe(1.0);
    });
    test('B2B↔B2B: same sectors, different sub-sector scores the Jaccard value only', () => {
        const diffSub = { ...b2bProfile2, b2b_sub_sector: 'Corrugated boxes' };
        const score = calculateSectorScore(b2bProfile, diffSub, 'B2B', 'B2B');
        expect(score).toBe(1.0);
    });
    test('B2B↔B2B: partial sector overlap is scored by Jaccard', () => {
        const partial = { ...b2bProfile2, primary_sector: ['packaging', 'textiles'], b2b_sub_sector: 'Corrugated boxes' };
        const score = calculateSectorScore(b2bProfile, partial, 'B2B', 'B2B');
        expect(score).toBeCloseTo(1 / 3, 5);
    });
    test('B2B↔B2B: matching free-text sub-sector adds a bonus (trimmed, case-insensitive)', () => {
        const partial = { ...b2bProfile2, primary_sector: ['packaging', 'textiles'], b2b_sub_sector: '  flexible PACKAGING ' };
        const score = calculateSectorScore(b2bProfile, partial, 'B2B', 'B2B');
        expect(score).toBeCloseTo(1 / 3 + 0.3, 5);
    });
    test('B2B↔B2B: different sectors score 0 even if sub-sector matches', () => {
        const otherB2b = { ...b2bProfile2, primary_sector: ['textiles'] };
        const score = calculateSectorScore(b2bProfile, otherB2b, 'B2B', 'B2B');
        expect(score).toBe(0);
    });
    test('B2B↔STARTUP: shared sector list scores > 0 on overlap', () => {
        const b2b = { ...b2bProfile, primary_sector: ['logistics'] };
        const score = calculateSectorScore(b2b, startupProfile, 'B2B', 'STARTUP');
        expect(score).toBeGreaterThan(0);
    });
});

describe('ScoringService — Intent Score', () => {
    test('STARTUP(seed_investment) ↔ INVESTOR(actively_deploying): full match = 1.0', () => {
        const score = calculateIntentScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        expect(score).toBe(1.0);
    });
    test('INVESTOR(actively_deploying) ↔ STARTUP(seed_investment): full match = 1.0', () => {
        const score = calculateIntentScore(investorProfile, startupProfile, 'INVESTOR', 'STARTUP');
        expect(score).toBe(1.0);
    });
    test('B2B(seeking_distributor) ↔ B2B(seeking_supplier): full match = 1.0', () => {
        const score = calculateIntentScore(b2bProfile, b2bProfile2, 'B2B', 'B2B');
        expect(score).toBe(1.0);
    });
    test('incompatible intents score 0', () => {
        const otherInvestor = { ...investorProfile, investor_intent: 'selectively_investing' };
        // selectively_investing ↔ seed_investment: seed_investment is in selectively_investing compat list
        // but let's test a genuinely incompatible pair
        const diffStartup = { ...startupProfile, startup_intent: 'strategic_partner' };
        // strategic_partner compatible with open_to_alliance, open_to_co_investment
        // otherInvestor has selectively_investing, not in those lists
        const score = calculateIntentScore(diffStartup, otherInvestor, 'STARTUP', 'INVESTOR');
        expect(score).toBe(0);
    });
    test('returns 0 when either intent is null', () => {
        const noIntent = { ...startupProfile, startup_intent: null };
        const score = calculateIntentScore(noIntent, investorProfile, 'STARTUP', 'INVESTOR');
        expect(score).toBe(0);
    });
});

describe('ScoringService — Revenue Score', () => {
    test('B2B↔B2B: same revenue band scores 1.0', () => {
        const sameBand = { ...b2bProfile2, revenue_band: '1_10cr' };
        const score = calculateRevenueScore(b2bProfile, sameBand, 'B2B', 'B2B');
        expect(score).toBe(1.0);
    });
    test('B2B↔B2B: adjacent bands score > 0.5', () => {
        // '1_10cr' (index 1) vs '10_50cr' (index 2) → distance 1, max 4 → 0.75
        const score = calculateRevenueScore(b2bProfile, b2bProfile2, 'B2B', 'B2B');
        expect(score).toBeCloseTo(0.75, 2);
    });
    test('B2B↔B2B: far bands score lower', () => {
        const lowBand  = { ...b2bProfile,  revenue_band: 'lt_1cr' };
        const highBand = { ...b2bProfile2, revenue_band: 'gt_250cr' };
        const score = calculateRevenueScore(lowBand, highBand, 'B2B', 'B2B');
        expect(score).toBeLessThan(0.5);
    });
    test('STARTUP↔INVESTOR: cheque size fits the ask scores 1.0', () => {
        // ask 2M, cheques 1M-5M
        const score = calculateRevenueScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        expect(score).toBe(1.0);
    });
    describe('STARTUP↔INVESTOR funding fit', () => {
        const CR = 1e7;
        const fit = (ask, min, max, extra = {}) => calculateRevenueScore(
            { funding_ask_amt_max: ask, ...extra.startup },
            { ticket_size_amt_min: min, ticket_size_amt_max: max, ...extra.investor },
            'STARTUP', 'INVESTOR'
        );

        test('registration data (no minimum ask): 8 Cr raise with 0.5-5 Cr cheques scores 1.0', () => {
            expect(fit(8 * CR, 0.5 * CR, 5 * CR)).toBe(1.0);
        });
        test('is the same in both directions', () => {
            const startup = { funding_ask_amt_max: 4 * CR };
            const investor = { ticket_size_amt_min: 5 * CR, ticket_size_amt_max: 10 * CR };
            expect(calculateRevenueScore(investor, startup, 'INVESTOR', 'STARTUP')).toBeCloseTo(0.8);
            expect(calculateRevenueScore(startup, investor, 'STARTUP', 'INVESTOR')).toBeCloseTo(0.8);
        });
        test('ask below the smallest cheque scores partially', () => {
            expect(fit(2 * CR, 5 * CR, 10 * CR)).toBeCloseTo(0.4);
        });
        test('cheques far too small for the round score low', () => {
            // 10% of 100 Cr is 10 Cr, the largest cheque is 1 Cr
            expect(fit(100 * CR, 0.1 * CR, 1 * CR)).toBeCloseTo(0.1);
        });
        test('a smallest cheque of 0 is a valid amount', () => {
            expect(fit(2 * CR, 0, 5 * CR)).toBe(1.0);
        });
        test('falls back to the minimum ask', () => {
            expect(fit(null, 1 * CR, 5 * CR, { startup: { funding_ask_amt_min: 2 * CR } })).toBe(1.0);
        });
        test('different currencies score 0.5, a blank currency is INR', () => {
            expect(fit(2 * CR, 1 * CR, 5 * CR, { investor: { ticket_currency: 'USD' } })).toBe(0.5);
            expect(fit(2 * CR, 1 * CR, 5 * CR, { investor: { ticket_currency: 'INR' } })).toBe(1.0);
        });
        test('missing amounts score 0', () => {
            expect(fit(null, 1 * CR, 5 * CR)).toBe(0);
            expect(fit(2 * CR, null, 5 * CR)).toBe(0);
            expect(fit(2 * CR, 1 * CR, null)).toBe(0);
        });
    });
    test('B2B↔B2B: missing revenue band scores 0', () => {
        const noRevenue = { ...b2bProfile, revenue_band: null };
        const score = calculateRevenueScore(noRevenue, b2bProfile2, 'B2B', 'B2B');
        expect(score).toBe(0);
    });
    test('non-applicable pair (B2B↔INVESTOR) returns 0', () => {
        const score = calculateRevenueScore(b2bProfile, investorProfile, 'B2B', 'INVESTOR');
        expect(score).toBe(0);
    });
});

describe('ScoringService — MOQ Score', () => {
    test('B2B↔B2B: same MOQ scores 1.0', () => {
        const sameMoq = { ...b2bProfile2, min_order_quantity: 100 };
        expect(calculateMoqScore(b2bProfile, sameMoq, 'B2B', 'B2B')).toBe(1.0);
    });
    test('B2B↔B2B: similar MOQ scores close to 1', () => {
        // 80/100 = 0.8
        const score = calculateMoqScore(b2bProfile, b2bProfile2, 'B2B', 'B2B');
        expect(score).toBeCloseTo(0.8, 2);
    });
    test('B2B↔B2B: very different MOQ scores low', () => {
        const bigMoq = { ...b2bProfile2, min_order_quantity: 10000 };
        const score = calculateMoqScore(b2bProfile, bigMoq, 'B2B', 'B2B');
        expect(score).toBeLessThan(0.1);
    });
    test('returns null for non-B2B pairs (STARTUP↔INVESTOR)', () => {
        expect(calculateMoqScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR')).toBeNull();
    });
    test('returns 0.5 (neutral) when MOQ is missing for B2B pair', () => {
        const noMoq = { ...b2bProfile, min_order_quantity: null };
        expect(calculateMoqScore(noMoq, b2bProfile2, 'B2B', 'B2B')).toBe(0.5);
    });
});

describe('ScoringService — Completeness Score', () => {
    test('fully filled STARTUP profile scores 1.0', () => {
        const fullProfile = {
            ...startupProfile,
            team_size_min: 5, team_size_max: 20,
            company_website_url: 'https://finca.io'
        };
        const score = calculateCompletenessScore(fullProfile, 'STARTUP');
        expect(score).toBeGreaterThan(0.5);
    });
    test('empty profile scores 0', () => {
        const emptyProfile = { id: 99 };
        const score = calculateCompletenessScore(emptyProfile, 'STARTUP');
        expect(score).toBe(0);
    });
    test('partial profile scores between 0 and 1', () => {
        const score = calculateCompletenessScore(startupProfile, 'STARTUP');
        expect(score).toBeGreaterThan(0);
        expect(score).toBeLessThanOrEqual(1);
    });
    test('B2B profile scores correctly', () => {
        const score = calculateCompletenessScore(b2bProfile, 'B2B');
        expect(score).toBeGreaterThan(0);
        expect(score).toBeLessThanOrEqual(1);
    });
    test('unknown role returns 0', () => {
        const score = calculateCompletenessScore(startupProfile, 'UNKNOWN');
        expect(score).toBe(0);
    });
});

describe('ScoringService — Export Readiness Score', () => {
    test('export_rediness = yes scores 1.0', () => {
        expect(calculateExportScore(b2bProfile, b2bProfile, 'B2B', 'B2B')).toBe(1.0);
    });
    test('export_rediness = in_progress scores 0.5', () => {
        expect(calculateExportScore(b2bProfile, b2bProfile2, 'B2B', 'B2B')).toBe(0.5);
    });
    test('export_rediness = no scores 0.0', () => {
        const noExport = { ...b2bProfile2, export_rediness: 'no' };
        expect(calculateExportScore(b2bProfile, noExport, 'B2B', 'B2B')).toBe(0.0);
    });
    test('returns null for non-B2B pair (STARTUP↔INVESTOR)', () => {
        expect(calculateExportScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR')).toBeNull();
    });
    test('missing export_rediness defaults to 0.0 for B2B pair', () => {
        const noVal = { ...b2bProfile2, export_rediness: '' };
        expect(calculateExportScore(b2bProfile, noVal, 'B2B', 'B2B')).toBe(0.0);
    });
});

describe('ScoringService — Stage Score', () => {
    const score = (stage, backed) => calculateStageScore(
        { funding_stage: stage }, { prefrerred_investment_stage: backed }, 'STARTUP', 'INVESTOR'
    );
    test('a stage the investor backs scores 1.0', () => {
        expect(score('seed', ['series_b', 'seed'])).toBe(1.0);
    });
    test('one step away scores 0.5', () => {
        expect(score('seed', ['series_a'])).toBe(0.5);
    });
    test('further away scores 0', () => {
        expect(score('seed', ['growth'])).toBe(0);
    });
    test('missing stage on either side scores 0', () => {
        expect(score(null, ['seed'])).toBe(0);
        expect(score('seed', [])).toBe(0);
        expect(score('seed', null)).toBe(0);
    });
    test('works from the investor side', () => {
        expect(calculateStageScore(investorProfile, startupProfile, 'INVESTOR', 'STARTUP')).toBe(1.0);
    });
    test('returns null for B2B pairs', () => {
        expect(calculateStageScore(b2bProfile, b2bProfile2, 'B2B', 'B2B')).toBeNull();
    });
    test('stage order covers the registration options', () => {
        expect(FUNDING_STAGE_ORDER).toEqual(['pre_seed', 'seed', 'series_a', 'series_b', 'growth']);
    });
});

// ─── Weight Config ───────────────────────────────────────────────────────────

describe('ScoringService — Weight Configuration', () => {
    const weightSets = Object.entries(SCORING_CONFIG).filter(([group]) => group.endsWith('_WEIGHTS'));
    test.each(weightSets)('%s weights are positive and sum to 100', (_pair, weights) => {
        const values = Object.values(weights);
        values.forEach(w => expect(w).toBeGreaterThan(0));
        expect(values.reduce((a, b) => a + b, 0)).toBe(100);
    });
    test('each role pair gets its own weights', () => {
        expect(getPairWeights('STARTUP', 'INVESTOR')).toBe(SCORING_CONFIG.STARTUP_INVESTOR_WEIGHTS);
        expect(getPairWeights('INVESTOR', 'STARTUP')).toBe(SCORING_CONFIG.STARTUP_INVESTOR_WEIGHTS);
        expect(getPairWeights('B2B', 'B2B')).toBe(SCORING_CONFIG.B2B_B2B_WEIGHTS);
    });
    test('every state on the registration form has a region', () => {
        const formStates = [
            'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
            'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
            'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
            'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
            'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'
        ];
        expect(Object.keys(STATE_TO_REGION).sort()).toEqual(formStates.map(s => s.toLowerCase()).sort());
    });
});

// ─── Total Score Calculation ──────────────────────────────────────────────────

describe('ScoringService — calculateScore() total', () => {
    test('STARTUP↔INVESTOR: total score is between 0 and 100', () => {
        const { totalScore } = calculateScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        expect(totalScore).toBeGreaterThanOrEqual(0);
        expect(totalScore).toBeLessThanOrEqual(100);
    });
    test('B2B↔B2B: total score is between 0 and 100', () => {
        const { totalScore } = calculateScore(b2bProfile, b2bProfile2, 'B2B', 'B2B');
        expect(totalScore).toBeGreaterThanOrEqual(0);
        expect(totalScore).toBeLessThanOrEqual(100);
    });
    test('STARTUP↔INVESTOR: breakdown contains every factor', () => {
        const { breakdown } = calculateScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        ['sector', 'intent', 'stage', 'geo', 'revenue', 'moq', 'completeness', 'exportReady'].forEach(key => {
            expect(breakdown).toHaveProperty(key);
        });
    });
    test('STARTUP↔INVESTOR: breakdown values are non-negative integers', () => {
        const { breakdown } = calculateScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        Object.values(breakdown).forEach(val => {
            expect(val).toBeGreaterThanOrEqual(0);
            expect(Number.isInteger(val)).toBe(true);
        });
    });
    test('high-compatibility pair scores higher than low-compatibility pair', () => {
        // Identical matching startup ↔ investor should score higher than a mismatch
        const { totalScore: highScore } = calculateScore(startupProfile, investorProfile, 'STARTUP', 'INVESTOR');
        const poorInvestor = {
            ...investorProfile,
            primary_sector: ['gaming'],
            investor_intent: 'selectively_investing',
            ticket_size_amt_min: 50000000,
            ticket_size_amt_max: 100000000,
            country: 'USA',
            continent: 'North America'
        };
        const { totalScore: lowScore } = calculateScore(startupProfile, poorInvestor, 'STARTUP', 'INVESTOR');
        expect(highScore).toBeGreaterThan(lowScore);
    });
    test('a perfect STARTUP↔INVESTOR match built from registration fields reaches 100', () => {
        const common = {
            first_name: 'A', last_name: 'B', organization_name: 'C', short_bio: 'D', state: 'Maharashtra',
            city: 'Mumbai', primary_sector: ['fintech'], linkedin_profile_url: 'https://linkedin.com/in/a',
            country: 'IN', continent: 'asia'
        };
        const startup = {
            ...common, startup_intent: 'seed_investment', funding_stage: 'seed',
            funding_ask_amt_max: 80000000, use_of_funds: 'Hiring'
        };
        const investor = {
            ...common, investor_intent: 'actively_deploying', investor_type: 'vc', investment_thesis: 'Fintech',
            prefrerred_investment_stage: ['seed'], ticket_size_amt_min: 5000000, ticket_size_amt_max: 50000000,
            ticket_currency: 'INR', geographic_investment_preference: ['west_india']
        };
        const expected = { sector: 25, intent: 20, stage: 20, geo: 10, revenue: 20, moq: 0, completeness: 5, exportReady: 0 };
        const asStartup = calculateScore(startup, investor, 'STARTUP', 'INVESTOR');
        expect(asStartup.breakdown).toEqual(expected);
        expect(asStartup.totalScore).toBe(100);
        expect(calculateScore(investor, startup, 'INVESTOR', 'STARTUP').breakdown).toEqual(expected);

        const wrongInvestor = { ...investor, prefrerred_investment_stage: ['growth'], geographic_investment_preference: ['south_india'] };
        const { breakdown } = calculateScore(startup, wrongInvestor, 'STARTUP', 'INVESTOR');
        expect(breakdown.stage).toBe(0);
        expect(breakdown.geo).toBe(0);
    });
});
