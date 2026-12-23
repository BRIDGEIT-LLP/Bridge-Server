'use strict';

/**
 * While the app is still in development, real SurePass verification calls are
 * restricted to a fixed per-identifier allowlist (ALLOWED_AADHAAR_NO,
 * ALLOWED_PAN_NO, ALLOWED_GST_NO, ALLOWED_CIN_NO in .env — comma-separated,
 * exact values) — same reasoning as ALLOWED_MOBILE_NO for MSG91 SMS (see
 * otp.service.js): the app gets tested with lots of random/fake identifier
 * numbers that would otherwise burn real SurePass API calls or fail outright.
 * A number not on the list keeps today's behaviour (format check only, or the
 * existing sandbox.co.in flow for GST/CIN) — this only gates the *additional*
 * real SurePass call.
 */
const isValueAllowedForSurepass = (envVarName, value) => {
    const allowList = (process.env[envVarName] || '')
        .split(',')
        .map((v) => v.trim().toUpperCase())
        .filter(Boolean);
    return allowList.includes(String(value).trim().toUpperCase());
};

module.exports = { isValueAllowedForSurepass };
