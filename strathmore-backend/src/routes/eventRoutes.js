import express from 'express';
import {
  createEvent,
  getAllEvents,
  getEventById,
  updateEvent,
  deleteEvent,
  rsvpToEvent,
  cancelRsvp,
  getEventRoster,
  getEventSummary,
  createEventFeedback,
} from '../controllers/eventController.js';
import protect from '../middleware/authMiddleware.js';
import restrictTo from '../middleware/roleMiddleware.js';
import { uploadEventImage } from '../middleware/uploadMiddleware.js';

const router = express.Router();

// ── Public ────────────────────────────────────────────────────────────────
router.get('/', getAllEvents);
router.get('/:id', getEventById);

// ── Authenticated (any role) ─────────────────────────────────────────────
router.post('/:id/rsvp', protect, rsvpToEvent);
router.delete('/:id/rsvp', protect, cancelRsvp);
router.post('/:id/feedback', protect, createEventFeedback);

// ── Owner or Admin ────────────────────────────────────────────────────────
router.get('/:id/roster', protect, restrictTo('Staff/Organizer', 'Admin'), getEventRoster);
router.get('/:id/summary', protect, restrictTo('Staff/Organizer', 'Admin'), getEventSummary);

// ── Staff/Organizer & Admin ───────────────────────────────────────────────
router.post('/', protect, restrictTo('Staff/Organizer', 'Admin'), uploadEventImage, createEvent);
router.patch('/:id', protect, restrictTo('Staff/Organizer', 'Admin'), updateEvent);
router.delete('/:id', protect, restrictTo('Staff/Organizer', 'Admin'), deleteEvent);

export default router;
