'use strict';
const { EmailTemplate } = require('../models');

const findActiveByKey = async (templateKey) => {
    return await EmailTemplate.findOne({
        where: { template_key: templateKey, is_deleted: false },
        raw: true
    });
};

module.exports = { findActiveByKey };
