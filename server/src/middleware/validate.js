const { ZodError } = require('zod');
const AppError = require('../utils/AppError');

/**
 * Validates req.body, req.query, and/or req.params against Zod schemas.
 * Stores parsed values back onto req so controllers receive coerced/trimmed values.
 */
function validate(schemas = {}) {
  return function validationMiddleware(req, _res, next) {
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
      if (err instanceof ZodError) {
        const details = err.issues.map((issue) => ({
          field: issue.path.join('.') || 'root',
          message: issue.message,
        }));
        return next(
          new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
        );
      }
      return next(err);
    }
  };
}

module.exports = validate;
