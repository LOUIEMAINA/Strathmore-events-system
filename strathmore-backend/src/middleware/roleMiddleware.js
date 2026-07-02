import AppError from '../utils/AppError.js';

/**
 * Restricts a route to one or more roles. Must be used AFTER `protect`,
 * since it relies on `req.user.role_name` being populated from the DB join.
 *
 * Usage:
 *   router.post('/events', protect, restrictTo('Staff/Organizer', 'Admin'), createEvent);
 */
const restrictTo = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication is required before role authorization can be checked.', 401));
    }

    if (!allowedRoles.includes(req.user.role_name)) {
      return next(
        new AppError(
          `Access denied. This action requires one of the following roles: ${allowedRoles.join(', ')}.`,
          403
        )
      );
    }

    next();
  };
};

export default restrictTo;
