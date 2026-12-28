'use strict';

const { errorLogger } = require('../configs/logger');
const dealRoomDocumentRepository = require('../repositories/dealRoomDocumentRepository');
const dealRoomRepository = require('../repositories/dealRoomRepository');
const userRepository = require('../repositories/userRepository');
const companyRepository = require('../repositories/companyRepository');
const chatService = require('./chatService');
const { sendTemplatedEmail } = require('./otp.service');
const subscriptionService = require('./subscriptionService');
const { uploadToBucket, getFileBuffer } = require('./s3.service');
const { addPdfWatermark, addImageWatermark } = require('./watermark.service');
const { waterMarkFunction } = require('../utils/Helper');
const { CHAT_MEDIA_RULES } = require('../configs/scan');
const notificationEvents = require('./notificationEvents');
const matchingOutcomeEvents = require('./matchingOutcomeEvents');
const ServiceResponse = require('../utils/ServiceResponse');
const { DEAL_ROOM_STAGES, DEAL_ROOM_DOCUMENT_MESSAGES, S3_FILE_TYPE, REDIRECT_ROUTES } = require('../utils/constant');

// The vault takes documents and images only — no audio/video.
const VAULT_MESSAGE_TYPES = ['DOCUMENT', 'IMAGE'];

const upload = async ({ dealRoomId, userId, roleId, companyId, file, downloadAllowed = false }) => {
    try {
        if (!file) {
            return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.FILE_REQUIRED, statusCode: 400 });
        }

        const { dealRoom, error } = await chatService.authorize(dealRoomId, userId, { requireActive: true });
        if (error) {
            return error;
        }

        // The vault opens at Due Diligence.
        if (dealRoom.stage === DEAL_ROOM_STAGES.INITIAL_CONNECTION) {
            return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.VAULT_NOT_OPEN, statusCode: 400 });
        }

        const writeRestriction = await subscriptionService.checkWriteRestriction({ userId, companyId });
        if (writeRestriction.restricted) {
            return ServiceResponse.error({ message: writeRestriction.message, statusCode: 403 });
        }

        const rule = CHAT_MEDIA_RULES[file.mimetype];
        if (!rule || !VAULT_MESSAGE_TYPES.includes(rule.messageType) || file.size > rule.maxSize) {
            return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.UNSUPPORTED_FILE, statusCode: 400 });
        }

        const s3KeyToUpload = `dealroom/${dealRoomId}/${S3_FILE_TYPE.VAULT}/${Date.now()}-${file.originalname}`;
        const s3Key = await uploadToBucket(S3_FILE_TYPE.VAULT, file.buffer, file.originalname, file.mimetype, companyId, userId, s3KeyToUpload);

        const saved = await dealRoomDocumentRepository.create({
            deal_room_id: dealRoom.id,
            uploaded_by_user_id: userId,
            uploaded_by_role_id: roleId,
            uploaded_by_company_id: companyId || null,
            s3_key: s3Key,
            file_name: file.originalname,
            mime_type: file.mimetype,
            file_size: file.size,
            download_allowed: downloadAllowed === true,
            stage: dealRoom.stage,
            created_by: userId
        });

        notificationEvents.documentUploaded({ dealRoom, actorUserId: userId, fileName: file.originalname });

        return ServiceResponse.success({
            data: saved.toJSON(),
            message: DEAL_ROOM_DOCUMENT_MESSAGES.UPLOAD_SUCCESS,
            statusCode: 201
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.UPLOAD_FAILED, statusCode: 500 });
    }
};

const list = async (dealRoomId, userId) => {
    try {
        const { error } = await chatService.authorize(dealRoomId, userId);
        if (error) {
            return error;
        }

        const documents = await dealRoomDocumentRepository.findByDealRoomId(dealRoomId);
        return ServiceResponse.success({ data: documents, message: DEAL_ROOM_DOCUMENT_MESSAGES.FETCH_SUCCESS, statusCode: 200 });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.FETCH_FAILED, statusCode: 500 });
    }
};

/**
 * Bytes of a vault document for download. Allowed for the uploader, or for the other party
 * when the uploader chose "Download". PDFs and images are stamped with the downloader's
 * company and user; other file types are sent as stored.
 */
const download = async ({ dealRoomId, documentId, userId, companyName }) => {
    try {
        const { error } = await chatService.authorize(dealRoomId, userId);
        if (error) {
            return error;
        }

        const document = await dealRoomDocumentRepository.findById(documentId);
        if (!document || document.deal_room_id !== dealRoomId) {
            return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.NOT_FOUND, statusCode: 404 });
        }

        const isUploader = document.uploaded_by_user_id === userId;
        if (!document.download_allowed && !isUploader) {
            return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.DOWNLOAD_NOT_ALLOWED, statusCode: 403 });
        }

        let buffer = await getFileBuffer(document.s3_key);
        const ext = document.file_name.split('.').pop().toLowerCase();
        if (ext === 'pdf' || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) {
            const watermarkText = await waterMarkFunction(companyName, userId);
            buffer = ext === 'pdf'
                ? await addPdfWatermark(buffer, watermarkText)
                : await addImageWatermark(buffer, watermarkText);
        }

        matchingOutcomeEvents.documentOpened({ document, userId });

        return ServiceResponse.success({
            data: { buffer, mimeType: document.mime_type, fileName: document.file_name },
            statusCode: 200
        });
    } catch (error) {
        errorLogger.error(error);
        return ServiceResponse.error({ message: DEAL_ROOM_DOCUMENT_MESSAGES.DOWNLOAD_FAILED, statusCode: 500 });
    }
};

/** "New document shared" email to the party who did NOT upload the document. */
const sendDocumentUploadedEmail = async ({ dealRoomId, uploadedByUserId, documentName }) => {
    const dealRoom = await dealRoomRepository.findById(dealRoomId);
    const uploadedByRequester = dealRoom.requester_user_id === uploadedByUserId;
    const [user, uploader, uploaderCompany] = await Promise.all([
        userRepository.getUserById(uploadedByRequester ? dealRoom.recipient_user_id : dealRoom.requester_user_id),
        userRepository.getUserById(uploadedByUserId),
        companyRepository.getCompanyById(uploadedByRequester ? dealRoom.requester_company_id : dealRoom.recipient_company_id)
    ]);
    const fullName = (u) => [u?.first_name, u?.last_name].filter(Boolean).join(' ');

    // The subject and the HTML/text bodies come from the DEAL_ROOM_DOCUMENT_UPLOADED
    // email_template row; sendTemplatedEmail fills in the values and hands them to sendEmail.
    await sendTemplatedEmail(user.company_email, 'DEAL_ROOM_DOCUMENT_UPLOADED', {
        userName: fullName(user) || 'User',
        uploaderName: [fullName(uploader), uploaderCompany?.company_name && `(${uploaderCompany.company_name})`].filter(Boolean).join(' ') || 'A Bridge member',
        documentName,
        dealRoomUrl: `${process.env.FRONTEND_BASE_URL}${REDIRECT_ROUTES.DASHBOARD.DEAL_ROOM}/${dealRoomId}`
    });
};

module.exports = { upload, list, download, sendDocumentUploadedEmail };
