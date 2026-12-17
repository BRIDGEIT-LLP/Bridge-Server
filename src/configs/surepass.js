const axios = require('axios');

/**
 * Shared SurePass client — one axios instance for every SurePass-backed check
 * (Aadhaar, PAN, CIN, and GST once gstVerificationService.verifyGstSurepass is
 * rewired to use this instead of its own ad-hoc axios.post calls).
 *
 * Env vars (already present in .env, used elsewhere in the account's SurePass
 * sandbox setup):
 *   SUREPASS_API_BASE_URL - e.g. https://kyc-api.surepass.app/api/v1
 *   SUREPASS_TOKEN        - bearer token from the SurePass dashboard
 */
const surepassClient = axios.create({
    baseURL: process.env.SUREPASS_API_BASE_URL,
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.SUREPASS_TOKEN}`,
        'Content-Type': 'application/json'
    }
});

module.exports = { surepassClient };
