const OTP_MESSAGES = {
    SUCCESS: 'OTP is sent over email and phone number',
    EMAIL_VALIDATION_FAILED: 'Invalid email format',
    PHONE_NUMBER_VALIDATION_FAILED: 'Invalid phone number format',
    BLOCKED: "Too many attempts. Blocked for 1 hour",
    RESEND_TIMER: "Please wait 60 seconds before resend",
    MAX_RESEND: "Maximum resend attempts reached",
    OTP_GENERATION_FAILED: 'Error encountered while generating and sending OTP.',
    OTP_VERIFICATION_FAILED: 'Error encountered while verifying OTP.',
    OTP_VERIFY_SUCCESS: "OTP verified successfully",
    OTP_SEND_SUCCESS: "OTP sent successfully",
    OTP_SEND_FAILED: "failed to send OTP"
};

const OTP_PURPOSE = {
    REGISTRATION: 'registration',
    LOGIN_MFA: 'login_mfa',
    ADMIN_MFA: 'admin_mfa',
    RESET_PASSWORD: 'reset_password'
};

const REGISTRATION_MESSAGES = {
    COMPANY_CREATION_FAILED: 'Error encountered while creating company.',
    REGISTRATION_SUCCESS: 'Registration successful'
};

const GST_MESSAGES = {
    INVALID_FORMAT: 'gstin must be a valid 15-character GSTIN',
    VERIFY_SUCCESS: 'GSTIN verified successfully',
    VERIFY_FAILED: 'GSTIN could not be verified. Please check the number and try again.',
    NOT_VERIFIED_FOR_REGISTRATION: 'GSTIN could not be verified. Company registration cannot proceed.',
    VERIFICATION_SERVICE_ERROR: 'Error encountered while verifying GSTIN. Please try again.',
    ALREADY_SET: 'GST Number cannot be changed once it has been saved.'
};

const CIN_MESSAGES = {
    INVALID_FORMAT: 'cin must be a valid 21-character CIN',
    VERIFY_SUCCESS: 'CIN verified successfully',
    VERIFY_FAILED: 'CIN could not be verified. Please check the number and try again.',
    NOT_VERIFIED_FOR_REGISTRATION: 'CIN could not be verified. Company registration cannot proceed.',
    VERIFICATION_SERVICE_ERROR: 'Error encountered while verifying CIN. Please try again.',
    ALREADY_SET: 'CIN Number cannot be changed once it has been saved.'
};

const BUSINESS_CHECK_MESSAGES = {
    SAVED: 'Business details saved successfully',
    FETCHED: 'Business details fetched successfully',
    FETCH_FAILED: 'Could not fetch business details. Please try again.',
    SAVE_FAILED: 'Could not save business details. Please try again.',
    INVALID_PAN: 'pan_number must be 5 letters, 4 digits, then 1 letter (e.g. ABCDE1234F)',
    PAN_LOCKED: 'PAN has already been approved and cannot be changed.',
    ROLE_NOT_SUPPORTED: 'Business check is not available for this role.',
    B2B_NOT_VERIFIED: 'GST and CIN must be verified at registration before continuing.'
};

// Registration steps whose "Save as draft" is stored server-side, and where a signed-in user resumes.
const DRAFT_STEPS = ['business', 'profile', 'intent', 'documents', 'review'];
const DRAFT_STEP_ROUTES = {
    business: '/registration/business-check',
    profile: '/registration/complete-profile',
    intent: '/registration/intent',
    documents: '/registration/document-upload',
    review: '/registration/review'
};
const DRAFT_MESSAGES = {
    INVALID_STEP: `step must be one of: ${DRAFT_STEPS.join(', ')}`,
    SAVED: 'Draft saved successfully'
};

const AUTH_MESSAGES = {
    ACCESS_TOKEN_UNAUTHORIZED: 'Unauthorized: No access token provided',
    FORBIDDEN: 'Forbidden',
    INVALID_CREDENTIALS: 'Invalid email or password',
    ACCESS_TOKEN_EXPIRED: 'Unauthorized: Access token has expired',
    UNAUTHORIZED: 'Unauthorized',
    TOKEN_REFRESH_SUCCESS: 'Token refreshed successfully',
    TOKEN_REFRESH_FAILED: 'Error encountered while refreshing token',
    LOGIN_SUCCESS: 'Login successful',
    LOGIN_FAILED: 'Error encountered while logging in',
    PASSWORD_RESET_SUCCESS: 'Password updated successfully',
    PASSWORD_RESET_FAILED: 'Error encountered while updating password'
};

const ROLE_FIELD_METADATA_MESSAGES = {
    CREATE_SUCCESS: 'Role field metadata created successfully',
    UPDATE_SUCCESS: 'Role field metadata updated successfully',
    DELETE_SUCCESS: 'Role field metadata deleted successfully',
    NOT_FOUND: 'Role field metadata not found',
    DUPLICATE_FIELD: 'Field already exists for this role and source table',
    INVALID_ROLE: 'Specified role does not exist',
    FETCH_FAILED: 'Error encountered while fetching role field metadata',
    CREATE_FAILED: 'Error encountered while creating role field metadata',
    UPDATE_FAILED: 'Error encountered while updating role field metadata',
    DELETE_FAILED: 'Error encountered while deleting role field metadata'
};

const USER_MESSAGES = {
    CREATE_SUCCESS: 'User profile created successfully',
    CREATE_FAILED: 'Error encountered while creating user profile',
    UPDATE_SUCCESS: 'User profile updated successfully',
    UPDATE_FAILED: 'Error encountered while updating user profile',
    EMAIL_ALREADY_EXISTS: 'A user with this email already exists',
    MOBILE_ALREADY_EXISTS: 'A user with this mobile number already exists',
    ROLE_NOT_FOUND: 'Company role not found for this account',
    PROFILE_NOT_COMPLETED: 'Profile for the switching role is not completed.',
    PROFILE_PENDING_APPROVAL: 'Profile for the switching role is still pending approval.',
    PROFILE_REJECTED: 'Profile for the switching role has been rejected.',
    VALIDATION_FAILED: 'Validation failed for the submitted fields',
    USER_LISTING_FAILURE: 'Error encountered while fetching user list',
    USER_LISTING_SUCCESS: 'User list fetched successfully',
    SWITCHED_ROLE_LISTING_SUCCESS: 'Users with switched roles fetched successfully',
    SWITCHED_ROLE_LISTING_FAILURE: 'Error encountered while fetching users with switched roles',
    USER_NOT_FOUND: 'User not found',
    SEARCH_QUERY_REQUIRED: 'q query parameter is required and must be a non-empty string',
    SEARCH_SUCCESS: 'User search results fetched successfully',
    SEARCH_FAILED: 'Error encountered while searching users',
    USER_ID_REQUIRED: 'userId query parameter is required and must be a valid UUID',
    COMPANY_ID_REQUIRED: 'companyId query parameter is required and must be a valid UUID',
    ROLE_ID_REQUIRED: 'roleId query parameter is required and must be a positive integer',
    ROLE_DETAILS_SUCCESS: 'User role details fetched successfully',
    ROLE_DETAILS_FAILED: 'Error encountered while fetching user role details'
};

const LOGIN_MESSAGES = {
    INVALID_CREDENTIALS: 'Invalid Credentials',
    VALID_CREDENTIALS: 'Logged in successfully',
    USER_NOT_FOUND: 'User not found',
    // Same text whether or not the account exists, so the endpoint can't be used to
    // discover which emails / mobile numbers are registered.
    OTP_LOGIN_SENT: 'If an account exists for this email or mobile number, a verification code has been sent.'
};

const KYC_MESSAGES = {
    FETCH_SUCCESS: 'Fetched KYC documents successfully',
    FETCH_FAILED: 'Error encountered while fetching KYC documents',
    KYC_LISTING_SUCCESS: 'KYC documents fetched successfully',
    KYC_LISTING_FAILED: 'Error encountered while fetching KYC documents',
    DOCUMENT_ACTION_SUCCESS: 'KYC document status updated successfully',
    DOCUMENT_ACTION_FAILED: 'Error encountered while updating KYC document status',
    REVIEW_ACTION_SUCCESS: 'KYC review status updated successfully',
    REVIEW_ACTION_FAILED: 'Error encountered while updating KYC review status',
    DOCUMENT_NOT_FOUND: 'KYC document not found',
    DUPLICATE_SUBMISSION: 'This document was already submitted. Please refresh and try again.',
    EMPTY_PAYLOAD: 'Send at least one KYC document.',
    REQUIREMENTS_FETCHED: 'KYC requirements fetched successfully',
    ROLE_NOT_SUPPORTED: 'KYC documents are not available for this role.',
    INVALID_DOC_TYPE: (type) => `${type} is not a KYC document for your role.`,
    FILE_REQUIRED: (type, side) => `${type}: the ${side} file is required.`,
    NUMBER_REQUIRED: (type) => `${type}: the document number is required.`,
    NUMBER_INVALID: (type) => `${type}: the document number is not valid.`,
    PAN_MISMATCH: 'PAN number does not match the one entered on the Business step.',
    IDENTIFIER_MISSING: (type) => `${type}: no verified number is on record for your company yet.`,
};

