const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function validateEnv(rawEnv = process.env) {
  const nodeEnv = rawEnv.NODE_ENV || 'development';
  const port = parsePositiveInt(rawEnv.PORT, 5000);
  const databaseUrl = rawEnv.DATABASE_URL || '';
  const jwtAccessSecret = rawEnv.JWT_ACCESS_SECRET || '';
  const jwtAccessExpiresIn = rawEnv.JWT_ACCESS_EXPIRES_IN || '8h';
  const appOrigin = rawEnv.APP_ORIGIN || 'http://localhost:5173';
  const uploadDir = rawEnv.UPLOAD_DIR || './uploads';
  const maxUploadSizeBytes = parsePositiveInt(
    rawEnv.MAX_UPLOAD_SIZE_BYTES,
    10 * 1024 * 1024
  );

  const warnings = [];
  if (!databaseUrl) {
    warnings.push('DATABASE_URL is not configured yet in backend/.env');
  } else if (!databaseUrl.includes('/construction-new')) {
    warnings.push(
      'DATABASE_URL must point strictly to the approved database name: construction-new'
    );
  }

  if (!jwtAccessSecret || jwtAccessSecret.length < 16) {
    warnings.push('JWT_ACCESS_SECRET is missing or shorter than 16 characters');
  }

  if (nodeEnv === 'production' && warnings.length > 0) {
    throw new Error(`Invalid production configuration: ${warnings.join('; ')}`);
  }

  return {
    nodeEnv,
    port,
    databaseUrl,
    jwtAccessSecret,
    jwtAccessExpiresIn,
    appOrigin,
    uploadDir,
    maxUploadSizeBytes,
    warnings,
  };
}

const env = validateEnv(process.env);

module.exports = {
  env,
  validateEnv,
};
