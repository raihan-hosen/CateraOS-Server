import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { notify } from '../utils/notify.js';

const STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];

async function list(req, res, baseFilter) {
  const db = await getDb();
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const filter = { ...baseFilter };
  if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
  if (req.query.search) filter.transactionId = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (req.query.from || req.query.to) { filter.createdAt = {}; if (req.query.from) filter.createdAt.$gte = new Date(req.query.from); if (req.query.to) filter.createdAt.$lte = new Date(req.query.to); }
  const total = await db.collection('transactions').countDocuments(filter);
  const transactions = await db.collection('transactions').find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ success: true, transactions, total, page, totalPages: Math.ceil(total / limit) });
}
export const listTransactions = asyncHandler(async (req, res) => list(req, res, {}));
export const listManagerTransactions = asyncHandler(async (req, res) => list(req, res, req.user.role === 'admin' ? {} : { managerId: String(req.user.id) }));

export const getTransactionDetails = asyncHandler(async (req, res) => {
  const db = await getDb();
  const txn = await db.collection('transactions').findOne({ transactionId: req.params.transactionId });
  if (!txn) throw new ApiError(404, 'Transaction not found');
  if (req.user.role !== 'admin' && String(txn.managerId || '') !== String(req.user.id) && String(txn.customerId) !== String(req.user.id)) throw new ApiError(404, 'Transaction not found');
  res.json({ success: true, transaction: txn });
});

export const processRefund = asyncHandler(async (req, res) => {
  const db = await getDb();
  const { transactionId } = req.params;
  const reason = req.body?.reason?.trim();
  if (!reason) return res.status(422).json({ success: false, message: 'A refund reason is required', errors: [{ field: 'reason', message: 'Refund reason is required' }] });
  const txn = await db.collection('transactions').findOne({ transactionId });
  if (!txn) throw new ApiError(404, 'Transaction not found');
  if (txn.status === 'Refunded') throw new ApiError(409, 'This transaction has already been refunded');
  if (txn.status !== 'Paid') throw new ApiError(400, `Only Paid transactions can be refunded. Current status: ${txn.status}`);
  if (!env.SSLCZ_STORE_ID || !env.SSLCZ_STORE_PASSWORD) throw new ApiError(500, 'Payment gateway is not configured');
  const base = env.SSLCZ_IS_LIVE ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
  const bankTranId = txn.gatewayResponse?.bank_tran_id || txn.gatewayResponse?.bank_tran || '';
  const qs = new URLSearchParams({ store_id: env.SSLCZ_STORE_ID, store_passwd: env.SSLCZ_STORE_PASSWORD, tran_id: txn.transactionId, bank_tran_id: bankTranId, ref_id: `REF${Date.now()}`, refund_amount: Number(txn.amount).toFixed(2), refund_remarks: reason.slice(0, 200) });
  let gateway;
  try {
    const response = await fetch(`${base}/validator/api/validationserverapi.php?${qs}`);
    gateway = await response.json().catch(() => ({}));
  } catch { throw new ApiError(502, 'Refund gateway could not be reached. Transaction was not marked Refunded.'); }
  const accepted = ['SUCCESS', 'Accepted', 'VALID'].includes(gateway.status) || gateway.error === 'Refund Accepted' || String(gateway.APIConnect || '').toUpperCase() === 'DONE';
  if (!accepted) throw new ApiError(502, 'Refund gateway did not accept the refund. Transaction was not marked Refunded.');
  const updated = await db.collection('transactions').findOneAndUpdate(
    { _id: txn._id, status: 'Paid' },
    { $set: { status: 'Refunded', refundReason: reason, refundGatewayResponse: gateway, refundedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new ApiError(409, 'Transaction was just updated; refresh before refunding');
  await db.collection('bookings').updateOne({ _id: txn.bookingId }, { $set: { paymentStatus: 'Refunded', updatedAt: new Date() } });
  await notify(db, { userId: txn.customerId, title: 'Payment refunded', message: `Reason: ${reason}`, bookingId: txn.bookingId, type: 'payment' });
  res.json({ success: true, transaction: updated, message: 'Refund accepted by gateway' });
});

export const getRevenueStats = asyncHandler(async (req, res) => {
  const db = await getDb();
  const totalRevenue = (await db.collection('transactions').aggregate([{ $match: { status: 'Paid' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).toArray())[0]?.total || 0;
  const awaitingPayment = await db.collection('bookings').countDocuments({ status: 'Completed', paymentStatus: { $nin: ['Paid', 'Refunded'] } });
  const byStatus = {};
  for (const s of STATUSES) byStatus[s] = await db.collection('transactions').countDocuments({ status: s });
  res.json({ success: true, totalRevenue, awaitingPayment, byStatus });
});
