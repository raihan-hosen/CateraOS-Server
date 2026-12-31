import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { notify } from '../utils/notify.js';

const NEXT = { Pending: 'Confirmed', Confirmed: 'Preparation', Preparation: 'In Progress', 'In Progress': 'Completed' };
const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);
const idStr = (v) => (v ? String(v) : '');

function managerIdOf(booking, pkg) {
  return booking.managerId || booking.packageSnapshot?.managerId || pkg?.managerId || pkg?.ownerId || null;
}
async function scopedBooking(db, idValue, user, mode) {
  const id = oid(idValue); if (!id) return null;
  const booking = await db.collection('bookings').findOne({ _id: id });
  if (!booking) return null;
  if (user.role === 'admin') return booking;
  if (mode === 'customer') return String(booking.customerId) === String(user.id) ? booking : null;
  if (user.role === 'manager') {
    if (idStr(managerIdOf(booking)) === String(user.id)) return booking;
    const pkgId = oid(booking.packageId);
    if (pkgId) {
      const pkg = await db.collection('packages').findOne({ _id: pkgId }, { projection: { managerId: 1, ownerId: 1 } });
      if (pkg && idStr(pkg.managerId || pkg.ownerId) === String(user.id)) return booking;
    }
    return null;
  }
  return null;
}
function publicBooking(b) {
  return { ...b, id: b._id, customerId: idStr(b.customerId), packageId: idStr(b.packageId) };
}
async function transition(db, booking, nextStatus, user, reason) {
  const history = { status: nextStatus, changedAt: new Date(), changedBy: String(user.id || 'system'), reason: reason || `Status changed to ${nextStatus}` };
  const result = await db.collection('bookings').findOneAndUpdate(
    { _id: booking._id, status: booking.status },
    { $set: { status: nextStatus, updatedAt: new Date() }, $push: { statusHistory: history } },
    { returnDocument: 'after' }
  );
  if (!result) throw new ApiError(409, 'This booking was just updated. Refresh and try again.');
  return result;
}

export const createBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { packageId, eventType, eventDate, location, guests, specialRequests } = req.body;
  const errors = [];
  if (!packageId || !oid(packageId)) errors.push({ field: 'packageId', message: 'Valid package is required' });
  if (!eventType?.trim()) errors.push({ field: 'eventType', message: 'Event type is required' });
  if (!eventDate) errors.push({ field: 'eventDate', message: 'Event date is required' });
  if (!location?.trim()) errors.push({ field: 'location', message: 'Location is required' });
  if (!Number.isInteger(Number(guests)) || Number(guests) <= 0) errors.push({ field: 'guests', message: 'Guests must be a positive whole number' });
  if (eventType?.length > 80 || location?.length > 200 || specialRequests?.length > 1000) errors.push({ field: 'eventType', message: 'Please shorten the booking details' });
  if (errors.length) return res.status(422).json({ success: false, message: 'Please fix the form errors', errors });

  const pkg = await db.collection('packages').findOne({ _id: oid(packageId), availability: true });
  if (!pkg) throw new ApiError(404, 'Package not found or unavailable');
  const nGuests = Number(guests);
  if (nGuests < (pkg.minimumGuests || 1)) return res.status(422).json({ success: false, message: `Minimum guests for this package is ${pkg.minimumGuests}`, errors: [{ field: 'guests', message: `Minimum ${pkg.minimumGuests} guests` }] });
  const date = new Date(eventDate);
  if (Number.isNaN(date.getTime())) return res.status(422).json({ success: false, message: 'Invalid event date', errors: [{ field: 'eventDate', message: 'Invalid date' }] });
  // Future check in Asia/Dhaka calendar terms: compare Dhaka date strings.
  const dhakaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const eventDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  if (eventDay <= dhakaDay) return res.status(422).json({ success: false, message: 'Event date must be in the future (Asia/Dhaka time)', errors: [{ field: 'eventDate', message: 'Event date must be in the future' }] });

  const pricePerPerson = Number(pkg.pricePerPerson);
  const totalAmount = pricePerPerson * nGuests; // Server figure only; client totals are ignored.
  const managerId = pkg.managerId || pkg.ownerId || null;
  const booking = {
    packageId: String(pkg._id), managerId: managerId ? String(managerId) : null,
    customerId: String(req.user.id), customerName: req.user.name || '', eventType: eventType.trim(), eventDate: date,
    location: location.trim(), guests: nGuests, specialRequests: specialRequests?.trim() || '',
    totalAmount, status: 'Pending', paymentStatus: 'Pending', reviewed: false,
    packageSnapshot: { id: String(pkg._id), name: pkg.name, category: pkg.category, managerId: managerId ? String(managerId) : null },
    priceSnapshot: { pricePerPerson, totalAmount, minimumGuests: pkg.minimumGuests || 1 },
    menuSnapshot: pkg.menuItems || [], createdAt: new Date(), updatedAt: new Date(),
    statusHistory: [{ status: 'Pending', changedAt: new Date(), changedBy: String(req.user.id), reason: 'Initial booking status' }],
  };
  const result = await db.collection('bookings').insertOne(booking);
  if (managerId) await notify(db, { userId: managerId, title: 'New booking request', message: `A new ${booking.eventType} booking is awaiting your decision.`, bookingId: result.insertedId, type: 'booking_request' });
  res.status(201).json({ success: true, booking: publicBooking({ ...booking, _id: result.insertedId }), message: 'Booking created successfully with Pending status' });
});

