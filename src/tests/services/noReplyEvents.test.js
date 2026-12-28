'use strict';

jest.mock('../../models', () => ({ sequelize: {} }));
jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../configs/redis', () => ({ incr: jest.fn(), expire: jest.fn() }));
jest.mock('../../repositories/matchingEventRepository', () => ({ logMatchingEvent: jest.fn(), findById: jest.fn(), findByIds: jest.fn() }));
jest.mock('../../repositories/matchingSuggestionRepository', () => ({ findById: jest.fn(), findOpen: jest.fn() }));
jest.mock('../../repositories/connectionRepository', () => ({ findById: jest.fn(), findUnansweredAfter: jest.fn() }));
jest.mock('../../repositories/dealRoomRepository', () => ({}));
jest.mock('../../repositories/dealRoomDocumentRepository', () => ({}));

const events = require('../../repositories/matchingEventRepository');
const suggestions = require('../../repositories/matchingSuggestionRepository');
const connections = require('../../repositories/connectionRepository');
const { errorLogger } = require('../../configs/logger');
const { stableId } = require('../../utils/stableId');
const { logUnansweredRequests } = require('../../jobs/matchingJobs');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-20T02:30:00Z');
const request = (id) => ({
    id, created_at: new Date('2026-12-10T10:00:00Z'),
    requester_user_id: 'req', requester_role_id: 1, requester_company_id: 'co-1',
    recipient_user_id: 'rec', recipient_role_id: 2, recipient_company_id: 'co-2'
});
const sentId = (id) => stableId('connection_sent', id);
const noReplyId = (id) => stableId('no_reply', id);
const store = (...ids) => events.findByIds.mockImplementation(async (asked) => asked.filter((id) => ids.includes(id)).map((id) => ({ id })));

beforeEach(() => {
    jest.resetAllMocks();
    events.findById.mockResolvedValue({ suggestion_id: 'sug-1' });
    suggestions.findById.mockResolvedValue({ id: 'sug-1', algorithm_type: 'rule_based', compatibility_score: '81.00', profile_snapshot: {} });
});

test('logs one linked event, dated when the 7 days ran out, with nobody as its actor', async () => {
    connections.findUnansweredAfter.mockResolvedValue([request(7)]);
    store(sentId(7));
    expect(await logUnansweredRequests(NOW)).toBe(1);
    expect(events.logMatchingEvent).toHaveBeenCalledTimes(1);
    expect(events.logMatchingEvent).toHaveBeenCalledWith(expect.objectContaining({
        id: noReplyId(7), action: 'no_reply', userId: 'req', matchProfileId: 'rec', suggestionId: 'sug-1',
        actorType: null, createdBy: null, actionAt: new Date('2026-12-17T10:00:00Z')
    }));
});

test('looks for requests at least 7 and at most 60 days old', async () => {
    connections.findUnansweredAfter.mockResolvedValue([]);
    store();
    await logUnansweredRequests(NOW);
    expect(connections.findUnansweredAfter).toHaveBeenCalledWith({
        openForMs: 7 * DAY, sentBefore: new Date(NOW - 7 * DAY), sentAfter: new Date(NOW - 60 * DAY)
    });
});

test('running again logs nothing more', async () => {
    connections.findUnansweredAfter.mockResolvedValue([request(7)]);
    store(sentId(7), noReplyId(7));
    expect(await logUnansweredRequests(NOW)).toBe(0);
    expect(events.logMatchingEvent).not.toHaveBeenCalled();
});

test('leaves out requests sent before outcomes were logged', async () => {
    connections.findUnansweredAfter.mockResolvedValue([request(7)]);
    store();
    expect(await logUnansweredRequests(NOW)).toBe(0);
});

test('one failure does not stop the others', async () => {
    connections.findUnansweredAfter.mockResolvedValue([request(7), request(8)]);
    store(sentId(7), sentId(8));
    events.logMatchingEvent.mockRejectedValueOnce(new Error('db'));
    expect(await logUnansweredRequests(NOW)).toBe(1);
    expect(errorLogger.error).toHaveBeenCalledTimes(1);
});

test('a failed lookup never throws', async () => {
    connections.findUnansweredAfter.mockRejectedValue(new Error('db'));
    expect(await logUnansweredRequests(NOW)).toBe(0);
});