const ENCRYPT_DECRYPT_MESSAGES = {
    ENCRYPT_FAILED: 'Error encountered while encrypting data',
    DECRYPT_FAILED: 'Error encountered while decrypting data',
    ENCRYPT_SUCCESS: 'Data encrypted successfully',
    DECRYPT_SUCCESS: 'Data decrypted successfully'
};

const ADMIN_MESSAGES = {
    INVALID_CREDENTIALS: 'Invalid Credentials',
    LOGIN_SUCCESS: 'Logged in successfully',
    LOGIN_FAILED: 'Error encountered while logging in'
};

const ADMIN_MANAGEMENT_MESSAGES = {
    CREATE_SUCCESS: 'Admin created successfully',
    CREATE_FAILED: 'Error encountered while creating admin',
    UPDATE_SUCCESS: 'Admin updated successfully',
    UPDATE_FAILED: 'Error encountered while updating admin',
    DELETE_SUCCESS: 'Admin deleted successfully',
    DELETE_FAILED: 'Error encountered while deleting admin',
    SUSPEND_SUCCESS: 'Admin suspended successfully',
    SUSPEND_FAILED: 'Error encountered while suspending admin',
    ACTIVATE_SUCCESS: 'Admin activated successfully',
    ACTIVATE_FAILED: 'Error encountered while activating admin',
    LIST_SUCCESS: 'Admin list fetched successfully',
    LIST_FAILED: 'Error encountered while fetching admin list',
    DETAIL_SUCCESS: 'Admin details fetched successfully',
    DETAIL_FAILED: 'Error encountered while fetching admin details',
    NOT_FOUND: 'Admin not found',
    EMAIL_ALREADY_EXISTS: 'An admin with this email already exists',
    CANNOT_SELF_ACTION: 'You cannot perform this action on your own account',
    ALREADY_DELETED: 'Admin is already deleted',
    ALREADY_SUSPENDED: 'Admin is already suspended',
    ALREADY_ACTIVE: 'Admin is already active',
    CANNOT_ACTION_DELETED: 'Cannot perform this action on a deleted admin',
    INVALID_ROLE: 'Only ADMIN role accounts can be managed through this endpoint',
    ACCOUNT_SUSPENDED: 'Your admin account has been suspended. Please contact a super admin.'
};

// ── Admin Profile (self-service) ──────────────────────────────────────────────
const ADMIN_PROFILE_MESSAGES = {
    FETCH_SUCCESS: 'Admin profile retrieved successfully',
    FETCH_FAILED: 'Error encountered while fetching admin profile',
    UPDATE_SUCCESS: 'Admin profile updated successfully',
    UPDATE_FAILED: 'Error encountered while updating admin profile',
    NOT_FOUND: 'Admin profile not found',
    NO_CHANGES: 'No valid fields provided for update'
};

const MATCHING_MESSAGES = {
    MATCH_SUCCESS: 'Matches retrieved successfully',
    MATCH_FAILED: 'Error encountered while retrieving matches',
    PROFILE_NOT_FOUND: 'Profile not found',
    NO_MATCHES_FOUND: 'No matching profiles found'
};

const SESSION_MESSAGES = {
    SESSION_LISTING_SUCCESS: 'Active sessions fetched successfully',
    SESSION_LISTING_FAILED: 'Failed to fetch active sessions',
    SESSION_REVOKE_SUCCESS: 'Session revoked successfully',
    SESSION_REVOKE_FAILED: 'Failed to revoke session',
    SESSION_NOT_FOUND: 'Session not found',
    LOGOUT_ALL_SUCCESS: 'All sessions revoked. Please log in again.',
    LOGOUT_ALL_FAILED: 'Failed to revoke all sessions',
    LOGOUT_SUCCESS: 'Logged out successfully',
    LOGOUT_FAILED: 'Failed to log out',
    SESSION_CREATE_SUCCESS: 'Session created successfully',
    SESSION_CREATE_FAILED: 'Failed to create session',
    SESSION_LIMIT_REACHED: 'Maximum number of active devices reached. Please choose a device to log out.',
    SESSION_SELECTION_REQUIRED: 'Please select at least one device to log out.',
    SESSION_SELECTION_INVALID: 'One or more selected sessions are invalid or do not belong to you.'
};

const ADMIN_CONFIG_MESSAGES = {
    CONFIG_FETCH_SUCCESS: 'OTP configuration fetched successfully',
    CONFIG_FETCH_FAILED: 'Error encountered while fetching OTP configuration',
    CONFIG_UPDATE_SUCCESS: 'OTP configuration updated successfully',
    CONFIG_UPDATE_FAILED: 'Error encountered while updating OTP configuration',
    CONFIG_RESET_SUCCESS: 'OTP configuration reset to defaults successfully',
    CONFIG_RESET_FAILED: 'Error encountered while resetting OTP configuration'
};

const DASHBOARD_MESSAGES = {
    FETCH_SUCCESS: 'Dashboard data fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching dashboard data',
    USER_NOT_FOUND: 'User dashboard profile not found'
};

const S3_FILE_TYPE = {
    PROFILE: 'profile',
    KYC: 'kyc',
    CHAT: 'chat',
    VAULT: 'vault',
    INTRO_VIDEO: 'intro-video'
};

const CHANNEL_TYPE = {
    EMAIL: 'EMAIL',
    PHONE: 'PHONE'
};

const EMAIL_PROVIDERS = {
    SES: 'ses',
    TWILIO: 'twilio'
};

const DEFAULT_EMAIL_PROVIDER = EMAIL_PROVIDERS.SES;
const DEFAULT_EMAIL_FROM_NAME = 'Bridge Support';

// Values of email_template.template_key
const EMAIL_TEMPLATE_KEYS = {
    REGISTRATION_EMAIL_OTP: 'REGISTRATION_EMAIL_OTP',
    LOGIN_EMAIL_OTP: 'LOGIN_EMAIL_OTP',
    FORGET_PASSWORD_EMAIL_OTP: 'FORGET_PASSWORD_EMAIL_OTP',
    ADMIN_LOGIN_OTP: 'ADMIN_LOGIN_OTP',
    REGISTRATION_WELCOME: 'REGISTRATION_WELCOME'
};

// Every document type stored in kyc_info (these go to the kyc/ S3 folder and show in KYC review).
const KYC_DOC_TYPES = ['AADHAAR', 'PAN', 'GST_CERTIFICATE', 'INCORPORATION_CERTIFICATE', 'PITCH_DECK'];

// Documents each role must have uploaded (file attached) before the company counts as KYC-uploaded.
// Mirrors the registration "Documents" step. Keys are company_role_master.role_code.
const KYC_REQUIRED_DOCS = {
    B2B: ['GST_CERTIFICATE', 'INCORPORATION_CERTIFICATE', 'PAN'],
    STARTUP: ['PAN', 'AADHAAR', 'INCORPORATION_CERTIFICATE', 'PITCH_DECK'],
    INVESTOR: ['PAN', 'AADHAAR']
};

// Document types whose number is the company's own verified identifier, not something typed per upload.
const KYC_COMPANY_NUMBER_FIELD = {
    GST_CERTIFICATE: 'gst_number',
    INCORPORATION_CERTIFICATE: 'cin_number'
};

// What the Documents step shows for each document type. 'numberSource': 'user' = typed by the user
// (PAN comes from the Business step), 'company' = the company's verified GSTIN/CIN, 'none' = no number.
const IMAGE_MIME = ['image/png', 'image/jpeg'];
const KYC_DOC_SPECS = {
    PAN: { label: 'PAN card', numberLabel: 'PAN number', numberSource: 'user', sides: ['front'], mimeTypes: [...IMAGE_MIME, 'application/pdf'], maxSizeMB: 10 },
    AADHAAR: { label: 'Aadhaar card', numberLabel: 'Aadhaar number', numberSource: 'user', sides: ['front', 'back'], mimeTypes: [...IMAGE_MIME, 'application/pdf'], maxSizeMB: 10 },
    GST_CERTIFICATE: { label: 'GST registration certificate', numberLabel: 'GSTIN', numberSource: 'company', sides: ['front'], mimeTypes: [...IMAGE_MIME, 'application/pdf'], maxSizeMB: 10 },
    INCORPORATION_CERTIFICATE: { label: 'Certificate of incorporation', numberLabel: 'CIN', numberSource: 'company', sides: ['front'], mimeTypes: [...IMAGE_MIME, 'application/pdf'], maxSizeMB: 10 },
    PITCH_DECK: { label: 'Pitch deck', numberLabel: null, numberSource: 'none', sides: ['front'], mimeTypes: ['application/pdf'], maxSizeMB: 20 }
};
// Role-specific wording for the same document.
const KYC_DOC_LABEL_OVERRIDES = { B2B: { PAN: { label: 'Company PAN card', numberLabel: 'Company PAN number' } } };

