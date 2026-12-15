'use strict';

// Placeholders in email_template rows are written as {{key}} (spaces inside the braces are allowed).
const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);

/**
 * Replace every {{key}} in `body` with params[key], e.g.
 *   renderTemplate('Hi {{name}}, your OTP is {{otp}}', { name: 'Asha', otp: '1234' })
 *   -> 'Hi Asha, your OTP is 1234'
 * A placeholder with no value in params is left unchanged, so a missing value is easy to spot.
 * Pass { escape: true } for HTML bodies: values (such as a user's name) are HTML-escaped.
 */
const renderTemplate = (body, params = {}, { escape = false } = {}) => {
    if (!body) {
        return body;
    }
    return body.replace(PLACEHOLDER_PATTERN, (match, key) => {
        const value = params[key];
        if (value === undefined || value === null) {
            return match;
        }
        return escape ? escapeHtml(value) : String(value);
    });
};

module.exports = { renderTemplate };
