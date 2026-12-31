import { ObjectId } from 'mongodb';
import crypto from 'node:crypto';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { notify } from '../utils/notify.js';

const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);
const gatewayBase = () => (env.SSLCZ_IS_LIVE ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com');
const clientUrl = () => env.CLIENT_URL.replace(/\/$/, '');
const serverUrl = () => env.SERVER_URL.replace(/\/$/, '');

async function ensureIndexes(db) {
  await Promise.all([
    db.collection('transactions').createIndex({ transactionId: 1 }, { unique: true }),
    db.collection('transactions').createIndex({ bookingId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'Paid' }, name: 'one_paid_per_booking' }).catch(() => {}),
  ]);
}

export const initiatePayment = asyncHandler(async (req, res) => {
  const db = await getDb();
  await ensureIndexes(db);
  const bookingId = oid(req.params.bookingId || req.body.bookingId);
  if (!bookingId) throw new ApiError(404, 'Booking not found');
  const booking = await db.collection('bookings').findOne({ _id: bookingId, customerId: String(req.user.id) });
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (booking.status !== 'Completed') throw new ApiError(400, `Paying a ${booking.status} booking is rejected. Payment is only allowed when Completed.`);
  if (['Paid', 'Refunded'].includes(booking.paymentStatus)) throw new ApiError(400, `This booking is already ${booking.paymentStatus}`);
  if (!env.SSLCZ_STORE_ID || !env.SSLCZ_STORE_PASSWORD) throw new ApiError(500, 'Payment gateway is not configured');

  const transactionId = `CAT${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const amount = Number(booking.totalAmount);
  const transaction = {
    transactionId, bookingId: booking._id, customerId: String(req.user.id), managerId: booking.managerId || null,
    amount, currency: 'BDT', status: 'Pending', paymentMethod: 'SSLCommerz', createdAt: new Date(),
  };
  await db.collection('transactions').insertOne(transaction);

  const form = new URLSearchParams({
    store_id: env.SSLCZ_STORE_ID, store_passwd: env.SSLCZ_STORE_PASSWORD,
    total_amount: amount.toFixed(2), currency: 'BDT', tran_id: transactionId,
    success_url: `${serverUrl()}/api/payments/success`, fail_url: `${serverUrl()}/api/payments/fail`,
    cancel_url: `${serverUrl()}/api/payments/cancel`, ipn_url: `${serverUrl()}/api/payments/ipn`,
    emi_option: '0',
    cus_name: req.user.name || 'CateraOS customer', cus_email: req.user.email || 'customer@example.com',
    cus_phone: req.user.phone || '01700000000', cus_add1: booking.location || 'Dhaka',
    cus_city: 'Dhaka', cus_state: 'Dhaka', cus_postcode: '1000', cus_country: 'Bangladesh',
    shipping_method: 'NO', num_of_item: '1',
    product_name: `CateraOS ${booking.eventType} booking`, product_category: 'Catering', product_profile: 'general',
    ship_name: req.user.name || 'CateraOS customer', ship_add1: booking.location || 'Dhaka',
    ship_city: 'Dhaka', ship_state: 'Dhaka', ship_postcode: '1000', ship_country: 'Bangladesh',
    value_a: String(booking._id),
  });
  try {
    const response = await fetch(`${gatewayBase()}/gwprocess/v4/api.php`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.GatewayPageURL) {
      const reason = data.failedreason || data.directPaymentURLBank || 'Gateway did not return a payment URL';
      console.error('[sslcommerz:init] failed', { status: response.status, reason, data });
      await db.collection('transactions').updateOne({ transactionId }, { $set: { status: 'Failed', failureReason: String(reason), gatewayResponse: data } });
      throw new ApiError(502, `Payment gateway could not start the payment: ${String(reason)}`);
    }
    await db.collection('transactions').updateOne({ transactionId }, { $set: { gatewayResponse: data } });
    // Prompt requires gateway URL only (plus the transaction id the client needs to poll).
    return res.json({ success: true, gatewayUrl: data.GatewayPageURL, transactionId, amount, currency: 'BDT' });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.error('[sslcommerz:init] error', err?.message || err);
    await db.collection('transactions').updateOne({ transactionId }, { $set: { status: 'Failed', failureReason: err?.message || 'Gateway initiation failed' } });
    throw new ApiError(502, 'Payment gateway could not start the payment. Please retry.');
  }
});

async function validateWithGateway(db, body) {
  const transaction = await db.collection('transactions').findOne({ transactionId: body.tran_id || body.transaction_id });
  if (!transaction) return { transaction: null, valid: false, reason: 'Transaction not found' };
  if (!body.val_id) return { transaction, valid: false, reason: 'Missing validation id' };
  const qs = new URLSearchParams({
    val_id: String(body.val_id),
    store_id: env.SSLCZ_STORE_ID || '',
    store_passwd: env.SSLCZ_STORE_PASSWORD || '',
    format: 'json',
    v: '1',
  });
  const response = await fetch(`${gatewayBase()}/validator/api/validationserverAPI.php?${qs}`);
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text?.slice?.(0, 300) || '' }; }
  const status = String(data.status || '').toUpperCase();
  const valid = (status === 'VALID' || status === 'VALIDATED')
    && String(data.tran_id) === String(transaction.transactionId)
    && String(data.currency || 'BDT').toUpperCase() === String(transaction.currency).toUpperCase()
    && Math.abs(Number(data.amount) - Number(transaction.amount)) < 0.01;
  return { transaction, valid, validation: data, reason: valid ? '' : `Gateway validation failed (status=${data.status || 'unknown'})` };
}

async function markPaid(db, transaction, gatewayResponse) {
  const updated = await db.collection('transactions').findOneAndUpdate(
    { _id: transaction._id, status: 'Pending' },
    { $set: { status: 'Paid', gatewayResponse, paidAt: new Date(), verifiedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) return false; // Repeat callback: already handled, never pay twice.
  const booking = await db.collection('bookings').findOneAndUpdate(
    { _id: transaction.bookingId, status: 'Completed', paymentStatus: { $ne: 'Paid' } },
    { $set: { paymentStatus: 'Paid', updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (booking) {
    await notify(db, { userId: booking.customerId, title: 'Payment successful', message: `Payment of ৳${transaction.amount} was verified.`, bookingId: booking._id, type: 'payment' });
    if (booking.managerId) await notify(db, { userId: booking.managerId, title: 'Payment received', message: `Payment of ৳${transaction.amount} was verified for a completed booking.`, bookingId: booking._id, type: 'payment' });
  }
  return true;
}

function handleCallback(expected) {
  return async (req, res) => {
    const body = { ...(req.body || {}), ...(req.query || {}) };
    const transactionId = body.tran_id || body.transaction_id;
    const failRedirect = `${clientUrl()}/payment-result?status=${expected === 'cancel' ? 'cancel' : 'fail'}${transactionId ? `&transaction_id=${encodeURIComponent(transactionId)}` : ''}`;
    try {
      const db = await getDb();
      await ensureIndexes(db).catch(() => {});
      if (transactionId && expected === 'success') {
        const { transaction, valid, validation, reason } = await validateWithGateway(db, body);
        if (!transaction) return res.redirect(`${clientUrl()}/payment-result?status=fail&transaction_id=${encodeURIComponent(transactionId)}`);
        if (valid) await markPaid(db, transaction, validation);
        else if (transaction.status === 'Pending') await db.collection('transactions').updateOne({ _id: transaction._id, status: 'Pending' }, { $set: { status: 'Failed', gatewayResponse: validation || body, failureReason: reason } }).catch(() => {});
        return res.redirect(`${clientUrl()}/payment-result?status=${valid ? 'success' : 'fail'}&transaction_id=${encodeURIComponent(transactionId)}`);
      }
      if (transactionId) {
        await db.collection('transactions').updateOne(
          { transactionId, status: 'Pending' },
          { $set: { status: 'Failed', gatewayResponse: body, failureReason: expected === 'cancel' ? 'Cancelled by customer' : 'Payment failed' } }
        ).catch(() => {});
      }
      return res.redirect(failRedirect);
    } catch (err) {
      console.error('[payment:callback]', expected, err?.message || err);
      return res.redirect(failRedirect);
    }
  };
}
// Callbacks must always redirect the browser back to the client, never JSON errors.
export const successHandler = handleCallback('success');
export const failHandler = handleCallback('fail');
export const cancelHandler = handleCallback('cancel');
export const ipnHandler = asyncHandler(async (req, res) => {
  const db = await getDb();
  await ensureIndexes(db);
  const body = req.body || {};
  const { transaction, valid, validation } = await validateWithGateway(db, body);
  if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });
  if (transaction.status === 'Paid') return res.json({ success: true, alreadyProcessed: true, status: 'Paid' });
  if (valid) await markPaid(db, transaction, validation);
  else if (transaction.status === 'Pending') await db.collection('transactions').updateOne({ _id: transaction._id, status: 'Pending' }, { $set: { status: 'Failed', gatewayResponse: validation || body, failureReason: 'Gateway validation failed' } });
  res.json({ success: valid, status: valid ? 'Paid' : 'Failed' });
});

export const checkTransactionStatus = asyncHandler(async (req, res) => {
  const db = await getDb();
  const txn = await db.collection('transactions').findOne({ transactionId: req.params.transactionId });
  if (!txn) throw new ApiError(404, 'Transaction not found');
  const isOwner = String(txn.customerId) === String(req.user.id);
  const isManager = String(txn.managerId || '') === String(req.user.id);
  if (!isOwner && !isManager && req.user.role !== 'admin') throw new ApiError(404, 'Transaction not found');
  res.json({ success: true, transaction: { transactionId: txn.transactionId, bookingId: txn.bookingId, amount: txn.amount, currency: txn.currency, status: txn.status, paymentMethod: txn.paymentMethod, createdAt: txn.createdAt, paidAt: txn.paidAt || null } });
});

export const listMyTransactions = asyncHandler(async (req, res) => {
  const db = await getDb();
  const filter = req.user.role === 'manager' ? { managerId: String(req.user.id) } : { customerId: String(req.user.id) };
  if (req.query.status) filter.status = String(req.query.status);
  const transactions = await db.collection('transactions').find(filter).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ success: true, transactions });
});
