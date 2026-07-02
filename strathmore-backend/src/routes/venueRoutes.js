import express from 'express';
import { listVenues, addVenue } from '../controllers/venueController.js';
import protect from '../middleware/authMiddleware.js';
import restrictTo from '../middleware/roleMiddleware.js';

const router = express.Router();

router.get('/', listVenues);
router.post('/', protect, restrictTo('Admin'), addVenue);

export default router;