export const listBookings = asyncHandler(async (req, res) => {
  const db = await getDb();
  const page = Math.max(1, parseInt(req.query.page) || 1), limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
  let filter = {};
  if (req.user.role === 'customer') filter.customerId = String(req.user.id);
  else if (req.user.role === 'manager') {
    const pkgs = await db.collection('packages').find({ $or: [{ managerId: req.user.id }, { managerId: oid(req.user.id) }, { ownerId: req.user.id }] }, { projection: { _id: 1 } }).toArray();
    const ids = pkgs.map(p => String(p._id));
    filter = { $or: [{ managerId: String(req.user.id) }, { packageId: { $in: ids } }] };
  }
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.paymentStatus) filter.paymentStatus = String(req.query.paymentStatus);
  if (req.query.managerId && req.user.role === 'admin') filter.managerId = String(req.query.managerId);
  if (req.query.from || req.query.to) {
    filter.eventDate = {};
    if (req.query.from) filter.eventDate.$gte = new Date(req.query.from);
    if (req.query.to) filter.eventDate.$lte = new Date(req.query.to);
  }
  const total = await db.collection('bookings').countDocuments(filter);
  const bookings = await db.collection('bookings').find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  // Enrich customer name for manager/admin views.
  const customerIds = [...new Set(bookings.map(b => String(b.customerId)).filter(Boolean))];
  const users = customerIds.length ? await db.collection('user').find({ _id: { $in: customerIds.filter(oid).map(oid) } }, { projection: { name: 1, email: 1 } }).toArray() : [];
  const byId = new Map(users.map(u => [String(u._id), u]));
  const enriched = bookings.map(b => publicBooking({ ...b, customerName: b.customerName || byId.get(String(b.customerId))?.name || '', customerEmail: byId.get(String(b.customerId))?.email || '' }));
  res.json({ success: true, bookings: enriched, total, page, totalPages: Math.ceil(total / limit) });
});

export const getBookingDetail = asyncHandler(async (req, res) => {
  const db = await getDb();
  const mode = req.user.role === 'customer' ? 'customer' : 'manager';
  const booking = await scopedBooking(db, req.params.id, req.user, mode);
  if (!booking) throw new ApiError(404, 'Booking not found');
  res.json({ success: true, booking: publicBooking(booking) });
});

export const cancelBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const booking = await scopedBooking(db, req.params.id, req.user, 'customer');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (booking.status !== 'Pending') throw new ApiError(400, 'Only Pending bookings can be cancelled by the customer');
  const updated = await transition(db, booking, 'Cancelled', req.user, req.body?.reason || 'Cancelled by customer');
  if (updated.managerId) await notify(db, { userId: updated.managerId, title: 'Booking cancelled', message: 'The customer cancelled a Pending booking.', bookingId: updated._id });
  res.json({ success: true, booking: publicBooking(updated), message: 'Booking cancelled' });
});

