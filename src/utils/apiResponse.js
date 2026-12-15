function sendSuccess(res, data = {}, meta = {}, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
    meta,
  });
}

function sendError(res, statusCode, code, message, details = undefined) {
  const errorPayload = { code, message };
  if (details !== undefined) {
    errorPayload.details = details;
  }
  return res.status(statusCode).json({
    success: false,
    error: errorPayload,
  });
}

module.exports = {
  sendSuccess,
  sendError,
};
