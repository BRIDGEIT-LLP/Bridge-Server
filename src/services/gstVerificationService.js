'use strict';
const jwt = require('jsonwebtoken');
const redis = require('../configs/redis.js');
const { sandboxGstClient } = require('../configs/sandbox.js');
const { surepassProductionClient } = require('../configs/surepass.js');
const { isValueAllowedForSurepass } = require('../utils/surepassAllowlist.js');
const ServiceResponse = require('../utils/ServiceResponse.js');
const { errorLogger } = require('../configs/logger.js');
const { GST_MESSAGES, REDIS_BASE_KEYS } = require('../utils/constant.js');
const hardcodedGstResponse = require('../utils/gst-api-response.json');
const { maskId } = require('../utils/maskPii.js');

const TOKEN_EXPIRY_BUFFER_SECONDS = 300; // refresh this many seconds before the token actually expires
const TOKEN_FALLBACK_TTL_SECONDS = 3300; // used only if the token has no readable exp claim

/**
 * Fixed reference response (src/utils/gst-api-response.json), served whenever the
 * live sandbox.co.in call errors out or rejects the GSTIN, so the registration
 * flow isn't blocked by sandbox flakiness/account limits during this dev phase.
 * `verified` on this payload stays `true` so existing callers (registration) are
 * unaffected — `realOutcome` is the honest signal for callers (the Verification
 * queue) that need to know this was a fallback, not a genuine pass. `rejected`
 * means sandbox.co.in actually answered "not compliant"; `unknown` means the call
 * itself failed/errored and we never got a real answer either way.
 */
const buildHardcodedGstResult = (realOutcome) => ServiceResponse.success({
    message: hardcodedGstResponse.message,
    data: { ...hardcodedGstResponse.data, realOutcome }
});

/**
 * Calls sandbox.co.in /authenticate for a fresh access token and caches it in
 * Redis for the remainder of its lifetime, so repeated GSTIN checks don't
 * re-authenticate every time.
 */
const fetchNewAccessToken = async () => {
    const response = await sandboxGstClient.post('/authenticate', {});

    const accessToken = response.data?.access_token || response.data?.data?.access_token;
    if (!accessToken) {
        throw new Error('Sandbox authenticate response did not include an access_token');
    }

    let ttl = TOKEN_FALLBACK_TTL_SECONDS;
    const decoded = jwt.decode(accessToken);
    if (decoded?.exp) {
        const secondsUntilExpiry = decoded.exp - Math.floor(Date.now() / 1000);
        ttl = Math.max(secondsUntilExpiry - TOKEN_EXPIRY_BUFFER_SECONDS, 60);
    }

    await redis.set(REDIS_BASE_KEYS.SANDBOX_GST_TOKEN, accessToken, 'EX', ttl);
    return accessToken;
};

const getAccessToken = async () => {
    const cachedToken = await redis.get(REDIS_BASE_KEYS.SANDBOX_GST_TOKEN);
    if (cachedToken) {
        return cachedToken;
    }
    return fetchNewAccessToken();
};

/**
 * Fetches GSTIN registration details (legal name, trade name, status) — used
 * to show the user what the number resolves to.
 */
const searchGstin = async (gstin, accessToken) => {
    const response = await sandboxGstClient.post('/gst/compliance/public/gstin/search', { gstin }, {
        headers: { Authorization: accessToken }
    });
    return response.data;
};

/**
 * Confirms GSTIN compliance/validity. Per product requirement, an HTTP 200
 * here is the sole signal that the GSTIN is verified.
 */
const verifyGstinCompliance = async (gstin, accessToken) => {
    const response = await sandboxGstClient.post('/gst/compliance/public/gstin/verify', { gstin }, {
        headers: {
            'x-accept-cache': 'true',
            Authorization: accessToken
        }
    });
    return { verified: response.status === 200, data: response.data };
};

/**
 * Orchestrates authenticate -> search -> verify against sandbox.co.in for a
 * single GSTIN. Never throws — always resolves to a ServiceResponse, matching
 * every other service in this codebase.
 */
const verifyGst = async (gstin, { allowRetry = true } = {}) => {
    try {
        const accessToken = await getAccessToken();
        await searchGstin(gstin, accessToken);
        const { verified, data: verifyResponseData } = await verifyGstinCompliance(gstin, accessToken);

        if (!verified) {
            return buildHardcodedGstResult('rejected');
        }

        // sandbox.co.in nests the actual compliance fields two levels deep: { data: { data: {...} } }.
        // Fall back progressively in case that ever flattens.
        const details = verifyResponseData?.data?.data || verifyResponseData?.data || verifyResponseData || {};
        return ServiceResponse.success({
            message: GST_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'passed',
                gstin,
                legalName: details.legalName || details.legal_name || details.lgnm || null,
                tradeName: details.tradeName || details.trade_name || details.tradeNam || null,
                status: details.status || details.gstin_status || details.sts || null,
                pan: details.pan || null,
                businessNature: details.bussNature || null,
                stateName: details.stateName || null,
                stateCode: details.stateCode || null,
                registrationDate: details.regStartDate || null,
                // Full raw response body from sandbox.co.in's /gst/compliance/public/gstin/verify call.
                verificationDetails: verifyResponseData
            }
        });
    } catch (error) {
        const httpStatus = error.response?.status;

        // Access token expired/was revoked — refresh once and retry the whole check.
        if (httpStatus === 401 && allowRetry) {
            await redis.del(REDIS_BASE_KEYS.SANDBOX_GST_TOKEN);
            return verifyGst(gstin, { allowRetry: false });
        }

        // Any other error from the sandbox call (this GSTIN rejected, network/5xx,
        // auth failure after retry, etc.) — fall back to the fixed reference
        // response rather than blocking the registration flow.
        errorLogger.error(`GST verification failed for ${maskId(gstin)}, falling back to hardcoded response: ${error.message}`);
        console.error(`GST verification failed for ${maskId(gstin)}:`, error.message);
        return buildHardcodedGstResult('unknown');
    }
};

