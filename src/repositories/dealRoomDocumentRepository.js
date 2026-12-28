'use strict';

const { DealRoomDocument, User, CompanyRoleMaster } = require('../models');

const create = async (data, { transaction } = {}) => {
    return await DealRoomDocument.create(data, { transaction });
};

const findByDealRoomId = async (dealRoomId) => {
    return await DealRoomDocument.findAll({
        where: { deal_room_id: dealRoomId, is_deleted: false },
        include: [
            { model: User, as: 'uploader', attributes: ['id', 'first_name', 'last_name'] },
            { model: CompanyRoleMaster, as: 'uploaderRole', attributes: ['id', 'role_code', 'role_name'] }
        ],
        order: [['created_at', 'DESC'], ['id', 'DESC']]
    });
};

const findById = async (documentId) => {
    return await DealRoomDocument.findOne({ where: { id: documentId, is_deleted: false } });
};

const findByS3Key = async (s3Key) => {
    return await DealRoomDocument.findOne({ where: { s3_key: s3Key, is_deleted: false } });
};

module.exports = { create, findByDealRoomId, findById, findByS3Key };
