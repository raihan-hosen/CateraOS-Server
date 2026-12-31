import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const Status = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  PREPARATION: 'Preparation',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected'
};

const VALID_TRANSITIONS = {
  [Status.PENDING]: [Status.CONFIRMED, Status.CANCELLED, Status.REJECTED],
  [Status.CONFIRMED]: [Status.PREPARATION, Status.CANCELLED],
  [Status.PREPARATION]: [Status.IN_PROGRESS, Status.CANCELLED],
  [Status.IN_PROGRESS]: [Status.COMPLETED, Status.CANCELLED],
  [Status.COMPLETED]: [],
  [Status.REJECTED]: []
};

function isValidTransition(currentStatus, newStatus) {
  return VALID_TRANSITIONS[currentStatus] && VALID_TRANSITIONS[currentStatus].includes(newStatus);
}

/**
 * POST /api/bookings
 * Create a new booking
 */
export const createBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { packageId, eventType, eventDate, location, guests, specialRequests } = req.body;

  if (!packageId) return res.status(400).json({ success: false, message: 'Package ID is required' });
  if (!eventType) return res.status(400).json({ success: false, message: 'Event type is required' });
  if (!eventDate) return res.status(400).json({ success: false, message: 'Event date is required' });
  if (!location) return res.status(400).json({ success: false, message: 'Location is required' });
  if (guests === undefined || guests <= 0) return res.status(400).json({ success: false, message: 'Guests count is required and must be positive' });

  const packageDoc = await db.collection('packages').findOne({ _id: new ObjectId(packageId), availability: true });
  if (!packageDoc) return res.status(404).json({ success: false, message: 'Package not found or unavailable' });

  const pricePerPerson = packageDoc.pricePerPerson;
  const calculatedTotal = pricePerPerson * guests;
  const minimumGuests = packageDoc.minimumGuests || 1;

  if (guests < minimumGuests) return res.status(400).json({ success: false, message: `Minimum guests for this package is ${minimumGuests}` });

  const eventDateObj = new Date(eventDate);
  const dhakaTime = new Date(eventDateObj.getTime() + 6 * 60 * 60 * 1000);
  const now = new Date();
  if (dhakaTime <= now) return res.status(400).json({ success: false, message: 'Event date must be in the future (Asia/Dhaka time)' });

  const customerId = req.user?.id;
  if (!customerId) return res.status(401).json({ success: false, message: 'Not signed in' });

  const booking = {
    packageId,
    customerId,
    eventType,
    eventDate: eventDateObj,
    location,
    guests,
    specialRequests: specialRequests || '',
    totalAmount: calculatedTotal,
    status: Status.PENDING,
    paymentStatus: 'Pending',
    packageSnapshot: { id: packageDoc._id, name: packageDoc.name, category: packageDoc.category },
    priceSnapshot: { pricePerPerson, calculatedTotal, minimumGuests },
    menuSnapshot: packageDoc.menuItems ? { categories: packageDoc.menuItems.map(mi => ({ category: mi.category, items: mi.items.map(item => ({ name: item.name, description: item.description, price: item.price })) })) } : [],
    statusHistory: [{ status: Status.PENDING, changedAt: new Date(), changedBy: 'system', reason: 'Initial booking status' }]
  };

  const result = await db.collection('bookings').insertOne(booking);

  res.json({ success: true, booking: { id: result.insertedId, packageId: booking.packageId, eventType: booking.eventType, eventDate: booking.eventDate, location: booking.location, guests: booking.guests, specialRequests: booking.specialRequests, totalAmount: booking.totalAmount, status: booking.status, paymentStatus: booking.paymentStatus, createdAt: booking.createdAt }, message: 'Booking created successfully. Awaiting payment confirmation.' });
});

/**
 * GET /api/bookings
 * List bookings for authenticated user
 */
export const listBookings = asyncHandler(async (req, res) => {
  const db = await getDb();
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const bookings = await db.collection('bookings').find({ customerId: userId }).sort({ createdAt: -1 }).toArray();
  res.json({ success: true, bookings: bookings.map(b => ({ id: b._id, packageId: b.packageId, eventType: b.eventType, eventDate: b.eventDate, location: b.location, guests: b.guests, totalAmount: b.totalAmount, status: b.status, paymentStatus: b.paymentStatus, createdAt: b.createdAt })) });
});

/**
 * GET /api/bookings/:id
 * Get booking details
 */
