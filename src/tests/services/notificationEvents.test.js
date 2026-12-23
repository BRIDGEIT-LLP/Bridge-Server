'use strict';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() }, accessLogger: { info: jest.fn() } }));
jest.mock('../../repositories/userRepository', () => ({ getUserById: jest.fn().mockResolvedValue({ first_name: 'Neha', last_name: 'Bansal' }) }));
jest.mock('../../repositories/companyRepository', () => ({
    getCompanyById: jest.fn().mockResolvedValue({ company_name: 'Acme' }),
    getCompanyUser: jest.fn().mockResolvedValue([{ id: 'u-owner' }])
}));
jest.mock('../../services/notificationService', () => ({ notifyUser: jest.fn().mockResolvedValue({}), markReadByDedupeKey: jest.fn() }));

const notificationService = require('../../services/notificationService');
const events = require('../../services/notificationEvents');

const dealRoom = {
    id: 'dr1', requester_user_id: 'A', requester_company_id: 'cA', recipient_user_id: 'B', recipient_company_id: 'cB'
};
const calls = () => notificationService.notifyUser.mock.calls.map(([arg]) => arg);

beforeEach(() => jest.clearAllMocks());

describe('connection outcomes', () => {
    const connection = { id: 'k1', requester_user_id: 'A', requester_company_id: 'cA', recipient_user_id: 'B', recipient_company_id: 'cB' };

    it('tells the requester when the recipient deferred', async () => {
        await events.connectionResponded({ connection, outcome: 'deferred' });
        expect(calls()[0]).toMatchObject({ userId: 'A', type: 'CONNECTION_REQUEST_DEFERRED' });
    });

    it('sends "viewed" only once per request', async () => {
        await events.connectionResponded({ connection, outcome: 'viewed' });
        expect(calls()[0]).toMatchObject({ type: 'CONNECTION_REQUEST_VIEWED', dedupeKey: 'connection-viewed:k1', once: true });
    });

    it('creates the deal room notification for BOTH parties', async () => {
        await events.dealRoomCreated({ connection, dealRoomId: 'dr1' });
        expect(calls().map((c) => c.userId).sort()).toEqual(['A', 'B']);
    });
});

describe('deal room events', () => {
    it('notifies the other party of an upload', async () => {
        await events.documentUploaded({ dealRoom, actorUserId: 'A', fileName: 'deck.pdf' });
        expect(calls()[0]).toMatchObject({ userId: 'B', companyId: 'cB', type: 'DOCUMENT_UPLOADED' });
    });

    it('accepted stage change notifies both parties, rejected only the requester', async () => {
        const stageRequest = { id: 9, current_stage: 'Initial Connection', requested_stage: 'Negotiation' };
        await events.stageResponded({ dealRoom, stageRequest, decision: 'Accepted', actorUserId: 'B' });
        expect(calls().map((c) => c.userId).sort()).toEqual(['A', 'B']);

        notificationService.notifyUser.mockClear();
        await events.stageResponded({ dealRoom, stageRequest, decision: 'Rejected', actorUserId: 'B' });
        expect(calls()).toHaveLength(1);
        expect(calls()[0]).toMatchObject({ userId: 'A', type: 'DEAL_STAGE_DECLINED' });
    });

    it('distinguishes closed from archived', async () => {
        await events.dealRoomClosedOrArchived({ dealRoom, actorUserId: 'A', action: 'Closed', reason: 'Done' });
        await events.dealRoomClosedOrArchived({ dealRoom, actorUserId: 'A', action: 'Archived' });
        expect(calls().map((c) => c.type)).toEqual(['DEAL_ROOM_CLOSED', 'DEAL_ROOM_ARCHIVED']);
    });
});

describe('KYC / account events', () => {
    it('approval sends KYC approved and Discovery mode activated', async () => {
        await events.kycApproved({ companyId: 'cX' });
        expect(calls().map((c) => c.type)).toEqual(['KYC_APPROVED', 'DISCOVERY_MODE_ACTIVATED']);
    });

    it('rejection carries the reason', async () => {
        await events.kycRejected({ companyId: 'cX', reason: 'PAN blurry' });
        expect(calls()[0]).toMatchObject({ type: 'KYC_REJECTED', data: { reason: 'PAN blurry' } });
    });

    it('welcome and the AI digest are once-only', async () => {
        await events.welcome({ userId: 'A', companyId: 'cA' });
        await events.aiMatchPreview({ userId: 'A', companyId: 'cA', matchCount: 3, dayKey: '2026-12-22' });
        expect(calls().every((c) => c.once === true)).toBe(true);
    });
});
