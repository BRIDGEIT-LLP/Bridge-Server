'use strict';

const { errorLogger } = require('../configs/logger');
const dealRoomDocumentService = require('../services/dealRoomDocumentService');
const { emitToDealRoom } = require('../sockets');
const { SOCKET_EVENTS, DEAL_ROOM_DOCUMENT_MESSAGES } = require('../utils/constant');
const HttpResponse = require('../utils/HttpResponse');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const parseDealRoomId = (req, res) => {
    const { dealRoomId } = req.params;
    if (!UUID_REGEX.test(dealRoomId)) {
        HttpResponse.error(res, { message: 'dealRoomId must be a valid UUID', statusCode: 400 });
        return null;
    }
    return dealRoomId;
};

// POST /api/v1/deal-rooms/:dealRoomId/documents — upload a document to the vault
const uploadDocument = async (req, res, next) => {
    try {
        const dealRoomId = parseDealRoomId(req, res);
        if (!dealRoomId) return;

        if (!req.file) {
            return HttpResponse.error(res, { message: DEAL_ROOM_DOCUMENT_MESSAGES.FILE_REQUIRED, statusCode: 400 });
        }

        const { userId, roleId, companyId } = req;
        // Multipart fields arrive as strings.
        const downloadAllowed = String(req.body.download_allowed).toLowerCase() === 'true';
        const result = await dealRoomDocumentService.upload({ dealRoomId, userId, roleId, companyId, file: req.file, downloadAllowed });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        // Lets the counterparty's open vault refetch live.
        emitToDealRoom(dealRoomId, SOCKET_EVENTS.DOCUMENT_UPLOADED, { dealRoomId, documentId: result.data.id, uploadedBy: userId });

        // Not awaited, and errors are only logged: a failed email must not break the upload.
        dealRoomDocumentService.sendDocumentUploadedEmail({ dealRoomId, uploadedByUserId: userId, documentName: result.data.file_name })
            .catch((error) => errorLogger.error('Vault document uploaded email failed:', error));

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

// GET /api/v1/deal-rooms/:dealRoomId/documents — every vault document, newest first
const getDocuments = async (req, res, next) => {
    try {
        const dealRoomId = parseDealRoomId(req, res);
        if (!dealRoomId) return;

        const result = await dealRoomDocumentService.list(dealRoomId, req.userId);

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        return HttpResponse.success(res, { data: result.data, message: result.message, statusCode: result.statusCode });
    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

// GET /api/v1/deal-rooms/:dealRoomId/documents/:documentId/download — watermarked attachment download
const downloadDocument = async (req, res, next) => {
    try {
        const dealRoomId = parseDealRoomId(req, res);
        if (!dealRoomId) return;

        const { documentId } = req.params;
        if (!UUID_REGEX.test(documentId)) {
            return HttpResponse.error(res, { message: 'documentId must be a valid UUID', statusCode: 400 });
        }

        const result = await dealRoomDocumentService.download({
            dealRoomId,
            documentId,
            userId: req.userId,
            companyName: req.companyName
        });

        if (!result.success) {
            return HttpResponse.error(res, { message: result.message, statusCode: result.statusCode });
        }

        const { buffer, mimeType, fileName } = result.data;
        const safeName = (fileName || 'document').replace(/["\r\n]/g, '_');
        res.setHeader('Content-Type', mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        return res.send(buffer);
    } catch (error) {
        errorLogger.error(error);
        next(error);
    }
};

module.exports = { uploadDocument, getDocuments, downloadDocument };
