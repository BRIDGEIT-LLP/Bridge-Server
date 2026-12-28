'use strict';

const crypto = require('crypto');

// Never change: the ids already stored depend on it.
const NAMESPACE = Buffer.from('6f1c2f0a4b7d4e0f9a53d2c8b1e6a704', 'hex');

/** Version-5 UUID: the same parts always give the same id. */
const stableId = (...parts) => {
    const hash = crypto.createHash('sha1').update(NAMESPACE).update(parts.join('|')).digest().subarray(0, 16);
    hash[6] = (hash[6] & 0x0f) | 0x50;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    return hash.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
};

module.exports = { stableId };
