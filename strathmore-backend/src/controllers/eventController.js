import * as EventModel from '../models/eventModel.js';
import { getVenueById } from '../models/venueModel.js';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import QRCode from 'qrcode';

const buildValidationBaseUrl = (req) => {
  const configuredBase = (process.env.API_BASE_URL || '').trim();
  if (configuredBase) {
    return configuredBase.replace(/\/+$/, '');
  }

  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:5000';
  return `${protocol}://${host}`;
};

/**
 * @route   POST /api/events
 * @desc    Creates a new event. Restricted to Staff/Organizer and Admin.
 * @access  Private (Staff/Organizer, Admin)
 */
export const createEvent = catchAsync(async (req, res, next) => {
  try {
    const body = req.body || {};
    const {
      title,
      description,
      event_datetime,
      eventDatetime,
      venue_id,
      venueId,
      organizing_department,
      organizingDepartment,
      category,
      capacity,
      cover_image,
      coverImage,
      image_url,
      imageUrl,
      max_capacity,
      maxCapacity,
      club_category,
      clubCategory,
    } = body;

    const resolvedEventDatetime = event_datetime ?? eventDatetime;
    const resolvedVenueIdRaw = venue_id ?? venueId;
    const resolvedDepartment = organizing_department ?? organizingDepartment;
    const resolvedCoverImage = cover_image ?? coverImage;

    const venueIdNum = Number.parseInt(resolvedVenueIdRaw, 10);
    const uploadedImageUrl = req.file?.filename ? `/uploads/${req.file.filename}` : null;

    const parsedLegacyCapacity = Number(capacity);
    const parsedMaxCapacity = Number(maxCapacity ?? max_capacity);

    const resolvedMaxCapacity = Number.isFinite(parsedMaxCapacity) && parsedMaxCapacity > 0
      ? parsedMaxCapacity
      : Number.isFinite(parsedLegacyCapacity) && parsedLegacyCapacity > 0
        ? parsedLegacyCapacity
        : 100;

    const resolvedImageUrl = (uploadedImageUrl ?? image_url ?? imageUrl ?? resolvedCoverImage ?? null) || null;
    const resolvedClubCategory = (club_category ?? clubCategory ?? resolvedDepartment ?? 'General')
      .toString()
      .trim() || 'General';

    if (!title || !description || !resolvedEventDatetime || !venueIdNum || !resolvedDepartment) {
      return next(
        new AppError(
          'title, description, eventDatetime, venueId, and organizingDepartment are all required.',
          400
        )
      );
    }

    const event = await EventModel.createEvent({
      title,
      description,
      event_datetime: resolvedEventDatetime,
      venue_id: venueIdNum,
      organizing_department: resolvedDepartment,
      category,
      capacity: resolvedMaxCapacity,
      cover_image: resolvedCoverImage,
      image_url: resolvedImageUrl,
      max_capacity: resolvedMaxCapacity,
      club_category: resolvedClubCategory,
      organizer_id: req.user.id,
    });

    res.status(201).json({ status: 'success', message: 'Event created successfully.', event });
  } catch (error) {
    console.log("====================================");
    console.error("FOUND THE BUG:", error.message);
    console.log("====================================");
    return next(error);
  }
});

/**
 * @route   GET /api/events
 * @desc    Lists events with institutional filters + pagination.
 * @access  Public
 */
export const getAllEvents = catchAsync(async (req, res) => {
  const { category, department, status, upcomingOnly, page, limit } = req.query;

  const { events, pagination } = await EventModel.getAllEvents({
    category,
    department,
    status,
    upcomingOnly: upcomingOnly === 'true',
    page,
    limit,
  });

  res.status(200).json({ status: 'success', results: events.length, pagination, events });
});

/**
 * @route   GET /api/events/:id
 * @desc    Retrieves a single event with venue and organizer details.
 * @access  Public
 */
