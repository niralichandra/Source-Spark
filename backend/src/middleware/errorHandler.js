const { HttpError } = require('../utils/httpError');

const notFoundHandler = (req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Route not found' } });
};

// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by their 4 arguments
const errorHandler = (err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON' } });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large' } });
  }

  // Unexpected error: log the details, but never send them to the client.
  console.error(err);
  return res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
};

module.exports = { notFoundHandler, errorHandler };
