import crypto from 'crypto';
import pool from '../config/db.js';
import { withTransaction } from '../utils/withTransaction.js';
import AppError from '../utils/AppError.js';

// ── Basic CRUD ────────────────────────────────────────────────────────────

export async function createEvent({
  title,
  description,
  event_datetime,
  venue_id,
  organizing_department,
  category,
  capacity,
  cover_image,
  image_url,
  max_capacity,
  club_category,
  organizer_id,
}) {
  return withTransaction(async (conn) => {
    const resolvedMaxCapacity = Number(max_capacity ?? capacity);
    if (!Number.isFinite(resolvedMaxCapacity) || resolvedMaxCapacity < 1) {
      throw new AppError('Capacity must be a positive number.', 400);
    }

    // Lock the venue row and verify the requested capacity does not exceed
    // the room's approved safety limit (Chapter 2's "real-time capacity caps").
    const [venueRows] = await conn.query('SELECT max_capacity FROM venues WHERE id = ? FOR UPDATE', [venue_id]);
    if (!venueRows[0]) {
      throw new AppError('No venue found with that ID.', 404);
    }
    if (resolvedMaxCapacity > venueRows[0].max_capacity) {
      throw new AppError(
        `Capacity (${resolvedMaxCapacity}) cannot exceed the venue's approved maximum (${venueRows[0].max_capacity}).`,
        400
      );
    }

    const [result] = await conn.query(
      `INSERT INTO events
        (title, description, event_datetime, venue_id, organizing_department, category, capacity, cover_image, image_url, max_capacity, club_category, organizer_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        title,
        description,
        event_datetime,
        venue_id,
        organizing_department,
        category,
        resolvedMaxCapacity,
        cover_image,
        image_url || cover_image || null,
        resolvedMaxCapacity,
        club_category,
        organizer_id,
      ]
    );

    return getEventById(result.insertId, conn);
  });
}

/**
 * Fetches a single event with venue details and live attendee/waitlist counts joined in.
 * Accepts an optional connection so it can be called from inside an existing transaction.
 */
export async function getEventById(eventId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT
        e.*,
        v.room_name, v.building, v.venue_type, v.online_link, v.max_capacity AS venue_max_capacity,
        u.full_name AS organizer_name, u.email AS organizer_email,
        (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS attendee_count,
        (SELECT COUNT(*) FROM waitlist w WHERE w.event_id = e.id) AS waitlist_count
     FROM events e
     JOIN venues v ON e.venue_id = v.id
     JOIN users u ON e.organizer_id = u.id
     WHERE e.id = ?
     LIMIT 1`,
    [eventId]
  );
  return rows[0] || null;
}

export async function getAllEvents({ category, department, status, upcomingOnly, page = 1, limit = 12 }) {
  const conditions = [];
  const params = [];

  if (category) {
    conditions.push('e.category = ?');
    params.push(category);
  }
  if (department) {
    conditions.push('e.organizing_department = ?');
    params.push(department);
  }
  if (status) {
    conditions.push('e.status = ?');
    params.push(status);
  }
  if (upcomingOnly) {
    conditions.push('e.event_datetime >= NOW()');
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const pageNum = Math.max(parseInt(page, 10) || 1, 1);
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 100);
  const offset = (pageNum - 1) * limitNum;

  const [rows] = await pool.query(
    `SELECT
        e.id, e.title, e.description, e.event_datetime, e.organizing_department, e.organizer_id,
      e.category, e.capacity, e.cover_image, e.image_url, e.max_capacity, e.club_category, e.status, e.created_at,
        v.room_name, v.building, v.venue_type, v.online_link,
        u.full_name AS organizer_name,
        (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS attendee_count,
        (SELECT COUNT(*) FROM waitlist w WHERE w.event_id = e.id) AS waitlist_count
     FROM events e
     JOIN venues v ON e.venue_id = v.id
     JOIN users u ON e.organizer_id = u.id
     ${whereClause}
     ORDER BY e.event_datetime ASC
     LIMIT ? OFFSET ?`,
    [...params, limitNum, offset]
  );

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total FROM events e ${whereClause}`,
    params
  );
  const total = countRows[0].total;

  return {
    events: rows,
    pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
  };
}

export async function updateEvent(eventId, fields) {
  const allowedFields = ['title', 'description', 'event_datetime', 'organizing_department', 'category', 'capacity', 'cover_image', 'status'];
  const setClauses = [];
  const params = [];

  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key) && value !== undefined) {
      setClauses.push(`${key} = ?`);
      params.push(value);
    }
  }

  if (setClauses.length === 0) return getEventById(eventId);

  params.push(eventId);
  await pool.query(`UPDATE events SET ${setClauses.join(', ')} WHERE id = ?`, params);
  return getEventById(eventId);
}

export async function deleteEvent(eventId) {
  await pool.query('DELETE FROM events WHERE id = ?', [eventId]);
}

// ── RSVP / Waitlist algorithm ────────────────────────────────────────────────

/**
 * Generates a cryptographically random, unguessable QR ticket token.
 */
function generateQrToken() {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Atomically RSVPs a user to an event.
 *
 * Concurrency strategy: `SELECT ... FOR UPDATE` on the event row takes an
 * exclusive row lock for the duration of the transaction. Any other
 * transaction trying to RSVP the SAME event blocks until this one commits
 * or rolls back — eliminating the classic "two students take the last seat"
 * race condition. This is the relational equivalent of MongoDB's
 * `session.withTransaction`, but expressed as native InnoDB row locking
 * rather than a multi-document transaction.
 *
 * Returns: { outcome: 'confirmed' | 'waitlisted', position?, qrToken? }
 */
export async function rsvpToEvent(eventId, userId) {
  return withTransaction(async (conn) => {
    // Lock the event row first — this is what serializes concurrent RSVPs
    // for the same event into a queue at the database level.
    const [eventRows] = await conn.query('SELECT * FROM events WHERE id = ? FOR UPDATE', [eventId]);
    const event = eventRows[0];
    if (!event) {
      throw new AppError('No event found with that ID.', 404);
    }
    if (event.status !== 'active' && event.status !== 'full') {
      throw new AppError(`This event is ${event.status} and is not currently accepting RSVPs.`, 400);
    }
    if (new Date(event.event_datetime) < new Date()) {
      throw new AppError('This event has already taken place.', 400);
    }

    // Reject duplicate registration or duplicate waitlist entry.
    const [existingReg] = await conn.query(
      "SELECT id FROM registrations WHERE event_id = ? AND user_id = ? AND status = 'confirmed' LIMIT 1",
      [eventId, userId]
    );
    if (existingReg[0]) {
      throw new AppError('You are already registered for this event.', 409);
    }
    const [existingWait] = await conn.query(
      'SELECT position FROM waitlist WHERE event_id = ? AND user_id = ? LIMIT 1',
      [eventId, userId]
    );
    if (existingWait[0]) {
      throw new AppError(`You are already on the waitlist (position ${existingWait[0].position}).`, 409);
    }

    // Count current confirmed attendees — read happens inside the locked
    // transaction, so this count cannot change underneath us before we act on it.
    const [countRows] = await conn.query(
      "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status = 'confirmed'",
      [eventId]
    );
    const attendeeCount = countRows[0].count;

    if (attendeeCount < event.capacity) {
      // Slot available — insert as confirmed.
      const qrToken = generateQrToken();
      const [insertResult] = await conn.query(
        `INSERT INTO registrations (event_id, user_id, qr_code_token, status) VALUES (?, ?, ?, 'confirmed')`,
        [eventId, userId, qrToken]
      );

      // If this registration fills the event exactly to capacity, flip status to 'full'.
      if (attendeeCount + 1 >= event.capacity && event.status !== 'full') {
        await conn.query("UPDATE events SET status = 'full' WHERE id = ?", [eventId]);
      }

      await writeAuditLog(conn, userId, 'REGISTER', 'event', eventId, { qrToken });

      return { outcome: 'confirmed', qrToken, ticketId: insertResult.insertId };
    }

    // Event is full — append to the ordered waitlist.
    const [maxPosRows] = await conn.query(
      'SELECT COALESCE(MAX(position), 0) AS maxPos FROM waitlist WHERE event_id = ?',
      [eventId]
    );
    const nextPosition = maxPosRows[0].maxPos + 1;

    await conn.query(
      'INSERT INTO waitlist (event_id, user_id, position) VALUES (?, ?, ?)',
      [eventId, userId, nextPosition]
    );

    await writeAuditLog(conn, userId, 'JOIN_WAITLIST', 'event', eventId, { position: nextPosition });

    return { outcome: 'waitlisted', position: nextPosition };
  });
}

/**
 * Cancels a user's RSVP (or removes them from the waitlist).
 *
 * If the user was a confirmed attendee, the first person in the waitlist
 * (lowest `position`) is automatically promoted: their waitlist row is
 * deleted and a new confirmed registration row is inserted for them,
 * inside the SAME transaction as the cancellation — so the cancellation
 * and the promotion either both happen or neither does.
 *
 * Returns: { removedFrom: 'registrations' | 'waitlist', promotedUserId? }
 */
export async function cancelRsvp(eventId, userId) {
  return withTransaction(async (conn) => {
    const [eventRows] = await conn.query('SELECT * FROM events WHERE id = ? FOR UPDATE', [eventId]);
    const event = eventRows[0];
    if (!event) {
      throw new AppError('No event found with that ID.', 404);
    }

    const [regRows] = await conn.query(
      "SELECT id FROM registrations WHERE event_id = ? AND user_id = ? AND status = 'confirmed' LIMIT 1",
      [eventId, userId]
    );

    if (regRows[0]) {
      // Cancel the confirmed registration.
      await conn.query("UPDATE registrations SET status = 'cancelled' WHERE id = ?", [regRows[0].id]);
      await writeAuditLog(conn, userId, 'CANCEL_RSVP', 'event', eventId, {});

      // Promote the first person in the waitlist, if any (FIFO by position).
      const [nextInLine] = await conn.query(
        'SELECT * FROM waitlist WHERE event_id = ? ORDER BY position ASC LIMIT 1',
        [eventId]
      );

      let promotedUserId = null;
      if (nextInLine[0]) {
        const promoted = nextInLine[0];
        const qrToken = generateQrToken();

        await conn.query('DELETE FROM waitlist WHERE id = ?', [promoted.id]);
        await conn.query(
          `INSERT INTO registrations (event_id, user_id, qr_code_token, status) VALUES (?, ?, ?, 'confirmed')`,
          [eventId, promoted.user_id, qrToken]
        );

        // Re-sequence remaining waitlist positions to stay contiguous (1, 2, 3...).
        await conn.query(
          'UPDATE waitlist SET position = position - 1 WHERE event_id = ? AND position > ?',
          [eventId, promoted.position]
        );

        await writeAuditLog(conn, promoted.user_id, 'WAITLIST_PROMOTED', 'event', eventId, { qrToken });
        promotedUserId = promoted.user_id;
      } else if (event.status === 'full') {
        // No one to promote and the event was at capacity — reopen it.
        await conn.query("UPDATE events SET status = 'active' WHERE id = ?", [eventId]);
      }

      return { removedFrom: 'registrations', promotedUserId };
    }

    // Not a confirmed attendee — check the waitlist instead.
    const [waitRows] = await conn.query(
      'SELECT * FROM waitlist WHERE event_id = ? AND user_id = ? LIMIT 1',
      [eventId, userId]
    );
    if (!waitRows[0]) {
      throw new AppError('You do not have an active RSVP or waitlist entry for this event.', 404);
    }

    await conn.query('DELETE FROM waitlist WHERE id = ?', [waitRows[0].id]);
    // Re-sequence positions behind the removed entry.
    await conn.query(
      'UPDATE waitlist SET position = position - 1 WHERE event_id = ? AND position > ?',
      [eventId, waitRows[0].position]
    );
    await writeAuditLog(conn, userId, 'LEAVE_WAITLIST', 'event', eventId, {});

    return { removedFrom: 'waitlist', promotedUserId: null };
  });
}

export async function getEventRoster(eventId) {
  const [attendees] = await pool.query(
    `SELECT r.id AS registration_id, r.qr_code_token, r.registered_at, r.status, r.checked_in,
            u.id AS user_id, u.full_name, u.email, u.admission_or_staff_id, u.department
     FROM registrations r JOIN users u ON r.user_id = u.id
     WHERE r.event_id = ? AND r.status = 'confirmed'
     ORDER BY r.registered_at ASC`,
    [eventId]
  );

  const [waitlist] = await pool.query(
    `SELECT w.position, w.queued_at,
            u.id AS user_id, u.full_name, u.email, u.admission_or_staff_id, u.department
     FROM waitlist w JOIN users u ON w.user_id = u.id
     WHERE w.event_id = ?
     ORDER BY w.position ASC`,
    [eventId]
  );

  return { attendees, waitlist };
}

async function getRegistrationsColumnSupport(conn) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'registrations'
       AND COLUMN_NAME IN ('checked_in', 'attendance_status', 'payment_status')`
  );

  const available = new Set(rows.map((row) => row.COLUMN_NAME));
  return {
    hasCheckedIn: available.has('checked_in'),
    hasAttendanceStatus: available.has('attendance_status'),
    hasPaymentStatus: available.has('payment_status'),
  };
}

export async function hasUserActivelyAttendedEvent(eventId, userId) {
  const support = await getRegistrationsColumnSupport(pool);
  const presentConditions = ['ci.id IS NOT NULL'];

  if (support.hasCheckedIn) {
    presentConditions.push('r.checked_in = TRUE');
  }
  if (support.hasAttendanceStatus) {
    presentConditions.push("LOWER(COALESCE(r.attendance_status, '')) IN ('present', 'attended')");
  }

  const [rows] = await pool.query(
    `SELECT r.id
     FROM registrations r
     LEFT JOIN check_ins ci ON ci.registration_id = r.id
     WHERE r.event_id = ?
       AND r.user_id = ?
       AND r.status = 'confirmed'
       AND (${presentConditions.join(' OR ')})
     LIMIT 1`,
    [eventId, userId]
  );

  return Boolean(rows[0]);
}

export async function createEventFeedback({ eventId, userId, rating, comment }) {
  const normalizedComment = (comment || '').toString().trim();

  const [result] = await pool.query(
    `INSERT INTO feedback (event_id, user_id, rating, comment)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       rating = VALUES(rating),
       comment = VALUES(comment),
       updated_at = CURRENT_TIMESTAMP`,
    [eventId, userId, rating, normalizedComment || null]
  );

  return {
    affectedRows: Number(result.affectedRows || 0),
    feedback: {
      eventId,
      userId,
      rating,
      comment: normalizedComment,
    },
  };
}

export async function getEventAttendanceSummary(eventId) {
  const support = await getRegistrationsColumnSupport(pool);
  const presentConditions = [];

  if (support.hasCheckedIn) {
    presentConditions.push('r.checked_in = TRUE');
  }
  if (support.hasAttendanceStatus) {
    presentConditions.push("LOWER(r.attendance_status) IN ('present', 'attended')");
  }

  const presentExpr = presentConditions.length ? presentConditions.join(' OR ') : 'FALSE';

  const paidExpr = support.hasPaymentStatus
    ? "LOWER(COALESCE(r.payment_status, '')) = 'paid'"
    : 'FALSE';

  const unpaidOrFreeExpr = support.hasPaymentStatus
    ? "LOWER(COALESCE(r.payment_status, '')) <> 'paid'"
    : 'TRUE';

  const [rows] = await pool.query(
    `SELECT
        SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END) AS total_issued,
        SUM(CASE WHEN r.status = 'confirmed' AND (${presentExpr}) THEN 1 ELSE 0 END) AS total_present,
        SUM(CASE WHEN r.status = 'confirmed' AND (${paidExpr}) THEN 1 ELSE 0 END) AS paid_count,
        SUM(CASE WHEN r.status = 'confirmed' AND (${unpaidOrFreeExpr}) THEN 1 ELSE 0 END) AS unpaid_or_free_count,
        SUM(CASE WHEN r.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count
     FROM registrations r
     WHERE r.event_id = ?`,
    [eventId]
  );

  const [peakRows] = await pool.query(
    `SELECT DATE_FORMAT(c.checked_in_at, '%Y-%m-%d %H:00:00') AS hour_block,
            COUNT(*) AS checkin_count
     FROM check_ins c
     JOIN registrations r ON r.id = c.registration_id
     WHERE r.event_id = ?
     GROUP BY hour_block
     ORDER BY checkin_count DESC, hour_block ASC
     LIMIT 1`,
    [eventId]
  );

  const [priceColRows] = await pool.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'events'
       AND COLUMN_NAME IN ('ticket_price', 'price')
     ORDER BY FIELD(COLUMN_NAME, 'ticket_price', 'price')
     LIMIT 1`
  );

  let ticketPrice = 0;
  let revenueSource = 'paid_registrations_only';
  const resolvedPriceColumn = priceColRows[0]?.COLUMN_NAME;
  if (resolvedPriceColumn) {
    const [eventRows] = await pool.query(
      `SELECT COALESCE(${resolvedPriceColumn}, 0) AS ticket_price FROM events WHERE id = ? LIMIT 1`,
      [eventId]
    );
    ticketPrice = Number(eventRows[0]?.ticket_price || 0);
    revenueSource = `paid_registrations_x_${resolvedPriceColumn}`;
  }

  const paidCount = Number(rows[0]?.paid_count || 0);
  const totalRevenueCollected = Number((paidCount * ticketPrice).toFixed(2));

  return {
    totalIssued: Number(rows[0]?.total_issued || 0),
    totalPresent: Number(rows[0]?.total_present || 0),
    paidCount,
    unpaidOrFreeCount: Number(rows[0]?.unpaid_or_free_count || 0),
    cancelledCount: Number(rows[0]?.cancelled_count || 0),
    peakCheckInTimeBlock: peakRows[0]?.hour_block || null,
    peakCheckInCount: Number(peakRows[0]?.checkin_count || 0),
    totalRevenueCollected,
    revenueSource,
    ticketUnitPrice: ticketPrice,
  };
}

export async function verifyTicketById(ticketId, scannerUserId) {
  return withTransaction(async (conn) => {
    const support = await getRegistrationsColumnSupport(conn);
    const selectColumns = ['id', 'event_id', 'user_id', 'status'];
    if (support.hasCheckedIn) {
      selectColumns.push('checked_in');
    }
    if (support.hasAttendanceStatus) {
      selectColumns.push('attendance_status');
    }

    const [rows] = await conn.query(
      `SELECT ${selectColumns.join(', ')} FROM registrations WHERE id = ? FOR UPDATE`,
      [ticketId]
    );

    const ticket = rows[0];
    if (!ticket) {
      throw new AppError('Ticket not found in database rows.', 404);
    }

    if (ticket.status !== 'confirmed') {
      throw new AppError('Ticket is not active for entry validation.', 409);
    }

    if (support.hasCheckedIn && Number(ticket.checked_in) === 1) {
      throw new AppError('Ticket has already been used.', 409);
    }

    if (support.hasAttendanceStatus && ['present', 'attended'].includes((ticket.attendance_status || '').toString().toLowerCase())) {
      throw new AppError('Ticket has already been used.', 409);
    }

    const [checkInRows] = await conn.query(
      'SELECT id FROM check_ins WHERE registration_id = ? LIMIT 1',
      [ticketId]
    );
    if (checkInRows[0]) {
      throw new AppError('Ticket has already been used.', 409);
    }

    const updates = [];
    if (support.hasCheckedIn) {
      updates.push('checked_in = TRUE');
    }
    if (support.hasAttendanceStatus) {
      updates.push("attendance_status = 'present'");
    }
    if (updates.length) {
      await conn.query(`UPDATE registrations SET ${updates.join(', ')} WHERE id = ?`, [ticketId]);
    }

    await conn.query('INSERT INTO check_ins (registration_id, scanned_by) VALUES (?, ?)', [ticketId, scannerUserId]);

    await writeAuditLog(conn, scannerUserId, 'CHECK_IN', 'registration', ticketId, {
      eventId: ticket.event_id,
      userId: ticket.user_id,
    });

    const detailsColumns = ['r.id', 'r.event_id', 'r.user_id', 'r.status'];
    if (support.hasCheckedIn) {
      detailsColumns.push('r.checked_in');
    }
    if (support.hasAttendanceStatus) {
      detailsColumns.push('r.attendance_status');
    }

    const [detailsRows] = await conn.query(
      `SELECT ${detailsColumns.join(', ')},
              e.title AS event_title,
              u.full_name AS attendee_name
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ?
       LIMIT 1`,
      [ticketId]
    );

    return detailsRows[0];
  });
}

export async function getTicketDetailsByReference(referenceId) {
  const normalizedReference = (referenceId || '').toString().trim().toUpperCase();
  const match = normalizedReference.match(/^UEK-(\d{4})-(\d{6,})$/);
  if (!match) {
    throw new AppError('Invalid ticket reference format.', 400);
  }

  const registrationId = Number.parseInt(match[2], 10);
  if (!Number.isInteger(registrationId) || registrationId < 1) {
    throw new AppError('Invalid ticket reference format.', 400);
  }

  return getTicketDetailsByRegistrationId(registrationId);
}

export async function getTicketDetailsByIdentifier(ticketIdOrReference) {
  const rawValue = (ticketIdOrReference || '').toString().trim();
  if (!rawValue) {
    throw new AppError('Ticket identifier is required.', 400);
  }

  if (/^\d+$/.test(rawValue)) {
    const registrationId = Number.parseInt(rawValue, 10);
    if (!Number.isInteger(registrationId) || registrationId < 1) {
      throw new AppError('Ticket ID must be a positive integer.', 400);
    }
    return getTicketDetailsByRegistrationId(registrationId);
  }

  const normalizedReference = rawValue.toUpperCase();
  const referenceMatch = normalizedReference.match(/^UEK-(\d{4})-(\d{6,})$/);
  if (referenceMatch) {
    const registrationId = Number.parseInt(referenceMatch[2], 10);
    if (!Number.isInteger(registrationId) || registrationId < 1) {
      throw new AppError('Invalid ticket reference format.', 400);
    }
    return getTicketDetailsByRegistrationId(registrationId);
  }

  throw new AppError('Ticket identifier must be a numeric ID or UEK reference.', 400);
}

async function markTicketAsPaid(ticketId, phoneNumber) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query(
      `SELECT id, status, payment_status
       FROM registrations
       WHERE id = ?
       FOR UPDATE`,
      [ticketId]
    );

    const ticket = rows[0];
    if (!ticket) {
      throw new AppError('Ticket not found.', 404);
    }

    if (ticket.status !== 'confirmed') {
      throw new AppError('Only confirmed tickets can be paid.', 409);
    }

    await conn.query(
      "UPDATE registrations SET payment_status = 'Paid', phone_number = ? WHERE id = ?",
      [phoneNumber, ticketId]
    );

    const [updatedRows] = await conn.query(
      `SELECT id, payment_status, attendance_status, phone_number
       FROM registrations
       WHERE id = ?
       LIMIT 1`,
      [ticketId]
    );

    return updatedRows[0];
  });
}

async function getTicketDetailsByRegistrationId(registrationId) {
  const [rows] = await pool.query(
    `SELECT r.id AS ticket_id, r.status, r.payment_status, r.attendance_status, r.checked_in, r.phone_number, r.registered_at,
            e.id AS event_id, e.title AS event_title, e.event_datetime,
            u.id AS user_id, u.full_name AS student_name, u.email AS student_email
     FROM registrations r
     JOIN events e ON e.id = r.event_id
     JOIN users u ON u.id = r.user_id
     WHERE r.id = ?
     LIMIT 1`,
    [registrationId]
  );

  const ticket = rows[0];
  if (!ticket) {
    throw new AppError('No ticket found with that identifier.', 404);
  }

  return {
    id: ticket.ticket_id,
    reference: `UEK-${new Date(ticket.registered_at).getFullYear()}-${String(ticket.ticket_id).padStart(6, '0')}`,
    status: ticket.status,
    paymentStatus: ticket.payment_status,
    attendanceStatus: ticket.attendance_status,
    checkedIn: Number(ticket.checked_in) === 1,
    phoneNumber: ticket.phone_number,
    registeredAt: ticket.registered_at,
    event: {
      id: ticket.event_id,
      title: ticket.event_title,
      eventDatetime: ticket.event_datetime,
    },
    student: {
      id: ticket.user_id,
      name: ticket.student_name,
      email: ticket.student_email,
    },
  };
}

// ── Audit log helper ─────────────────────────────────────────────────────────

async function writeAuditLog(conn, actorId, action, entityType, entityId, metadata) {
  await conn.query(
    'INSERT INTO audit_log (actor_id, action, entity_type, entity_id, metadata) VALUES (?, ?, ?, ?, ?)',
    [actorId, action, entityType, entityId, JSON.stringify(metadata)]
  );
}

export { markTicketAsPaid };