export const getEventById = catchAsync(async (req, res, next) => {
  const event = await EventModel.getEventById(req.params.id);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }
  res.status(200).json({ status: 'success', event });
});

/**
 * @route   PATCH /api/events/:id
 * @desc    Updates an event's details. Restricted to the owning organizer or Admin.
 * @access  Private (Staff/Organizer who owns it, or Admin)
 */
export const updateEvent = catchAsync(async (req, res, next) => {
  const event = await EventModel.getEventById(req.params.id);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }

  const isOwner = event.organizer_id === req.user.id;
  const isAdmin = req.user.role_name === 'Admin';
  if (!isOwner && !isAdmin) {
    return next(new AppError('You do not have permission to modify this event.', 403));
  }

  // Block direct tampering with attendance state through this endpoint —
  // those are mutated exclusively through the dedicated RSVP/cancel endpoints.
  const { attendees, waitlist, organizer_id, venue_id, ...allowedBody } = req.body;

  if (allowedBody.capacity !== undefined && allowedBody.capacity < event.attendee_count) {
    return next(
      new AppError(
        `Capacity cannot be set below the current number of confirmed attendees (${event.attendee_count}).`,
        400
      )
    );
  }

  // Map camelCase request body to the snake_case columns the model expects.
  const fieldMap = {
    title: allowedBody.title,
    description: allowedBody.description,
    event_datetime: allowedBody.eventDatetime,
    organizing_department: allowedBody.organizingDepartment,
    category: allowedBody.category,
    capacity: allowedBody.capacity,
    cover_image: allowedBody.coverImage,
    status: allowedBody.status,
  };

  const updated = await EventModel.updateEvent(req.params.id, fieldMap);
  res.status(200).json({ status: 'success', message: 'Event updated successfully.', event: updated });
});

/**
 * @route   DELETE /api/events/:id
 * @desc    Deletes an event. Restricted to owner or Admin.
 * @access  Private (Staff/Organizer who owns it, or Admin)
 */
export const deleteEvent = catchAsync(async (req, res, next) => {
  const event = await EventModel.getEventById(req.params.id);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }

  const isOwner = event.organizer_id === req.user.id;
  const isAdmin = req.user.role_name === 'Admin';
  if (!isOwner && !isAdmin) {
    return next(new AppError('You do not have permission to delete this event.', 403));
  }

  await EventModel.deleteEvent(req.params.id);
  res.status(200).json({ status: 'success', message: 'Event deleted successfully.' });
});

/**
 * @route   POST /api/events/:id/rsvp
 * @desc    Atomically RSVPs the authenticated user to an event.
 *           Confirms if a slot is open; otherwise appends to the waitlist.
 *           Concurrency safety is handled inside EventModel.rsvpToEvent via
 *           `SELECT ... FOR UPDATE` row locking within a transaction.
 * @access  Private
 */
export const rsvpToEvent = catchAsync(async (req, res, next) => {
  const result = await EventModel.rsvpToEvent(req.params.id, req.user.id);
  const event = await EventModel.getEventById(req.params.id);

  let ticket = null;
  if (result.outcome === 'confirmed' && result.ticketId) {
    const validationUrl = `${buildValidationBaseUrl(req)}/api/tickets/verify/${result.ticketId}`;
    const ticketReference = `UEK-${new Date().getFullYear()}-${String(result.ticketId).padStart(6, '0')}`;
    const qrCodeDataUrl = await QRCode.toDataURL(validationUrl, {
      width: 320,
      margin: 1,
    });

    ticket = {
      id: result.ticketId,
      reference: ticketReference,
      validationUrl,
      qrCodeDataUrl,
    };
  }

  res.status(200).json({
    status: 'success',
    message:
      result.outcome === 'confirmed'
        ? 'RSVP confirmed. You are registered for this event.'
        : `Event is at full capacity. You have been added to the waitlist (position ${result.position}).`,
    rsvpStatus: result.outcome,
    waitlistPosition: result.position || null,
    qrToken: result.qrToken || null,
    ticketId: result.ticketId || null,
    ticket,
    event: {
      id: event.id,
      attendeeCount: event.attendee_count,
      capacity: event.capacity,
      availableSlots: Math.max(event.capacity - event.attendee_count, 0),
      waitlistCount: event.waitlist_count,
    },
  });
});

