'use strict';
const { Company, CompanyUserRole, CompanyRoleMaster, User, KycHistory } = require('../models');
const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');
const { KYC_STATUS } = require('../utils/constant');

const findByMobile = async (mobileNumber) => {
    return await Company.findOne({
        where: { mobile_number: mobileNumber }
    });
};

const findByEmail = async (email) => {
    return await Company.findOne({
        where: { company_email: email }
    });
};

const getCompanyUser = async (companyId) => {
    return await sequelize.query(
        `SELECT u.*
         FROM "user" u
         JOIN company c
           ON u.company_email = c.company_email
         WHERE c.id = :companyId`,
        {
            replacements: { companyId },
            type: QueryTypes.SELECT
        }
    );
};

const findCompanyWithRoleByEmail = async (email) => {
    return await Company.findOne({
        where: { company_email: email, is_deleted: false },
        include: [{
            model: CompanyUserRole,
            as: 'companyUserRoles',
            include: [
                { model: CompanyRoleMaster, as: 'role' },
                { model: User, as: 'user' }
            ]
        }]
    });
};

// const findByPhoneNumber = async (phoneNumber) => {
//     return await Company.findOne({
//         where: { mobile_number: phoneNumber }
//     });
// };

const findRoleMasterByCode = async (roleCode) => {
    return await CompanyRoleMaster.findOne({
        where: { role_code: roleCode.toUpperCase() }
    });
};

const createCompany = async (companyData, { transaction }) => {
    return await Company.create(companyData, { transaction });
};

const createCompanyUserRole = async (companyUserRoleData, { transaction }) => {
    return await CompanyUserRole.create(companyUserRoleData, { transaction });
};

const updateEmailVerifiedStatus = async (company_id, status, { transaction }) => {
    const [, [updatedCompany]] = await Company.update(
        { is_email_verified: status },
        { where: { id: company_id }, transaction, returning: true }
    );
    return updatedCompany;
};

const updatePhoneVerifiedStatus = async (company_id, status, { transaction }) => {
    const [, [updatedCompany]] = await Company.update(
        { is_mobile_number_verified: status },
        { where: { id: company_id }, transaction, returning: true }
    );
    return updatedCompany;
};

const updateKycStatus = async (companyId, { isKycVerified, status, rejectionReason }, { transaction, updatedBy } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { is_kyc_verified: isKycVerified, kyc_status: status, kyc_rejection_reason: rejectionReason ?? null, is_kyc_verified: status === 'Approved', ...(updatedBy && { updated_by: updatedBy }) },
        { where: { id: companyId }, transaction, returning: true }
    );
    await KycHistory.create(
        { company_id: companyId, status, reason: rejectionReason ?? null, changed_by: updatedBy ?? null },
        { transaction }
    );
    return updatedCompany;
};

const markKycUploaded = async (companyId, { transaction, updatedBy } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { is_kyc_uploaded: true },
        { where: { id: companyId }, transaction, returning: true }
    );
    await KycHistory.create(
        { company_id: companyId, status: updatedCompany.kyc_status, reason: 'Documents submitted', changed_by: updatedBy ?? null },
        { transaction }
    );
    return updatedCompany;
};

// `lock` takes a row lock (SELECT ... FOR UPDATE) — only meaningful with a transaction.
const getCompanyById = async (companyId, { transaction, lock } = {}) => {
    return await Company.findOne({
        where: { id: companyId, is_deleted: false },
        transaction,
        lock: lock && transaction ? transaction.LOCK.UPDATE : undefined
    });
};

// Atomic so concurrent rejections cannot lose an increment.
const incrementKycRejectionCount = async (companyId, { transaction, updatedBy } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { kyc_rejection_count: sequelize.literal('kyc_rejection_count + 1'), ...(updatedBy && { updated_by: updatedBy }) },
        { where: { id: companyId }, transaction, returning: true }
    );
    return updatedCompany;
};

const getDefaultCompanyIdByUserId = async (userId) => {
    const companyUserRole = await CompanyUserRole.findOne({
        where: { user_id: userId, is_default_role: true, is_deleted: false }
    });
    return companyUserRole?.company_id ?? null;
};

const updatePasswordByEmail = async (email, hashedPassword, { transaction } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { password: hashedPassword },
        { where: { company_email: email, is_deleted: false }, transaction, returning: true }
    );
    return updatedCompany;
};

const incrementFailedLoginAttempts = async (companyId, { transaction } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { failed_login_attempts: sequelize.literal('failed_login_attempts + 1') },
        { where: { id: companyId }, transaction, returning: true }
    );
    return updatedCompany;
};

const lockCompanyLogin = async (companyId, lockedUntil, { transaction } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { locked_until: lockedUntil },
        { where: { id: companyId }, transaction, returning: true }
    );
    return updatedCompany;
};

const resetFailedLoginAttempts = async (companyId, { transaction } = {}) => {
    const [, [updatedCompany]] = await Company.update(
        { failed_login_attempts: 0, locked_until: null },
        { where: { id: companyId }, transaction, returning: true }
    );
    return updatedCompany;
};

const findCompanyUserRoleById = async (id) => {
    return await CompanyUserRole.findOne({
        where: { id, is_deleted: false, is_default_role: false }
    });
};

const updateCompanyUserRoleStatus = async (id, data, { transaction } = {}) => {
    const [updatedCount, updatedRows] = await CompanyUserRole.update(
        { ...data, updated_at: new Date() },
        { where: { id, is_deleted: false, is_default_role: false }, returning: true, transaction }
    );

    if (updatedCount === 0) {
        return null;
    }

    return updatedRows[0];
};

