'use strict';
const { surepassProductionClient } = require('../configs/surepass');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { PAN_MESSAGES } = require('../utils/constant');
const { maskId } = require('../utils/maskPii');

/**
 * Found via internet reference material (not SurePass's own docs/support), so
 * treat the endpoint path and response field names as a best guess until a
 * real call against it is confirmed to actually work.
 *   API: "PAN With Details V2"
 *   POST /api/v1/pan/pan-with-details-v2   { "id_number": "ABCDE1234F" }
 *   -> { data: { full_name, dob, gender, status: "valid" }, success: true, ... }
 *
 * Path is relative to SUREPASS_API_BASE_URL, which already ends in /api/v1 —
 * do not repeat that prefix here (confirmed by testing: with it repeated the
 * request 404s before even reaching SurePass's own auth/routing logic).
 */
const PAN_VERIFICATION_ENDPOINT = '/pan/pan-with-details-v2';

/**
 * Verifies a PAN number via SurePass and returns the registered full name for
 * the Business-check step's name-match display (App Design S03 — "PAN valid ·
 * {name} / Name matches your application").
 *
 * Never throws — always resolves a ServiceResponse, matching every other
 * verification service in this codebase. A failure here must never block
 * KYC submission.
 */
const verifyPanSurepass = async (panNumber) => {
    try {
        const response = await surepassProductionClient.post(PAN_VERIFICATION_ENDPOINT, {
            id_number: panNumber
        });

        const body = response.data;
        if (!body?.success || body?.data?.status !== 'valid') {
            errorLogger.error(`SurePass rejected PAN ${maskId(panNumber)}: ${body?.message}`);
            return ServiceResponse.success({
                message: PAN_MESSAGES.VERIFY_FAILED,
                data: { verified: false, realOutcome: 'rejected', registeredName: null, verificationDetails: body }
            });
        }

        return ServiceResponse.success({
            message: PAN_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'passed',
                registeredName: body.data.full_name || null,
                // Full raw `data` object from SurePass, for admin/debugging reference.
                verificationDetails: body.data
            }
        });
    } catch (error) {
        const httpStatus = error.response?.status;
        errorLogger.error(`SurePass PAN verification failed for ${maskId(panNumber)} (status ${httpStatus}): ${error.message}`);
        return ServiceResponse.success({
            message: PAN_MESSAGES.VERIFICATION_SERVICE_ERROR,
            data: { verified: false, realOutcome: 'unknown', registeredName: null, verificationDetails: null }
        });
    }
};

/**
 * Entry point used by businessCheckService.saveBusinessCheck — gates the real
 * SurePass call behind the dev-phase ALLOWED_PAN_NO allowlist. Returns null
 * (no-op) for a number not on the list, so today's format-check-only
 * behaviour is completely unchanged for it.
 *
 * TEMP (dev phase only): once every PAN is to be validated, delete the
 * isValueAllowedForSurepass check below and call verifyPanSurepass directly —
 * no other change needed, same as planned for Aadhaar.
 */
const maybeVerifyPan = async (panNumber) => {
    if (!isValueAllowedForSurepass('ALLOWED_PAN_NO', panNumber)) {
        return null;
    }
    return verifyPanSurepass(panNumber);
};

module.exports = { verifyPanSurepass, maybeVerifyPan };