/**
 * @route   DELETE /api/events/:id/rsvp
 * @desc    Cancels the authenticated user's RSVP (or waitlist entry).
 *           Automatically promotes the next waitlisted user (FIFO) inside
 *           the same transaction as the cancellation.
 * @access  Private
 */
export const cancelRsvp = catchAsync(async (req, res, next) => {
  const result = await EventModel.cancelRsvp(req.params.id, req.user.id);
  const event = await EventModel.getEventById(req.params.id);

  // Production note: this is where you'd trigger a notification to
  // result.promotedUserId informing them they were moved off the waitlist.

  res.status(200).json({
    status: 'success',
    message:
      result.removedFrom === 'registrations'
        ? result.promotedUserId
          ? 'RSVP cancelled. The next person on the waitlist has been automatically promoted to your slot.'
          : 'RSVP cancelled successfully.'
        : 'You have been removed from the waitlist.',
    removedFrom: result.removedFrom,
    promotedUserId: result.promotedUserId,
    event: {
      id: event.id,
      attendeeCount: event.attendee_count,
      capacity: event.capacity,
      availableSlots: Math.max(event.capacity - event.attendee_count, 0),
      waitlistCount: event.waitlist_count,
    },
  });
});

/**
 * @route   GET /api/events/:id/roster
 * @desc    Returns the full attendee + waitlist roster. Owner or Admin only.
 * @access  Private (Staff/Organizer who owns it, or Admin)
 */
export const getEventRoster = catchAsync(async (req, res, next) => {
  const event = await EventModel.getEventById(req.params.id);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }

  const isOwner = event.organizer_id === req.user.id;
  const isAdmin = req.user.role_name === 'Admin';
  if (!isOwner && !isAdmin) {
    return next(new AppError('You do not have permission to view this roster.', 403));
  }

  const { attendees, waitlist } = await EventModel.getEventRoster(req.params.id);

  res.status(200).json({
    status: 'success',
    eventTitle: event.title,
    capacity: event.capacity,
    attendees,
    waitlist,
  });
});

/**
 * @route   GET /api/events/:id/summary
 * @desc    Returns organizer attendance summary report for an event.
 * @access  Private (Staff/Organizer who owns it, or Admin)
 */
export const getEventSummary = catchAsync(async (req, res, next) => {
  const event = await EventModel.getEventById(req.params.id);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }

  const isOwner = event.organizer_id === req.user.id;
  const isAdmin = req.user.role_name === 'Admin';
  if (!isOwner && !isAdmin) {
    return next(new AppError('You do not have permission to view this event summary.', 403));
  }

  const summary = await EventModel.getEventAttendanceSummary(req.params.id);
  const turnoutRate = summary.totalIssued > 0
    ? Number(((summary.totalPresent / summary.totalIssued) * 100).toFixed(2))
    : 0;
  const noShowRate = Number((100 - turnoutRate).toFixed(2));

  res.status(200).json({
    status: 'success',
    event: {
      id: event.id,
      title: event.title,
    },
    report: {
      totalTicketsIssued: summary.totalIssued,
      totalStudentsAttended: summary.totalPresent,
      turnoutPercentageRate: turnoutRate,
      noShowRatePercentage: noShowRate,
      ticketTierBreakdown: {
        paid: summary.paidCount,
        unpaidOrFree: summary.unpaidOrFreeCount,
        cancelled: summary.cancelledCount,
      },
      peakCheckInTime: {
        hourBlock: summary.peakCheckInTimeBlock,
        checkInCount: summary.peakCheckInCount,
      },
      totalRevenueCollected: summary.totalRevenueCollected,
      revenueSource: summary.revenueSource,
      ticketUnitPrice: summary.ticketUnitPrice,
    },
  });
});

