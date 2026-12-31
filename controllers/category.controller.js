import { ObjectId } from 'mongodb';
import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';

const oid = (v) => (ObjectId.isValid(v) ? new ObjectId(v) : null);

export const getCategories = asyncHandler(async (_req, res) => {
  const db = await getDb();
  const categories = await db.collection('categories').find({}).sort({ name: 1 }).toArray();
  res.json({ success: true, categories });
});

function clean(body) {
  return {
    name: String(body?.name || '').trim(),
    description: String(body?.description || '').trim(),
    image: String(body?.image || '').trim(),
  };
}

export const createCategory = asyncHandler(async (req, res) => {
  const db = await getDb();
  const data = clean(req.body);
  if (!data.name) return res.status(422).json({ success: false, message: 'Category name is required', errors: [{ field: 'name', message: 'Name is required' }] });
  const existing = await db.collection('categories').findOne({ name: { $regex: `^${data.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
  if (existing) throw new ApiError(409, 'Category name already exists');
  const doc = { ...data, createdAt: new Date(), updatedAt: new Date() };
  const result = await db.collection('categories').insertOne(doc);
  res.status(201).json({ success: true, category: { ...doc, _id: result.insertedId } });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const db = await getDb();
  const id = oid(req.params.id); if (!id) throw new ApiError(404, 'Category not found');
  const data = clean(req.body);
  if (!data.name) return res.status(422).json({ success: false, message: 'Category name is required', errors: [{ field: 'name', message: 'Name is required' }] });
  const current = await db.collection('categories').findOne({ _id: id }); if (!current) throw new ApiError(404, 'Category not found');
  const dup = await db.collection('categories').findOne({ _id: { $ne: id }, name: { $regex: `^${data.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
  if (dup) throw new ApiError(409, 'Category name already exists');
  await db.collection('categories').updateOne({ _id: id }, { $set: { ...data, updatedAt: new Date() } });
  res.json({ success: true, category: { ...current, ...data } });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const db = await getDb();
  const id = oid(req.params.id); if (!id) throw new ApiError(404, 'Category not found');
  const category = await db.collection('categories').findOne({ _id: id });
  if (!category) throw new ApiError(404, 'Category not found');
  const inUse = await db.collection('packages').exists({ category: { $in: [category.name, category._id, String(category._id)] } });
  if (inUse) throw new ApiError(409, `Cannot delete "${category.name}" because packages still use this category.`);
  await db.collection('categories').deleteOne({ _id: id });
  res.json({ success: true, message: 'Category deleted' });
});
