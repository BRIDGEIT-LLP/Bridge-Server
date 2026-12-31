'use strict';
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const {
    validate,
    companyRegistrationSchema,
    verifyGstSchema,
    verifyCinSchema,
    verifyPanSchema,
    verifyOtpSchema,
    resendOtpSchema,
    updateContactSchema,
    refreshTokenSchema,
    loginSchema,
    loginOtpSchema,
    resetPasswordSchema,
    switchRoleSchema,
    requestRoleSwitchSchema
} = require('../validations/authValidation');
const authMiddleware = require('../middleware/authMiddleware');
const mfaMiddleware = require('../middleware/mfaMiddleware');
const authorize = require('../middleware/authorize');
const resetPasswordMiddleware = require('../middleware/resetPasswordMiddleware');
const { PERMISSIONS } = require('../utils/constant');


// Route for starting Company registration and generating OTPs
router.post('/company-registration', validate(companyRegistrationSchema), authController.companyRegistration);

// Route for checking a GSTIN — called by the frontend's Business-check step (onboarding,
// post-login) when the GST field loses focus, ahead of the full step submit. Now that
// verifyGstSurepass actually calls SurePass (a paid, billable call) instead of silently
// falling back, this can no longer be left public — its only caller is already
// authenticated at that point in onboarding, so authMiddleware costs nothing functionally.
router.post('/verify-gst', authMiddleware, authorize(PERMISSIONS.FILE.SAVE_KYC_INFO), validate(verifyGstSchema), authController.verifyGst);

// Route for checking a CIN — mirrors /verify-gst above, same reasoning.
router.post('/verify-cin', authMiddleware, authorize(PERMISSIONS.FILE.SAVE_KYC_INFO), validate(verifyCinSchema), authController.verifyCin);

// Route for checking a PAN — mirrors /verify-gst above (App Design S03: PAN is checked live
// with an inline result, same as CIN/GSTIN). Needs the caller's own name (SurePass's PAN
// Advanced request requires it), so authMiddleware isn't just cost-free here — it's required.
router.post('/verify-pan', authMiddleware, authorize(PERMISSIONS.FILE.SAVE_KYC_INFO), validate(verifyPanSchema), authController.verifyPan);

// Route for verifying a single channel OTP
router.post('/verify-otp', mfaMiddleware, authorize(PERMISSIONS.AUTH.VERIFY_OTP), validate(verifyOtpSchema), authController.verifyOtp);

// Route for resending an OTP for a channel
router.post('/resend-otp', mfaMiddleware, authorize(PERMISSIONS.AUTH.RESEND_OTP), validate(resendOtpSchema), authController.resendOtp);

// Route for reloading the saved application. Works with the full token (after both OTPs) and with the
// pre-verification token (while still on the verify step), so a closed browser can resume at any step.
router.get('/registration-state', (req, res, next) => {
    return req.cookies?.access_token ? authMiddleware(req, res, next) : mfaMiddleware(req, res, next);
}, authController.getRegistrationState);

// Route for correcting an unverified email / mobile on the verify step; re-issues the pre-MFA token and sends a fresh OTP
router.post('/update-contact', mfaMiddleware, authorize(PERMISSIONS.AUTH.RESEND_OTP), validate(updateContactSchema), authController.updateContact);

// Route for updating access tokens via refresh tokens
router.post('/refresh', validate(refreshTokenSchema), authController.updateAccessToken);

// Route for company login
router.post('/login', validate(loginSchema), authController.login);

// Route for one-time-code login (email or mobile number, no password). Issues the
// same pre-MFA token as /login and sends the OTP; /mfa/verify-otp completes sign-in.
router.post('/login/otp', validate(loginOtpSchema), authController.loginWithOtp);

// Route for triggering OTP (MFA) — guarded by the pre-MFA token, not the app token
router.post('/mfa/trigger-otp', mfaMiddleware, authorize(PERMISSIONS.AUTH.MFA_TRIGGER_OTP), authController.triggerOtp);

router.post('/mfa/verify-otp', mfaMiddleware, authorize(PERMISSIONS.AUTH.MFA_VERIFY_OTP), authController.verifyMfaOtp);

router.post('/mfa/resend-otp', mfaMiddleware, authorize(PERMISSIONS.AUTH.MFA_RESEND_OTP), authController.resendMfaOtp);

router.post('/reset-password/trigger-otp', authController.resetPasswordTriggerOtp);

router.post('/reset-password/verify-otp', authController.resetPasswordVerifyOtp);

router.post('/reset-password', resetPasswordMiddleware, validate(resetPasswordSchema), authController.resetPassword);

// Fetch the target role's filled/unfilled registration fields. Read-only —
// does not insert into company_user_role.
router.get('/switch-role-details', authMiddleware, authorize(PERMISSIONS.AUTH.SWITCH_ROLE), validate(switchRoleSchema, 'query'), authController.getSwitchRoleDetails);

// Save target-role profile fields and create a pending company_user_role
// with is_profile_completed=true so an admin can approve or reject it.
router.post('/request-role-switch', authMiddleware, authorize(PERMISSIONS.AUTH.SWITCH_ROLE), validate(requestRoleSwitchSchema), authController.requestRoleSwitch);

// Switch the active session into an already-approved role (re-issues tokens).
router.post('/switch-role', authMiddleware, authorize(PERMISSIONS.AUTH.SWITCH_ROLE), validate(switchRoleSchema), authController.switchRole);

module.exports = router;
