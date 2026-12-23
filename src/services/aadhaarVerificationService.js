'use strict';
const { surepassClient } = require('../configs/surepass');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { AADHAAR_MESSAGES } = require('../utils/constant');
const { maskId } = require('../utils/maskPii');

/**
 * PLACEHOLDER — endpoint path, request and response shape are not yet confirmed
 * against SurePass's actual docs/dashboard. Replace all three (and the field
 * names read out of `response.data` below) once the real API key and docs are
 * available. Structure mirrors gstVerificationService.verifyGstSurepass, the
 * only other SurePass integration in this codebase, so the response-shape
 * assumptions (`success` boolean + `data` object) are a reasonable starting
 * guess, not a confirmed contract.
 */
const AADHAAR_VALIDATION_ENDPOINT = '/api/v1/aadhaar-validation/aadhaar-number';

/**
 * Lightweight Aadhaar *number* validation only — confirms the number is a
 * genuine, existing Aadhaar number per UIDAI. Deliberately not the OTP-based
 * eKYC flow (no consent/OTP screen exists anywhere in the product's design,
 * and full eKYC needs SurePass to be onboarded as a UIDAI sub-AUA/KUA — a
 * much heavier commitment). No personal data (name, DOB, address) is
 * returned or expected here.
 *
 * Never throws — always resolves a ServiceResponse, matching every other
 * verification service in this codebase (gstVerificationService,
 * cinVerificationService). Any failure (SurePass down, number genuinely
 * invalid, misconfigured credentials) must never block KYC document
 * submission — the user's upload still proceeds; only the admin-facing
 * verification_status reflects the real outcome.
 */
const verifyAadhaarSurepass = async (aadhaarNumber) => {
    try {
        const response = await surepassClient.post(AADHAAR_VALIDATION_ENDPOINT, {
            id_number: aadhaarNumber
        });

        const body = response.data;
        if (!body?.success) {
            errorLogger.error(`SurePass rejected Aadhaar ${maskId(aadhaarNumber)}: ${body?.message}`);
            return ServiceResponse.success({
                message: AADHAAR_MESSAGES.VERIFY_FAILED,
                data: { verified: false, realOutcome: 'rejected', verificationDetails: body }
            });
        }

        return ServiceResponse.success({
            message: AADHAAR_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'passed',
                // Full raw `data` object from SurePass; map specific fields once the
                // real response shape is confirmed.
                verificationDetails: body.data
            }
        });
    } catch (error) {
        const httpStatus = error.response?.status;
        errorLogger.error(`SurePass Aadhaar verification failed for ${maskId(aadhaarNumber)} (status ${httpStatus}): ${error.message}`);
        return ServiceResponse.success({
            message: AADHAAR_MESSAGES.VERIFICATION_SERVICE_ERROR,
            data: { verified: false, realOutcome: 'unknown', verificationDetails: null }
        });
    }
};

/**
 * Entry point used by kycService.buildKycRecords — decides whether this
 * Aadhaar number is on the dev-phase allowlist before spending a real
 * SurePass call on it. Returns null (no-op) for a non-allowlisted number, so
 * the caller's existing format-check-only behaviour is completely unchanged.
 */
const maybeVerifyAadhaar = async (aadhaarNumber) => {
    if (!isValueAllowedForSurepass('ALLOWED_AADHAAR_NO', aadhaarNumber)) {
        return null;
    }
    return verifyAadhaarSurepass(aadhaarNumber);
};

module.exports = { verifyAadhaarSurepass, maybeVerifyAadhaar };
