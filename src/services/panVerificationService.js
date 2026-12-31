'use strict';
const { surepassSandboxClient } = require('../configs/surepass');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist');
const { errorLogger } = require('../configs/logger');
const ServiceResponse = require('../utils/ServiceResponse');
const { PAN_MESSAGES } = require('../utils/constant');
const { maskId } = require('../utils/maskPii');

/**
 * "PAN Advanced V3" — confirmed against SurePass's own docs and live sandbox calls
 * (2026-12-29). We only have access to this product, not the lighter "PAN Basic"
 * one (no name/dob match) — a scope-upgrade request is pending with SurePass.
 *   POST /pan/pan-adv-v3   { id_number, name, dob }
 *   -> { data: { name, pan_status, name_status, dob_status, aadhaar_seeding_status }, success, ... }
 *
 * `dob` is a required field SurePass hard-validates (missing/empty/null all 400)
 * — the app has no DOB input anywhere yet, so PAN_ADVANCED_DOB_TEMP below is a
 * fixed placeholder for every user until a real DOB field exists. This makes
 * `dob_status` meaningless (it's never really this user's DOB) — never surfaced,
 * only `name`/`pan_status` are used for our own name-match/validity decision.
 *
 * Path is relative to SUREPASS_API_SANDBOX_URL, which already ends in /api/v1 —
 * do not repeat that prefix here.
 */
const PAN_VERIFICATION_ENDPOINT = '/pan/pan-adv-v3';
const PAN_ADVANCED_DOB_TEMP = process.env.DOB;

/**
 * Verifies a PAN number via SurePass and returns the registered full name for
 * the Business-check step's name-match display (App Design S03 — "PAN valid ·
 * {name} / Name matches your application").
 *
 * `name` is the user's own declared name — required by SurePass's request schema,
 * same placeholder-DOB caveat as above applies to any dob_status in the response.
 *
 * Never throws — always resolves a ServiceResponse, matching every other
 * verification service in this codebase. A failure here must never block
 * KYC submission.
 */
const verifyPanSurepass = async (panNumber, name) => {
    try {
        const response = await surepassSandboxClient.post(PAN_VERIFICATION_ENDPOINT, {
            id_number: panNumber,
            name,
            dob: PAN_ADVANCED_DOB_TEMP
        });

        const body = response.data;
        if (!body?.success || body?.data?.pan_status !== 'EXISTING AND VALID') {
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
                registeredName: body.data.name || null,
                // Full raw `data` object from SurePass (includes name_status/dob_status/
                // aadhaar_seeding_status), for admin/debugging reference.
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
const maybeVerifyPan = async (panNumber, name) => {
    if (!isValueAllowedForSurepass('ALLOWED_PAN_NO', panNumber)) {
        return null;
    }
    return verifyPanSurepass(panNumber, name);
};

module.exports = { verifyPanSurepass, maybeVerifyPan };