const DEFAULT_KYC_VERIFICATION_APPROVAL_TIME = 24;

const KYC_STATUS = {
    PENDING: 'Pending',
    REJECTED: 'Rejected',
    APPROVED: 'Approved'
};

// Per-check result shown on the admin Verification queue (FRD §12.5). 'check' is distinct
// from 'failed': the automated compare found a difference worth a human look, not a hard
// mismatch (e.g. a GSTIN/MCA name that differs only by a middle name or spacing).
const VERIFICATION_STATUS = {
    NOT_NEEDED: 'not_needed',
    WAITING: 'waiting',
    PASSED: 'passed',
    FAILED: 'failed',
    CHECK: 'check'
};

// Predefined reasons for the Verification queue's reject dropdown (FRD §12.5, §4.7).
// Keep in sync with Bridge-Web's VERIFICATION_REJECTION_REASONS.
const VERIFICATION_REJECTION_REASONS = [
    { code: 'GSTIN_CANCELLED', label: 'GSTIN cancelled or inactive' },
    { code: 'NAME_MISMATCH', label: 'Name does not match GST/MCA/PAN records' },
    { code: 'DOCUMENT_UNCLEAR', label: 'Document illegible or incomplete' },
    { code: 'DOCUMENT_EXPIRED', label: 'Document expired' },
    { code: 'INFORMATION_INCOMPLETE', label: 'Required information missing' },
    { code: 'SUSPECTED_FRAUD', label: 'Suspected fraud' },
    { code: 'OTHER', label: 'Other' }
];

const VERIFICATION_QUEUE_MESSAGES = {
    LIST_SUCCESS: 'Verification queue fetched successfully.',
    LIST_FAILED: 'Error encountered while fetching the verification queue.',
    DETAIL_SUCCESS: 'Applicant details fetched successfully.',
    DETAIL_FAILED: 'Error encountered while fetching applicant details.',
    NOT_FOUND: 'Applicant not found.'
};

const REDIRECT_ROUTES = {
    REGISTRATION: {
        COMPANY_REGISTRATION: '/registration',
        VERIFY_COMPANY_ACCOUNT: '/registration/verify-account',
        BUILD_USER_PROFILE: '/registration/complete-profile',
        UPLOAD_KYC_DOCUMENTS: '/registration/document-upload',
        PENDING_KYC_APPROVAL: '/registration/verification-status',
    },
    DASHBOARD: {
        DASHBOARD: '/dashboard',
        CONNECTIONS: '/dashboard/connections',
        DEAL_ROOM: '/dashboard/deal-room',
        EXPLORE: '/dashboard/explore'
    },
    AUTH: {
        LOGIN: '/login'
    }
};

const ROLES = {
    USER: ['STARTUP', 'INVESTOR', 'B2B'],
    ADMIN: ['ADMIN'],
    SUPER_ADMIN: ['SUPER_ADMIN']
};

const USER_ROLES_CODE = {
    STARTUP: 'STARTUP',
    INVESTOR: 'INVESTOR',
    B2B: 'B2B'
};

const ADMIN_ROLES_CODE = {
    ADMIN: 'ADMIN',
    SUPER_ADMIN: 'SUPER_ADMIN'
};

const USER_TYPES = {
    'B2B': 'USER',
    'INVESTOR': 'USER',
    'STARTUP': 'USER',
    'ADMIN': 'ADMIN',
    'SUPER_ADMIN': 'SUPER_ADMIN'
};

const USER_TYPE_VALUES = {
    USER: 'USER',
    ADMIN: 'ADMIN',
    SUPER_ADMIN: 'SUPER_ADMIN'
};

const ADMIN_USER_TYPES = [USER_TYPE_VALUES.ADMIN, USER_TYPE_VALUES.SUPER_ADMIN];

const ADMIN_STATUS = {
    ACTIVE: 'ACTIVE',
    SUSPENDED: 'SUSPENDED'
};

const ADMIN_ACTIVITY_ACTIONS = {
    CREATED: 'CREATED',
    UPDATED: 'UPDATED',
    DELETED: 'DELETED',
    SUSPENDED: 'SUSPENDED',
    ACTIVATED: 'ACTIVATED',
    PERMISSIONS_UPDATED: 'PERMISSIONS_UPDATED',
    INTRODUCTION_OUTCOME_UPDATED: 'INTRODUCTION_OUTCOME_UPDATED',
    MATCHING_EXPORTED: 'MATCHING_EXPORTED'
};

// Keys for per-admin feature permissions (stored in admin_permission table).
// These are the checkbox options shown on the admin creation / edit screen.
// Add new keys here when new admin-facing modules are introduced.
const ADMIN_PERMISSION_KEYS = {
    KYC_REVIEW: 'KYC_REVIEW',
    FAQ_MANAGEMENT: 'FAQ_MANAGEMENT',
    USER_MANAGEMENT: 'USER_MANAGEMENT'
};

