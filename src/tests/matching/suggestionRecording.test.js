'use strict';

jest.mock('../../models', () => ({ sequelize: { transaction: jest.fn((fn) => fn('tx')) } }));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/redis', () => ({ incr: jest.fn(), expire: jest.fn() }));
jest.mock('../../repositories/matchingSuggestionRepository', () => ({
    saveServed: jest.fn(), findOpenForViewer: jest.fn(), findOpen: jest.fn(), findById: jest.fn(), recordShown: jest.fn()
}));
jest.mock('../../repositories/matchingEventRepository', () => ({ logMatchingEvent: jest.fn() }));

const repo = require('../../repositories/matchingSuggestionRepository');
const eventRepo = require('../../repositories/matchingEventRepository');
const { errorLogger } = require('../../configs/logger');
const service = require('../../services/matchingSuggestionService');
const { getScorerVersion } = require('../../matching/scorerVersion');
const { snapshotProfile } = require('../../matching/suggestionSnapshot');
const { DEFAULT_SCORING_CONFIG } = require('../../matching/matchingConfig');
const { calculateScore } = require('../../matching/scoringService');

const viewer = { userId: 'viewer-1', roleId: 1, companyId: 'co-1' };
const PRIVATE = {
    first_name: 'PRIVATE', last_name: 'PRIVATE', organization_name: 'PRIVATE', company_name: 'PRIVATE',
    company_email: 'PRIVATE', mobile_number: 'PRIVATE', address: 'PRIVATE', city: 'PRIVATE', password: 'PRIVATE',
    linkedin_profile_url: 'PRIVATE', company_website_url: 'PRIVATE', pitch_deck_certificate: 'PRIVATE',
    incorporation_certificate: 'PRIVATE', gst_number: 'PRIVATE', cin_number: 'PRIVATE', founders: 'PRIVATE',
    co_founders: 'PRIVATE', short_bio: 'PRIVATE', business_requirements: 'PRIVATE', use_of_funds: 'PRIVATE',
    investment_thesis: 'PRIVATE', intent_note: 'PRIVATE', referral_code: 'PRIVATE'
};
const source = { ...PRIVATE, state: 'Gujarat', primary_sector: ['fintech'], funding_stage: 'seed' };
const candidate = { ...PRIVATE, id: 'cand-1', role_id: 2, primary_sector: ['fintech', 'saas'], ticket_size_amt_min: 5 };
const match = { profileId: 'cand-1', roleId: 2, companyId: 'co-2', role: 'INVESTOR', compatibility: 81, rationale: 'Good fit.', breakdown: { sector: 13, moq: 0 } };
const context = {
    sourceProfile: source,
    sourceRole: 'STARTUP',
    candidatesByKey: new Map([['cand-1:2', candidate]]),
    rankByKey: new Map([['cand-1:2', 4]]),
    scoringConfig: DEFAULT_SCORING_CONFIG,
    scorerVersion: 'rules-v1-abc'
};

beforeEach(() => jest.clearAllMocks());

describe('scorer version', () => {
    test('stays the same for the same values, in any order and number format', () => {
        const reordered = Object.fromEntries(Object.entries(DEFAULT_SCORING_CONFIG).reverse()
            .map(([group, values]) => [group, Object.fromEntries(Object.entries(values).reverse().map(([k, v]) => [k, `${v}.000`.replace(/(\.\d+)\.000/, '$1')]))]));
        expect(getScorerVersion(reordered)).toBe(getScorerVersion(DEFAULT_SCORING_CONFIG));
        expect(getScorerVersion(DEFAULT_SCORING_CONFIG)).toMatch(/^rules-v1-[0-9a-f]{8}$/);
    });

    test('changes when a weight changes', () => {
        const changed = { ...DEFAULT_SCORING_CONFIG, B2B_B2B_WEIGHTS: { ...DEFAULT_SCORING_CONFIG.B2B_B2B_WEIGHTS, sector: 26 } };
        expect(getScorerVersion(changed)).not.toBe(getScorerVersion(DEFAULT_SCORING_CONFIG));
    });
});

test.each(['STARTUP', 'INVESTOR', 'B2B'])('the %s snapshot holds no personal, contact, identity or free-text data', (role) => {
    const snapshot = snapshotProfile({ ...PRIVATE, state: 'Gujarat' }, role);
    expect(JSON.stringify(snapshot)).not.toContain('PRIVATE');
    expect(snapshot).toMatchObject({ role, state: 'Gujarat' });
    expect(snapshot.profile_completeness).toBeGreaterThan(0);
});

