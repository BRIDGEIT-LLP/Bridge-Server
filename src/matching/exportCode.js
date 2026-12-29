'use strict';

const crypto = require('crypto');
const env = require('../configs/env_configs');
const { ADMIN_MATCHING_EXPORT_MESSAGES: MESSAGES } = require('../utils/constant');

const MIN_KEY_LENGTH = 32;

/** Without a usable key the exports refuse. Nothing else needs it. */
const hasExportKey = () => (env.MATCHING_EXPORT_KEY || '').length >= MIN_KEY_LENGTH;

/**
 * Stands in for an id in the exports. The same id and key always give the same code, so rows and
 * files can be matched. Without the key, a code cannot be worked out from an id.
 */
const exportCode = (kind, id) => {
    if (!hasExportKey()) throw new Error(MESSAGES.KEY_MISSING);
    return crypto.createHmac('sha256', env.MATCHING_EXPORT_KEY).update(`${kind}|${id}`).digest('hex').slice(0, 32);
};

module.exports = { hasExportKey, exportCode };
