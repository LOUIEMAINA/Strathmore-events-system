import { getAllVenues, createVenue } from '../models/venueModel.js';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';

/**
 * @route   GET /api/venues
 * @desc    Lists the pre-validated campus venue inventory used to populate
 *           the venue dropdown on the event-creation form.
 * @access  Public
 */
export const listVenues = catchAsync(async (req, res) => {
  const venues = await getAllVenues();
  res.status(200).json({ status: 'success', results: venues.length, venues });
});

/**
 * @route   POST /api/venues
 * @desc    Registers a new approved venue. Admin only — venue capacity is
 *           the safety ceiling every event must respect.
 * @access  Private (Admin)
 */
export const addVenue = catchAsync(async (req, res, next) => {
  const { roomName, building, venueType, onlineLink, maxCapacity } = req.body;

  if (!venueType || !maxCapacity) {
    return next(new AppError('venueType and maxCapacity are required.', 400));
  }
  if (venueType === 'on-campus' && !roomName) {
    return next(new AppError('roomName is required for on-campus venues.', 400));
  }
  if (venueType === 'online' && !onlineLink) {
    return next(new AppError('onlineLink is required for online venues.', 400));
  }

  const venue = await createVenue({ roomName, building, venueType, onlineLink, maxCapacity });
  res.status(201).json({ status: 'success', message: 'Venue added successfully.', venue });
});