const markProfileCompleted = async (userId, companyId, roleId, { transaction } = {}) => {
    const [, [updatedRole]] = await CompanyUserRole.update(
        { is_profile_completed: true, draft_step: null, updated_at: new Date() },
        {
            where: { user_id: userId, company_id: companyId, role_id: roleId, is_deleted: false },
            returning: true,
            transaction
        }
    );
    return updatedRole;
};

/**
 * Records where the user last saved a draft (one of DRAFT_STEPS), or clears the draft marker with null once a
 * step is saved for real.
 */
const setDraftStep = async (userId, companyId, roleId, step, { transaction } = {}) => {
    await CompanyUserRole.update(
        { draft_step: step ?? null, updated_at: new Date() },
        { where: { user_id: userId, company_id: companyId, role_id: roleId, is_deleted: false }, transaction }
    );
};

const markDefaultProfileCompleted = async (userId, companyId, { transaction } = {}) => {
    const [, [updatedRole]] = await CompanyUserRole.update(
        { status: KYC_STATUS.APPROVED, is_profile_completed: true, updated_at: new Date() },
        {
            where: { user_id: userId, company_id: companyId, is_default_role: true, is_deleted: false },
            returning: true,
            transaction
        }
    );
    return updatedRole;
};

/**
 * Phone lives on both `user` and `company` (registration copies it to each).
 * Profile updates must keep them in sync — login/OTP read the company row.
 */
const COMPANY_CONTACT_COLUMNS = ['mobile_number', 'country_code'];

/** Documents step draft: the registered address and the consent tick. Only the fields that are sent are written. */
const updateKycDraftFields = async (companyId, { kyc_address, kyc_consent }, { transaction } = {}) => {
    const patch = {};
    if (typeof kyc_address === 'string') patch.kyc_address = kyc_address.trim();
    if (typeof kyc_consent === 'boolean') patch.kyc_consent = kyc_consent;
    if (Object.keys(patch).length === 0) return null;
    await Company.update({ ...patch, updated_at: new Date() }, { where: { id: companyId, is_deleted: false }, transaction });
    return patch;
};

/**
 * Registration-only: rewrite the company email / mobile of an account whose channel is not verified yet
 * (the "wrong email / wrong number" correction on the verify step). Kept separate from
 * updateCompanyContact so a profile payload can never change the account identity.
 */
const updateUnverifiedContact = async (companyId, patch, { transaction } = {}) => {
    const data = {};
    for (const col of ['company_email', 'country_code', 'mobile_number']) {
        if (patch?.[col] !== undefined) data[col] = patch[col];
    }
    if (Object.keys(data).length === 0) return null;
    const [, rows] = await Company.update(
        { ...data, updated_at: new Date() },
        { where: { id: companyId, is_deleted: false }, returning: true, transaction }
    );
    return rows?.[0] ?? null;
};

const updateCompanyContact = async (companyId, data, { transaction } = {}) => {
    if (!companyId) return null;

    const patch = {};
    for (const col of COMPANY_CONTACT_COLUMNS) {
        if (data?.[col] !== undefined) patch[col] = data[col];
    }
    if (Object.keys(patch).length === 0) return null;

    const [, [updated]] = await Company.update(
        { ...patch, updated_at: new Date() },
        { where: { id: companyId, is_deleted: false }, returning: true, transaction }
    );
    return updated ?? null;
};

/**
 * First-fill GST/CIN on the company row (Investor/Startup → B2B switch).
 * Callers must have already verified the numbers and refused overwrites of
 * values that are already set. Only these columns are copied from `data`.
 */
const COMPANY_IDENTIFIER_COLUMNS = [
    'gst_number', 'cin_number', 'is_gst_verified', 'is_cin_verified',
    'gst_verification_status', 'gst_registered_name', 'mca_verification_status', 'mca_registered_name',
    'name_match_status', 'name_match_note'
];

const updateCompanyIdentifiers = async (companyId, data, { transaction } = {}) => {
    if (!companyId) return null;

    const patch = {};
    for (const col of COMPANY_IDENTIFIER_COLUMNS) {
        if (data?.[col] !== undefined) patch[col] = data[col];
    }
    if (Object.keys(patch).length === 0) return null;

    const [, [updated]] = await Company.update(
        { ...patch, updated_at: new Date() },
        { where: { id: companyId, is_deleted: false }, returning: true, transaction }
    );
    return updated ?? null;
};

module.exports = {
    findByMobile,
    setDraftStep,
    findByEmail,
    findCompanyWithRoleByEmail,
    findRoleMasterByCode,
    createCompany,
    createCompanyUserRole,
    updateEmailVerifiedStatus,
    updatePhoneVerifiedStatus,
    updateKycStatus,
    getCompanyById,
    updateKycDraftFields,
    updateUnverifiedContact,
    updatePasswordByEmail,
    getCompanyUser,
    getDefaultCompanyIdByUserId,
    findCompanyUserRoleById,
    updateCompanyUserRoleStatus,
    markProfileCompleted,
    markDefaultProfileCompleted,
    markKycUploaded,
    incrementKycRejectionCount,
    updateCompanyContact,
    updateCompanyIdentifiers,
    incrementFailedLoginAttempts,
    lockCompanyLogin,
    resetFailedLoginAttempts
};
