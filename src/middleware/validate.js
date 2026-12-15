const { AppError } = require('../utils/AppError');

/**
 * Validates `req.body`, `req.query`, and/or `req.params` using Zod schemas.
 */
function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      return next();
    } catch (err) {
      if (err?.name === 'ZodError') {
        const issues = err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        return next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid request input.', issues)
        );
      }
      return next(err);
    }
  };
}

module.exports = { validate };
