import express from 'express';
import { verifyTicket, getTicketByReference, getTicketByIdentifier } from '../controllers/eventController.js';
import protect from '../middleware/authMiddleware.js';
import restrictTo from '../middleware/roleMiddleware.js';

const router = express.Router();

router.get('/verify/:id', protect, restrictTo('Staff/Organizer', 'Admin'), verifyTicket);
router.get('/reference/:referenceId', protect, getTicketByReference);
router.get('/:ticketId', protect, getTicketByIdentifier);

export default router;