/**
 * @route   POST /api/events/:id/feedback
 * @desc    Allows a student to leave rating/comment feedback only if attended.
 * @access  Private (Student)
 */
export const createEventFeedback = catchAsync(async (req, res, next) => {
  const eventId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(eventId) || eventId < 1) {
    return next(new AppError('Event ID must be a positive integer.', 400));
  }

  const event = await EventModel.getEventById(eventId);
  if (!event) {
    return next(new AppError('No event found with that ID.', 404));
  }

  const numericRating = Number.parseInt(req.body?.rating, 10);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return next(new AppError('Rating must be an integer between 1 and 5.', 400));
  }

  const attendeeAllowed = await EventModel.hasUserActivelyAttendedEvent(eventId, req.user.id);
  if (!attendeeAllowed) {
    return next(new AppError('You can only leave feedback for events you actively attended.', 403));
  }

  const created = await EventModel.createEventFeedback({
    eventId,
    userId: req.user.id,
    rating: numericRating,
    comment: req.body?.comment,
  });

  res.status(201).json({
    status: 'success',
    message: 'Feedback submitted successfully.',
    feedback: created.feedback,
  });
});

/**
 * @route   GET /api/venues
 * @desc    Lists the pre-validated campus venue inventory (used by the
 *           event-creation dropdown on the frontend).
 * @access  Public
 */
export const getVenue = catchAsync(async (req, res, next) => {
  const venue = await getVenueById(req.params.id);
  if (!venue) {
    return next(new AppError('No venue found with that ID.', 404));
  }
  res.status(200).json({ status: 'success', venue });
});

/**
 * @route   GET /api/tickets/verify/:id
 * @desc    Validates and checks in a QR ticket by relational MySQL ticket ID.
 * @access  Private (Staff/Organizer, Admin)
 */
export const verifyTicket = catchAsync(async (req, res, next) => {
  const ticketId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(ticketId) || ticketId < 1) {
    return next(new AppError('Ticket ID must be a positive integer.', 400));
  }

  const ticket = await EventModel.verifyTicketById(ticketId, req.user.id);

  res.status(200).json({
    status: 'success',
    message: 'Valid Ticket - Checked In Successfully',
    ticket,
  });
});

const respondWithTicketDetails = async (req, res, next, identifierLookupFn) => {
  const ticket = await identifierLookupFn();

  const isOwner = Number(ticket.student.id) === Number(req.user.id);
  const isAdmin = req.user.role_name === 'Admin';
  const isOrganizer = req.user.role_name === 'Staff/Organizer';

  if (!isOwner && !isAdmin && !isOrganizer) {
    return next(new AppError('You do not have permission to view this ticket.', 403));
  }

  const validationUrl = `${buildValidationBaseUrl(req)}/api/tickets/verify/${ticket.id}`;
  const qrCodeDataUrl = await QRCode.toDataURL(validationUrl, {
    width: 320,
    margin: 1,
  });

  res.status(200).json({
    status: 'success',
    ticket: {
      ...ticket,
      validationUrl,
      qrCodeDataUrl,
    },
  });
};

/**
 * @route   GET /api/tickets/:ticketId
 * @desc    Fetches ticket details by legacy numeric ID or UEK reference string.
 * @access  Private
 */
export const getTicketByIdentifier = catchAsync(async (req, res, next) => {
  await respondWithTicketDetails(req, res, next, () => EventModel.getTicketDetailsByIdentifier(req.params.ticketId));
});

/**
 * @route   GET /api/tickets/reference/:referenceId
 * @desc    Fetches ticket details by unique ticket reference ID.
 * @access  Private
 */
export const getTicketByReference = catchAsync(async (req, res, next) => {
  await respondWithTicketDetails(req, res, next, () => EventModel.getTicketDetailsByReference(req.params.referenceId));
});
