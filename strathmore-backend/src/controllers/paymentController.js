import * as EventModel from '../models/eventModel.js';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';

const MPESA_PHONE_REGEX = /^(2547\d{8}|07\d{8})$/;

const delay = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

export const simulateStkPush = catchAsync(async (req, res, next) => {
  const ticketId = Number.parseInt(req.body?.ticketId, 10);
  const rawPhone = (req.body?.phoneNumber || '').toString().trim().replace(/\s+/g, '');

  if (!Number.isInteger(ticketId) || ticketId < 1) {
    return next(new AppError('ticketId must be a positive integer.', 400));
  }

  if (!MPESA_PHONE_REGEX.test(rawPhone)) {
    return next(new AppError('Phone number must be in format 2547XXXXXXXX or 07XXXXXXXX.', 400));
  }

  const normalizedPhone = rawPhone.startsWith('0') ? `254${rawPhone.slice(1)}` : rawPhone;
  const ticket = await EventModel.getTicketDetailsByIdentifier(String(ticketId));

  const isOwner = Number(ticket.student.id) === Number(req.user.id);
  const isAdmin = req.user.role_name === 'Admin';
  const isOrganizer = req.user.role_name === 'Staff/Organizer';

  if (!isOwner && !isAdmin && !isOrganizer) {
    return next(new AppError('You do not have permission to pay for this ticket.', 403));
  }

  await delay(2000);

  const paymentUpdate = await EventModel.markTicketAsPaid(ticketId, normalizedPhone);

  res.status(200).json({
    status: 'success',
    message: 'M-Pesa STK simulation successful. Ticket marked as paid.',
    payment: {
      ticketId: paymentUpdate.id,
      paymentStatus: paymentUpdate.payment_status,
      attendanceStatus: paymentUpdate.attendance_status,
      phoneNumber: paymentUpdate.phone_number,
    },
  });
});
