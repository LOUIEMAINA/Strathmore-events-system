/**
 * Wraps an async controller function so any thrown/rejected error is
 * forwarded to Express's error-handling middleware via next(), instead
 * of requiring a try/catch block in every single controller.
 *
 * Usage: router.get('/', catchAsync(myController));
 */
const catchAsync = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export default catchAsync;
