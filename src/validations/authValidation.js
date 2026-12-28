// 'use strict';
const Joi = require('joi');
const { OTP_MESSAGES, GST_MESSAGES, CIN_MESSAGES, PAN_MESSAGES } = require('../utils/constant');
const HttpResponse = require('../utils/HttpResponse');
const { DIAL_CODE_PATTERN, NATIONAL_NUMBER_PATTERN } = require('../utils/phoneValidation');
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const CIN_PATTERN = /^[A-Z]{1}[0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

/**
 * Member password rule (registration and password reset): at least 8 characters with at least one uppercase
 * letter, one number and one special character (any character that is not a letter, digit or space).
 * Keep in step with MEMBER_PASSWORD_REGEX in the web app's lib/validation.ts. Login deliberately does not use
 * this: existing accounts keep signing in with the password they already have.
 */
const memberPassword = (label) => Joi.string().required().custom((value, helpers) => {
    if (value.length < 8) return helpers.message(`${label} must be at least 8 characters long`);
    if (!/[A-Z]/.test(value)) return helpers.message(`${label} must contain at least one uppercase letter`);
    if (!/\d/.test(value)) return helpers.message(`${label} must contain at least one number`);
    if (!/[^A-Za-z0-9\s]/.test(value)) return helpers.message(`${label} must contain at least one special character`);
    return value;
}).messages({
    'any.required': `${label} is required`,
    'string.empty': `${label} is required`,
    'string.base': `${label} must be text`
});

const companyRegistrationSchema = Joi.object({
    first_name: Joi.string().trim().max(50).allow('', null).optional(),
    last_name: Joi.string().trim().max(50).allow('', null).optional(),
    company_name: Joi.string().min(3).max(100).required().messages({
        'string.min': 'company_name must be at least 3 characters long',
        'string.max': 'company_name must not exceed 100 characters',
        'any.required': 'company_name is required'
    }),
    company_email: Joi.string().email({ tlds: { allow: false } }).required().messages({
        'string.email': 'company_email must be a valid email address',
        'any.required': 'company_email is required'
    }),
    country_code: Joi.string().pattern(DIAL_CODE_PATTERN).required().messages({
        'string.pattern.base': 'country_code must be a dial code like +91 or +1',
        'any.required': 'country_code is required'
    }),
    mobile_number: Joi.string().pattern(NATIONAL_NUMBER_PATTERN).required().messages({
        'string.pattern.base': 'mobile_number must be a valid national number for the selected country',
        'any.required': 'mobile_number is required'
    }),
    password: memberPassword('password'),
    role: Joi.string().valid('INVESTOR', 'B2B', 'STARTUP').required().messages({
        'any.only': 'role must be one of: INVESTOR, B2B, STARTUP',
        'any.required': 'role is required'
    }),
    termsAccepted: Joi.boolean().valid(true).required().messages({
        'any.only': 'termsAccepted must be true',
        'any.required': 'termsAccepted is required'
    })
});

const verifyGstSchema = Joi.object({
    gstin: Joi.string().pattern(GSTIN_PATTERN).required().messages({
        'string.pattern.base': GST_MESSAGES.INVALID_FORMAT,
        'any.required': 'gstin is required'
    })
});

const verifyCinSchema = Joi.object({
    cin: Joi.string().pattern(CIN_PATTERN).required().messages({
        'string.pattern.base': CIN_MESSAGES.INVALID_FORMAT,
        'any.required': 'cin is required'
    })
});

const verifyPanSchema = Joi.object({
    pan: Joi.string().pattern(PAN_PATTERN).required().messages({
        'string.pattern.base': PAN_MESSAGES.INVALID_FORMAT,
        'any.required': 'pan is required'
    })
});

const verifyOtpSchema = Joi.object({
    channel: Joi.string().valid('EMAIL', 'PHONE').required().messages({
        'any.only': 'channel must be EMAIL or PHONE',
        'any.required': 'channel is required'
    }),
    otp: Joi.string().length(4).pattern(/^\d+$/).required().messages({
        'string.length': 'otp must be exactly 4 characters',
        'string.pattern.base': 'otp must contain only digits',
        'any.required': 'otp is required'
    }),
    email: Joi.string().email({ tlds: { allow: false } }).when('channel', {
        is: 'EMAIL',
        then: Joi.required().messages({ 'any.required': OTP_MESSAGES.EMAIL_VALIDATION_FAILED }),
        otherwise: Joi.optional().allow(null, '')
    }),
    phoneNumber: Joi.string().pattern(NATIONAL_NUMBER_PATTERN).when('channel', {
        is: 'PHONE',
        then: Joi.required().messages({ 'any.required': OTP_MESSAGES.PHONE_NUMBER_VALIDATION_FAILED }),
        otherwise: Joi.optional().allow(null, '')
    })
});

const resendOtpSchema = Joi.object({
    channel: Joi.string().valid('EMAIL', 'PHONE').required().messages({
        'any.only': 'channel must be EMAIL or PHONE',
        'any.required': 'channel is required'
    }),
    email: Joi.string().email({ tlds: { allow: false } }).when('channel', {
        is: 'EMAIL',
        then: Joi.required().messages({ 'any.required': 'email is required when channel is EMAIL' }),
        otherwise: Joi.optional().allow(null, '')
    }),
    phoneNumber: Joi.string().pattern(NATIONAL_NUMBER_PATTERN).when('channel', {
        is: 'PHONE',
        then: Joi.required().messages({ 'any.required': 'phoneNumber is required when channel is PHONE' }),
        otherwise: Joi.optional().allow(null, '')
    })
});

const updateContactSchema = Joi.object({
    channel: Joi.string().valid('EMAIL', 'PHONE').required().messages({
        'any.only': 'channel must be EMAIL or PHONE',
        'any.required': 'channel is required'
    }),
    email: Joi.string().email({ tlds: { allow: false } }).when('channel', {
        is: 'EMAIL',
        then: Joi.required().messages({ 'any.required': 'email is required when channel is EMAIL' }),
        otherwise: Joi.optional().allow(null, '')
    }),
    countryCode: Joi.string().pattern(DIAL_CODE_PATTERN).optional().allow(null, ''),
    phoneNumber: Joi.string().pattern(NATIONAL_NUMBER_PATTERN).when('channel', {
        is: 'PHONE',
        then: Joi.required().messages({ 'any.required': 'phoneNumber is required when channel is PHONE' }),
        otherwise: Joi.optional().allow(null, '')
    })
});

const refreshTokenSchema = Joi.object({
    refreshToken: Joi.string().required().messages({
        'any.required': 'refreshToken is required'
    })
});

const loginSchema = Joi.object({
    email: Joi.string().email({ tlds: { allow: false } }).required().messages({
        'string.email': 'email must be a valid email address',
        'any.required': 'email is required'
    }),
    password: Joi.string().min(8).pattern(/^(?=.*\d).{8,}$/).required().messages({
        'string.min': 'password must be at least 8 characters long',
        'string.pattern.base': 'password must contain at least one number',
        'any.required': 'password is required'
    })
});

/**
 *Higher-order middleware to run Joi validation against `req.body` (default)
 * or another request property such as `query`.
 */
const validate = (schema, source = 'body') => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[source], { abortEarly: false });
        if (error) {
            const errors = error.details.map(err => ({
                field: err.path.join('.'),
                message: err.message.replace(/['"]/g, '')
            }));
            return HttpResponse.error(res, {
                message: 'Validation failed',
                data: errors,
                statusCode: 400
            });
        }
        req[source] = value;
        next();
    };
};

const switchRoleSchema = Joi.object({
    roleCode: Joi.string().valid('INVESTOR', 'B2B', 'STARTUP').required().messages({
        'any.only': 'roleCode must be one of: INVESTOR, B2B, STARTUP',
        'any.required': 'roleCode is required'
    })
});

// Same roleCode rule as switch-role, but the rest of the body is the target
// role's profile fields (user/company columns) collected on the switch form.
const requestRoleSwitchSchema = switchRoleSchema.unknown(true);

// One-time-code login: `identifier` is either an email or a national mobile number
// (digits only, no country code — mobile_number is unique across companies).
const loginOtpSchema = Joi.object({
    identifier: Joi.string().trim().required().custom((value, helpers) => {
        const isEmail = !Joi.string().email({ tlds: { allow: false } }).validate(value).error;
        if (isEmail || NATIONAL_NUMBER_PATTERN.test(value)) {
            return value;
        }
        return helpers.error('string.identifier');
    }).messages({
        'string.identifier': 'identifier must be a valid email address or mobile number',
        'string.empty': 'identifier is required',
        'any.required': 'identifier is required'
    })
});

const resetPasswordSchema = Joi.object({
    newPassword: memberPassword('newPassword')
});

module.exports = {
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
};
