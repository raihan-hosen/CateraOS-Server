import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { notify } from '../utils/notify.js';

const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);
const pageOf = (req) => ({ page: Math.max(1, parseInt(req.query.page) || 1), limit: Math.min(100, Math.max(1, parseInt(req.query.limit) || 20)) });
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function cleanUser(u) { return { id: String(u._id), name: u.name, email: u.email, image: u.image || '', phone: u.phone || '', role: u.role || 'customer', isActive: u.isActive !== false, businessName: u.businessName || '', createdAt: u.createdAt }; }

async function listUsers(req, res, role) {
  const db = await getDb(); const { page, limit } = pageOf(req);
  const filter = { role };
  if (req.query.search) { const rx = new RegExp(esc(req.query.search), 'i'); filter.$or = [{ name: rx }, { email: rx }]; }
  const total = await db.collection('user').countDocuments(filter);
  const users = await db.collection('user').find(filter, { projection: { hashedPassword: 0, password: 0 } }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ success: true, users: users.map(cleanUser), total, page, totalPages: Math.ceil(total / limit) });
}
export const listManagers = asyncHandler(async (req, res) => listUsers(req, res, 'manager'));
export const listCustomers = asyncHandler(async (req, res) => listUsers(req, res, 'customer'));

async function targetUser(req) {
  const db = await getDb();
  const id = oid(req.params.id); if (!id) throw new ApiError(404, 'User not found');
  const user = await db.collection('user').findOne({ _id: id });
  if (!user) throw new ApiError(404, 'User not found');
  return { db, id, user };
}
function guardSelf(req, id) { if (String(id) === String(req.user.id)) throw new ApiError(400, 'An admin cannot demote or deactivate themself'); }

export const authorizeManager = asyncHandler(async (req, res) => {
  const { db, id } = await targetUser(req);
  await db.collection('user').updateOne({ _id: id }, { $set: { role: 'manager', isActive: true, updatedAt: new Date() } });
  await notify(db, { userId: id, title: 'You are now a manager', message: 'An admin authorized your account as a manager.', type: 'account' });
  res.json({ success: true, message: 'User authorized as manager' });
});
export const changeRole = asyncHandler(async (req, res) => {
  const newRole = req.body?.role;
  if (!['customer', 'manager', 'admin'].includes(newRole)) return res.status(422).json({ success: false, message: 'Role must be customer, manager or admin', errors: [{ field: 'role', message: 'Invalid role' }] });
  const { db, id } = await targetUser(req);
  if (newRole !== 'admin') guardSelf(req, id);
  await db.collection('user').updateOne({ _id: id }, { $set: { role: newRole, updatedAt: new Date() } });
  res.json({ success: true, message: `Role changed to ${newRole}` });
});
async function setActive(req, res, active) {
  const { db, id } = await targetUser(req);
  if (!active) guardSelf(req, id);
  await db.collection('user').updateOne({ _id: id }, { $set: { isActive: active, updatedAt: new Date() } });
  res.json({ success: true, message: active ? 'User activated' : 'User deactivated and blocked immediately' });
}
export const activateUser = asyncHandler(async (req, res) => setActive(req, res, true));
export const deactivateUser = asyncHandler(async (req, res) => setActive(req, res, false));

export const getManagerDetails = asyncHandler(async (req, res) => {
  const { db, id, user } = await targetUser(req);
  const packages = await db.collection('packages').find({ $or: [{ managerId: String(id) }, { managerId: id }, { ownerId: String(id) }] }).toArray();
  const packageIds = packages.map(p => String(p._id));
  const bookings = await db.collection('bookings').find({ $or: [{ managerId: String(id) }, { packageId: { $in: packageIds } }] }).sort({ createdAt: -1 }).limit(50).toArray();
  res.json({ success: true, user: cleanUser(user), packages, bookings });
});