export const acceptBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const booking = await scopedBooking(db, req.params.id, req.user, 'manager');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (booking.status !== 'Pending') throw new ApiError(400, `Only Pending bookings can be accepted. Current status: ${booking.status}`);
  const updated = await transition(db, booking, 'Confirmed', req.user, 'Booking accepted by manager');
  await notify(db, { userId: updated.customerId, title: 'Booking confirmed', message: 'Your booking has been accepted.', bookingId: updated._id });
  res.json({ success: true, booking: publicBooking(updated) });
});

export const rejectBooking = asyncHandler(async (req, res) => {
  const db = await getDb();
  const booking = await scopedBooking(db, req.params.id, req.user, 'manager');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (booking.status !== 'Pending') throw new ApiError(400, `Only Pending bookings can be rejected. Current status: ${booking.status}`);
  const updated = await transition(db, booking, 'Rejected', req.user, req.body?.reason?.trim() || 'Booking rejected by manager');
  await notify(db, { userId: updated.customerId, title: 'Booking rejected', message: `Your booking was rejected. ${updated.statusHistory.at(-1)?.reason || ''}`, bookingId: updated._id });
  res.json({ success: true, booking: publicBooking(updated) });
});

export const moveBookingStatus = asyncHandler(async (req, res) => {
  const db = await getDb();
  const booking = await scopedBooking(db, req.params.id, req.user, 'manager');
  if (!booking) throw new ApiError(404, 'Booking not found');
  const nextStatus = NEXT[booking.status];
  if (!nextStatus) throw new ApiError(400, `Booking cannot move forward from ${booking.status}`);
  if (req.body?.targetStatus && req.body.targetStatus !== nextStatus) throw new ApiError(400, `Skipping statuses is not allowed. Next valid status is ${nextStatus}`);
  const updated = await transition(db, booking, nextStatus, req.user, 'Status moved forward by manager');
  await notify(db, { userId: updated.customerId, title: 'Booking status updated', message: `Your booking is now ${nextStatus}.`, bookingId: updated._id });
  res.json({ success: true, booking: publicBooking(updated), message: `Moved to ${nextStatus}` });
});

export const reportBookingIssue = asyncHandler(async (req, res) => {
  const db = await getDb();
  const booking = await scopedBooking(db, req.params.id, req.user, 'customer');
  if (!booking) throw new ApiError(404, 'Booking not found');
  const description = req.body?.description?.trim();
  if (!description || description.length < 5) return res.status(422).json({ success: false, message: 'Please describe the issue briefly', errors: [{ field: 'description', message: 'Description is required' }] });
  const issue = { bookingId: String(booking._id), customerId: String(req.user.id), description, status: 'Open', createdAt: new Date(), updatedAt: new Date() };
  const result = await db.collection('bookingIssues').insertOne(issue);
  const admins = await db.collection('user').find({ role: 'admin' }, { projection: { _id: 1 } }).toArray();
  await Promise.all(admins.map(a => notify(db, { userId: a._id, title: 'Booking issue reported', message: description, bookingId: booking._id, type: 'booking_issue' })));
  res.status(201).json({ success: true, issue: { ...issue, _id: result.insertedId }, message: 'Issue reported' });
});

export const listNotifications = asyncHandler(async (req, res) => {
  const db = await getDb();
  const notifications = await db.collection('notifications').find({ userId: String(req.user.id) }).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ success: true, notifications: notifications.map(n => ({ ...n, id: n._id })) });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const db = await getDb();
  const id = oid(req.params.id);
  if (!id) throw new ApiError(404, 'Notification not found');
  const result = await db.collection('notifications').updateOne({ _id: id, userId: String(req.user.id) }, { $set: { read: true } });
  if (!result.matchedCount) throw new ApiError(404, 'Notification not found');
  res.json({ success: true, message: 'Notification marked as read' });
});
