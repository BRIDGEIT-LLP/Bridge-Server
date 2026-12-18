'use strict';

const express = require('express');
const router = express.Router({ mergeParams: true });
const authMiddleware = require('../middleware/authMiddleware');
const authorize = require('../middleware/authorize');
const dealRoomDocumentController = require('../controllers/dealRoomDocumentController');
const { chatMediaUpload } = require('../configs/scan');
const { PERMISSIONS } = require('../utils/constant');

// POST /api/v1/deal-rooms/:dealRoomId/documents — upload a document to the room's vault (multipart field `document`)
router.post('/', authMiddleware, authorize(PERMISSIONS.CHAT.UPLOAD_MEDIA), chatMediaUpload.single('document'), dealRoomDocumentController.uploadDocument);

// GET /api/v1/deal-rooms/:dealRoomId/documents — list the room's vault documents
router.get('/', authMiddleware, authorize(PERMISSIONS.CHAT.VIEW_SHARED_FILES), dealRoomDocumentController.getDocuments);

// GET /api/v1/deal-rooms/:dealRoomId/documents/:documentId/download — download a vault document (uploader, or anyone if "Download" was allowed)
router.get('/:documentId/download', authMiddleware, authorize(PERMISSIONS.CHAT.VIEW_MEDIA), dealRoomDocumentController.downloadDocument);

module.exports = router;
