'use strict';

jest.mock('../../configs/logger', () => ({ errorLogger: { error: jest.fn() } }));
jest.mock('../../repositories/introductionRepository', () => ({ findPage: jest.fn(), findOutcomeForUpdate: jest.fn(), saveOutcome: jest.fn() }));
jest.mock('../../repositories/connectionRepository', () => ({ findById: jest.fn() }));
jest.mock('../../repositories/adminManagementRepository', () => ({ logAdminActivity: jest.fn() }));
jest.mock('../../models', () => ({ sequelize: { transaction: jest.fn() } }));

const introductions = require('../../repositories/introductionRepository');
const connections = require('../../repositories/connectionRepository');
const { logAdminActivity } = require('../../repositories/adminManagementRepository');
const { sequelize } = require('../../models');
const { validateIntroductionList, validateConnectionId, validateOutcome } = require('../../validations/adminMatchingValidation');
const { getIntroductions, updateOutcome } = require('../../controllers/adminIntroductionController');

const respond = () => {
    const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
    return res;
};
/** Runs the handlers one after the other, like the route does. */
const run = async (handlers, req, res) => {
    for (const handler of handlers) {
        let passed = false;
        await handler(req, res, () => { passed = true; });
        if (!passed) return;
    }
};
const put = async (body, connectionId = '7') => {
    const res = respond();
    await run([validateConnectionId, validateOutcome, updateOutcome], { params: { connectionId }, body, adminId: 'admin-1' }, res);
    return res.status.mock.calls[0][0];
};
const list = async (query) => {
    const res = respond();
    await run([validateIntroductionList, getIntroductions], { query }, res);
    return res;
};

beforeEach(() => {
    jest.resetAllMocks();
    sequelize.transaction.mockImplementation((work) => work('tx'));
    introductions.findOutcomeForUpdate.mockResolvedValue(null);
    connections.findById.mockResolvedValue({ id: 7, status: 'Accepted', is_deleted: false });
    introductions.saveOutcome.mockResolvedValue({ meeting_held: true, progressed: null });
    introductions.findPage.mockResolvedValue({ rows: [], total: 0 });
});

test('saves only the field that was sent, with the admin who sent it', async () => {
    expect(await put({ meetingHeld: true })).toBe(200);
    expect(introductions.saveOutcome).toHaveBeenCalledWith({ connectionId: 7, changes: { meeting_held: true }, adminId: 'admin-1' }, { transaction: 'tx' });
});

test('null clears an answer', async () => {
    expect(await put({ progressed: null })).toBe(200);
    expect(introductions.saveOutcome).toHaveBeenCalledWith(expect.objectContaining({ changes: { progressed: null } }), { transaction: 'tx' });
});

test.each([[{}], [undefined], [{ meetingHeld: 'yes' }], [{ meetingHeld: true, progressed: 1 }]])('refuses %j', async (body) => {
    expect(await put(body)).toBe(400);
    expect(introductions.saveOutcome).not.toHaveBeenCalled();
});

test.each(['Pending', 'Declined', 'Withdrawn'])('refuses a %s introduction', async (status) => {
    connections.findById.mockResolvedValue({ id: 7, status, is_deleted: false });
    expect(await put({ meetingHeld: true })).toBe(409);
    expect(introductions.saveOutcome).not.toHaveBeenCalled();
});

test('unknown introductions are not found', async () => {
    expect(await put({ meetingHeld: true }, 'abc')).toBe(404);
    connections.findById.mockResolvedValue(null);
    expect(await put({ meetingHeld: true })).toBe(404);
});

test('the list checks the status and limits the page size', async () => {
    expect((await list({ status: 'Nope' })).status).toHaveBeenCalledWith(400);
    await list({ status: 'Accepted', search: ' acme ', page: '3', limit: '5000' });
    expect(introductions.findPage).toHaveBeenCalledWith({ status: 'Accepted', search: 'acme', limit: 100, offset: 200 });
});

test('the activity log gets who, which request, and the old and new value', async () => {
    introductions.findOutcomeForUpdate.mockResolvedValue({ meeting_held: true, progressed: false });
    await put({ meetingHeld: false, progressed: false });
    expect(logAdminActivity).toHaveBeenCalledTimes(1);
    expect(logAdminActivity).toHaveBeenCalledWith({
        admin_id: 'admin-1',
        performed_by: 'admin-1',
        action: 'INTRODUCTION_OUTCOME_UPDATED',
        metadata: { connection_id: 7, meeting_held: { from: true, to: false } }
    }, { transaction: 'tx' });
});

test('a first answer is logged as a change from not recorded', async () => {
    await put({ meetingHeld: false, progressed: true });
    expect(logAdminActivity.mock.calls[0][0].metadata).toEqual({
        connection_id: 7, meeting_held: { from: null, to: false }, progressed: { from: null, to: true }
    });
});

test('nothing is logged when nothing changed', async () => {
    await put({ progressed: null });
    introductions.findOutcomeForUpdate.mockResolvedValue({ meeting_held: true, progressed: null });
    await put({ meetingHeld: true });
    expect(introductions.saveOutcome).toHaveBeenCalledTimes(2);
    expect(logAdminActivity).not.toHaveBeenCalled();
});

test('the change is refused when it cannot be logged', async () => {
    logAdminActivity.mockRejectedValue(new Error('down'));
    expect(await put({ meetingHeld: true })).toBe(500);
});
