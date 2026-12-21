const axios = require('axios');

/**
 * Shared SurePass clients — one axios instance per bearer token in use.
 *
 * Env vars (already present in .env):
 *   SUREPASS_API_BASE_URL   - e.g. https://kyc-api.surepass.app/api/v1
 *   SUREPASS_TOKEN          - the account's original/sandbox token (Aadhaar, and
 *                             GST once gstVerificationService.verifyGstSurepass is
 *                             rewired to use this instead of its own axios.post call)
 *   SUREPASS_PRODUCTION_TOKEN - a separate token used for PAN verification (see
 *                             panVerificationService.js). Currently still holding
 *                             the same sandbox value as SUREPASS_TOKEN — swap only
 *                             this var's value when the real production key arrives,
 *                             nothing else needs to change.
 */
const surepassClient = axios.create({
    baseURL: process.env.SUREPASS_API_BASE_URL,
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.SUREPASS_TOKEN}`,
        'Content-Type': 'application/json'
    }
});

const surepassProductionClient = axios.create({
    baseURL: process.env.SUREPASS_API_BASE_URL,
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.SUREPASS_PRODUCTION_TOKEN}`,
        'Content-Type': 'application/json'
    }
});

module.exports = { surepassClient, surepassProductionClient };