// ── Permissions ──────────────────────────────────────────────────────────────
// Keys are namespaced MODULE.ACTION and must match permission_master.permission_key
// (see src/seed_data/PermissionMaster.sql, the source of truth for the catalog).
// This object only gives routes a typo-safe reference to those same key strings —
// which roles get which permission still comes entirely from role_permission_map via Redis.
const PERMISSIONS = {
    AUTH: {
        VERIFY_OTP: 'AUTH.VERIFY_OTP',
        RESEND_OTP: 'AUTH.RESEND_OTP',
        MFA_TRIGGER_OTP: 'AUTH.MFA_TRIGGER_OTP',
        MFA_VERIFY_OTP: 'AUTH.MFA_VERIFY_OTP',
        MFA_RESEND_OTP: 'AUTH.MFA_RESEND_OTP',
        SWITCH_ROLE: 'AUTH.SWITCH_ROLE'
    },
    USER: {
        BUILD_PROFILE: 'USER.BUILD_PROFILE',
        VIEW_PROFILE: 'USER.VIEW_PROFILE',
        UPDATE_PROFILE: 'USER.UPDATE_PROFILE',
        SEARCH: 'USER.SEARCH',
        VIEW_ROLE_DETAILS: 'USER.VIEW_ROLE_DETAILS',
        VIEW_DASHBOARD: 'USER.VIEW_DASHBOARD'
    },
    FILE: {
        SCAN_IMAGE: 'FILE.SCAN_IMAGE',
        SCAN_DOCUMENT: 'FILE.SCAN_DOCUMENT',
        SCAN_VIDEO: 'FILE.SCAN_VIDEO',
        VIDEO_URL: 'FILE.VIDEO_URL',
        SAVE_KYC_INFO: 'FILE.SAVE_KYC_INFO',
        PREVIEW: 'FILE.PREVIEW',
        GET_KYC_DOCS: 'FILE.GET_KYC_DOCS'
    },
    MATCHING: {
        VIEW_PROFILES: 'MATCHING.VIEW_PROFILES'
    },
    SUBSCRIPTION: {
        VIEW_PLANS: 'SUBSCRIPTION.VIEW_PLANS',
        SELECT_PLAN: 'SUBSCRIPTION.SELECT_PLAN',
        VIEW_MY_SUBSCRIPTION: 'SUBSCRIPTION.VIEW_MY_SUBSCRIPTION',
        VIEW_INVOICES: 'SUBSCRIPTION.VIEW_INVOICES',
        CANCEL_SUBSCRIPTION: 'SUBSCRIPTION.CANCEL_SUBSCRIPTION',
        VIEW_REFERRAL: 'SUBSCRIPTION.VIEW_REFERRAL',
        LOG_PAYWALL_PROMPT: 'SUBSCRIPTION.LOG_PAYWALL_PROMPT'
    },
    NOTIFICATION: {
        VIEW: 'NOTIFICATION.VIEW',
        MARK_READ: 'NOTIFICATION.MARK_READ',
        VIEW_PREFERENCES: 'NOTIFICATION.VIEW_PREFERENCES',
        UPDATE_PREFERENCES: 'NOTIFICATION.UPDATE_PREFERENCES'
    },
    CONNECTION: {
        SEND_REQUEST: 'CONNECTION.SEND_REQUEST',
        CHANGE_STATUS: 'CONNECTION.CHANGE_STATUS',
        VIEW_SENT: 'CONNECTION.VIEW_SENT',
        VIEW_RECEIVED: 'CONNECTION.VIEW_RECEIVED'
    },
    SESSION: {
        VIEW_ACTIVE: 'SESSION.VIEW_ACTIVE',
        VIEW_LIMIT_STATUS: 'SESSION.VIEW_LIMIT_STATUS',
        LOGOUT: 'SESSION.LOGOUT',
        LOGOUT_ALL: 'SESSION.LOGOUT_ALL',
        REVOKE_SELECTED: 'SESSION.REVOKE_SELECTED',
        REVOKE: 'SESSION.REVOKE'
    },
    MEETING: {
        CREATE: 'MEETING.CREATE',
        VIEW_UPCOMING: 'MEETING.VIEW_UPCOMING',
        VIEW_DETAIL: 'MEETING.VIEW_DETAIL',
        VIEW_LIST: 'MEETING.VIEW_LIST',
        UPDATE: 'MEETING.UPDATE'
    },
    CHAT: {
        VIEW_MESSAGES: 'CHAT.VIEW_MESSAGES',
        MARK_READ: 'CHAT.MARK_READ',
        UPLOAD_MEDIA: 'CHAT.UPLOAD_MEDIA',
        VIEW_SHARED_FILES: 'CHAT.VIEW_SHARED_FILES',
        VIEW_MEDIA: 'CHAT.VIEW_MEDIA'
    },
    FAQ: {
        VIEW: 'FAQ.VIEW'
    },
    DEAL_ROOM: {
        VIEW_LIST: 'DEAL_ROOM.VIEW_LIST',
        CLOSE: 'DEAL_ROOM.CLOSE',
        ARCHIVE: 'DEAL_ROOM.ARCHIVE',
        UNARCHIVE: 'DEAL_ROOM.UNARCHIVE',
        VIEW_PENDING_STAGE_REQUEST: 'DEAL_ROOM.VIEW_PENDING_STAGE_REQUEST',
        EXPORT: 'DEAL_ROOM.EXPORT'
    },
    DEAL_ROOM_TERM_SHEET: {
        VIEW_CURRENT: 'DEAL_ROOM_TERM_SHEET.VIEW_CURRENT',
        VIEW_HISTORY: 'DEAL_ROOM_TERM_SHEET.VIEW_HISTORY'
    },
    DEAL_ROOM_OFFER: {
        VIEW_THREAD: 'DEAL_ROOM_OFFER.VIEW_THREAD',
        VIEW_ALL: 'DEAL_ROOM_OFFER.VIEW_ALL',
        VIEW_CURRENT: 'DEAL_ROOM_OFFER.VIEW_CURRENT',
        VIEW_DRAFT: 'DEAL_ROOM_OFFER.VIEW_DRAFT'
    },
    ADMIN_AUTH: {
        MFA_TRIGGER_OTP: 'ADMIN_AUTH.MFA_TRIGGER_OTP',
        MFA_VERIFY_OTP: 'ADMIN_AUTH.MFA_VERIFY_OTP',
        MFA_RESEND_OTP: 'ADMIN_AUTH.MFA_RESEND_OTP'
    },
    ADMIN_USER: {
        LIST: 'ADMIN_USER.LIST',
        VIEW_DETAIL: 'ADMIN_USER.VIEW_DETAIL',
        VIEW_KYC_DOCS: 'ADMIN_USER.VIEW_KYC_DOCS',
        SUSPENSION_ACTION: 'ADMIN_USER.SUSPENSION_ACTION',
        SWITCH_ROLE_ACTION: 'ADMIN_USER.SWITCH_ROLE_ACTION',
        SWITCHED_ROLE_LIST: 'ADMIN_USER.SWITCHED_ROLE_LIST'
    },
    ADMIN_SUBSCRIPTION: {
        LIST: 'ADMIN_SUBSCRIPTION.LIST',
        VIEW_REVENUE: 'ADMIN_SUBSCRIPTION.VIEW_REVENUE',
        ACTIVATE: 'ADMIN_SUBSCRIPTION.ACTIVATE',
        EXTEND_TRIAL: 'ADMIN_SUBSCRIPTION.EXTEND_TRIAL',
        MANAGE_REFERRAL_CREDIT: 'ADMIN_SUBSCRIPTION.MANAGE_REFERRAL_CREDIT'
    },
    ADMIN_KYC: {
        DOCUMENT_ACTION: 'ADMIN_KYC.DOCUMENT_ACTION',
        REVIEW_ACTION: 'ADMIN_KYC.REVIEW_ACTION'
    },
    ADMIN_USER_LIMIT: {
        VIEW: 'ADMIN_USER_LIMIT.VIEW',
        UPDATE: 'ADMIN_USER_LIMIT.UPDATE'
    },
    ADMIN_MATCHING: {
        EXPORT: 'ADMIN_MATCHING.EXPORT'
    },
    ADMIN_INTRODUCTION: {
        LIST: 'ADMIN_INTRODUCTION.LIST',
        UPDATE_OUTCOME: 'ADMIN_INTRODUCTION.UPDATE_OUTCOME'
    },
    ADMIN_FAQ: {
        LIST: 'ADMIN_FAQ.LIST',
        CREATE: 'ADMIN_FAQ.CREATE',
        UPDATE: 'ADMIN_FAQ.UPDATE'
    },
    ADMIN_CONFIG: {
        VIEW_OTP_CONFIG: 'ADMIN_CONFIG.VIEW_OTP_CONFIG',
        UPDATE_OTP_CONFIG: 'ADMIN_CONFIG.UPDATE_OTP_CONFIG',
        RESET_OTP_CONFIG: 'ADMIN_CONFIG.RESET_OTP_CONFIG'
    },
    ADMIN_MANAGEMENT: {
        LIST: 'ADMIN_MANAGEMENT.LIST',
        VIEW: 'ADMIN_MANAGEMENT.VIEW',
        CREATE: 'ADMIN_MANAGEMENT.CREATE',
        UPDATE: 'ADMIN_MANAGEMENT.UPDATE',
        DELETE: 'ADMIN_MANAGEMENT.DELETE',
        SUSPEND: 'ADMIN_MANAGEMENT.SUSPEND',
        ACTIVATE: 'ADMIN_MANAGEMENT.ACTIVATE'
    },
    ADMIN_DASHBOARD: {
        VIEW: 'ADMIN_DASHBOARD.VIEW'
    },
    SUPER_ADMIN_DASHBOARD: {
        VIEW: 'SUPER_ADMIN_DASHBOARD.VIEW'
    }
};

const TOKEN_TYPES = {
    AUTH_ACCESS_TOKEN: 'AUTH_ACCESS_TOKEN',
    AUTH_REFRESH_ACCESS_TOKEN: 'REFRESH_ACCESS_TOKEN',
    RESET_PASSWORD_ACCESS_TOKEN: 'RESET_PASSWORD_ACCESS_TOKEN',
    MFA_ACCESS_TOKEN: 'MFA_ACCESS_TOKEN'
};

const CONNECTION_VALID_TRANSITIONS = {
    Viewed:    ['Pending'],
    Accepted:  ['Pending', 'Viewed', 'Deferred'],
    Declined:  ['Pending', 'Viewed', 'Deferred'],
    Deferred:  ['Pending', 'Viewed'],
    Withdrawn: ['Pending', 'Viewed', 'Deferred']
};

const CONNECTION_STATUS = {
    PENDING: 'Pending',
    VIEWED: 'Viewed',
    ACCEPTED: 'Accepted',
    DECLINED: 'Declined',
    DEFERRED: 'Deferred',
    WITHDRAWN: 'Withdrawn',
    EXPIRED: 'Expired'
};

// Statuses that still occupy the role-pair and must block a new request.
const CONNECTION_BLOCKING_STATUSES = [
    CONNECTION_STATUS.PENDING,
    CONNECTION_STATUS.VIEWED,
    CONNECTION_STATUS.ACCEPTED,
    CONNECTION_STATUS.DEFERRED
];

// Terminal statuses that free the role-pair so the requester can send again.
const CONNECTION_REOPENABLE_STATUSES = [
    CONNECTION_STATUS.DECLINED,
    CONNECTION_STATUS.WITHDRAWN,
    CONNECTION_STATUS.EXPIRED
];

const SUBSCRIPTION_MESSAGES = {
    NO_ACTIVE_SUBSCRIPTION: 'Access denied: No active subscription found',
    SUBSCRIPTION_EXPIRED: 'Access denied: Your subscription has expired',
    SUBSCRIPTION_CHECK_FAILED: 'Error encountered while verifying subscription',
    SUBSCRIPTION_FETCH_FAILED: 'Error encountered while fetching subscription',
    SUBSCRIPTION_FETCH_SUCCESS: 'Subscription fetched successfully'
};

const CONNECTION_REQUEST_LIMITS = {
    FREE: 3,
    PREMIUM: 50
};

