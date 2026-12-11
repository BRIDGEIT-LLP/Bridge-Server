'use strict';

jest.mock('../../models', () => ({ sequelize: {}, MatchingConfig: { findAll: jest.fn() } }));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));

const { MatchingConfig } = require('../../models');
const { getScoringConfig } = require('../../matching/matchingRepository');
const { DEFAULT_SCORING_CONFIG } = require('../../matching/matchingConfig');

describe('MatchingRepository — getScoringConfig()', () => {
    test('uses database values, and the fallback for the rest', async () => {
        MatchingConfig.findAll.mockResolvedValue([
            { config_group: 'GENERAL', config_key: 'matchesLimit', config_value: '20.0000' }
        ]);
        expect(await getScoringConfig()).toEqual({
            ...DEFAULT_SCORING_CONFIG,
            GENERAL: { ...DEFAULT_SCORING_CONFIG.GENERAL, matchesLimit: 20 }
        });
        expect(DEFAULT_SCORING_CONFIG.GENERAL.matchesLimit).toBe(10);
    });

    test('uses the fallback when the table cannot be read', async () => {
        MatchingConfig.findAll.mockRejectedValue(new Error('no table'));
        expect(await getScoringConfig()).toEqual(DEFAULT_SCORING_CONFIG);
    });
});
