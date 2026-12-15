const { env } = require('../config/env');
const { checkDatabaseConnection } = require('../config/databaseHealth');
const { sendSuccess } = require('../utils/apiResponse');

async function getHealth(_req, res) {
  const dbCheck = await checkDatabaseConnection();

  return sendSuccess(res, {
    status: 'ok',
    service: 'construction-new-backend',
    apiVersion: 'v1',
    environment: env.nodeEnv,
    targetDatabase: 'construction-new',
    databaseUrlConfigured: Boolean(
      env.databaseUrl && !env.databaseUrl.includes('YOUR_USERNAME')
    ),
    database: {
      connected: dbCheck.connected,
      name: dbCheck.database,
      version: dbCheck.version || null,
      message: dbCheck.message,
    },
    timestamp: new Date().toISOString(),
  });
}

module.exports = {
  getHealth,
};
