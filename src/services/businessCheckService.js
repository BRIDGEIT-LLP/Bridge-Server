'use strict';
const { sequelize } = require('../models');
const companyRepository = require('../repositories/companyRepository');
const kycInfoRepository = require('../repositories/kycInfoRepository');
const cinVerificationService = require('./cinVerificationService');
const gstVerificationService = require('./gstVerificationService');
const panVerificationService = require('./panVerificationService');
const userRepository = require('../repositories/userRepository');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist');
const ServiceResponse = require('../utils/ServiceResponse');
const { errorLogger } = require('../configs/logger');
const { encrypt, decrypt } = require('../utils/encryption');
const { buildNameMatch } = require('../utils/nameMatch');
const { GST_MESSAGES, CIN_MESSAGES, PAN_MESSAGES, KYC_STATUS, BUSINESS_CHECK_MESSAGES, VERIFICATION_STATUS } = require('../utils/constant');

const isFilled = (v) => typeof v === 'string' && v.trim() !== '';

// Maps a verification service's honest `realOutcome` (see gstVerificationService /
// cinVerificationService) to the Verification queue's status. `verified` on that
// response is always true, even when `realOutcome` isn't 'passed' (e.g. GST's sandbox
// fallback, or CIN's verification-switched-off stub) — kept that way so registration is
// never blocked — `realOutcome` is what actually distinguishes a genuine pass from a
// rejection or an unanswered check. 'rejected' only ever comes from GST (sandbox
// explicitly said not compliant); CIN is always 'unknown' for now since its real
// verification is switched off. An unrecognized/missing outcome falls back to CHECK
// rather than silently passing.
const REAL_OUTCOME_TO_STATUS = {
    passed: VERIFICATION_STATUS.PASSED,
    rejected: VERIFICATION_STATUS.FAILED,
    unknown: VERIFICATION_STATUS.CHECK
};
const statusForOutcome = (realOutcome) => REAL_OUTCOME_TO_STATUS[realOutcome] ?? VERIFICATION_STATUS.CHECK;

/**
 * What the "Check your business" step asks for, per role.
 *   B2B      - GSTIN + CIN, both required and verified here (PAN comes with the Documents step)
 *   STARTUP  - CIN (verified here) + PAN, both required
 *   INVESTOR - PAN required, fund/company CIN optional (verified when given)
 */
const REQUIREMENTS = {
    B2B: { gst: 'required', cin: 'required', pan: 'none' },
    STARTUP: { gst: 'none', cin: 'required', pan: 'required' },
    INVESTOR: { gst: 'none', cin: 'optional', pan: 'required' }
};

/**
 * Saves the identifiers for the Business step and returns what is now on record.
 *  - GSTIN / CIN go to company.gst_number / cin_number with their is_*_verified flags. Like elsewhere they are
 *    company-owned and locked once set: re-sending the same value is a no-op, a different value is refused.
 *  - PAN goes to kyc_info (document_type 'PAN') with an AES-GCM encrypted document_number and no file yet;
 *    the Documents step later attaches the file to the same row (kycService upserts per document type).
 */
