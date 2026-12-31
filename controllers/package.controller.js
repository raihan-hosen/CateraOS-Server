import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';

const CATEGORIES = ['Appetizer', 'Main Course', 'Dessert', 'Beverage'];

function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function oid(v) { return ObjectId.isValid(v) ? new ObjectId(v) : null; }

function normalizeMenuItems(input) {
  if (Array.isArray(input)) {
    // Accept flat items {category,name,description,price} or embedded categories.
    const flat = [];
    for (const part of input) {
      if (part && Array.isArray(part.items)) {
        for (const item of part.items) flat.push({ category: part.category, name: item.name || '', description: item.description || '', price: Number(item.price || 0) });
      } else if (part) flat.push({ category: part.category, name: part.name || '', description: part.description || '', price: Number(part.price || 0) });
    }
    return flat.filter(i => CATEGORIES.includes(i.category) && i.name.trim());
  }
  return [];
}

function validatePackage(body) {
  const errors = [];
  if (!body.name?.trim()) errors.push({ field: 'name', message: 'Package name is required' });
  if (!body.description?.trim()) errors.push({ field: 'description', message: 'Description is required' });
  if (!Number.isFinite(Number(body.pricePerPerson)) || Number(body.pricePerPerson) <= 0) errors.push({ field: 'pricePerPerson', message: 'Price per person must be positive' });
  if (!Number.isInteger(Number(body.minimumGuests)) || Number(body.minimumGuests) < 1) errors.push({ field: 'minimumGuests', message: 'Minimum guests must be at least 1' });
  if (!body.category?.trim()) errors.push({ field: 'category', message: 'Category is required' });
  const items = normalizeMenuItems(body.menuItems);
  for (const c of CATEGORIES) if (!items.some(i => i.category === c)) errors.push({ field: 'menuItems', message: `Add at least one ${c} item` });
  return { errors, items };
}

function toEmbedded(items) {
  return CATEGORIES.map(category => ({ category, items: items.filter(i => i.category === category) }));
}

export const getPackagesPublic = asyncHandler(async (req, res) => {
  const db = await getDb();
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 12));
  const query = { availability: true };
  if (req.query.search) query.name = new RegExp(esc(req.query.search), 'i');
  if (req.query.category) query.category = String(req.query.category);
  if (req.query.minPrice !== undefined || req.query.maxPrice !== undefined) {
    query.pricePerPerson = {};
    if (req.query.minPrice !== undefined) query.pricePerPerson.$gte = Number(req.query.minPrice);
    if (req.query.maxPrice !== undefined) query.pricePerPerson.$lte = Number(req.query.maxPrice);
  }
  const sort = req.query.sort === 'price_asc' ? { pricePerPerson: 1 } : req.query.sort === 'price_desc' ? { pricePerPerson: -1 } : { createdAt: -1 };
  const total = await db.collection('packages').countDocuments(query);
  const packages = await db.collection('packages').find(query).sort(sort).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ success: true, packages, total, page, totalPages: Math.ceil(total / limit) });
});

export const getPackageDetails = asyncHandler(async (req, res) => {
  const id = oid(req.params.id);
  if (!id) throw new ApiError(404, 'Package not found');
  const db = await getDb();
  const pkg = await db.collection('packages').findOne({ _id: id, availability: true });
  if (!pkg) throw new ApiError(404, 'Package not found');
  const [rating] = await db.collection('reviews').aggregate([
    { $match: { packageId: String(pkg._id) } },
    { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
  ]).toArray();
  const reviews = await db.collection('reviews').find({ packageId: String(pkg._id) }).sort({ createdAt: -1 }).limit(20).toArray();
  res.json({ success: true, package: pkg, averageRating: rating?.averageRating || 0, reviewCount: rating?.reviewCount || 0, reviews });
});

export const getPackages = asyncHandler(async (req, res) => {
  const db = await getDb();
  const query = req.user.role === 'admin' ? {} : { $or: [{ managerId: req.user.id }, { managerId: oid(req.user.id) }, { ownerId: req.user.id }] };
  const packages = await db.collection('packages').find(query).sort({ createdAt: -1 }).toArray();
  res.json({ success: true, packages });
});

export const createPackage = asyncHandler(async (req, res) => {
  const { errors, items } = validatePackage(req.body);
  if (errors.length) return res.status(422).json({ success: false, message: 'Please fix the form errors', errors });
  const db = await getDb();
  const doc = {
    name: req.body.name.trim(), description: req.body.description.trim(), category: req.body.category.trim(),
    pricePerPerson: Number(req.body.pricePerPerson), minimumGuests: Number(req.body.minimumGuests),
    availability: req.body.availability !== false, image: req.body.image || '', featured: !!req.body.featured,
    menuItems: toEmbedded(items), managerId: req.user.id, createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await db.collection('packages').insertOne(doc);
  res.status(201).json({ success: true, package: { ...doc, _id: result.insertedId }, message: 'Package created successfully' });
});

async function findOwned(db, idValue, user) {
  const id = oid(idValue); if (!id) return null;
  const pkg = await db.collection('packages').findOne({ _id: id });
  if (!pkg) return null;
  if (user.role !== 'admin' && String(pkg.managerId || pkg.ownerId || '') !== String(user.id)) return null;
  return pkg;
}

export const updatePackage = asyncHandler(async (req, res) => {
  const db = await getDb();
  const existing = await findOwned(db, req.params.id, req.user);
  if (!existing) throw new ApiError(404, 'Package not found');
  const merged = { ...existing, ...req.body };
  const { errors, items } = validatePackage(merged);
  if (errors.length) return res.status(422).json({ success: false, message: 'Please fix the form errors', errors });
  const update = {
    name: merged.name.trim(), description: merged.description.trim(), category: merged.category.trim(),
    pricePerPerson: Number(merged.pricePerPerson), minimumGuests: Number(merged.minimumGuests),
    availability: merged.availability !== false, image: merged.image || '', featured: !!merged.featured,
    menuItems: toEmbedded(items), updatedAt: new Date(),
  };
  await db.collection('packages').updateOne({ _id: existing._id }, { $set: update });
  res.json({ success: true, package: { ...existing, ...update }, message: 'Package updated. Existing bookings keep their old price and menu.' });
});

export const deletePackage = asyncHandler(async (req, res) => {
  const db = await getDb();
  const existing = await findOwned(db, req.params.id, req.user);
  if (!existing) throw new ApiError(404, 'Package not found');
  const hasActive = await db.collection('bookings').exists({ packageId: { $in: [String(existing._id), existing._id] }, status: { $nin: ['Completed', 'Cancelled', 'Rejected'] } });
  if (hasActive) throw new ApiError(409, 'This package has active bookings and cannot be deleted. Existing bookings keep their old price and menu; hide the package instead.');
  await db.collection('packages').deleteOne({ _id: existing._id });
  res.json({ success: true, message: 'Package deleted successfully' });
});
