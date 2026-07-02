import {
  findUserByEmail,
  createUser,
  comparePassword,
  toSafeUser,
  setPasswordResetToken,
  findUserByResetToken,
  updatePasswordAndClearResetToken,
} from '../models/userModel.js';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import { signToken } from '../utils/jwt.js';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import bcrypt from 'bcryptjs';

const allowedDomains = [
  'strathmore.edu',
  'students.uonbi.ac.ke',
  'students.ku.ac.ke',
  'students.jkuat.ac.ke',
  'jkuat.ac.ke',
  'usiu.ac.ke',
];

function buildAuthResponse(user) {
  const dbRole = user.role_name;
  const token = signToken({ id: user.id, role: dbRole });
  return { token, user: { ...toSafeUser(user), role: dbRole } };
}

/**
 * @route   POST /api/auth/register
 * @desc    Registers a new institutional user (simulated SSO sign-up).
 *           Only @strathmore.edu addresses are accepted. Role is resolved
 *           from incoming request payload.
 * @access  Public
 */
export const register = catchAsync(async (req, res, next) => {
  const { fullName, email, password, role, roleName, admissionOrStaffId, department } = req.body;

  if (!fullName || !email || !password) {
    return next(new AppError('Full name, institutional email, and password are required.', 400));
  }

  const extractedDomain = (email.toString().split('@')[1] || '').toLowerCase().trim();
  if (!allowedDomains.includes(extractedDomain)) {
    return next(
      new AppError(
        'Error: Registration is restricted to authorized Kenyan university student emails only.',
        400
      )
    );
  }

  if (password.length < 8) {
    return next(new AppError('Password must be at least 8 characters.', 400));
  }

  const existingUser = await findUserByEmail(email);
  if (existingUser) {
    return next(new AppError('An account with this institutional email already exists.', 409));
  }

  const incomingRole = (roleName || role || '').toString().trim();
  if (!incomingRole) {
    return next(new AppError('Role is required for registration.', 400));
  }

  const user = await createUser({
    fullName,
    email,
    password,
    roleName: incomingRole,
    admissionOrStaffId,
    department,
  });

  const payload = buildAuthResponse(user);
  res.status(201).json({ status: 'success', message: 'Registration successful.', ...payload });
});

/**
 * @route   POST /api/auth/login
 * @desc    Authenticates a user (simulated Strathmore SSO) and issues a JWT.
 * @access  Public
 */
export const login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(new AppError('Email and password are required.', 400));
  }

  const extractedDomain = (email.toString().split('@')[1] || '').toLowerCase().trim();
  if (!allowedDomains.includes(extractedDomain)) {
    return next(
      new AppError('Error: Registration is restricted to authorized Kenyan university student emails only.', 400)
    );
  }

  const user = await findUserByEmail(email, { includePassword: true });

  if (!user || !(await comparePassword(password, user.password_hash))) {
    return next(new AppError('Incorrect email or password.', 401));
  }

  if (!user.is_active) {
    return next(new AppError('This account has been deactivated. Contact the system administrator.', 403));
  }

  const payload = buildAuthResponse(user);
  res.status(200).json({ status: 'success', message: 'Login successful.', ...payload });
});

/**
 * @route   GET /api/auth/me
 * @desc    Returns the currently authenticated user's profile.
 * @access  Private
 */
export const getMe = catchAsync(async (req, res) => {
  res.status(200).json({ status: 'success', user: toSafeUser(req.user) });
});

/**
 * @route   POST /api/auth/logout
 * @desc    Stateless JWT logout (client discards the token).
 * @access  Private
 */
export const logout = catchAsync(async (req, res) => {
  res.status(200).json({ status: 'success', message: 'Logged out successfully.' });
});

/**
 * @route   POST /api/auth/forgot-password
 * @desc    Generates a one-time password reset token and emails reset link.
 * @access  Public
 */
export const forgotPassword = catchAsync(async (req, res, next) => {
  const { email } = req.body;

  if (!email) {
    return next(new AppError('Email is required.', 400));
  }

  const user = await findUserByEmail(email);
  if (!user) {
    return next(new AppError('No account exists with that email.', 404));
  }

  const resetToken = crypto.randomBytes(20).toString('hex');
  const resetTokenExpires = new Date(Date.now() + 60 * 60 * 1000);
  await setPasswordResetToken(email, resetToken, resetTokenExpires);

  const transporter = nodemailer.createTransport({
    host: 'smtp.resend.com',
    secure: true,
    port: 465,
    auth: {
      user: 'resend',
      pass: 're_jnoJSZbE_HLEETQ6zVc8s5TJxxm6TbLxg',
    },
  });

  const html = `
    <div style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#334155;">
      <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #d4af37;border-radius:16px;overflow:hidden;">
        <div style="padding:20px 24px;background:linear-gradient(135deg,#7A1C31,#91263F);color:#fff;">
          <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;font-weight:800;text-transform:uppercase;">UniEvents Kenya</p>
          <h2 style="margin:0;font-size:24px;">Reset Your Password</h2>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 14px;font-size:14px;line-height:1.7;">Copy and paste the link below into your browser address bar to reset your password:</p>
          <textarea readonly style="width: 100%; height: 50px; padding: 10px; background: #f4f4f4; border: 1px solid #ccc; font-family: monospace; resize: none;">http://localhost:5173/reset-password/${resetToken}</textarea>
          <p style="margin:16px 0 0;font-size:12px;color:#64748b;line-height:1.7;">This link expires in 1 hour. If you did not request this, you can safely ignore this email.</p>
        </div>
      </div>
    </div>
  `;

  const mailOptions = {
    from: 'UniEvents Kenya <onboarding@resend.dev>',
    to: user.email,
    subject: 'Reset Your UniEvents Kenya Password',
    html,
  };

  await transporter.sendMail(mailOptions);

  res.status(200).json({ status: 'success', message: 'Password reset link sent to your email.' });
});

/**
 * @route   POST /api/auth/reset-password/:token
 * @desc    Verifies token + expiry and updates user password.
 * @access  Public
 */
export const resetPassword = catchAsync(async (req, res, next) => {
  const { token } = req.params;
  const { newPassword } = req.body;

  if (!newPassword || newPassword.length < 6) {
    return next(new AppError('New password must be at least 6 characters long.', 400));
  }

  const user = await findUserByResetToken(token);
  if (!user) {
    return next(new AppError('Invalid or expired reset token.', 400));
  }

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  await updatePasswordAndClearResetToken(user.id, hashedPassword);

  res.status(200).json({ status: 'success', message: 'Password reset successful. You can now log in.' });
});
