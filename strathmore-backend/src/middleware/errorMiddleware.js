import AppError from '../utils/AppError.js';

/**
 * Translates known MySQL/mysql2 error codes into clean AppError instances
 * so the client always receives a consistent { status, message } shape,
 * instead of a raw driver error leaking table/column names.
 */
function handleMysqlErrors(err) {
  switch (err.code) {
    case 'ER_DUP_ENTRY': {
      // Duplicate unique/composite key — e.g. email already registered,
      // or a (event_id, user_id) duplicate RSVP attempt.
      return new AppError('That record already exists or violates a uniqueness constraint.', 409);
    }
    case 'ER_NO_REFERENCED_ROW_2':
    case 'ER_NO_REFERENCED_ROW': {
      // Foreign key violation — referenced venue/user/event does not exist.
      return new AppError('A referenced record (e.g. venue, user, or event) does not exist.', 400);
    }
    case 'ER_ROW_IS_REFERENCED_2':
    case 'ER_ROW_IS_REFERENCED': {
      // Attempt to delete a row that's still referenced elsewhere via FK.
      return new AppError('This record cannot be deleted because other records depend on it.', 409);
    }
    case 'ER_CHECK_CONSTRAINT_VIOLATED': {
      // e.g. email domain CHECK constraint, capacity > 0 CHECK constraint.
      return new AppError('The submitted data violates a database integrity constraint.', 400);
    }
    case 'ER_BAD_NULL_ERROR': {
      return new AppError('A required field was missing.', 400);
    }
    case 'ECONNREFUSED':
    case 'PROTOCOL_CONNECTION_LOST': {
      return new AppError('Database connection error. Please try again shortly.', 503);
    }
    default:
      return err;
  }
}

/**
 * Central error-handling middleware. Must be registered LAST in app.js.
 */
const errorHandler = (err, req, res, next) => {
  let error = handleMysqlErrors(err);

  const statusCode = error.statusCode || 500;
  const status = error.status || 'error';
  const isOperational = error.isOperational || false;

  if (!isOperational) {
    console.error('[UNEXPECTED ERROR]', err);
  }

  res.status(statusCode).json({
    status,
    message: isOperational ? error.message : 'Something went wrong on the server.',
    ...(process.env.NODE_ENV === 'development' && !isOperational ? { stack: err.stack } : {}),
  });
};

export default errorHandler;
