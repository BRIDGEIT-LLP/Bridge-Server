'use strict';

const adminIntroductionService = require('../services/adminIntroductionService');
const HttpResponse = require('../utils/HttpResponse');

const send = (res, result) => (result.success
    ? HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode })
    : HttpResponse.error(res, { message: result.message, statusCode: result.statusCode }));

/** GET /api/v1/admin/introductions?status=&search=&page=&limit= */
const getIntroductions = async (req, res) => {
    return send(res, await adminIntroductionService.listIntroductions(req.validatedQuery));
};

/** PUT /api/v1/admin/introductions/:connectionId/outcome, body: { meetingHeld?, progressed? }: true, false or null */
const updateOutcome = async (req, res) => {
    const { connectionId } = req.params;
    const { meetingHeld, progressed } = req.body;
    return send(res, await adminIntroductionService.updateOutcome({ connectionId, meetingHeld, progressed, adminId: req.adminId }));
};

module.exports = { getIntroductions, updateOutcome };
