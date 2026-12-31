import express from 'express';
import * as bookingController from '../controllers/booking.controller.js';

const router = express.Router();

// POST /api/bookings - Create a new booking (customer)
router.post('/', bookingController.createBooking);

// GET /api/bookings - List bookings for the authenticated user (owner only)
router.get('/', bookingController.listBookings);

// GET /api/bookings/:id - Get booking details (owner only)
router.get('/:id', bookingController.getBookingDetail);

// POST /api/bookings/:id/cancel - Cancel a booking while Pending (owner only)
router.post('/:id/cancel', bookingController.cancelBooking);

export default router;