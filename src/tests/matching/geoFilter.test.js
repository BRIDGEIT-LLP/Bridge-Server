'use strict';

const geoFilterService = require('../../matching/geoFilterService');
const { DEFAULT_SCORING_CONFIG: SCORING_CONFIG } = require('../../matching/matchingConfig');

const calculateGeoScore = (...args) => geoFilterService.calculateGeoScore(...args, SCORING_CONFIG);
const calculateLocationScore = (...args) => geoFilterService.calculateLocationScore(...args, SCORING_CONFIG);

describe('GeoFilterService — calculateGeoScore()', () => {

    // --- Same country ---
    describe('Same country', () => {
        test('returns 1.0 when both profiles are in the same country', () => {
            const src  = { country: 'India', continent: 'Asia' };
            const cand = { country: 'India', continent: 'Asia' };
            expect(calculateGeoScore(src, cand)).toBe(1.0);
        });

        test('is case-insensitive for country comparison', () => {
            const src  = { country: 'india', continent: 'Asia' };
            const cand = { country: 'INDIA', continent: 'Asia' };
            expect(calculateGeoScore(src, cand)).toBe(1.0);
        });

        test('same country with leading/trailing spaces', () => {
            const src  = { country: '  India  ', continent: 'Asia' };
            const cand = { country: 'India', continent: 'Asia' };
            expect(calculateGeoScore(src, cand)).toBe(1.0);
        });
    });

    // --- Same continent ---
    describe('Same continent', () => {
        test('returns 0.6 when countries differ but continents match', () => {
            const src  = { country: 'India', continent: 'Asia' };
            const cand = { country: 'China', continent: 'Asia' };
            expect(calculateGeoScore(src, cand)).toBe(0.6);
        });

        test('is case-insensitive for continent comparison', () => {
            const src  = { country: 'India', continent: 'asia' };
            const cand = { country: 'China', continent: 'ASIA' };
            expect(calculateGeoScore(src, cand)).toBe(0.6);
        });
    });

    // --- International ---
    describe('International', () => {
        test('returns 0.3 when country and continent both differ', () => {
            const src  = { country: 'India', continent: 'Asia' };
            const cand = { country: 'USA',   continent: 'North America' };
            expect(calculateGeoScore(src, cand)).toBe(0.3);
        });

        test('returns 0.3 when both are fully international without export readiness', () => {
            const src  = { country: 'Germany', continent: 'Europe' };
            const cand = { country: 'Brazil',  continent: 'South America' };
            expect(calculateGeoScore(src, cand)).toBe(0.3);
        });
    });

    // --- Export-ready international bonus ---
    describe('Export-readiness bonus (international)', () => {
        test('returns 0.5 when candidate is export-ready and international', () => {
            const src  = { country: 'India',     continent: 'Asia',   export_rediness: null };
            const cand = { country: 'Germany',   continent: 'Europe', export_rediness: 'yes' };
            expect(calculateGeoScore(src, cand)).toBe(0.5);
        });

        test('returns 0.5 when source is export-ready and international', () => {
            const src  = { country: 'India',   continent: 'Asia',   export_rediness: 'yes' };
            const cand = { country: 'Germany', continent: 'Europe', export_rediness: 'no' };
            expect(calculateGeoScore(src, cand)).toBe(0.5);
        });

        test('export-ready bonus does NOT override same-country score', () => {
            const src  = { country: 'India', continent: 'Asia', export_rediness: 'yes' };
            const cand = { country: 'India', continent: 'Asia', export_rediness: 'yes' };
            expect(calculateGeoScore(src, cand)).toBe(1.0);
        });

        test('export-ready bonus does NOT override same-continent score', () => {
            const src  = { country: 'India', continent: 'Asia', export_rediness: 'yes' };
            const cand = { country: 'Japan', continent: 'Asia', export_rediness: 'yes' };
            expect(calculateGeoScore(src, cand)).toBe(0.6);
        });
    });

    // --- Missing geo data ---
    describe('Missing geo data', () => {
        test('returns 0.5 (neutral) when source has no geo data', () => {
            const src  = { country: '', continent: '' };
            const cand = { country: 'India', continent: 'Asia' };
            expect(calculateGeoScore(src, cand)).toBe(0.5);
        });

        test('returns 0.5 (neutral) when candidate has no geo data', () => {
            const src  = { country: 'India', continent: 'Asia' };
            const cand = { country: '',      continent: '' };
            expect(calculateGeoScore(src, cand)).toBe(0.5);
        });

        test('returns 0.5 (neutral) when both have no geo data', () => {
            const src  = { country: null, continent: null };
            const cand = { country: null, continent: null };
            expect(calculateGeoScore(src, cand)).toBe(0.5);
        });
    });
});

describe('GeoFilterService — calculateLocationScore()', () => {
    const startup = { country: 'IN', continent: 'asia', state: 'Maharashtra' };
    const investor = (regions) => ({ country: 'IN', continent: 'asia', geographic_investment_preference: regions });
    const invest = (s, regions) => calculateLocationScore(s, investor(regions), 'STARTUP', 'INVESTOR');

    test('startup in a region the investor selected scores 1.0, from either side', () => {
        expect(invest(startup, ['south_india', 'west_india'])).toBe(1.0);
        expect(calculateLocationScore(investor(['west_india']), startup, 'INVESTOR', 'STARTUP')).toBe(1.0);
    });
    test('startup outside the selected regions scores 0', () => {
        expect(invest(startup, ['south_india'])).toBe(0);
    });
    test('state comparison ignores case and spaces', () => {
        expect(invest({ ...startup, state: ' maharashtra ' }, ['west_india'])).toBe(1.0);
    });
    test('missing state or regions scores 0.5', () => {
        expect(invest({ ...startup, state: null }, ['west_india'])).toBe(0.5);
        expect(invest(startup, [])).toBe(0.5);
        expect(invest(startup, null)).toBe(0.5);
    });
    test('older profiles with country codes count when they contain the startup country', () => {
        expect(invest(startup, ['US', 'IN'])).toBe(1.0);
    });
    test('different countries use the country/continent tiers', () => {
        expect(invest({ country: 'SG', continent: 'asia' }, ['west_india'])).toBe(0.6);
        expect(invest({ country: 'US', continent: 'north_america' }, ['west_india'])).toBe(0.3);
    });

    const b2b = (state, regions) => ({ country: 'IN', continent: 'asia', state, b2b_geography_country: regions });
    const trade = (a, b) => calculateLocationScore(a, b, 'B2B', 'B2B');

    test('B2B: both sell where the other is based scores 1.0', () => {
        expect(trade(b2b('Gujarat', ['south_india']), b2b('Kerala', ['west_india']))).toBe(1.0);
    });
    test('B2B: one direction scores 0.7', () => {
        expect(trade(b2b('Gujarat', ['south_india']), b2b('Kerala', ['north_india']))).toBe(0.7);
        expect(trade(b2b('Gujarat', ['north_india']), b2b('Kerala', ['west_india']))).toBe(0.7);
    });
    test('B2B: neither direction scores 0.3', () => {
        expect(trade(b2b('Gujarat', ['europe']), b2b('Kerala', ['africa']))).toBe(0.3);
    });
    test('B2B: missing data scores 0.5', () => {
        expect(trade(b2b(null, []), b2b(null, []))).toBe(0.5);
    });
});
