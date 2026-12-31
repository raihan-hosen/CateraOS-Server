import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';

const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);
const ALLOWED = ['businessName', 'description', 'phone', 'address', 'image', 'name'];

export const getProfile = asyncHandler(async (req, res) => {
  const db = await getDb();
  const user = await db.collection('user').findOne({ _id: oid(req.user.id) });
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ success: true, user: { id: String(user._id), name: user.name, email: user.email, role: user.role || 'customer', isActive: user.isActive !== false, image: user.image || '', phone: user.phone || '', businessName: user.businessName || '', description: user.description || '', address: user.address || '' } });
});

export async function updateProfile(req, res) {
  const db = await getDb();
  const update = {};
  for (const f of ALLOWED) if (typeof req.body?.[f] === 'string') update[f] = req.body[f].trim();
  if (update.image) { try { const u = new URL(update.image); if (!['http:', 'https:'].includes(u.protocol)) throw new Error(); } catch { return res.status(422).json({ success: false, message: 'Invalid image URL', errors: [{ field: 'image', message: 'Image must be a valid http(s) URL' }] }); } }
  if (update.phone && !/^[+()\-.\s\d]{6,25}$/.test(update.phone)) return res.status(422).json({ success: false, message: 'Invalid phone', errors: [{ field: 'phone', message: 'Invalid phone number' }] });
  // email, role and isActive are deliberately never copied from the request.
  update.updatedAt = new Date();
  await db.collection('user').updateOne({ _id: oid(req.user.id) }, { $set: update });
  res.json({ success: true, message: 'Profile updated successfully' });
}
export const updateCustomerProfile = asyncHandler(updateProfile);
export const updateManagerProfile = asyncHandler(updateProfile);

export const addReview = asyncHandler(async (req, res) => {
  const db = await getDb();
  const bookingId = oid(req.params.bookingId || req.body?.bookingId);
  const rating = Number(req.body?.rating);
  const comment = req.body?.comment?.trim();
  if (!bookingId) throw new ApiError(404, 'Booking not found');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(422).json({ success: false, message: 'Rating must be 1 to 5', errors: [{ field: 'rating', message: 'Rating must be between 1 and 5' }] });
  if (!comment) return res.status(422).json({ success: false, message: 'Comment is required', errors: [{ field: 'comment', message: 'Comment is required' }] });
  const booking = await db.collection('bookings').findOne({ _id: bookingId, customerId: String(req.user.id), status: 'Completed' });
  if (!booking) throw new ApiError(400, 'Only the owner of a Completed booking can review it');
  const existing = await db.collection('reviews').findOne({ bookingId: String(bookingId) });
  if (existing) throw new ApiError(409, 'A second review is rejected: this booking was already reviewed');
  const review = { bookingId: String(bookingId), packageId: String(booking.packageId), userId: String(req.user.id), customerName: req.user.name || booking.customerName || '', rating, comment, createdAt: new Date() };
  const result = await db.collection('reviews').insertOne(review);
  await db.collection('bookings').updateOne({ _id: bookingId }, { $set: { reviewed: true, reviewId: String(result.insertedId) } });
  res.status(201).json({ success: true, review: { ...review, id: String(result.insertedId) }, message: 'Review submitted' });
});

export const getPackageReviews = asyncHandler(async (req, res) => {
  const db = await getDb();
  const packageId = String(req.params.packageId);
  const reviews = await db.collection('reviews').find({ packageId }).sort({ createdAt: -1 }).limit(50).toArray();
  const reviewCount = reviews.length;
  const averageRating = reviewCount ? reviews.reduce((s, r) => s + r.rating, 0) / reviewCount : 0;
  res.json({ success: true, averageRating: Math.round(averageRating * 10) / 10, reviewCount, reviews });
});

export const getTestimonials = asyncHandler(async (req, res) => {
  const db = await getDb();
  const testimonials = await db.collection('reviews').find({ rating: { $gte: 4 } }).sort({ rating: -1, createdAt: -1 }).limit(6).toArray();
  res.json({ success: true, testimonials });
});
