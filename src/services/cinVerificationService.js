'use strict';
const ServiceResponse = require('../utils/ServiceResponse');
const { CIN_MESSAGES } = require('../utils/constant');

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

module.exports = { verifyCin };
