'use strict';

const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const matchingExportService = require('../services/matchingExportService');
const HttpResponse = require('../utils/HttpResponse');
const { errorLogger } = require('../configs/logger');
const { ADMIN_MATCHING_EXPORT_MESSAGES: MESSAGES } = require('../utils/constant');

const send = (res, result) => (result.success
    ? HttpResponse.success(res, { message: result.message, data: result.data, statusCode: result.statusCode })
    : HttpResponse.error(res, { message: result.message, statusCode: result.statusCode }));

/** GET /api/v1/admin/matching-engine/export?from=&to= : the CSV */
const download = async (req, res) => {
    const refused = matchingExportService.refuseWithoutKey();
    if (refused) return send(res, refused);
    const { from, to, range } = req.validatedQuery;
    try {
        await matchingExportService.logExport({ adminId: req.adminId, from, to, range });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="matching-export-${from || 'start'}-to-${to || range.now.toISOString().slice(0, 10)}.csv"`);
        res.setHeader('Cache-Control', 'no-store');
        // An error part way breaks the connection, so a cut-off file is never taken for a complete one.
        await pipeline(Readable.from(matchingExportService.csvChunks(range), { highWaterMark: 1 }), res);
    } catch (error) {
        // An admin who closed the page mid-download is not an error.
        if (error?.code === 'ERR_STREAM_PREMATURE_CLOSE') return;
        errorLogger.error(error);
        if (!res.headersSent) {
            return HttpResponse.error(res, { message: MESSAGES.FAILED, statusCode: 500 });
        }
        res.destroy(error);
    }
};

/** GET /api/v1/admin/matching-engine/export/summary?from=&to= : row counts and failed saves per day */
const getSummary = async (req, res) => {
    return send(res, await matchingExportService.getSummary(req.validatedQuery.range));
};

/** GET /api/v1/admin/matching-engine/export/checks?from=&to= : compares the export with the tables */
const runChecks = async (req, res) => {
    return send(res, await matchingExportService.runChecks(req.validatedQuery.range));
};

module.exports = { download, getSummary, runChecks };