const saveBusinessCheck = async ({ userId, companyId, roleId, role, body, draft = false, step = null }) => {
    const rules = REQUIREMENTS[role];
    if (!rules) {
        return ServiceResponse.error({ message: BUSINESS_CHECK_MESSAGES.ROLE_NOT_SUPPORTED, statusCode: 403 });
    }

    const company = await companyRepository.getCompanyById(companyId);
    if (!company) {
        return ServiceResponse.error({ message: 'Company not found.', statusCode: 404 });
    }

    const gst = isFilled(body.gst_number) ? body.gst_number : '';
    const cin = isFilled(body.cin_number) ? body.cin_number : '';
    const pan = isFilled(body.pan_number) ? body.pan_number : '';

    const missing = [];
    if (rules.gst === 'required' && !gst) missing.push('gst_number');
    if (rules.cin === 'required' && !cin) missing.push('cin_number');
    if (rules.pan === 'required' && !pan) missing.push('pan_number');
    if (missing.length && !draft) {
        return ServiceResponse.error({
            message: `${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} required for this role.`,
            statusCode: 400
        });
    }

    // GSTIN: only roles that ask for it; anyone else sending one is ignored. Verification
    // queue (FRD §12.5) columns are set from the same live sandbox.co.in response so the
    // reviewer sees a real result instead of a placeholder. Real SurePass verification
    // (FRD §4.8) runs instead, for numbers on the dev-phase ALLOWED_GST_NO allowlist only
    // (see gstVerificationService.maybeVerifyGstSurepass) — everyone else keeps today's
    // sandbox.co.in-based check, completely unchanged.
    let gstPatch = null;
    if (gst && rules.gst !== 'none') {
        if (isFilled(company.gst_number)) {
            if (company.gst_number !== gst) {
                return ServiceResponse.error({ message: GST_MESSAGES.ALREADY_SET, statusCode: 400 });
            }
        } else {
            const gstVerifyRes = (await gstVerificationService.maybeVerifyGstSurepass(gst)) || await gstVerificationService.verifyGst(gst);
            if (!gstVerifyRes.success) {
                return ServiceResponse.error({
                    message: gstVerifyRes.message || GST_MESSAGES.VERIFY_FAILED,
                    statusCode: gstVerifyRes.statusCode || 400
                });
            }
            // `is_gst_verified` stays true regardless of outcome — unchanged, pre-existing
            // behaviour that the registration flow relies on. Only the new verification-queue
            // fields reflect the real outcome, and the registered name is only ever saved on a
            // genuine pass — never the hardcoded fallback's fabricated name.
            gstPatch = {
                gst_number: gst,
                is_gst_verified: true,
                gst_verification_status: statusForOutcome(gstVerifyRes.data.realOutcome),
                gst_registered_name: gstVerifyRes.data.realOutcome === 'passed'
                    ? gstVerifyRes.data.legalName || gstVerifyRes.data.tradeName || null
                    : null
            };
        }
    } else if (rules.gst === 'none') {
        gstPatch = { gst_verification_status: VERIFICATION_STATUS.NOT_NEEDED };
    }

    let cinPatch = null;
    if (cin) {
        if (isFilled(company.cin_number)) {
            if (company.cin_number !== cin) {
                return ServiceResponse.error({ message: CIN_MESSAGES.ALREADY_SET, statusCode: 400 });
            }
        } else {
            const cinVerifyRes = (await cinVerificationService.maybeVerifyCinSurepass(cin)) || await cinVerificationService.verifyCin(cin);
            if (!cinVerifyRes.success) {
                return ServiceResponse.error({
                    message: cinVerifyRes.message || CIN_MESSAGES.VERIFY_FAILED,
                    statusCode: cinVerifyRes.statusCode || 400
                });
            }
            // Same reasoning as the GST branch above — `is_cin_verified` is unchanged,
            // only the new fields honour the real outcome.
            cinPatch = {
                cin_number: cin,
                is_cin_verified: true,
                mca_verification_status: statusForOutcome(cinVerifyRes.data.realOutcome),
                mca_registered_name: cinVerifyRes.data.realOutcome === 'passed'
                    ? cinVerifyRes.data.companyName || null
                    : null
            };
        }
    } else if (rules.cin !== 'required' && !isFilled(company.cin_number)) {
        // Role doesn't require CIN and none was given (e.g. an investor with no fund
        // entity) — nothing to check.
        cinPatch = { mca_verification_status: VERIFICATION_STATUS.NOT_NEEDED };
    }

    // PAN: real SurePass verification only for numbers on the dev-phase ALLOWED_PAN_NO
    // allowlist (see panVerificationService.maybeVerifyPan) — everyone else keeps the
    // existing format-check-only behaviour, format already enforced by the Joi schema
    // before this service runs. A failure/non-allowlisted number leaves panPatch null,
    // so the kyc_info row's verification_status stays at its 'waiting' default.
    let panPatch = null;
    if (pan && rules.pan !== 'none') {
        // Same "skip if this exact value is already on file" guard the GST/CIN branches
        // above apply — without it, every draft save/Continue click re-bills the paid
        // SurePass PAN call even when the PAN hasn't changed since it was last verified.
        const existingPanRecord = await kycInfoRepository.findKycRecord({ userId, companyId, roleId, documentType: 'PAN' });
        let existingPanNumber = null;
        if (existingPanRecord?.document_number && existingPanRecord.document_number_iv && existingPanRecord.document_number_auth_tag) {
            try {
                existingPanNumber = decrypt(existingPanRecord.document_number, existingPanRecord.document_number_iv, existingPanRecord.document_number_auth_tag);
            } catch (error) {
                // Corrupt/rotated-key record — never let this throw out of the service (same
                // "don't block on the unexpected" rule every other branch here follows).
                // Treated as "no existing PAN on file", so verification just runs again below.
                errorLogger.error(error);
            }
        }
        // SurePass's PAN Advanced API requires the declared name as a request input (not just
        // for our own after-the-fact name-match) — only fetched when a real call is actually
        // going to be made (same ALLOWED_PAN_NO gate maybeVerifyPan applies internally), so a
        // non-allowlisted PAN doesn't pay for a needless user lookup.
        let declaredName = null;
        if (existingPanNumber !== pan && isValueAllowedForSurepass('ALLOWED_PAN_NO', pan)) {
            const user = await userRepository.getUserById(userId);
            declaredName = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : null;
        }
        const panVerifyRes = existingPanNumber === pan ? null : await panVerificationService.maybeVerifyPan(pan, declaredName);
        if (panVerifyRes) {
            if (!panVerifyRes.success) {
                return ServiceResponse.error({
                    message: panVerifyRes.message || PAN_MESSAGES.VERIFY_FAILED,
                    statusCode: panVerifyRes.statusCode || 400
                });
            }
            const registeredName = panVerifyRes.data.realOutcome === 'passed' ? panVerifyRes.data.registeredName : null;
            // PAN belongs to an individual, so it's only checked against their declared
            // name (FRD §4.8 cross-references the *company* name against GST/MCA records
            // separately, via companyNameMatch below — a PAN holder's personal name will
            // essentially never equal the MCA-registered company name, so comparing against
            // it here would flag almost every legitimate startup/investor PAN as a mismatch).
            const nameMatch = buildNameMatch(registeredName, [
                { label: 'your declared name', value: declaredName }
            ]);

            panPatch = {
                verification_status: statusForOutcome(panVerifyRes.data.realOutcome),
                registered_name: registeredName,
                verification_details: panVerifyRes.data.verificationDetails,
                // panVerifyRes is only set when the PAN changed, so any name-match data already
                // on record belongs to the OLD PAN — reset to 'waiting' unless this fresh
                // comparison produced a genuine result (a SurePass outage/rejection here would
                // otherwise leave the previous PAN's match verdict looking like it applies to
                // this one, same gap the existingPanNumber-changed branch below already avoids).
                name_match_status: nameMatch.status || VERIFICATION_STATUS.WAITING,
                name_match_note: nameMatch.status ? nameMatch.note : null
            };
        } else if (existingPanNumber !== null && existingPanNumber !== pan) {
            // The PAN changed to a value that isn't on the dev-phase allowlist, so it was never
            // actually checked — any verification result already on the record belongs to the
            // previous number and must not be left looking like it applies to this one.
            panPatch = {
                verification_status: VERIFICATION_STATUS.WAITING,
                registered_name: null,
                verification_details: null,
                name_match_status: VERIFICATION_STATUS.WAITING,
                name_match_note: null
            };
        }
    }

    // FRD §4.8 / App Design S03 + S49: cross-reference the declared company name
    // against whatever government-registered name GST/CIN just confirmed (or, if
    // neither was re-verified this call, whatever was already on record from an
    // earlier save) — non-blocking, surfaced in the admin Verification queue.
    const effectiveGstRegisteredName = gstPatch?.gst_registered_name ?? company.gst_registered_name;
    const effectiveMcaRegisteredName = cinPatch?.mca_registered_name ?? company.mca_registered_name;
    const companyNameMatch = buildNameMatch(company.company_name, [
        { label: 'the GST-registered name', value: effectiveGstRegisteredName },
        { label: 'the MCA-registered name', value: effectiveMcaRegisteredName }
    ]);

    const transaction = await sequelize.transaction();
    try {
        const identifierPatch = {
            ...(gstPatch || {}),
            ...(cinPatch || {}),
            ...(companyNameMatch.status ? { name_match_status: companyNameMatch.status, name_match_note: companyNameMatch.note } : {})
        };
        if (Object.keys(identifierPatch).length) {
            await companyRepository.updateCompanyIdentifiers(companyId, identifierPatch, { transaction });
        }

        let panSaved = false;
        if (pan) {
            const existing = await kycInfoRepository.findKycRecord(
                { userId, companyId, roleId, documentType: 'PAN' },
                { transaction }
            );
            if (existing && existing.status === KYC_STATUS.APPROVED) {
                await transaction.rollback();
                return ServiceResponse.error({ message: BUSINESS_CHECK_MESSAGES.PAN_LOCKED, statusCode: 400 });
            }
            const { encryptedData, iv, authTag } = encrypt(pan);
            const record = {
                document_number: encryptedData,
                document_number_iv: iv,
                document_number_auth_tag: authTag,
                ...(panPatch || {})
            };
            if (existing) {
                await kycInfoRepository.updateKycRecord(existing.id, record, { transaction });
            } else {
                await kycInfoRepository.createKycRecord({
                    user_id: userId,
                    company_id: companyId,
                    role_id: roleId,
                    document_type: 'PAN',
                    status: KYC_STATUS.PENDING,
                    created_at: new Date(),
                    ...record
                }, { transaction });
            }
            panSaved = true;
        }

        // a draft remembers the step; a normal Continue clears the draft marker
        await companyRepository.setDraftStep(userId, companyId, roleId, draft ? step : null, { transaction });

        await transaction.commit();
        return ServiceResponse.success({
            data: {
                gst_verified: !!(gstPatch || (gst && company.is_gst_verified)),
                cin_verified: !!(cinPatch || (cin && company.is_cin_verified)),
                pan_saved: panSaved,
                pan_registered_name: panPatch?.registered_name ?? null,
                pan_name_match_status: panPatch?.name_match_status ?? null,
                pan_name_match_note: panPatch?.name_match_note ?? null,
                gst_registered_name: effectiveGstRegisteredName ?? null,
                mca_registered_name: effectiveMcaRegisteredName ?? null,
                name_match_status: companyNameMatch.status ?? company.name_match_status ?? null,
                name_match_note: companyNameMatch.note ?? company.name_match_note ?? null
            },
            message: BUSINESS_CHECK_MESSAGES.SAVED
        });
    } catch (error) {
        await transaction.rollback();
        errorLogger.error(error);
        return ServiceResponse.error({ message: BUSINESS_CHECK_MESSAGES.SAVE_FAILED, statusCode: 500 });
    }
};

