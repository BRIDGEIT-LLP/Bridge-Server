'use strict';

jest.mock('../../models', () => ({
    User: { findOne: jest.fn() },
    Company: { findOne: jest.fn() },
    ProfileChangeHistory: { create: jest.fn() }
}));

const { User, Company, ProfileChangeHistory } = require('../../models');
const { recordChanges, findChanges } = require('../../services/profileHistoryService');

const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const ids = { userId: 'u1', companyId: 'c1', roleId: 2 };

describe('profileHistoryService', () => {
    beforeEach(() => jest.clearAllMocks());

    test('keeps only changed profile fields, never secrets or audit columns', () => {
        const before = { user: { first_name: 'Ada', city: null, password: 'a', updated_at: 1, stage: ['Seed'] }, company: { mobile_number: '1' } };
        const after = { user: { first_name: 'Ada', city: '', password: 'b', updated_at: 2, stage: ['Seed', 'A'] }, company: { mobile_number: '2' } };

        expect(findChanges(before, after)).toEqual({
            stage: { old: ['Seed'], new: ['Seed', 'A'] },
            mobile_number: { old: '1', new: '2' }
        });
    });

    test('records an onboarded user\'s change', async () => {
        User.findOne.mockResolvedValue({ city: 'Pune', is_active: true });
        Company.findOne.mockResolvedValue({});

        await recordChanges({ user: { city: 'Delhi', is_active: true }, company: {} }, ids, { transaction });

        expect(ProfileChangeHistory.create).toHaveBeenCalledWith(
            { user_id: 'u1', company_id: 'c1', role_id: 2, created_by: 'u1', changes: { city: { old: 'Delhi', new: 'Pune' } } },
            { transaction }
        );
    });

    test('records nothing during onboarding or when nothing changed', async () => {
        User.findOne.mockResolvedValue({ city: 'Delhi', is_active: true });
        Company.findOne.mockResolvedValue({});

        await recordChanges({ user: { city: null, is_active: false }, company: {} }, ids, { transaction });
        await recordChanges({ user: { city: 'Delhi', is_active: true }, company: {} }, ids, { transaction });

        expect(ProfileChangeHistory.create).not.toHaveBeenCalled();
    });
});
