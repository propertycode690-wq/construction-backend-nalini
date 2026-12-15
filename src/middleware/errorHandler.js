const { AppError } = require('../utils/AppError');
const { sendError } = require('../utils/apiResponse');

function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      404,
      'NOT_FOUND',
      `Endpoint not found: ${req.method} ${req.originalUrl}`
    )
  );
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  // Multer file upload size/type errors
  if (err?.name === 'MulterError') {
    return sendError(res, 400, 'UPLOAD_ERROR', err.message);
  }

  // Prisma known constraint / missing table errors
  if (err?.code === 'P2002') {
    return sendError(res, 409, 'CONFLICT', 'A record with this unique value already exists.');
  }
  if (err?.code === 'P2025') {
    return sendError(res, 404, 'NOT_FOUND', 'Requested record was not found.');
  }
  if (err?.code === 'P2021') {
    return sendError(
      res,
      503,
      'DATABASE_NOT_INITIALIZED',
      'Database tables are not created yet. Restart backend so tables auto-create inside construction-new.'
    );
  }
  if (
    err?.name === 'PrismaClientInitializationError' ||
    String(err?.message || '').includes('did not initialize yet')
  ) {
    return sendError(
      res,
      503,
      'PRISMA_NOT_INITIALIZED',
      'Database client is not initialized yet. Restart backend ("npm run dev") or run "npx prisma generate".'
    );
  }

  // Never leak stack traces, SQL details, or secrets to clients
  if (process.env.NODE_ENV !== 'test') {
    console.error('[ERROR]', err?.name || 'UnhandledError', err?.code || '', err?.message || '');
  }

  const devMessage =
    process.env.NODE_ENV === 'development' && err?.message
      ? `Server error: ${err.message}`
      : 'An unexpected server error occurred.';

  return sendError(res, 500, 'INTERNAL_SERVER_ERROR', devMessage);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