describe('recordSuggestions', () => {
    const record = () => service.recordSuggestions({ matches: [match], context, viewer, scope: 'flexible', surface: 'home' });

    test('stores what was displayed and returns the suggestion id with each match', async () => {
        repo.saveServed.mockResolvedValue(new Map([['cand-1:2', 'sug-1']]));
        expect(await record()).toEqual([{ ...match, suggestionId: 'sug-1' }]);
        expect(repo.saveServed.mock.calls[0][0].rows[0]).toMatchObject({
            viewer_user_id: 'viewer-1', viewer_role_id: 1, viewer_company_id: 'co-1',
            candidate_user_id: 'cand-1', candidate_role_id: 2, candidate_company_id: 'co-2',
            rank: 4, displayed_position: 1, compatibility_score: 81, algorithm_type: 'rule_based',
            scorer_version: 'rules-v1-abc', reason_shown: 'Good fit.', scope: 'flexible', surface: 'home',
            profile_snapshot: { viewer: { funding_stage: 'seed' }, candidate: { ticket_size_amt_min: 5 } }
        });
    });

    test('stores the points of each factor with its maximum, and the scoring values of the version', async () => {
        repo.saveServed.mockResolvedValue(new Map());
        await record();
        const { rows, scorer } = repo.saveServed.mock.calls[0][0];
        expect(rows[0].factor_points).toEqual({ sector: { points: 13, max: 25 }, moq: { points: 0, max: 0 } });
        expect(scorer).toEqual({ scorer_version: 'rules-v1-abc', scoring_config: DEFAULT_SCORING_CONFIG });
    });

    test.each([
        ['STARTUP', 'INVESTOR', DEFAULT_SCORING_CONFIG],
        ['INVESTOR', 'STARTUP', DEFAULT_SCORING_CONFIG],
        ['B2B', 'B2B', DEFAULT_SCORING_CONFIG],
        ['B2B', 'B2B', { ...DEFAULT_SCORING_CONFIG, B2B_B2B_WEIGHTS: { ...DEFAULT_SCORING_CONFIG.B2B_B2B_WEIGHTS, sector: 120 } }]
    ])('%s to %s: the stored points add up to the score, which stops at 100', async (sourceRole, role, scoringConfig) => {
        repo.saveServed.mockResolvedValue(new Map());
        const profile = { primary_sector: ['fintech'], state: 'Gujarat', funding_stage: 'seed', prefrerred_investment_stage: ['seed'], b2b_sub_sector: 'x', export_rediness: 'yes' };
        const { totalScore, breakdown } = calculateScore(profile, profile, sourceRole, role, scoringConfig);
        await service.recordSuggestions({
            matches: [{ ...match, role, compatibility: totalScore, breakdown }],
            context: { ...context, sourceRole, scoringConfig }, viewer, scope: 'flexible', surface: 'home'
        });
        const [row] = repo.saveServed.mock.calls[0][0].rows;
        const factors = Object.values(row.factor_points);
        expect(Math.min(factors.reduce((sum, factor) => sum + factor.points, 0), 100)).toBe(row.compatibility_score);
        expect(row.compatibility_score).toBeGreaterThan(0);
        factors.forEach(({ points, max }) => expect(points).toBeLessThanOrEqual(max));
    });

    test('still returns the matches when the points cannot be worked out', async () => {
        const { scoringConfig: _scoringConfig, ...incomplete } = context;
        const result = await service.recordSuggestions({ matches: [match], context: incomplete, viewer, scope: 'flexible', surface: 'home' });
        expect(result).toEqual([{ ...match, suggestionId: null }]);
    });

    test('still returns the matches when saving fails, and logs the error', async () => {
        repo.saveServed.mockRejectedValue(new Error('db down'));
        expect(await record()).toEqual([{ ...match, suggestionId: null }]);
        expect(errorLogger.error).toHaveBeenCalled();
    });

    test('the pair id does not depend on who is the viewer, but does on the roles', () => {
        expect(service.pairId('a', 1, 'b', 2)).toBe(service.pairId('b', 2, 'a', 1));
        expect(service.pairId('a', 1, 'b', 2)).not.toBe(service.pairId('a', 2, 'b', 1));
    });
});

test('a showing is counted and logged in one transaction, with the stored score', async () => {
    const suggestion = { id: 'sug-1', algorithm_type: 'rule_based', compatibility_score: '81.00', profile_snapshot: { candidate: { primary_sector: ['fintech'] } } };
    repo.recordShown.mockResolvedValue(true);
    await service.logShown({ event: { userId: 'viewer-1', displayedPosition: 3 }, suggestion });
    expect(repo.recordShown).toHaveBeenCalledWith('sug-1', { displayedPosition: 3, transaction: 'tx' });
    expect(eventRepo.logMatchingEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'shown', actorType: 'viewer', suggestionId: 'sug-1', compatibilityScore: '81.00', matchSector: 'fintech' }),
        { transaction: 'tx' }
    );
});

test('a repeat that is not counted is not logged either', async () => {
    repo.recordShown.mockResolvedValue(false);
    await service.logShown({ event: { userId: 'viewer-1' }, suggestion: { id: 'sug-1' } });
    expect(eventRepo.logMatchingEvent).not.toHaveBeenCalled();
});

test('without a suggestion, reports of the same card in the same 10 seconds share one id', async () => {
    const event = { userId: 'viewer-1', userRoleId: 1, matchProfileId: 'other', matchRoleId: 2 };
    const now = jest.spyOn(Date, 'now');
    const idAt = async (ms, change = {}) => {
        now.mockReturnValue(ms);
        await service.logShown({ event: { ...event, ...change }, suggestion: null });
        return eventRepo.logMatchingEvent.mock.calls.at(-1)[0].id;
    };
    const first = await idAt(20000);
    expect(await idAt(29999)).toBe(first);
    expect(await idAt(30000)).not.toBe(first);
    expect(await idAt(20000, { matchProfileId: 'another' })).not.toBe(first);
    now.mockRestore();
});
