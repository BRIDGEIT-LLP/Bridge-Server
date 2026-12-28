'use strict';

jest.mock('../../models', () => ({ sequelize: {} }));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/redis', () => ({ incr: jest.fn(), expire: jest.fn() }));
jest.mock('../../repositories/matchingEventRepository', () => ({ logMatchingEvent: jest.fn(), findById: jest.fn() }));
jest.mock('../../repositories/matchingSuggestionRepository', () => ({ findById: jest.fn(), findOpen: jest.fn() }));
jest.mock('../../repositories/connectionRepository', () => ({ findById: jest.fn() }));
jest.mock('../../repositories/dealRoomRepository', () => ({ findById: jest.fn() }));
jest.mock('../../repositories/dealRoomDocumentRepository', () => ({ findByS3Key: jest.fn() }));

const events = require('../../repositories/matchingEventRepository');
const suggestions = require('../../repositories/matchingSuggestionRepository');
const connections = require('../../repositories/connectionRepository');
const dealRooms = require('../../repositories/dealRoomRepository');
const { errorLogger } = require('../../configs/logger');
const outcome = require('../../services/matchingOutcomeEvents');

const parties = {
    requester_user_id: 'req', requester_role_id: 1, requester_company_id: 'co-1',
    recipient_user_id: 'rec', recipient_role_id: 2, recipient_company_id: 'co-2'
};
const connection = { id: 7, created_at: '2026-11-01T00:00:00Z', ...parties };
const room = { id: 'room-1', connection_id: 7, ...parties };
const suggestion = { id: 'sug-1', algorithm_type: 'rule_based', compatibility_score: '81.00', profile_snapshot: {} };
const logged = () => events.logMatchingEvent.mock.calls.map(([event]) => event);

beforeEach(() => {
    jest.resetAllMocks();
    suggestions.findById.mockResolvedValue(suggestion);
    dealRooms.findById.mockResolvedValue(room);
});

test('a sent request is linked to the open suggestion', async () => {
    suggestions.findOpen.mockResolvedValue(suggestion);
    await outcome.connectionSent({ connection, matchPercentage: 12 });
    expect(logged()).toEqual([expect.objectContaining({
        action: 'connection_sent', userId: 'req', matchProfileId: 'rec', actorType: 'viewer', suggestionId: 'sug-1', compatibilityScore: '81.00'
    })]);
});

test('a request with no suggestion is still logged, with the score sent', async () => {
    suggestions.findOpen.mockRejectedValue(new Error('db down'));
    await outcome.connectionSent({ connection, matchPercentage: 12 });
    expect(logged()).toEqual([expect.objectContaining({ action: 'connection_sent', compatibilityScore: 12 })]);
});

test.each([['connectionAccepted', 'connection_accepted'], ['connectionDeclined', 'connection_declined']])(
    '%s is also the first response, linked to the suggestion the request came from', async (fn, action) => {
        events.findById.mockResolvedValue({ suggestion_id: 'sug-1' });
        await outcome[fn](connection);
        expect(logged().map((event) => event.action)).toEqual([action, 'first_response']);
        for (const event of logged()) {
            expect(event).toMatchObject({ userId: 'req', matchProfileId: 'rec', actorType: 'candidate', createdBy: 'rec', suggestionId: 'sug-1' });
        }
    }
);

test('logging the same outcome again uses the same id', async () => {
    events.findById.mockResolvedValue({ suggestion_id: 'sug-1' });
    await outcome.connectionAccepted(connection);
    await outcome.connectionAccepted(connection);
    const ids = logged().map((event) => event.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids.slice(0, 2)).toEqual(ids.slice(2));
});

test('without a logged request, the suggestion open when it was sent is used', async () => {
    events.findById.mockResolvedValue(null);
    connections.findById.mockResolvedValue(connection);
    suggestions.findOpen.mockResolvedValue(suggestion);
    await outcome.connectionDeclined(connection);
    expect(suggestions.findOpen).toHaveBeenCalledWith(expect.objectContaining({ at: new Date(connection.created_at) }));
});

test('opening a Deal Room is logged for the member who opened it', async () => {
    events.findById.mockResolvedValueOnce(null).mockResolvedValue({ suggestion_id: 'sug-1' });
    await outcome.dealRoomOpened({ dealRoom: room, userId: 'req' });
    expect(logged()).toEqual([expect.objectContaining({ action: 'deal_room_opened', actorType: 'viewer', createdBy: 'req' })]);
    events.findById.mockResolvedValue({ suggestion_id: 'sug-1' });
    await outcome.dealRoomOpened({ dealRoom: room, userId: 'req' });
    expect(logged()).toHaveLength(1);
});

test('only the other party opening a document counts', async () => {
    const document = { id: 'doc-1', deal_room_id: 'room-1', uploaded_by_user_id: 'req' };
    await outcome.documentOpened({ document, userId: 'req' });
    await outcome.documentOpened({ document, userId: 'stranger' });
    expect(logged()).toEqual([]);
    events.findById.mockResolvedValueOnce(null).mockResolvedValue({ suggestion_id: null });
    await outcome.documentOpened({ document, userId: 'rec' });
    expect(logged()).toEqual([expect.objectContaining({ action: 'document_opened', actorType: 'candidate' })]);
    expect(logged()[0]).not.toHaveProperty('suggestionId');
});

test('a logging failure is logged and never thrown', async () => {
    events.findById.mockRejectedValue(new Error('db down'));
    await expect(outcome.connectionAccepted(connection)).resolves.toBeUndefined();
    await expect(outcome.dealRoomOpened({ dealRoom: room, userId: 'req' })).resolves.toBeUndefined();
    expect(errorLogger.error).toHaveBeenCalledTimes(2);
});
