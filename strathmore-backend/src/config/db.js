import mysql from 'mysql2/promise';

/**
 * A connection pool (not a single connection) so concurrent requests —
 * e.g. multiple students RSVPing simultaneously — each get their own
 * connection rather than queuing behind a single shared one.
 */
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'strathmore_events',
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT, 10) || 10,
  queueLimit: 0,
  decimalNumbers: true,
});

/**
 * Simple startup check — fails fast and loudly if the DB is unreachable,
 * rather than letting the first incoming request discover that.
 */
export const verifyConnection = async () => {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
    console.log('[MySQL] Connection pool verified.');
  } finally {
    conn.release();
  }
};

export default pool;
