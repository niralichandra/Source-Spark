const { badRequest } = require('../utils/httpError');

/**
 * Validates request parts against zod schemas and stores the parsed values on req.validated.
 * Usage: validate({ body: schema, query: schema, params: schema })
 */
const validate = (schemas) => (req, res, next) => {
  req.validated = req.validated || {};

  for (const part of ['params', 'query', 'body']) {
    const schema = schemas[part];
    if (!schema) continue;

    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(badRequest(details[0]?.message || 'Invalid request', details));
    }
    req.validated[part] = result.data;
  }

  return next();
};

module.exports = validate;