const LOGIN_LOCKOUT_LIMITS = {
    MAX_FAILED_ATTEMPTS: 5,
    LOCKOUT_DURATION_MINUTES: 15
};

// The live limit is read from trial_config_master (lookup kyc_max_rejections);
// DEFAULT_MAX_REJECTIONS is the fallback when that row is missing/invalid, and
// MIN/MAX bound what the config API accepts.
const KYC_REJECTION_LIMITS = {
    DEFAULT_MAX_REJECTIONS: 3,
    MIN: 1,
    MAX: 10
};

const BLOCK_REASONS = {
    KYC_REJECTED_MAX: 'KYC_REJECTED_MAX'
};

const EMAIL_BLOCK_MESSAGES = {
    BLOCKED: 'This email has been blocked. Please contact support.',
    BLOCKED_AFTER_REJECTION: (limit) => `Your KYC was rejected ${limit} times and this account is now blocked. Please contact support.`,
    REJECTION_WARNING: (remaining) => `Your KYC was rejected. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before this account is blocked.`,
    CHECK_FAILED: 'Unable to verify account status. Please try again later.',
    APPROVE_BLOCKED: 'The email of this company is blocked after repeated KYC rejections, so it cannot be approved.'
};

const TRIAL_DAYS_LIMITS = {
    FREE: 7
};

const TRIAL_CONFIG_LOOKUP_KEYS = {
    FREE_CONNECTION_LIMIT: 'free_trial_connection_limit',
    PREMIUM_CONNECTION_LIMIT: 'premium_connection_limit',
    AWS_SERVICE_ENABLED: 'aws_service_enabled',
    FREE_TRIAL_DAY: 'free_trial_day',
    KYC_MAX_REJECTIONS: 'kyc_max_rejections'
};

const CONNECTION_MESSAGES = {
    REQUEST_SENT: 'Connection request sent successfully',
    CONNECTION_LIMIT_REACHED: 'Connection request limit reached for this billing period',
    REQUEST_ACCEPTED: 'Connection request accepted',
    REQUEST_DECLINED: 'Connection request declined',
    REQUEST_DEFERRED: 'Connection request deferred',
    REQUEST_WITHDRAWN: 'Connection request withdrawn',
    REQUEST_VIEWED: 'Connection request marked as viewed',
    ALREADY_EXISTS: 'A connection with this user already exists',
    RECIPIENT_NOT_FOUND: 'Recipient user not found',
    RECIPIENT_ROLE_NOT_FOUND: 'Recipient role not found',
    NOT_FOUND: 'Connection not found',
    FORBIDDEN: 'You are not authorized to perform this action',
    INVALID_TRANSITION: 'This status change is not allowed',
    INVALID_ROLE_PAIR: 'Connection is not allowed between these roles',
    FETCH_SUCCESS: 'Connections fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching connections',
    REQUEST_FAILED: 'Error encountered while sending connection request',
    SENT_FETCH_SUCCESS: 'Sent connection requests fetched successfully',
    SENT_FETCH_FAILED: 'Error encountered while fetching sent connection requests',
    RECEIVED_FETCH_SUCCESS: 'Received connection requests fetched successfully',
    RECEIVED_FETCH_FAILED: 'Error encountered while fetching received connection requests'
};

const DEAL_ROOM_STATUS = {
    ACTIVE: 'Active',
    CLOSED: 'Closed'
};

const DEAL_ROOM_MESSAGES = {
    ACTIVITY_SUCCESS: 'Deal room activity fetched successfully',
    ACTIVITY_FAILED: 'Error encountered while fetching deal room activity',
    CREATE_SUCCESS: 'Deal room created successfully',
    CREATE_FAILED: 'Error encountered while creating deal room',
    FETCH_SUCCESS: 'Deal rooms fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching deal rooms',
    CLOSE_SUCCESS: 'Deal room closed successfully',
    CLOSE_FAILED: 'Error encountered while closing deal room',
    ALREADY_CLOSED: 'Deal room is already closed',
    NOT_FOUND: 'Deal room not found',
    FORBIDDEN: 'You are not authorized to perform this action',
    ARCHIVE_SUCCESS: 'Deal room archived successfully',
    ARCHIVE_FAILED: 'Error encountered while archiving deal room',
    ALREADY_ARCHIVED: 'Deal room is already archived',
    UNARCHIVE_SUCCESS: 'Deal room unarchived successfully',
    UNARCHIVE_FAILED: 'Error encountered while unarchiving deal room',
    NOT_ARCHIVED: 'Deal room is not archived'
};

const DEAL_ROOM_STAGES = {
    INITIAL_CONNECTION: 'Initial Connection',
    DUE_DILIGENCE: 'Due Diligence',
    NEGOTIATION: 'Negotiation',
    CLOSED: 'Closed'
};

const DEAL_ROOM_STAGE_REQUEST_STATUS = {
    PENDING: 'Pending',
    ACCEPTED: 'Accepted',
    REJECTED: 'Rejected'
};

const DEAL_ROOM_STAGE_MESSAGES = {
    REQUEST_SUCCESS: 'Stage update requested successfully',
    REQUEST_FAILED: 'Error encountered while requesting stage update',
    REQUEST_PENDING_EXISTS: 'A stage update request is already pending for this deal room',
    INVALID_STAGE: 'Invalid deal room stage',
    SAME_STAGE: 'Deal room is already in the requested stage',
    RESPOND_SUCCESS: 'Stage update request updated successfully',
    RESPOND_FAILED: 'Error encountered while responding to stage update request',
    INVALID_DECISION: 'decision must be Accepted or Rejected',
    REQUEST_NOT_FOUND: 'Stage update request not found',
    REQUEST_NOT_PENDING: 'This stage update request has already been responded to',
    CANNOT_RESPOND_OWN_REQUEST: 'You cannot respond to your own stage update request',
    FORBIDDEN: 'You are not authorized to perform this action',
    DEAL_ROOM_NOT_FOUND: 'Deal room not found',
    DEAL_ROOM_CLOSED: 'This deal room is closed; stage updates are not allowed',
    PENDING_OFFER_BLOCKS_TRANSITION: 'Resolve the pending funding offer (accept, reject or counter it) before moving past the Negotiation stage'
};


const DEAL_ROOM_OFFER_STATUS = {
    DRAFT: 'Draft',
    PENDING: 'Pending',
    ACCEPTED: 'Accepted',
    REJECTED: 'Rejected',
    COUNTERED: 'Countered'
};

const VALUATION_TYPE = {
    PRE_MONEY: 'Pre-money',
    POST_MONEY: 'Post-money'
};

const OFFER_CURRENCY = {
    INR: 'INR',
    USD: 'USD',
    EUR: 'EUR',
    GBP: 'GBP',
    SGD: 'SGD',
    AED: 'AED'
};

const DEAL_ROOM_OFFER_MESSAGES = {
    DRAFT_SAVE_SUCCESS: 'Offer draft saved successfully',
    DRAFT_SAVE_FAILED: 'Error encountered while saving offer draft',
    SEND_SUCCESS: 'Offer sent successfully',
    SEND_FAILED: 'Error encountered while sending offer',
    RESPOND_SUCCESS: 'Offer updated successfully',
    RESPOND_FAILED: 'Error encountered while responding to offer',
    COUNTER_SUCCESS: 'Counter offer sent successfully',
    COUNTER_FAILED: 'Error encountered while sending counter offer',
    FETCH_SUCCESS: 'Offers fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching offers',
    NOT_FOUND: 'Offer not found',
    FORBIDDEN: 'You are not authorized to perform this action',
    DEAL_ROOM_NOT_FOUND: 'Deal room not found',
    DEAL_ROOM_CLOSED: 'This deal room is closed; offers are not allowed',
    INVALID_ROLE_PAIR: 'Funding offers are only allowed between an Investor and a Startup',
    OFFER_ALREADY_ACCEPTED: 'An offer has already been accepted in this deal room',
    PENDING_OFFER_EXISTS: 'A pending offer already exists for this deal room',
    INVALID_DECISION: 'decision must be Accepted or Rejected',
    OFFER_NOT_PENDING: 'This offer has already been responded to',
    CANNOT_RESPOND_OWN_OFFER: 'You cannot respond to your own offer',
    NOT_NEGOTIATION_STAGE: 'Funding offer actions are only allowed during the Negotiation stage'
};

const DEAL_ROOM_TERM_SHEET_MESSAGES = {
    SAVE_SUCCESS: 'Term sheet saved successfully',
    SAVE_FAILED: 'Error encountered while saving term sheet',
    FETCH_SUCCESS: 'Term sheet fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching term sheet',
    DEAL_ROOM_NOT_FOUND: 'Deal room not found',
    DEAL_ROOM_CLOSED: 'This deal room is closed; term sheet edits are not allowed',
    FORBIDDEN: 'You are not authorized to perform this action',
    INVALID_ROLE_PAIR: 'The B2B term sheet is only allowed between two B2B enterprises',
    NOT_NEGOTIATION_STAGE: 'Term sheet edits are only allowed during the Negotiation stage',
    OFFERS_DISABLED: 'B2B users cannot send offers in a deal room'
};

