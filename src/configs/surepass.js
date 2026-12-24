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

module.exports = { surepassProductionClient };
