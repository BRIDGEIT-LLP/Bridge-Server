'use strict';

/** Masks all but the last 4 characters — for logging PAN/Aadhaar numbers (DPDPA) without
 * losing the ability to spot-check which identifier a log line is about. */
const maskId = (value) => {
    const str = String(value ?? '');
    if (str.length <= 4) return 'X'.repeat(str.length);
    return 'X'.repeat(str.length - 4) + str.slice(-4);
};

module.exports = { maskId };
