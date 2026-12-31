import express from 'express';
import * as bookingController from '../controllers/booking.controller.js';

const router = express.Router();

// POST /api/bookings - Create a new booking (customer)
router.post('/', bookingController.createBooking);

// GET /api/bookings - List bookings for the authenticated user
router.get('/', bookingController.listBookings);

// GET /api/bookings/:id - Get booking details (owner only)
router.get('/:id', bookingController.getBookingDetail);

// POST /api/bookings/:id/accept - Accept a Pending booking (manager/admin)
router.post('/:id/accept', bookingController.acceptBooking);

// POST /api/bookings/:id/reject - Reject a Pending booking (manager/admin)
router.post('/:id/reject', bookingController.rejectBooking);

// POST /api/bookings/:id/move - Move booking status one step forward
router.post('/:id/move', bookingController.moveBookingStatus);

// GET /api/notifications - List notifications for the authenticated user
router.get('/notifications', bookingController.listNotifications);

// POST /api/notifications/:id/read - Mark a notification as read
router.post('/notifications/:id/read', bookingController.markNotificationRead);

export default router;