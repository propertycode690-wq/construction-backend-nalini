const path = require('path');
const fs = require('fs');
const { env } = require('./env');

const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function resolveUploadRoot() {
  const uploadPath = path.resolve(__dirname, '../../', env.uploadDir);
  if (!fs.existsSync(uploadPath)) {
    fs.mkdirSync(uploadPath, { recursive: true });
  }
  return uploadPath;
}

module.exports = {
  ALLOWED_IMAGE_MIME_TYPES,
  maxUploadSizeBytes: env.maxUploadSizeBytes,
  resolveUploadRoot,
};