// B2B users cannot send offers (the term sheet) in a deal room. Existing term sheets stay readable.
const B2B_TERM_SHEET_EDITS_ENABLED = false;


const CHAT_MESSAGE_TYPE = {
    TEXT: 'TEXT',
    IMAGE: 'IMAGE',
    DOCUMENT: 'DOCUMENT',
    AUDIO: 'AUDIO',
    VIDEO: 'VIDEO'
};

const CHAT_MESSAGES = {
    SEND_SUCCESS: 'Message sent successfully',
    SEND_FAILED: 'Error encountered while sending message',
    FETCH_SUCCESS: 'Messages fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching messages',
    MARK_READ_SUCCESS: 'Messages marked as read',
    MARK_READ_FAILED: 'Error encountered while marking messages as read',
    MEDIA_UPLOAD_SUCCESS: 'Media message sent successfully',
    MEDIA_UPLOAD_FAILED: 'Error encountered while sending media message',
    MEDIA_FETCH_FAILED: 'Error encountered while fetching media',
    MEDIA_REQUIRED: 'Media file is required',
    FILES_FETCH_SUCCESS: 'Shared files fetched successfully',
    FILES_FETCH_FAILED: 'Error encountered while fetching shared files',
    MESSAGE_NOT_FOUND: 'Message not found',
    MEDIA_NOT_FOUND: 'Media not found',
    DEAL_ROOM_NOT_FOUND: 'Deal room not found',
    DEAL_ROOM_CLOSED: 'This deal room is closed; new messages are not allowed',
    FORBIDDEN: 'You are not authorized to access this deal room chat',
    EXPORT_FAILED: 'Error encountered while exporting deal room data'
};

const DEAL_ROOM_DOCUMENT_MESSAGES = {
    UPLOAD_SUCCESS: 'Document uploaded to the vault',
    UPLOAD_FAILED: 'Error encountered while uploading the document',
    FETCH_SUCCESS: 'Vault documents fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching vault documents',
    FILE_REQUIRED: 'Document file is required',
    UNSUPPORTED_FILE: 'Unsupported file type or the file is too large',
    VAULT_NOT_OPEN: 'The document vault opens at Due Diligence',
    NOT_FOUND: 'Document not found',
    DOWNLOAD_NOT_ALLOWED: 'The uploader has shared this document as view only',
    DOWNLOAD_FAILED: 'Error encountered while downloading the document'
};

const SOCKET_EVENTS = {
    DOCUMENT_UPLOADED: 'document_uploaded',
    JOIN_DEAL_ROOM: 'join_deal_room',
    LEAVE_DEAL_ROOM: 'leave_deal_room',
    SEND_MESSAGE: 'send_message',
    NEW_MESSAGE: 'new_message',
    MARK_READ: 'mark_read',
    MESSAGES_READ: 'messages_read',
    TYPING: 'typing',
    STOP_TYPING: 'stop_typing',
    USER_TYPING: 'user_typing',
    REQUEST_STAGE_UPDATE: 'request_stage_update',
    RESPOND_STAGE_UPDATE: 'respond_stage_update',
    STAGE_UPDATE_REQUESTED: 'stage_update_requested',
    STAGE_UPDATE_RESPONDED: 'stage_update_responded',
    ERROR: 'error',
    USER_PRESENCE: 'user_presence',
    MEETING_SCHEDULED: 'meeting_scheduled',


    SAVE_OFFER_DRAFT: 'save_offer_draft',
    OFFER_DRAFT_SAVED: 'offer_draft_saved',
    SEND_OFFER: 'send_offer',
    OFFER_RECEIVED: 'offer_received',
    RESPOND_OFFER: 'respond_offer',
    OFFER_RESPONDED: 'offer_responded',
    COUNTER_OFFER: 'counter_offer',
    OFFER_COUNTERED: 'offer_countered',

    NOTIFICATION_NEW: 'notification_new',
    NOTIFICATION_COUNTS_UPDATED: 'notification_counts_updated',

    UPDATE_TERM_SHEET: 'update_term_sheet',
    TERM_SHEET_UPDATED: 'term_sheet_updated'

};

const MEETING_MESSAGES = {
    CREATE_SUCCESS: 'Meeting created successfully',
    CREATE_FAILED: 'Error encountered while creating meeting',
    UPDATE_SUCCESS: 'Meeting updated successfully',
    UPDATE_FAILED: 'Error encountered while updating meeting',
    NOT_FOUND: 'Meeting not found',
    DEAL_ROOM_NOT_FOUND: 'Deal room not found',
    PAST_TIME: 'Meeting time cannot be in the past',
    NOT_DEAL_ROOM_PARTICIPANT: 'You are not a participant in this deal room',
    RECIPIENT_MISMATCH: 'The recipient does not match the deal room participant',
    FETCH_SUCCESS: 'Meetings fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching meetings',
    FORBIDDEN: 'You are not authorized to perform this action',
    DEAL_ROOM_CLOSED: 'This deal room is closed; meetings cannot be scheduled or updated'
};

const USER_LIMIT_CONFIG_MESSAGES = {
    FETCH_SUCCESS: 'User limit configuration fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching user limit configuration',
    UPDATE_SUCCESS: 'User limit configuration updated successfully',
    UPDATE_FAILED: 'Error encountered while updating user limit configuration',
    USER_NOT_FOUND: 'User not found',
    FORBIDDEN: 'You are not authorized to perform this action',
    INVALID_USER_ID: 'Invalid user ID provided'
};

const USER_SUSPENSION_MESSAGES = {
    USER_ID_REQUIRED: 'userId is required',
    IS_SUSPENDED_REQUIRED: 'isSuspended is required and must be a boolean',
    SUSPENSION_REASON_REQUIRED: 'suspension_reason is required when suspending a user',
    FORBIDDEN_SUPER_ADMIN_LOCK: 'This user\'s suspension status was last set by a super admin and cannot be changed by an admin.',
    UPDATE_SUCCESS: 'User suspension status updated successfully.',
    UPDATE_FAILED: 'Failed to update user suspension status.',
    ACCOUNT_SUSPENDED: 'Your account has been suspended. Please contact support.'
};

const ADMIN_USER_DETAIL_MESSAGES = {
    FETCH_SUCCESS: 'User detail fetched successfully.',
    FETCH_FAILED: 'Error encountered while fetching user detail.',
    COMPANY_ID_REQUIRED: 'companyId query parameter is required and must be a valid UUID',
    ROLE_CODE_REQUIRED: 'roleCode query parameter is required'
};

const ROLE_SWITCH_MESSAGES = {
    COMPANY_USER_ROLE_ID_REQUIRED: 'companyUserRoleId is required',
    ACTION_REQUIRED: 'action is required',
    INVALID_ACTION: 'action must be approve or reject',
    REJECTION_REASON_REQUIRED: 'rejectionReason is required when rejecting',
    NOT_FOUND: 'Role switch request not found',
    PROFILE_NOT_COMPLETED: 'Cannot approve or reject a role switch until the user has completed their profile for this role.',
    REVIEW_ACTION_SUCCESS: 'Role switch status updated successfully.',
    REVIEW_ACTION_FAILED: 'Error encountered while updating role switch status.',
    SWITCH_FAILED: 'Error encountered while switching role.',
    DETAILS_SUCCESS: 'Switch role details fetched successfully.',
    DETAILS_FAILED: 'Error encountered while fetching switch role details.',
    NOT_REQUESTED: 'A role switch has not been requested for this role yet.',
    ALREADY_APPROVED: 'This role is already approved. Switch into it instead of requesting it again.',
    REQUEST_SUCCESS: 'Your role switch request has been sent for approval.',
    REQUEST_FAILED: 'Error encountered while requesting a role switch.'
};

const PREMIUM_DAYS_LIMIT_DEFAULT = 30;

const USER_LIMIT_DEFAULTS = {
    ALLOWED_CONNECTIONS: CONNECTION_REQUEST_LIMITS.FREE,
    ALLOWED_FREE_TRIAL_DAYS: TRIAL_DAYS_LIMITS.FREE,
    ALLOWED_PREMIUM_DAYS: PREMIUM_DAYS_LIMIT_DEFAULT
};

// ── FAQ ───────────────────────────────────────────────────────────────────────