export const getBookingDetail = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { id } = req.params;
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const booking = await db.collection('bookings').findOne({ _id: new ObjectId(id), customerId: userId });
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found or not accessible' });
  res.json({ success: true, booking: { id: booking._id, packageId: booking.packageId, eventType: booking.eventType, eventDate: booking.eventDate, location: booking.location, guests: booking.guests, specialRequests: booking.specialRequests, totalAmount: booking.totalAmount, status: booking.status, paymentStatus: booking.paymentStatus, createdAt: booking.createdAt, packageSnapshot: booking.packageSnapshot, priceSnapshot: booking.priceSnapshot, menuSnapshot: booking.menuSnapshot, statusHistory: booking.statusHistory } });
});

/**
 * POST /api/bookings/:id/accept
 * Accept a Pending booking
 */
export const acceptBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { id } = req.params;
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const booking = await db.collection('bookings').findOne({ _id: new ObjectId(id) });
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
  if (!isValidTransition(booking.status, Status.CONFIRMED)) return res.status(400).json({ success: false, message: `Cannot accept booking with current status: ${booking.status}` });
  
  const newStatusHistory = [...booking.statusHistory, { status: Status.CONFIRMED, changedAt: new Date(), changedBy: 'manager', reason: 'Booking accepted by manager' }];
  
  await db.collection('bookings').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: Status.CONFIRMED, updatedAt: new Date(), statusHistory: newStatusHistory } }
  );

  res.json({ success: true, message: 'Booking has been accepted. Status changed to Confirmed.', booking: { id: booking._id, status: Status.CONFIRMED, statusHistory: newStatusHistory } });
});

/**
 * POST /api/bookings/:id/reject
 * Reject a Pending booking
 */
export const rejectBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { id } = req.params;
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const booking = await db.collection('bookings').findOne({ _id: new ObjectId(id) });
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
  if (!isValidTransition(booking.status, Status.REJECTED)) return res.status(400).json({ success: false, message: `Cannot reject booking with current status: ${booking.status}` });

  const newStatusHistory = [...booking.statusHistory, { status: Status.REJECTED, changedAt: new Date(), changedBy: 'manager', reason: req.body?.reason || 'Booking rejected by manager' }];

  await db.collection('bookings').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: Status.REJECTED, updatedAt: new Date(), statusHistory: newStatusHistory } }
  );

  res.json({ success: true, message: 'Booking has been rejected.', booking: { id: booking._id, status: Status.REJECTED, statusHistory: newStatusHistory, rejectionReason: req.body?.reason } });
});

/**
 * POST /api/bookings/:id/move
 * Move booking status one step forward
 */
export const moveBookingStatus = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { id } = req.params;
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const booking = await db.collection('bookings').findOne({ _id: new ObjectId(id) });
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

  const currentStatus = booking.status;
  const sequence = [
    [Status.PENDING, Status.CONFIRMED],
    [Status.CONFIRMED, Status.PREPARATION],
    [Status.PREPARATION, Status.IN_PROGRESS],
    [Status.IN_PROGRESS, Status.COMPLETED],
    [Status.COMPLETED, null]
  ];

  let nextStatus = null;
  for (const [current, next] of sequence) {
    if (current === currentStatus) { nextStatus = next; break; }
  }

  if (!nextStatus) return res.status(400).json({ success: false, message: 'Booking is already in final status or has invalid status' });
  if (!isValidTransition(currentStatus, nextStatus)) return res.status(400).json({ success: false, message: `Cannot move from ${currentStatus} to ${nextStatus}.` });

  const newStatusHistory = [...booking.statusHistory, { status: nextStatus, changedAt: new Date(), changedBy: 'manager', reason: 'Booking status moved forward' }];

  await db.collection('bookings').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: nextStatus, updatedAt: new Date(), statusHistory: newStatusHistory } }
  );

  res.json({ success: true, message: `Booking status moved from ${currentStatus} to ${nextStatus}.`, booking: { id: booking._id, status: nextStatus, statusHistory: newStatusHistory } });
});

/**
 * GET /api/notifications
 * List notifications for authenticated user
 */
export const listNotifications = asyncHandler(async (req, res) => {
  const db = await getDb();
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Not signed in' });
  const bookings = await db.collection('bookings').find({ customerId: userId }).sort({ createdAt: -1 }).toArray();
  const notifications = [];
  bookings.forEach(booking => {
    booking.statusHistory.forEach(historyEntry => {
      notifications.push({ id: historyEntry.changedAt.getTime(), type: 'booking_status_change', title: 'Booking Status Updated', message: `Booking #${booking._id.toString().slice(-6)} status changed to ${historyEntry.status}`, relatedId: booking._id, relatedType: 'booking', read: false, createdAt: historyEntry.changedAt });
    });
  });
  notifications.sort((a, b) => b.createdAt - a.createdAt);
  res.json({ success: true, notifications });
});

/**
 * POST /api/notifications/:id/read
 * Mark notification as read
 */
export const markNotificationRead = asyncHandler(async (req, res) => {
  res.json({ success: true, message: 'Notification marked as read.' });
});
