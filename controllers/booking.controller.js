import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/bookings
 * Create a new booking
 *
 * Fields:
 *   - packageId: string (required)
 *   - eventType: string (required)
 *   - eventDate: string (ISO date, must be future in Asia/Dhaka time)
 *   - location: string (required)
 *   - guests: number (required, must be >= package minimumGuests)
 *   - specialRequests: string (optional)
 *   - totalAmount: number (ignored - calculated server-side from pricePerPerson x guests)
 *
 * Returns:
 *   - success: true/false
 *   - booking: created booking object
 *   - message: status message
 */
export const createBooking = asyncHandler(async (req, res) => {
  const db = await getDb();

  const { packageId, eventType, eventDate, location, guests, specialRequests } = req.body;

  // Validate required fields
  if (!packageId) {
    return res.status(400).json({ success: false, message: 'Package ID is required' });
  }
  if (!eventType) {
    return res.status(400).json({ success: false, message: 'Event type is required' });
  }
  if (!eventDate) {
    return res.status(400).json({ success: false, message: 'Event date is required' });
  }
  if (!location) {
    return res.status(400).json({ success: false, message: 'Location is required' });
  }
  if (guests === undefined || guests <= 0) {
    return res.status(400).json({ success: false, message: 'Guests count is required and must be positive' });
  }

  // Fetch the package from database
  const packageDoc = await db.collection('packages')
    .findOne({
      _id: new ObjectId(packageId),
      availability: true
    });

  if (!packageDoc) {
    return res.status(404).json({ success: false, message: 'Package not found or unavailable' });
  }

  // Calculate total server-side from database price - IGNORE any total sent by client
  const pricePerPerson = packageDoc.pricePerPerson;
  const calculatedTotal = pricePerPerson * guests;

  // Get minimum guests from package
  const minimumGuests = packageDoc.minimumGuests || 1;

  // Validate guests >= minimumGuests
  if (guests < minimumGuests) {
    return res.status(400).json({ 
      success: false, 
      message: `Minimum guests for this package is ${minimumGuests}` 
    });
  }

  // Validate event date is in future (Asia/Dhaka time)
  const eventDateObj = new Date(eventDate);
  const dhakaTime = new Date(eventDateObj.getTime() + 6 * 60 * 60 * 1000); // UTC+6
  const now = new Date();
  if (dhakaTime <= now) {
    return res.status(400).json({ success: false, message: 'Event date must be in the future (Asia/Dhaka time)' });
  }

  // Use the authenticated user's ID, or fall back to a placeholder
  // In production, requireAuth middleware will ensure req.user is set
  const customerId = req.user?.id || 'temp-customer-' + Date.now();

  // Create the booking with server-calculated total (ignoring any fake total sent by client)
  const booking = {
    packageId,
    customerId,
    eventType,
    eventDate: eventDateObj,
    location,
    guests,
    specialRequests: specialRequests || '',
    totalAmount: calculatedTotal, // Server-calculated, not from request
    status: 'Pending',
    paymentStatus: 'Pending',
    packageSnapshot: {
      id: packageDoc._id,
      name: packageDoc.name,
      category: packageDoc.category
    },
    priceSnapshot: {
      pricePerPerson: pricePerPerson,
      calculatedTotal: calculatedTotal,
      minimumGuests: minimumGuests
    },
    menuSnapshot: packageDoc.menuItems ? {
      categories: packageDoc.menuItems.map(mi => ({
        category: mi.category,
        items: mi.items.map(item => ({
          name: item.name,
          description: item.description,
          price: item.price
        }))
      }))
    } : {}
  };

  const result = await db.collection('bookings').insertOne(booking);

  res.json({
    success: true,
    booking: {
      id: result.insertedId,
      packageId: booking.packageId,
      eventType: booking.eventType,
      eventDate: booking.eventDate,
      location: booking.location,
      guests: booking.guests,
      specialRequests: booking.specialRequests,
      totalAmount: booking.totalAmount,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      createdAt: booking.createdAt
    },
    message: 'Booking created successfully. Awaiting payment confirmation.'
  });
});

/**
 * GET /api/bookings
 * List all bookings for the authenticated user (owner only)
 *
 * Returns:
 *   - success: true/false
 *   - bookings: array of booking summaries
 */
export const listBookings = asyncHandler(async (req, res) => {
  const db = await getDb();

  // Only the owner (customer) can see their own bookings
  const customerId = req.user?.id;

  if (!customerId) {
    return res.status(401).json({ success: false, message: 'Not signed in' });
  }

  const bookings = await db.collection('bookings')
    .find({ customerId })
    .sort({ createdAt: -1 })
    .toArray();

  res.json({
    success: true,
    bookings: bookings.map(b => ({
      id: b._id,
      packageId: b.packageId,
      eventType: b.eventType,
      eventDate: b.eventDate,
      location: b.location,
      guests: b.guests,
      totalAmount: b.totalAmount,
      status: b.status,
      paymentStatus: b.paymentStatus,
      createdAt: b.createdAt
    }))
  });
});

/**
 * GET /api/bookings/:id
 * Get booking details (owner only)
 */
export const getBookingDetail = asyncHandler(async (req, res) => {
  const db = await getDb();

  const { id } = req.params;
  const customerId = req.user?.id;

  if (!customerId) {
    return res.status(401).json({ success: false, message: 'Not signed in' });
  }

  const booking = await db.collection('bookings')
    .findOne({
      _id: new ObjectId(id),
      customerId: customerId
    });

  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found or not accessible' });
  }

  res.json({
    success: true,
    booking: {
      id: booking._id,
      packageId: booking.packageId,
      eventType: booking.eventType,
      eventDate: booking.eventDate,
      location: booking.location,
      guests: booking.guests,
      specialRequests: booking.specialRequests,
      totalAmount: booking.totalAmount,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      createdAt: booking.createdAt,
      packageSnapshot: booking.packageSnapshot,
      priceSnapshot: booking.priceSnapshot,
      menuSnapshot: booking.menuSnapshot
    }
  });
});

/**
 * POST /api/bookings/:id/cancel
 * Cancel a booking while Pending (owner only)
 *
 * Returns:
 *   - success: true/false
 *   - message: status message
 */
export const cancelBooking = asyncHandler(async (req, res) => {
  const db = await getDb();

  const { id } = req.params;
  const customerId = req.user?.id;

  if (!customerId) {
    return res.status(401).json({ success: false, message: 'Not signed in' });
  }

  // Find the booking and verify ownership
  const booking = await db.collection('bookings')
    .findOne({
      _id: new ObjectId(id),
      customerId: customerId
    });

  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found or not accessible' });
  }

  // Only allow cancellation while Pending
  if (booking.status !== 'Pending') {
    return res.status(400).json({ 
      success: false, 
      message: `Cannot cancel booking with status: ${booking.status}. Only Pending bookings can be cancelled.` 
    });
  }

  // Update status to Cancelled
  await db.collection('bookings')
    .updateOne(
      { _id: new ObjectId(id) },
      { 
        $set: { 
          status: 'Cancelled',
          updatedAt: new Date()
        } 
      }
    );

  res.json({
    success: true,
    message: 'Booking has been cancelled successfully.'
  });
});