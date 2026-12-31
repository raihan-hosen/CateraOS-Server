import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const STATUSES = ['Pending', 'Confirmed', 'Preparation', 'In Progress', 'Completed', 'Rejected', 'Cancelled'];
const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);

function zeroStatus(list) {
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const row of list) if (counts[row._id] !== undefined) counts[row._id] = row.count;
  return { counts, distribution: STATUSES.map(status => ({ status, count: counts[status] })) };
}
function lastMonths(n = 6) {
  const out = []; const now = new Date();
  for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  return out;
}
async function monthlyRevenue(db, bookingMatch = {}) {
  const rows = await db.collection('transactions').aggregate([
    { $match: { status: 'Paid', ...bookingMatch } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Asia/Dhaka' } }, revenue: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]).toArray();
  const byMonth = new Map(rows.map(r => [r._id, r]));
  return lastMonths(6).map(month => ({ month, revenue: byMonth.get(month)?.revenue || 0, transactionCount: byMonth.get(month)?.count || 0 }));
}
async function popular(db, match) {
  const rows = await db.collection('bookings').aggregate([
    { $match: match },
    { $group: { _id: '$packageId', name: { $first: '$packageSnapshot.name' }, bookings: { $sum: 1 } } },
    { $sort: { bookings: -1 } }, { $limit: 5 },
  ]).toArray();
  return rows.map(r => ({ id: String(r._id), name: r.name || 'Package', bookings: r.bookings }));
}
async function statsFor(db, match, extra = {}) {
  const [statusRows, total, awaitingPayment] = await Promise.all([
    db.collection('bookings').aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]).toArray(),
    db.collection('bookings').countDocuments(match),
    db.collection('bookings').countDocuments({ ...match, status: 'Completed', paymentStatus: { $nin: ['Paid', 'Refunded'] } }),
  ]);
  const { counts, distribution } = zeroStatus(statusRows);
  return { totalBookings: total, statusCounts: counts, statusDistribution: distribution, awaitingPayment, ...extra, monthlyRevenue: await monthlyRevenue(db, extra.transactionMatch || {}), popularPackages: await popular(db, match) };
}

export const getCustomerStats = asyncHandler(async (req, res) => {
  const db = await getDb();
  const match = { customerId: String(req.user.id) };
  const paid = (await db.collection('transactions').aggregate([{ $match: { customerId: String(req.user.id), status: 'Paid' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).toArray())[0];
  const stats = await statsFor(db, match, { totalSpent: paid?.total || 0, transactionMatch: { customerId: String(req.user.id) } });
  const recentBookings = await db.collection('bookings').find(match).sort({ createdAt: -1 }).limit(5).toArray();
  res.json({ success: true, stats: { ...stats, recentBookings } });
});

export const getManagerStats = asyncHandler(async (req, res) => {
  const db = await getDb();
  const pkgs = await db.collection('packages').find({ $or: [{ managerId: req.user.id }, { managerId: oid(req.user.id) }, { ownerId: req.user.id }] }, { projection: { _id: 1 } }).toArray();
  const ids = pkgs.map(p => String(p._id));
  const match = { $or: [{ managerId: String(req.user.id) }, { packageId: { $in: ids } }] };
  const stats = await statsFor(db, match, { totalPackages: pkgs.length, transactionMatch: { managerId: String(req.user.id) } });
  const recentBookings = await db.collection('bookings').find(match).sort({ createdAt: -1 }).limit(5).toArray();
  res.json({ success: true, stats: { ...stats, recentBookings, totalRevenue: stats.monthlyRevenue.reduce((s, m) => s + m.revenue, 0) } });
});

export const getAdminStats = asyncHandler(async (req, res) => {
  const db = await getDb();
  const [users, packages] = await Promise.all([db.collection('user').countDocuments({}), db.collection('packages').countDocuments({})]);
  const stats = await statsFor(db, {});
  const recentBookings = await db.collection('bookings').find({}).sort({ createdAt: -1 }).limit(5).toArray();
  res.json({ success: true, stats: { ...stats, totalUsers: users, totalManagers: await db.collection('user').countDocuments({ role: 'manager' }), totalCustomers: await db.collection('user').countDocuments({ role: 'customer' }), totalPackages: packages, totalRevenue: stats.monthlyRevenue.reduce((s, m) => s + m.revenue, 0), recentBookings } });
});

export const getDashboardStats = asyncHandler(async (req, res) => {
  if (req.user.role === 'customer') return getCustomerStats(req, res);
  if (req.user.role === 'manager') return getManagerStats(req, res);
  if (req.user.role === 'admin') return getAdminStats(req, res);
  return res.status(403).json({ success: false, message: 'Access denied' });
});
