import { verifyToken } from '../utils/jwt.js';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import { findUserById } from '../models/userModel.js';

/**
 * Protects a route by requiring a valid Bearer JWT.
 * On success, attaches the authenticated user record to `req.user`.
 */
const protect = catchAsync(async (req, res, next) => {
  let token;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }

  if (!token) {
    return next(new AppError('You are not logged in. Please log in to access this resource.', 401));
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Your session has expired. Please log in again.', 401));
    }
    return next(new AppError('Invalid authentication token.', 401));
  }

  const currentUser = await findUserById(decoded.id);
  if (!currentUser) {
    return next(new AppError('The user belonging to this token no longer exists.', 401));
  }

  if (!currentUser.is_active) {
    return next(new AppError('This account has been deactivated. Contact the system administrator.', 403));
  }

  req.user = currentUser; // { id, full_name, email, role_id, role_name, department, ... }
  next();
});

export default protect;
