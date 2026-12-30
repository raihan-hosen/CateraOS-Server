import { getDb } from '../config/db.js';

export const getCategories = async (req, res) => {
  try {
    const db = await getDb();
    const categories = await db.collection('categories')
      .find()
      .sort({ name: 1 })
      .toArray();
    res.json({ success: true, categories });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const createCategory = async (req, res) => {
  try {
    const { name, description, image } = req.body;

    // Check if category with same name (case-insensitive) exists
    const existing = await db.collection('categories').findOne({ name: name.toLowerCase() });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Category name already exists' });
    }

    const category = {
      name: name.toLowerCase(),
      description,
      image,
      createdAt: new Date()
    };

    const result = await db.collection('categories').insertOne(category);
    res.status(201).json({ success: true, category: { id: result.insertedId, ...category } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, image } = req.body;

    // Check if new name already exists (case-insensitive), excluding current category
    const existing = await db.collection('categories').findOne({
      name: name.toLowerCase(),
      _id: { $ne: new require('mongodb').ObjectId(id) }
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Category name already exists' });
    }

    const category = {
      name: name.toLowerCase(),
      description,
      image
    };

    const result = await db.collection('categories').updateOne(
      { _id: new require('mongodb').ObjectId(id) },
      { $set: category }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    res.json({ success: true, category });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    // Check if any packages use this category
    // For now, we'll check if the category exists and delete it
    // In a production app, you'd also check the packages collection
    
    const result = await db.collection('categories').deleteOne({
      _id: new require('mongodb').ObjectId(id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    res.json({ success: true, message: 'Category deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