export const listAdminPackages = asyncHandler(async (req, res) => {
  const db = await getDb(); const { page, limit } = pageOf(req);
  const filter = {};
  if (req.query.search) filter.name = new RegExp(esc(req.query.search), 'i');
  if (req.query.category) filter.category = req.query.category;
  if (req.query.availability !== undefined) filter.availability = req.query.availability === 'true';
  const total = await db.collection('packages').countDocuments(filter);
  const packages = await db.collection('packages').find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ success: true, packages, total, page, totalPages: Math.ceil(total / limit) });
});
export const hidePackage = asyncHandler(async (req, res) => {
  const db = await getDb(); const id = oid(req.params.id); if (!id) throw new ApiError(404, 'Package not found');
  const r = await db.collection('packages').updateOne({ _id: id }, { $set: { availability: false, updatedAt: new Date() } });
  if (!r.matchedCount) throw new ApiError(404, 'Package not found');
  res.json({ success: true, message: 'Package hidden' });
});
export const removePackage = asyncHandler(async (req, res) => {
  const db = await getDb(); const id = oid(req.params.id); if (!id) throw new ApiError(404, 'Package not found');
  const active = await db.collection('bookings').exists({ packageId: String(id), status: { $nin: ['Completed', 'Cancelled', 'Rejected'] } });
  if (active) throw new ApiError(409, 'Package has active bookings. Hide it instead of removing it.');
  const r = await db.collection('packages').deleteOne({ _id: id });
  if (!r.deletedCount) throw new ApiError(404, 'Package not found');
  res.json({ success: true, message: 'Package removed' });
});

export const listAllBookings = asyncHandler(async (req, res) => {
  const db = await getDb(); const { page, limit } = pageOf(req);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
  if (req.query.managerId) filter.managerId = String(req.query.managerId);
  if (req.query.from || req.query.to) { filter.eventDate = {}; if (req.query.from) filter.eventDate.$gte = new Date(req.query.from); if (req.query.to) filter.eventDate.$lte = new Date(req.query.to); }
  if (req.query.search) {
    const rx = new RegExp(esc(req.query.search), 'i');
    const users = await db.collection('user').find({ $or: [{ name: rx }, { email: rx }] }, { projection: { _id: 1 } }).toArray();
    filter.$or = [{ customerName: rx }, { customerId: { $in: users.map(u => String(u._id)) } }, { eventType: rx }, { location: rx }];
  }
  const total = await db.collection('bookings').countDocuments(filter);
  const bookings = await db.collection('bookings').find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ success: true, bookings, total, page, totalPages: Math.ceil(total / limit) });
});

export const listBookingIssues = asyncHandler(async (req, res) => {
  const db = await getDb();
  const issues = await db.collection('bookingIssues').find({}).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ success: true, issues });
});
export const resolveBookingIssue = asyncHandler(async (req, res) => {
  const db = await getDb(); const id = oid(req.params.id); if (!id) throw new ApiError(404, 'Issue not found');
  const r = await db.collection('bookingIssues').updateOne({ _id: id }, { $set: { status: 'Resolved', resolution: req.body?.resolution || 'Resolved by admin', resolvedBy: String(req.user.id), resolvedAt: new Date(), updatedAt: new Date() } });
  if (!r.matchedCount) throw new ApiError(404, 'Issue not found');
  res.json({ success: true, message: 'Issue resolved' });
});
export const cancelFraudulentBooking = asyncHandler(async (req, res) => {
  const db = await getDb(); const id = oid(req.params.bookingId || req.params.id); if (!id) throw new ApiError(404, 'Booking not found');
  const booking = await db.collection('bookings').findOne({ _id: id }); if (!booking) throw new ApiError(404, 'Booking not found');
  if (booking.paymentStatus === 'Paid') throw new ApiError(400, 'A Paid booking cannot be cancelled without a refund. Refund it first.');
  if (['Cancelled', 'Rejected', 'Completed'].includes(booking.status)) throw new ApiError(400, `A ${booking.status} booking cannot be fraud-cancelled`);
  const history = { status: 'Cancelled', changedAt: new Date(), changedBy: String(req.user.id), reason: req.body?.reason || 'Cancelled by admin (fraudulent booking)' };
  await db.collection('bookings').updateOne({ _id: id, status: booking.status }, { $set: { status: 'Cancelled', updatedAt: new Date() }, $push: { statusHistory: history } });
  await notify(db, { userId: booking.customerId, title: 'Booking cancelled by admin', message: history.reason, bookingId: id });
  res.json({ success: true, message: 'Booking cancelled' });
});