const FAQ_MESSAGES = {
    FETCH_SUCCESS: 'FAQs fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching FAQs',
    CREATE_SUCCESS: 'FAQ created successfully',
    CREATE_FAILED: 'Error encountered while creating FAQ',
    UPDATE_SUCCESS: 'FAQ updated successfully',
    UPDATE_FAILED: 'Error encountered while updating FAQ',
    NOT_FOUND: 'FAQ not found',
    PERMISSION_DENIED: 'You do not have permission to manage FAQs. Contact a super admin to request access.'
};

const SUBSCRIPTION_PLAN_MESSAGES = {
    PLANS_FETCH_SUCCESS: 'Subscription plans fetched successfully',
    PLANS_FETCH_FAILED: 'Error encountered while fetching subscription plans',
    PLAN_NOT_FOUND: 'Subscription plan not found or is no longer available',
    PLAN_ID_REQUIRED: 'plan_id is required and must be a positive integer',
    PLAN_SELECT_SUCCESS: 'Subscription plan selected successfully',
    PLAN_SELECT_FAILED: 'Error encountered while selecting subscription plan',
    SUBSCRIPTION_NOT_FOUND: 'No active subscription found',
    SUBSCRIPTION_FETCH_SUCCESS: 'Subscription details fetched successfully',
    SUBSCRIPTION_FETCH_FAILED: 'Error encountered while fetching subscription details'
};

// How many days a referral credit extends the referrer's subscription by
// (FRD §3.7's "your next month is free") — shared by the automatic
// subscriptionService.applyReferralCreditIfEligible path and the admin
// adminSubscriptionService.forceApplyReferralCredit path, so the two can't
// silently drift apart.
const SUBSCRIPTION_CONFIG = {
    REFERRAL_FREE_DAYS: 30,
    GRACE_PERIOD_HOURS: 48,
    // Matches the frontend's own "Expiring Soon"/"Renew now" threshold for an
    // active (non-trial) membership (FRD §3.9) — must stay in sync with
    // MembershipScreen.tsx's `isActiveExpiringSoon` (daysRemaining <= 7).
    EARLY_RENEWAL_WINDOW_DAYS: 7,
    // Fallback used only if the configured trial-days value is missing/invalid —
    // matches the existing free-tier trial default (TRIAL_DAYS_LIMITS.FREE).
    DEFAULT_TRIAL_DAYS: TRIAL_DAYS_LIMITS.FREE,
    // A checkout that's still 'pending' this long after creation (no webhook,
    // no client-reported dismiss/decline — e.g. the server was down at that
    // moment) is treated as failed by the stale-pending reconciliation job
    // (BRDG098), rather than staying "pending" forever.
    STALE_PENDING_TIMEOUT_MINUTES: 30
};

// Seller-of-record details printed on every invoice. PLACEHOLDER (2026-12-08):
// matches the App Design prototype's sample text, not a confirmed registered
// entity — swap for the real registered company name/address/GSTIN before
// go-live. gstin is deliberately null rather than a fabricated value; the
// invoice template omits the GSTIN line entirely when this is null.
const INVOICE_SELLER = {
    name: 'Bridge Technologies Pvt. Ltd.',
    address: 'Mumbai',
    gstin: null
};

const SUBSCRIPTION_PAYMENT_MESSAGES = {
    KYC_NOT_APPROVED: 'KYC verification must be approved before purchasing a Premium Membership',
    PLAN_PRICE_NOT_CONFIGURED: 'Selected plan does not have a price configured for this billing cycle',
    ALREADY_ON_THIS_CYCLE: 'You already have an active membership on this billing cycle',
    ORDER_CREATE_SUCCESS: 'Payment order created successfully',
    ORDER_CREATE_FAILED: 'Error encountered while creating the payment order',
    GATEWAY_UNREACHABLE: 'Unable to reach the payment gateway. Please try again in a moment.',
    VERIFY_FIELDS_REQUIRED: 'razorpay_order_id, razorpay_payment_id and razorpay_signature are all required',
    TRANSACTION_NOT_FOUND: 'No pending payment found for this order',
    SIGNATURE_INVALID: 'Payment signature verification failed',
    PAYMENT_VERIFY_SUCCESS: 'Payment verified and subscription activated successfully',
    PAYMENT_VERIFY_FAILED: 'Error encountered while verifying the payment',
    PAYMENT_FAILED_ACK_SUCCESS: 'Payment failure recorded',
    PAYMENT_FAILED_ACK_FAILED: 'Error encountered while recording the payment failure',
    INVOICES_FETCH_SUCCESS: 'Payment history fetched successfully',
    INVOICES_FETCH_FAILED: 'Error encountered while fetching payment history',
    INVOICE_DETAIL_FETCH_SUCCESS: 'Invoice fetched successfully',
    INVOICE_DETAIL_FETCH_FAILED: 'Error encountered while fetching the invoice',
    INVOICE_NOT_FOUND: 'No invoice found for this payment, or the payment did not succeed',
    INVOICE_PDF_GENERATE_FAILED: 'Error encountered while generating the invoice PDF',
    NO_ACTIVE_SUBSCRIPTION_TO_CANCEL: 'No active subscription found to cancel',
    ALREADY_CANCELLED: 'This subscription is already set to cancel at the end of the current period',
    CANCEL_SUCCESS: 'Your membership will not renew after the current period ends',
    CANCEL_FAILED: 'Error encountered while cancelling the subscription',
    NO_ACTIVE_SUBSCRIPTION_TO_REACTIVATE: 'No active subscription found to reactivate',
    NOT_PENDING_CANCELLATION: 'This subscription is not scheduled to cancel',
    REACTIVATE_SUCCESS: 'Your membership will continue to renew',
    REACTIVATE_FAILED: 'Error encountered while reactivating the subscription',
    WEBHOOK_SIGNATURE_INVALID: 'Webhook signature verification failed',
    WEBHOOK_PROCESSED: 'Webhook processed',
    WEBHOOK_DUPLICATE: 'Duplicate webhook delivery ignored',
    WEBHOOK_PROCESSING_FAILED: 'Error encountered while processing webhook',
    REFERRAL_FETCH_SUCCESS: 'Referral details fetched successfully',
    REFERRAL_FETCH_FAILED: 'Error encountered while fetching referral details',
    PAYWALL_PROMPT_LOGGED: 'Paywall prompt logged',
    PAYWALL_PROMPT_LOG_FAILED: 'Error encountered while logging the paywall prompt'
};

/** Who did a matching event: the member the profile was suggested to (user_id), or the suggested member (match_profile_id). */
const EVENT_ACTORS = {
    VIEWER: 'viewer',
    CANDIDATE: 'candidate'
};

/** Optional reasons a member can give with irrelevant_flag. */
const IRRELEVANT_REASONS = ['sector', 'location', 'size_or_stage', 'already_know', 'other'];

/** Screens that create suggestion records. */
const SUGGESTION_SURFACES = {
    INTRODUCTIONS: 'introductions',
    HOME: 'home'
};

/** What became of a suggestion, in the admin export and the training file. */
const SUGGESTION_OUTCOMES = {
    ACCEPTED: 'accepted',
    DECLINED: 'declined',
    NO_REPLY: 'no_reply',
    WITHDRAWN: 'withdrawn',
    SKIPPED: 'skipped',
    IRRELEVANT: 'irrelevant',
    NO_ACTION: 'no_action'
};

/** What a training file column may be used for. Only FEATURE columns may be given to a model as they are. */
const TRAINING_COLUMN_USES = {
    FEATURE: 'feature',
    POSITION: 'position_only',
    SPLIT: 'split_only',
    LABEL: 'label'
};

const MATCHING_EVENT_MESSAGES = {
    LOGGED: 'Event logged.',
    SKIPPED: 'Event skipped.',
    IRRELEVANT_FAILED: 'Could not mark this profile as not relevant.',
    INVALID_PROFILE: 'matchProfileId must be a valid UUID.',
    INVALID_ACTION: 'action must be one of:',
    INVALID_SUGGESTION_ID: 'suggestionId must be a valid UUID.',
    INVALID_REASON: 'irrelevantReason is only for irrelevant_flag and must be one of:',
    INVALID_ROLE: 'matchRoleId must be a valid role of the matched profile.',
    NOT_OWN_SUGGESTION: 'suggestionId must be your own suggestion of the matched profile.'
};

const ADMIN_MATCHING_EXPORT_MESSAGES = {
    INVALID_RANGE: 'from and to must be dates (YYYY-MM-DD), with from not after to',
    SUMMARY_SUCCESS: 'Export summary fetched successfully',
    CHECKS_SUCCESS: 'Export checks finished',
    FAILED: 'Error encountered while preparing the matching export',
    KEY_MISSING: 'The matching export is not set up: MATCHING_EXPORT_KEY is missing on the server or shorter than 32 characters'
};

