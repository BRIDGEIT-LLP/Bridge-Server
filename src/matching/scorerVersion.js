'use strict';

const crypto = require('crypto');
const { SCORER_RULES_VERSION } = require('./matchingConfig');

/**
 * Version label of the scoring values in use, e.g. "rules-v1-3f9a1c07".
 * @param {Object} config - from matchingRepository.getScoringConfig
 */
const getScorerVersion = (config) => {
    const values = Object.entries(config)
        .flatMap(([group, entries]) => Object.entries(entries).map(([key, value]) => `${group}.${key}=${Number(value)}`))
        .sort()
        .join(';');
    return `${SCORER_RULES_VERSION}-${crypto.createHash('sha256').update(values).digest('hex').slice(0, 8)}`;
};

module.exports = { getScorerVersion };
