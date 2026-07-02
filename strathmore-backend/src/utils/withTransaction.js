import pool from '../config/db.js';

/**
 * Runs `callback` inside a single MySQL transaction (BEGIN / COMMIT / ROLLBACK)
 * using one dedicated connection checked out from the pool for the duration
 * of the callback. This is the raw-SQL equivalent of Mongoose's
 * `session.withTransaction()` and is what makes the RSVP/waitlist logic
 * atomic under concurrent requests.
 *
 * `callback` receives the live connection and must use it (not `pool`)
 * for every query inside the transaction, so all statements share the
 * same transactional context.
 *
 * On success: COMMIT is called and the callback's return value is returned.
 * On any thrown error: ROLLBACK is called and the error is re-thrown,
 * letting catchAsync forward it to the error middleware unchanged.
 */
export const withTransaction = async (callback) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};