// company identifiers are plain text today, but honour the iv/auth_tag columns if they get encrypted later
const readCompanyId = (company, field) => {
    const value = company[field];
    if (!isFilled(value)) return null;
    const iv = company[`${field}_iv`];
    const authTag = company[`${field}_auth_tag`];
    return iv && authTag ? decrypt(value, iv, authTag) : value;
};

/**
 * Returns what saveBusinessCheck stored, in the same shape the step collects it, so the UI can prefill.
 *  - gst_number / cin_number / *_verified come from the company
 *  - pan_number is decrypted from the user's PAN kyc_info row (null until saved)
 */
const getBusinessCheck = async ({ userId, companyId, roleId, role }) => {
    if (!REQUIREMENTS[role]) {
        return ServiceResponse.error({ message: BUSINESS_CHECK_MESSAGES.ROLE_NOT_SUPPORTED, statusCode: 403 });
    }

    const company = await companyRepository.getCompanyById(companyId);
    if (!company) {
        return ServiceResponse.error({ message: 'Company not found.', statusCode: 404 });
    }

    let panNumber = null;
    let panStatus = null;
    let panRegisteredName = null;
    let panNameMatchStatus = null;
    let panNameMatchNote = null;
    const kyc = await kycInfoRepository.findKycRecord({ userId, companyId, roleId, documentType: 'PAN' });
    if (kyc) {
        panStatus = kyc.status;
        panRegisteredName = kyc.registered_name ?? null;
        panNameMatchStatus = kyc.name_match_status ?? null;
        panNameMatchNote = kyc.name_match_note ?? null;
        if (kyc.document_number && kyc.document_number_iv && kyc.document_number_auth_tag) {
            try {
                panNumber = decrypt(kyc.document_number, kyc.document_number_iv, kyc.document_number_auth_tag);
            } catch (error) {
                // Corrupt/rotated-key record — don't fail the whole prefill (GST/CIN data is
                // still valid) over one unreadable PAN. Same handling as the save-path guard.
                errorLogger.error(error);
            }
        }
    }

    return ServiceResponse.success({
        data: {
            role,
            gst_number: readCompanyId(company, 'gst_number'),
            is_gst_verified: !!company.is_gst_verified,
            cin_number: readCompanyId(company, 'cin_number'),
            is_cin_verified: !!company.is_cin_verified,
            pan_number: panNumber,
            pan_status: panStatus,
            pan_registered_name: panRegisteredName,
            pan_name_match_status: panNameMatchStatus,
            pan_name_match_note: panNameMatchNote,
            gst_registered_name: company.gst_registered_name ?? null,
            mca_registered_name: company.mca_registered_name ?? null,
            name_match_status: company.name_match_status ?? null,
            name_match_note: company.name_match_note ?? null
        },
        message: BUSINESS_CHECK_MESSAGES.FETCHED
    });
};

module.exports = { saveBusinessCheck, getBusinessCheck, REQUIREMENTS };