const ADMIN_INTRODUCTION_MESSAGES = {
    LIST_SUCCESS: 'Introductions fetched successfully',
    LIST_FAILED: 'Error encountered while fetching introductions',
    UPDATE_SUCCESS: 'Introduction outcome saved',
    UPDATE_FAILED: 'Error encountered while saving the introduction outcome',
    INVALID_STATUS: 'Unknown status filter',
    INVALID_OUTCOME: 'Send meetingHeld, progressed or both, each true, false or null',
    NOT_FOUND: 'Introduction not found',
    NOT_ACCEPTED: 'An outcome can only be recorded for an accepted introduction'
};

const ADMIN_SUBSCRIPTION_MESSAGES = {
    LIST_SUCCESS: 'Subscriptions fetched successfully',
    LIST_FAILED: 'Error encountered while fetching subscriptions',
    REVENUE_SUCCESS: 'Revenue summary fetched successfully',
    REVENUE_FAILED: 'Error encountered while fetching revenue summary',
    REASON_REQUIRED: 'A reason is required for this action',
    USER_ID_REQUIRED: 'userId is required',
    PLAN_ID_REQUIRED: 'planId is required',
    PLAN_NOT_FOUND: 'Subscription plan not found or is no longer available',
    DAYS_REQUIRED: 'days must be a positive number',
    USER_NOT_FOUND: 'User not found',
    USER_ALREADY_ACTIVE: 'This user already has an active, grace or suspended membership — extend or renew it instead of starting a new trial',
    ACTIVATE_SUCCESS: 'Subscription activated successfully',
    ACTIVATE_FAILED: 'Error encountered while activating the subscription',
    EXTEND_TRIAL_SUCCESS: 'Trial extended successfully',
    EXTEND_TRIAL_FAILED: 'Error encountered while extending the trial',
    REFERRAL_CREDIT_LIST_SUCCESS: 'Referral credits fetched successfully',
    REFERRAL_CREDIT_LIST_FAILED: 'Error encountered while fetching referral credits',
    REFERRAL_CREDIT_NOT_FOUND: 'Referral credit not found',
    REFERRAL_CREDIT_ALREADY_APPLIED: 'This referral credit has already been applied',
    REFERRER_HAS_NO_ACTIVE_SUBSCRIPTION: 'The referrer has no active subscription to credit',
    REFERRAL_CREDIT_FORCE_APPLY_SUCCESS: 'Referral credit applied successfully',
    REFERRAL_CREDIT_FORCE_APPLY_FAILED: 'Error encountered while applying the referral credit'
};

const NOTIFICATION_MESSAGES = {
    FETCH_SUCCESS: 'Notifications fetched successfully',
    FETCH_FAILED: 'Error encountered while fetching notifications',
    NOT_FOUND: 'Notification not found',
    MARK_READ_SUCCESS: 'Notification marked as read',
    MARK_READ_FAILED: 'Error encountered while updating the notification',
    UNREAD_COUNT_SUCCESS: 'Unread notification count fetched successfully',
    UNREAD_COUNT_FAILED: 'Error encountered while fetching the unread notification count',
    PREFERENCES_FETCH_SUCCESS: 'Notification preferences fetched successfully',
    PREFERENCES_FETCH_FAILED: 'Error encountered while fetching notification preferences',
    PREFERENCES_UPDATE_SUCCESS: 'Notification preferences updated successfully',
    PREFERENCES_UPDATE_FAILED: 'Error encountered while updating notification preferences',
    INVALID_CATEGORY: 'Invalid notification category'
};

const NOTIFICATION_CONFIG = {
    DEFAULT_PAGE_SIZE: 20,
    MAX_PAGE_SIZE: 50,
    RETENTION_DAYS: 90
};

const DATA_TYPES = {
    STRING: 'string',
    INTEGER: 'integer',
    FLOAT: 'float',
    BOOLEAN: 'boolean',
    DATETIME: 'datetime',
    DATE: 'date'
};

const UNITS = {
    MINUTE: 'minute',
    SECOND: 'second',
    HOUR: 'hour',
    DAY: 'day',
    MONTH: 'month',
    YEAR: 'year',
    NUMBER: 'number',
    FLAG: 'flag'
};

const REDIS_BASE_KEYS = {
    CONFIG_OTP_CONFIG: 'config:otp_config',
    CONFIG_TRIAL_CONFIG: 'config:trial_config',
    SUSPENDED_USERS_HASH: 'suspended_users',
    SUSPENDED_ADMINS_HASH: 'suspended_admins',
    SANDBOX_GST_TOKEN: 'sandbox_gst:access_token',
    SANDBOX_MCA_TOKEN: 'sandbox_mca:access_token'
};

module.exports = { OTP_MESSAGES, OTP_PURPOSE, REGISTRATION_MESSAGES, AUTH_MESSAGES, ROLE_FIELD_METADATA_MESSAGES,
    DRAFT_STEPS, DRAFT_STEP_ROUTES, DRAFT_MESSAGES, USER_MESSAGES, S3_FILE_TYPE, KYC_DOC_TYPES, KYC_REQUIRED_DOCS, KYC_COMPANY_NUMBER_FIELD, KYC_DOC_SPECS, KYC_DOC_LABEL_OVERRIDES, KYC_MESSAGES, GST_MESSAGES, CIN_MESSAGES, BUSINESS_CHECK_MESSAGES,
    ENCRYPT_DECRYPT_MESSAGES, DEFAULT_KYC_VERIFICATION_APPROVAL_TIME,
    KYC_STATUS, CHANNEL_TYPE, EMAIL_PROVIDERS, DEFAULT_EMAIL_PROVIDER, DEFAULT_EMAIL_FROM_NAME, EMAIL_TEMPLATE_KEYS, LOGIN_MESSAGES, REDIRECT_ROUTES, ADMIN_MESSAGES,
    ROLES, MATCHING_MESSAGES, TOKEN_TYPES, CONNECTION_STATUS, CONNECTION_MESSAGES,
    CONNECTION_BLOCKING_STATUSES, CONNECTION_REOPENABLE_STATUSES,
    CONNECTION_VALID_TRANSITIONS, SUBSCRIPTION_MESSAGES, CONNECTION_REQUEST_LIMITS, TRIAL_DAYS_LIMITS, TRIAL_CONFIG_LOOKUP_KEYS,
    DEAL_ROOM_STATUS, DEAL_ROOM_MESSAGES, CHAT_MESSAGE_TYPE, CHAT_MESSAGES, DEAL_ROOM_DOCUMENT_MESSAGES, SOCKET_EVENTS,
    SESSION_MESSAGES, MEETING_MESSAGES, USER_LIMIT_CONFIG_MESSAGES, USER_LIMIT_DEFAULTS, DEAL_ROOM_STAGES,

    DEAL_ROOM_STAGE_REQUEST_STATUS, DEAL_ROOM_STAGE_MESSAGES, USER_ROLES_CODE, ADMIN_ROLES_CODE,
    DEAL_ROOM_OFFER_STATUS, VALUATION_TYPE, OFFER_CURRENCY, DEAL_ROOM_OFFER_MESSAGES,
    DEAL_ROOM_TERM_SHEET_MESSAGES, B2B_TERM_SHEET_EDITS_ENABLED, FAQ_MESSAGES, PERMISSIONS, USER_TYPES, USER_TYPE_VALUES, ADMIN_USER_TYPES,
    SUBSCRIPTION_PLAN_MESSAGES, SUBSCRIPTION_PAYMENT_MESSAGES, ADMIN_SUBSCRIPTION_MESSAGES, SUBSCRIPTION_CONFIG, INVOICE_SELLER, NOTIFICATION_MESSAGES, NOTIFICATION_CONFIG,
    ADMIN_INTRODUCTION_MESSAGES, ADMIN_MATCHING_EXPORT_MESSAGES, MATCHING_EVENT_MESSAGES,
    EVENT_ACTORS, IRRELEVANT_REASONS, SUGGESTION_SURFACES, SUGGESTION_OUTCOMES, TRAINING_COLUMN_USES,
    DATA_TYPES, UNITS, ADMIN_CONFIG_MESSAGES, REDIS_BASE_KEYS, USER_SUSPENSION_MESSAGES,
    ADMIN_MANAGEMENT_MESSAGES, ADMIN_STATUS, ADMIN_ACTIVITY_ACTIONS, ADMIN_PERMISSION_KEYS, DASHBOARD_MESSAGES,
    ADMIN_PROFILE_MESSAGES, ROLE_SWITCH_MESSAGES, ADMIN_USER_DETAIL_MESSAGES, LOGIN_LOCKOUT_LIMITS,
    KYC_REJECTION_LIMITS, BLOCK_REASONS, EMAIL_BLOCK_MESSAGES,
    VERIFICATION_STATUS, VERIFICATION_REJECTION_REASONS, VERIFICATION_QUEUE_MESSAGES
};