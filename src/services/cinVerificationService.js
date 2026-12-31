'use strict';
const redis = require('../configs/redis');
const { surepassSandboxClient } = require('../configs/surepass');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist');
const ServiceResponse = require('../utils/ServiceResponse');
const { errorLogger } = require('../configs/logger');
const { CIN_MESSAGES } = require('../utils/constant');
const { maskId } = require('../utils/maskPii');

/**
 * Sandbox.co.in MCA lookup is switched off for now (no confirmed production CIN
 * API access yet). Always resolves success with no real company data — same as
 * registration/profile-update/admin verify-cin ever saw on a sandbox failure —
 * so every caller keeps saving the CIN unblocked. `realOutcome: 'unknown'` tells
 * the Verification queue (businessCheckService) this was never a genuine check.
 * Never throws — matches every other verification service in this codebase.
 *
 * TEMP: once production CIN API access is confirmed, implement against it
 * directly here, same as done for GST (see gstVerificationService.verifyGstSurepass).
 */
const verifyCin = async (cin) => ServiceResponse.success({
    message: CIN_MESSAGES.VERIFY_SUCCESS,
    data: {
        verified: true,
        realOutcome: 'unknown',
        cin,
        companyName: null,
        companyStatus: null,
        dateOfIncorporation: null,
        registeredAddress: null,
        rocCode: null,
        verificationDetails: null
    }
});

/**
 * Verifies a CIN via SurePass (POST /corporate/company-details, relative to
 * SUREPASS_API_SANDBOX_URL which already ends in /api/v1 — do not repeat that
 * prefix here). Endpoint path is identical for sandbox and production.
 *
 * Never throws — always resolves a ServiceResponse, matching every other
 * verification service in this codebase. Any failure (HTTP error, timeout,
 * success:false) falls back to `verifyCin`'s unblocked stub result, with the
 * honest `realOutcome` so the Verification queue knows this wasn't a genuine
 * pass — same reasoning as gstVerificationService.verifyGstSurepass.
 */
const CIN_VERIFICATION_ENDPOINT = '/corporate/company-details';

const verifyCinSurepass = async (cin) => {
    try {
        const response = await surepassSandboxClient.post(CIN_VERIFICATION_ENDPOINT, { id_number: cin });

        const body = response.data;
        if (!body?.success) {
            errorLogger.error(`SurePass rejected CIN ${maskId(cin)}: ${body?.message}`);
            // data.verified stays true (dev-phase: never block the user here — see module
            // comment), so the message must not read like a failure, same as GST's single
            // non-alarming fallback message for every non-genuine outcome. realOutcome:
            // 'rejected' below is the honest signal for the Verification queue.
            return ServiceResponse.success({
                message: CIN_MESSAGES.VERIFY_SUCCESS,
                data: {
                    verified: true,
                    realOutcome: 'rejected',
                    cin,
                    companyName: null,
                    companyStatus: null,
                    dateOfIncorporation: null,
                    registeredAddress: null,
                    rocCode: null,
                    verificationDetails: body
                }
            });
        }

        const data = body.data || {};
        const companyInfo = data.details?.company_info || {};
        return ServiceResponse.success({
            message: CIN_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'passed',
                cin,
                companyName: data.company_name || null,
                companyStatus: companyInfo.company_status || null,
                dateOfIncorporation: companyInfo.date_of_incorporation || null,
                registeredAddress: companyInfo.registered_address || null,
                rocCode: companyInfo.roc_code || null,
                // Full raw `data` object from SurePass, for admin/debugging reference.
                verificationDetails: data
            }
        });
    } catch (error) {
        const httpStatus = error.response?.status;
        errorLogger.error(`SurePass CIN verification failed for ${maskId(cin)} (status ${httpStatus}): ${error.message}`);
        // Same reasoning as the rejection branch above: verified stays true so the live
        // check never blocks the user on a vendor outage, so the message must say so too —
        // VERIFICATION_SERVICE_ERROR's wording ("Error encountered...") previously
        // contradicted that, showing as "Verified" and an error side by side.
        return ServiceResponse.success({
            message: CIN_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'unknown',
                cin,
                companyName: null,
                companyStatus: null,
                dateOfIncorporation: null,
                registeredAddress: null,
                rocCode: null,
                verificationDetails: null
            }
        });
    }
};

// How long a SurePass CIN result is cached per CIN (see maybeVerifyCinSurepass below).
// Same reasoning as gstVerificationService's GST_SUREPASS_RESULT_CACHE_TTL_SECONDS — the
// frontend's live blur check on /auth/verify-cin is followed shortly after by
// saveBusinessCheck's own first-time verification of the same CIN.
const CIN_SUREPASS_RESULT_CACHE_TTL_SECONDS = 300;

/**
 * Entry point used by businessCheckService.saveBusinessCheck (and authController.verifyCin's
 * live blur check) — gates the real SurePass call behind the dev-phase ALLOWED_CIN_NO
 * allowlist. Returns null (no-op) for a CIN not on the list, so the caller falls back to
 * the existing verifyCin stub, completely unchanged.
 *
 * Caches a genuine (`realOutcome: 'passed'`) SurePass result in Redis for
 * CIN_SUREPASS_RESULT_CACHE_TTL_SECONDS — same billing-avoidance reasoning as GST. A
 * fallback outcome ('rejected'/'unknown') is never cached, so SurePass gets a real retry
 * each time until it actually answers. Never throws on a Redis hiccup either — falls
 * through to a real (uncached) SurePass call.
 *
 * TEMP (dev phase only): once every CIN is to go through SurePass, delete
 * the isValueAllowedForSurepass check below and call verifyCinSurepass
 * directly — same plan as GST and PAN.
 */
const maybeVerifyCinSurepass = async (cin) => {
    if (!isValueAllowedForSurepass('ALLOWED_CIN_NO', cin)) {
        return null;
    }

    const cacheKey = `cin_surepass_result:${cin.toUpperCase()}`;
    try {
        const cached = await redis.get(cacheKey);
        if (cached) {
            return JSON.parse(cached);
        }
    } catch (error) {
        errorLogger.error(error);
    }

    const result = await verifyCinSurepass(cin);
    if (result.data?.realOutcome === 'passed') {
        try {
            await redis.set(cacheKey, JSON.stringify(result), 'EX', CIN_SUREPASS_RESULT_CACHE_TTL_SECONDS);
        } catch (error) {
            errorLogger.error(error);
        }
    }
    return result;
};

module.exports = { verifyCin, verifyCinSurepass, maybeVerifyCinSurepass };
