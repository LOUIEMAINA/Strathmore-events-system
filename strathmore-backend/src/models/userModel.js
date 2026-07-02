import pool from '../config/db.js';
import bcrypt from 'bcryptjs';

const ALLOWED_DOMAINS = [
  'strathmore.edu',
  'students.uonbi.ac.ke',
  'students.ku.ac.ke',
  'students.jkuat.ac.ke',
  'jkuat.ac.ke',
  'usiu.ac.ke',
];

/**
 * Institutional email validator — same rule enforced again at the DB layer
 * via the CHECK constraint in schema.sql. Checking here too lets us reject
 * bad input with a clean error message before ever reaching the database.
 */
export function isInstitutionalEmail(email) {
  if (!email) return false;
  const extractedDomain = (email.toString().split('@')[1] || '').toLowerCase().trim();
  return ALLOWED_DOMAINS.includes(extractedDomain);
}

/**
 * Strips the password hash before a user row is ever sent to the client.
 */
export function toSafeUser(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

export async function findUserByEmail(email, { includePassword = false } = {}) {
  const cols = includePassword
    ? 'u.*, r.role_name'
    : 'u.id, u.full_name, u.email, u.admission_or_staff_id, u.role_id, r.role_name, u.department, u.is_active, u.created_at, u.updated_at';

  const [rows] = await pool.query(
    `SELECT ${cols} FROM users u JOIN roles r ON u.role_id = r.id WHERE u.email = ? LIMIT 1`,
    [email.toLowerCase()]
  );
  return rows[0] || null;
}

export async function findUserById(id) {
  const [rows] = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.admission_or_staff_id, u.role_id, r.role_name,
            u.department, u.is_active, u.created_at, u.updated_at
     FROM users u JOIN roles r ON u.role_id = r.id
     WHERE u.id = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * Creates a new user with a bcrypt-hashed password.
 * `roleName` is resolved against the `roles` lookup table — defaults to 'Student'
 * and the caller (authController) is responsible for never trusting a
 * client-supplied role on public registration.
 */
export async function createUser({ fullName, email, password, roleName = 'Student', admissionOrStaffId = null, department = null }) {
  if (!isInstitutionalEmail(email)) {
    throw new Error('Registration is restricted to authorized Kenyan university student emails only.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const [roleRows] = await pool.query('SELECT id FROM roles WHERE role_name = ? LIMIT 1', [roleName]);
  if (!roleRows[0]) {
    throw new Error(`Role "${roleName}" does not exist.`);
  }
  const roleId = roleRows[0].id;

  const [result] = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, admission_or_staff_id, role_id, department)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [fullName, email.toLowerCase(), passwordHash, admissionOrStaffId, roleId, department]
  );

  return findUserById(result.insertId);
}

export async function comparePassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

export async function setUserActive(userId, isActive) {
  await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [isActive, userId]);
}

export async function updateUserRole(userId, roleName) {
  const [roleRows] = await pool.query('SELECT id FROM roles WHERE role_name = ? LIMIT 1', [roleName]);
  if (!roleRows[0]) {
    throw new Error(`Role "${roleName}" does not exist.`);
  }
  await pool.query('UPDATE users SET role_id = ? WHERE id = ?', [roleRows[0].id, userId]);
  return findUserById(userId);
}

export async function setPasswordResetToken(email, resetToken, resetTokenExpires) {
  const [result] = await pool.query(
    'UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE email = ?',
    [resetToken, resetTokenExpires, email.toLowerCase()]
  );
  return result.affectedRows > 0;
}

export async function findUserByResetToken(resetToken) {
  const [rows] = await pool.query(
    'SELECT id, email FROM users WHERE reset_token = ? AND reset_token_expires > NOW() LIMIT 1',
    [resetToken]
  );
  return rows[0] || null;
}

export async function updatePasswordAndClearResetToken(userId, passwordHash) {
  await pool.query(
    'UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?',
    [passwordHash, userId]
  );
}
