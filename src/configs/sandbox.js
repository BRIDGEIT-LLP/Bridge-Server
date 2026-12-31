const axios = require('axios');

// GST compliance lookup — LIVE key pair, api.sandbox.co.in host.
const sandboxGstClient = axios.create({
    baseURL: process.env.SANDBOX_API_BASE_URL,
    headers: {
        'x-api-key': process.env.SANDBOX_API_KEY,
        'x-api-secret': process.env.SANDBOX_API_SECRET,
        'x-api-version': process.env.SANDBOX_API_VERSION,
        'Content-Type': 'application/json'
    }
});

module.exports = { sandboxGstClient };
