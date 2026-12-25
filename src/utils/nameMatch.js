'use strict';
const { VERIFICATION_STATUS } = require('./constant');

const isFilled = (v) => typeof v === 'string' && v.trim() !== '';
const normalizeName = (name) => (name || '').toUpperCase().replace(/[^A-Z\s]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Shared by businessCheckService for both the GST/CIN-vs-company-name check
 * (FRD §4.8, App Design S03/S49) and the PAN-vs-declared-name check — same
 * comparison, same non-blocking treatment, different subject/candidates.
 *
 * `subjectName` is the name just confirmed by a government-record lookup
 * (GST/MCA registered name, or PAN's full_name). `candidates` is the name(s)
 * it's expected to match, e.g. [{ label: 'your declared name', value: ... }].
 *
 * Returns { status: null, note: null } when there's nothing to compare yet
 * (no subject, or no candidate has a value) — the caller should leave the
 * existing column alone in that case rather than overwrite it, exactly like
 * gstPatch/cinPatch being null means "nothing changed this call".
 */
const buildNameMatch = (subjectName, candidates) => {
    if (!isFilled(subjectName)) return { status: null, note: null };

    // normalizeName keeps only A-Z/whitespace, so a non-Latin-script name (or one that's only
    // digits/punctuation) strips down to "". Without this guard, two completely different names
    // that both happen to strip to "" would compare equal and falsely report a "passed" match —
    // worse than a false mismatch, since it's a silent false clear on the FRD §4.8 cross-check.
    const normalizedSubject = normalizeName(subjectName);
    if (!normalizedSubject) return { status: null, note: null };

    const applicable = candidates
        .filter((c) => isFilled(c.value))
        .map((c) => ({ ...c, normalized: normalizeName(c.value) }))
        .filter((c) => c.normalized);
    if (applicable.length === 0) return { status: null, note: null };

    const mismatches = applicable.filter((c) => c.normalized !== normalizedSubject);
    if (mismatches.length === 0) {
        return { status: VERIFICATION_STATUS.PASSED, note: null };
    }
    return {
        status: VERIFICATION_STATUS.CHECK,
        note: `"${subjectName}" does not match ${mismatches.map((c) => `${c.label} ("${c.value}")`).join(' or ')}.`
    };
};

module.exports = { buildNameMatch };
