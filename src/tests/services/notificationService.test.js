'use strict';

jest.mock('../../models', () => ({ sequelize: {}, Sequelize: {} }));
jest.mock('../../configs/logger', () => ({
    errorLogger: { error: jest.fn(), info: jest.fn() },
    accessLogger: { info: jest.fn() }
}));
jest.mock('../../sockets', () => ({ emitToUser: jest.fn() }));
jest.mock('../../repositories/notificationRepository', () => ({
    createNotification: jest.fn(),
    upsertUnreadByDedupeKey: jest.fn(),
    listForUser: jest.fn(),
    countUnreadByCategory: jest.fn(),
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    markReadByDedupeKey: jest.fn(),
    purgeReadOlderThan: jest.fn(),
    listPreferences: jest.fn(),
    findPreference: jest.fn(),
    upsertPreference: jest.fn()
}));

const repo = require('../../repositories/notificationRepository');
const { emitToUser } = require('../../sockets');
const service = require('../../services/notificationService');

const base = { userId: 'u1', companyId: 'c1', type: 'OFFER_RECEIVED', title: 't', message: 'm' };

beforeEach(() => {
    jest.clearAllMocks();
    repo.findPreference.mockResolvedValue(null);
    repo.countUnreadByCategory.mockResolvedValue({ offers: 1 });
});

describe('notifyUser', () => {
    it('derives the category from the type, persists, and pushes over the socket', async () => {
        repo.createNotification.mockResolvedValue({ id: 1, company_id: 'c1', type: 'OFFER_RECEIVED', category: 'offers' });
        await service.notifyUser(base);
        expect(repo.createNotification).toHaveBeenCalledWith(expect.objectContaining({ category: 'offers', dedupe_key: null }));
        expect(emitToUser).toHaveBeenCalledWith('u1', 'notification_new', expect.objectContaining({ unread_count: 1 }));
    });

    it('skips creation when the user switched the category off in-app', async () => {
        repo.findPreference.mockResolvedValue({ in_app: false });
        expect(await service.notifyUser(base)).toBeNull();
        expect(repo.createNotification).not.toHaveBeenCalled();
    });

    it('ignores the preference for account notifications', async () => {
        repo.findPreference.mockResolvedValue({ in_app: false });
        repo.createNotification.mockResolvedValue({ id: 2, company_id: 'c1' });
        await service.notifyUser({ ...base, type: 'PAYMENT_FAILED' });
        expect(repo.createNotification).toHaveBeenCalled();
    });

    it('collapses repeat events when a dedupeKey is given', async () => {
        repo.upsertUnreadByDedupeKey.mockResolvedValue({ id: 3, company_id: 'c1' });
        await service.notifyUser({ ...base, type: 'NEW_MESSAGE', dedupeKey: 'message:r1' });
        expect(repo.upsertUnreadByDedupeKey).toHaveBeenCalledWith(expect.objectContaining({ dedupe_key: 'message:r1', category: 'messages' }));
        expect(repo.createNotification).not.toHaveBeenCalled();
    });

    it('never throws when persistence fails', async () => {
        repo.createNotification.mockRejectedValue(new Error('db down'));
        await expect(service.notifyUser(base)).resolves.toBeNull();
    });
});

describe('listNotifications', () => {
    it('rejects an unknown category', async () => {
        const res = await service.listNotifications({ userId: 'u1', companyId: 'c1', category: 'nope' });
        expect(res.success).toBe(false);
        expect(res.statusCode).toBe(400);
    });

    it('returns rows with pagination and unread counts', async () => {
        repo.listForUser.mockResolvedValue({ rows: [{ id: 1, type: 'NEW_MESSAGE', category: 'messages', is_read: false }], count: 45 });
        repo.countUnreadByCategory.mockResolvedValue({ messages: 2, offers: 1 });
        const res = await service.listNotifications({ userId: 'u1', companyId: 'c1', page: 2, limit: 20 });
        expect(repo.listForUser).toHaveBeenCalledWith('u1', 'c1', expect.objectContaining({ limit: 20, offset: 20 }));
        expect(res.data.unread_count).toBe(3);
        expect(res.data.pagination).toEqual({ page: 2, limit: 20, total: 45, has_more: true });
    });
});

describe('preferences', () => {
    it('defaults every category to on and locks account in-app', async () => {
        repo.listPreferences.mockResolvedValue([{ category: 'offers', in_app: false, email: true }]);
        const res = await service.getPreferences({ userId: 'u1' });
        expect(res.data.find((p) => p.category === 'offers').in_app).toBe(false);
        expect(res.data.find((p) => p.category === 'requests').in_app).toBe(true);
        expect(res.data.find((p) => p.category === 'account').in_app_locked).toBe(true);
    });

    it('does not let account in-app be switched off', async () => {
        repo.listPreferences.mockResolvedValue([]);
        await service.updatePreferences({ userId: 'u1', preferences: [{ category: 'account', in_app: false }] });
        expect(repo.upsertPreference).not.toHaveBeenCalled();
    });
});

describe('markReadByDedupeKey', () => {
    it('marks the thread notification read and syncs counts to the user', async () => {
        repo.markReadByDedupeKey.mockResolvedValue([{ company_id: 'c1' }]);
        repo.countUnreadByCategory.mockResolvedValue({ offers: 2 });
        await service.markReadByDedupeKey({ userId: 'u1', dedupeKey: 'message:r1' });
        expect(emitToUser).toHaveBeenCalledWith('u1', 'notification_counts_updated', expect.objectContaining({ unread_count: 2, company_id: 'c1' }));
    });

    it('stays silent when nothing was unread', async () => {
        repo.markReadByDedupeKey.mockResolvedValue([]);
        await service.markReadByDedupeKey({ userId: 'u1', dedupeKey: 'message:r1' });
        expect(emitToUser).not.toHaveBeenCalled();
    });
});