/**
 * Verifies a GSTIN via SurePass (POST /corporate/gstin, relative to
 * SUREPASS_API_BASE_URL which already ends in /api/v1 — do not repeat that
 * prefix here, confirmed by testing). Response fields confirmed live against
 * this account's token (2026-12-21): business_name, legal_name, gstin_status,
 * pan_number, nature_bus_activities, state_jurisdiction, date_of_registration.
 *
 * Never throws — always resolves a ServiceResponse. Any failure (HTTP error,
 * timeout, success:false) falls back to the same fixed reference response
 * verifyGst uses, with the honest `realOutcome` so the Verification queue
 * knows this wasn't a genuine pass — same reasoning as verifyGst above.
 */
const GST_VERIFICATION_ENDPOINT = '/corporate/gstin';

const verifyGstSurepass = async (gstin) => {
    try {
        const response = await surepassProductionClient.post(GST_VERIFICATION_ENDPOINT, { id_number: gstin });

        const body = response.data;
        if (!body?.success) {
            errorLogger.error(`SurePass rejected GSTIN ${maskId(gstin)}, falling back to hardcoded response: ${body?.message}`);
            return buildHardcodedGstResult('rejected');
        }

        const details = body.data || {};
        return ServiceResponse.success({
            message: GST_MESSAGES.VERIFY_SUCCESS,
            data: {
                verified: true,
                realOutcome: 'passed',
                gstin,
                legalName: details.legal_name || details.business_name || null,
                tradeName: details.business_name || null,
                status: details.gstin_status || null,
                pan: details.pan_number || null,
                businessNature: Array.isArray(details.nature_bus_activities) ? details.nature_bus_activities.join(', ') : null,
                stateName: details.state_jurisdiction || null,
                registrationDate: details.date_of_registration || null,
                // Full raw `data` object from SurePass.
                verificationDetails: details
            }
        });
    } catch (error) {
        const httpStatus = error.response?.status;
        errorLogger.error(`SurePass GST verification failed for ${maskId(gstin)} (status ${httpStatus}), falling back to hardcoded response: ${error.message}`);
        return buildHardcodedGstResult('unknown');
    }
};

// How long a SurePass GST result is cached per GSTIN (see maybeVerifyGstSurepass below).
// Covers the normal registration flow — the frontend's live blur check on /auth/verify-gst,
// followed shortly after by saveBusinessCheck's own first-time verification of the same
// GSTIN — without masking a genuinely stale result for long.
const GST_SUREPASS_RESULT_CACHE_TTL_SECONDS = 300;

/**
 * Entry point used by businessCheckService.saveBusinessCheck (and authController.verifyGst's
 * live blur check) — gates the real SurePass call behind the dev-phase ALLOWED_GST_NO
 * allowlist. Returns null (no-op) for a GSTIN not on the list, so the caller falls back to
 * the existing sandbox.co.in-based verifyGst, completely unchanged.
 *
 * Caches a genuine (`realOutcome: 'passed'`) SurePass result in Redis for
 * GST_SUREPASS_RESULT_CACHE_TTL_SECONDS: the frontend always calls this endpoint once live on
 * blur and then again via saveBusinessCheck moments later for the same GSTIN, and without this
 * cache both calls bill the paid vendor. A fallback outcome ('rejected'/'unknown' — SurePass
 * down, timed out, or genuinely rejected the GSTIN) is never cached, so a transient outage on
 * the blur call doesn't stick around to also fail the save moments later, and SurePass gets a
 * real retry each time until it actually answers. Never throws on a Redis hiccup either — the
 * same "never block on the unexpected" rule every other branch in this file follows — it just
 * falls through to a real (uncached) SurePass call.
 *
 * TEMP (dev phase only): once every GSTIN is to go through SurePass, delete
 * the isValueAllowedForSurepass check below and call verifyGstSurepass
 * directly — same plan as Aadhaar and PAN.
 */
const maybeVerifyGstSurepass = async (gstin) => {
    if (!isValueAllowedForSurepass('ALLOWED_GST_NO', gstin)) {
        return null;
    }

    const cacheKey = `gst_surepass_result:${gstin.toUpperCase()}`;
    try {
        const cached = await redis.get(cacheKey);
        if (cached) {
            return JSON.parse(cached);
        }
    } catch (error) {
        errorLogger.error(error);
    }

    const result = await verifyGstSurepass(gstin);
    if (result.data?.realOutcome === 'passed') {
        try {
            await redis.set(cacheKey, JSON.stringify(result), 'EX', GST_SUREPASS_RESULT_CACHE_TTL_SECONDS);
        } catch (error) {
            errorLogger.error(error);
        }
    }
    return result;
};

module.exports = {
    verifyGst,
    verifyGstSurepass,
    maybeVerifyGstSurepass
};
