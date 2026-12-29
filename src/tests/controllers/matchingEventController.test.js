'use strict';

jest.mock('../../models', () => ({ sequelize: { transaction: jest.fn((fn) => fn('tx')) } }));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/redis', () => ({ incr: jest.fn(), expire: jest.fn() }));
jest.mock('../../repositories/connectionRepository', () => ({ findRecipientCompanyUserRole: jest.fn() }));
jest.mock('../../repositories/matchingEventRepository', () => ({ logMatchingEvent: jest.fn() }));
jest.mock('../../repositories/matchingSuggestionRepository', () => ({ findById: jest.fn(), findOpen: jest.fn(), recordShown: jest.fn() }));

const connectionRepository = require('../../repositories/connectionRepository');
const { logMatchingEvent } = require('../../repositories/matchingEventRepository');
const suggestions = require('../../repositories/matchingSuggestionRepository');
const { logMatchEvent } = require('../../controllers/matchingEventController');
const { validateMatchEvent } = require('../../validations/matchingEventValidation');

const VIEWER = '11111111-1111-4111-8111-111111111111';
const MATCH = '22222222-2222-4222-8222-222222222222';
const SUGGESTION = '33333333-3333-4333-8333-333333333333';
const stored = {
    id: SUGGESTION, viewer_user_id: VIEWER, viewer_role_id: 1, candidate_user_id: MATCH, candidate_role_id: 2,
    algorithm_type: 'rule_based', compatibility_score: '81.00', profile_snapshot: { candidate: { primary_sector: ['fintech'] } }
};

/** Runs the input check and then the controller, as the route does. */
const send = async (body) => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    const req = { userId: VIEWER, companyId: 'co-1', roleId: 1, body };
    const next = jest.fn();
    validateMatchEvent(req, res, next);
    if (next.mock.calls.length > 0) await logMatchEvent(req, res);
    return { status: res.status.mock.calls[0][0], message: res.json.mock.calls[0][0].message };
};
const post = async (body) => (await send({ matchProfileId: MATCH, matchRoleId: 2, ...body })).status;

beforeEach(() => {
    jest.resetAllMocks();
    connectionRepository.findRecipientCompanyUserRole.mockResolvedValue({ company_id: 'co-2', role_id: 2 });
    suggestions.findOpen.mockResolvedValue(null);
    require('../../models').sequelize.transaction.mockImplementation((fn) => fn('tx'));
});

test('the current request format still works and keeps the values sent when there is no suggestion', async () => {
    expect(await post({ action: 'skipped', compatibilityScore: 70, matchSector: 'saas' })).toBe(200);
    expect(logMatchingEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'skipped', compatibilityScore: 70, matchSector: 'saas', actorType: 'viewer' }));
});

test('an event without suggestionId is linked to the open suggestion, and the stored values win', async () => {
    suggestions.findOpen.mockResolvedValue(stored);
    await post({ action: 'skipped', compatibilityScore: 1, algorithmType: 'ml_model', matchSector: 'fake' });
    expect(logMatchingEvent).toHaveBeenCalledWith(expect.objectContaining({
        suggestionId: SUGGESTION, compatibilityScore: '81.00', algorithmType: 'rule_based', matchSector: 'fintech'
    }));
});

test('shown is counted on the suggestion', async () => {
    suggestions.findById.mockResolvedValue(stored);
    suggestions.recordShown.mockResolvedValue(true);
    expect(await post({ action: 'shown', suggestionId: SUGGESTION, displayedPosition: 2 })).toBe(200);
    expect(suggestions.recordShown).toHaveBeenCalledWith(SUGGESTION, { displayedPosition: 2, transaction: 'tx' });
});

test('a quick repeat of shown gets the normal answer and saves nothing', async () => {
    suggestions.findById.mockResolvedValue(stored);
    suggestions.recordShown.mockResolvedValue(false);
    expect(await post({ action: 'shown', suggestionId: SUGGESTION })).toBe(200);
    expect(logMatchingEvent).not.toHaveBeenCalled();
});

