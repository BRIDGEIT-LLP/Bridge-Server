'use strict';

const crypto = require('crypto');

// Raise this when the scoring code itself changes. Changed values show up in the hash.
const RULES_VERSION = 'rules-v1';

/**
 * Version label of the scoring values in use, e.g. "rules-v1-3f9a1c07".
 * @param {Object} config - from matchingRepository.getScoringConfig
 */
const getScorerVersion = (config) => {
    const values = Object.entries(config)
        .flatMap(([group, entries]) => Object.entries(entries).map(([key, value]) => `${group}.${key}=${Number(value)}`))
        .sort()
        .join(';');
    return `${RULES_VERSION}-${crypto.createHash('sha256').update(values).digest('hex').slice(0, 8)}`;
};

module.exports = { getScorerVersion };
