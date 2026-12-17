'use strict';

const { IndustryVerticalMaster } = require('../models');

/** Active segment names, in the order they were added. */
const getSegmentNames = async () => {
    const rows = await IndustryVerticalMaster.findAll({
        attributes: ['segment_name'],
        where: { is_deleted: false },
        order: [['id', 'ASC']],
        raw: true
    });
    return rows.map((r) => r.segment_name);
};

module.exports = { getSegmentNames };