test.each([
    ['another member', { viewer_user_id: MATCH }],
    ['another role of the member', { viewer_role_id: 3 }],
    ['another profile', { candidate_user_id: VIEWER }],
    ['another role of the profile', { candidate_role_id: 3 }]
])('rejects a suggestion that belongs to %s', async (_who, change) => {
    suggestions.findById.mockResolvedValue({ ...stored, ...change });
    expect(await post({ action: 'shown', suggestionId: SUGGESTION })).toBe(400);
    expect(logMatchingEvent).not.toHaveBeenCalled();
    expect(suggestions.recordShown).not.toHaveBeenCalled();
});

test.each([[{ suggestionId: 'nope' }], [{ suggestionId: SUGGESTION }]])('rejects an unusable suggestionId %j', async (body) => {
    suggestions.findById.mockResolvedValue(null);
    expect(await post({ action: 'shown', ...body })).toBe(400);
});

test.each(['connection_sent', 'connection_accepted', 'connection_declined', 'first_response', 'deal_room_opened', 'document_opened', 'no_reply'])(
    'never accepts %s from the browser', async (action) => {
        expect(await post({ action })).toBe(400);
        expect(logMatchingEvent).not.toHaveBeenCalled();
    }
);

test('a "not relevant" that is not saved is reported; other failures are not', async () => {
    logMatchingEvent.mockRejectedValue(new Error('db down'));
    expect(await post({ action: 'irrelevant_flag' })).toBe(500);
    expect(await post({ action: 'skipped' })).toBe(200);
});

test('an unusable position is dropped, not stored', async () => {
    await post({ action: 'skipped', displayedPosition: 'first' });
    expect(logMatchingEvent).toHaveBeenCalledWith(expect.objectContaining({ displayedPosition: null }));
});

test('a not relevant reason is saved, and is optional', async () => {
    expect(await post({ action: 'irrelevant_flag', irrelevantReason: 'location' })).toBe(200);
    expect(logMatchingEvent).toHaveBeenLastCalledWith(expect.objectContaining({ irrelevantReason: 'location' }));
    expect(await post({ action: 'irrelevant_flag' })).toBe(200);
    expect(logMatchingEvent).toHaveBeenLastCalledWith(expect.objectContaining({ irrelevantReason: null }));
});

test.each([
    [{ action: 'irrelevant_flag', irrelevantReason: 'free text' }],
    [{ action: 'skipped', irrelevantReason: 'location' }]
])('refuses the reason in %j', async (body) => {
    expect(await post(body)).toBe(400);
    expect(logMatchingEvent).not.toHaveBeenCalled();
});

test.each([
    [undefined, 'matchProfileId must be a valid UUID.'],
    [{}, 'matchProfileId must be a valid UUID.'],
    [{ matchProfileId: 'x', action: 'nope' }, 'matchProfileId must be a valid UUID.'],
    [{ matchProfileId: MATCH }, 'action must be one of: shown, skipped, unskipped, irrelevant_flag, interested_flag, profile_viewed'],
    [{ matchProfileId: MATCH, action: 'shown', suggestionId: '' }, 'suggestionId must be a valid UUID.'],
    [{ matchProfileId: MATCH, action: 'irrelevant_flag', irrelevantReason: 'x' }, 'irrelevantReason is only for irrelevant_flag and must be one of: sector, location, size_or_stage, already_know, other'],
    [{ matchProfileId: MATCH, action: 'shown', matchRoleId: '2' }, 'matchRoleId must be a valid role of the matched profile.']
])('answers %j with one plain message', async (body, message) => {
    expect(await send(body)).toEqual({ status: 400, message });
    expect(logMatchingEvent).not.toHaveBeenCalled();
});

test('empty optional fields and unknown fields are accepted', async () => {
    expect(await post({ action: 'skipped', suggestionId: null, irrelevantReason: null, displayedPosition: null, extra: 1 })).toBe(200);
});
