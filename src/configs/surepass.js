const axios = require('axios');

/**
 * Shared SurePass client used by GST and PAN verification.
 *
 * Env vars (already present in .env):
 *   SUREPASS_API_BASE_URL     - e.g. https://kyc-api.surepass.app/api/v1
 *   SUREPASS_PRODUCTION_TOKEN - currently still holding the same sandbox value used
 *                             during dev-phase testing — swap only this var's value
 *                             when the real production key arrives, nothing else
 *                             needs to change.
 */
const surepassProductionClient = axios.create({
    baseURL: process.env.SUREPASS_API_BASE_URL,
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.SUREPASS_PRODUCTION_TOKEN}`,
        'Content-Type': 'application/json'
    }
});

/**
 * CIN verification client (see cinVerificationService.verifyCinSurepass) — production
 * access to SurePass's CIN/company-details endpoint isn't confirmed yet, so this runs
 * against their sandbox for now.
 *
 * Env vars (already present in .env):
 *   SUREPASS_API_SANDBOX_URL   - e.g. https://sandbox.surepass.io/api/v1
 *   SUREPASS_SANDBOX_KEY_PAN_CIN - sandbox JWT, scoped to PAN + CIN endpoints only
 *
 * The CIN endpoint path is identical in sandbox and production (POST
 * /corporate/company-details) — once production access is confirmed, just update
 * these two var *values* in .env to the production URL/token, no code change needed.
 */
const surepassSandboxClient = axios.create({
    baseURL: process.env.SUREPASS_API_SANDBOX_URL,
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.SUREPASS_SANDBOX_KEY_PAN_CIN}`,
        'Content-Type': 'application/json'
    }
});

module.exports = { surepassProductionClient, surepassSandboxClient };
