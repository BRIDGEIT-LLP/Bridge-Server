process.env.APP_ENV = 'local';
require('dotenv').config();
const { sequelize, Company } = require('./src/models');

(async () => {
    const companies = await Company.findAll({
        where: { gst_number: '27AAECF9908R1ZR' },
        attributes: [
            'id', 'company_name', 'company_email', 'gst_number', 'is_gst_verified',
            'gst_verification_status', 'gst_registered_name', 'cin_number', 'is_cin_verified',
            'mca_verification_status', 'mca_registered_name', 'name_match_status', 'name_match_note',
            'created_at', 'updated_at'
        ],
        order: [['created_at', 'ASC']]
    });
    console.log(JSON.stringify(companies.map((c) => c.toJSON()), null, 2));
    await sequelize.close();
})().catch((e) => { console.error(e); process.exit(1); });
