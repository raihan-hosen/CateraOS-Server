const Package = require('../models/package.model.js');
const { getDb } = require('../config/db.js');

exports.getPackages = async (req, res) => {
  try {
    const managerId = req.user?.id; // from auth middleware token

    if (!managerId) {
      return res.status(401).json({ success: false, message: 'Not signed in' });
    }

    const db = await getDb();
    const packages = await db.collection('packages')
      .find({ managerId })
      .sort({ name: 1 })
      .toArray();

    res.json({ success: true, packages });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createPackage = async (req, res) => {
  try {
    const managerId = req.user?.id; // from auth middleware token

    if (!managerId) {
      return res.status(401).json({ success: false, message: 'Not signed in' });
    }

    const {
      name,
      description,
      category,
      images,
      pricePerPerson,
      minimumGuests,
      additionalInfo,
      availability,
      menuItems
    } = req.body;

    // Validate
    if (!name || !description || !pricePerPerson || !minimumGuests) {
      return res.status(400).json({ success: false, message: 'Required fields missing' });
    }

    if (pricePerPerson <= 0) {
      return res.status(400).json({ success: false, message: 'Price must be above 0' });
    }

    if (minimumGuests < 1) {
      return res.status(400).json({ success: false, message: 'Minimum guests must be at least 1' });
    }

    if (!menuItems || menuItems.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one menu item is required' });
    }

    const packageDoc = {
      name: name.toLowerCase(),
      description,
      category,
      images: images || [],
      pricePerPerson,
      minimumGuests,
      additionalInfo: additionalInfo || '',
      availability: availability !== false,
      managerId,
      menuItems: menuItems.map(item => ({
        name: item.name,
        description: item.description,
        foodCategory: item.foodCategory,
        image: item.image || undefined
      })),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('packages').insertOne(packageDoc);

    res.status(201).json({ success: true, package: { id: result.insertedId, ...packageDoc } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updatePackage = async (req, res) => {
  try {
    const managerId = req.user?.id; // from auth middleware token
    const { id } = req.params;

    if (!managerId) {
      return res.status(401).json({ success: false, message: 'Not signed in' });
    }

    // Check package exists and belongs to this manager
    const existingPackage = await db.collection('packages').findOne({
      _id: new require('mongodb').ObjectId(id),
      managerId
    });

    if (!existingPackage) {
      return res.status(404).json({ success: false, message: 'Package not found or not your package' });
    }

    const {
      name,
      description,
      category,
      images,
      pricePerPerson,
      minimumGuests,
      additionalInfo,
      availability,
      menuItems
    } = req.body;

    // Validate
    if (!name || !description || !pricePerPerson || !minimumGuests) {
      return res.status(400).json({ success: false, message: 'Required fields missing' });
    }

    if (pricePerPerson <= 0) {
      return res.status(400).json({ success: false, message: 'Price must be above 0' });
    }

    if (minimumGuests < 1) {
      return res.status(400).json({ success: false, message: 'Minimum guests must be at least 1' });
    }

    if (!menuItems || menuItems.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one menu item is required' });
    }

    const updatedPackage = {
      name: name.toLowerCase(),
      description,
      category,
      images: images || existingPackage.images,
      pricePerPerson,
      minimumGuests,
      additionalInfo: additionalInfo || existingPackage.additionalInfo,
      availability: availability !== false,
      managerId,
      menuItems: menuItems.map(item => ({
        name: item.name,
        description: item.description,
        foodCategory: item.foodCategory,
        image: item.image || undefined
      })),
      updatedAt: new Date()
    };

    const result = await db.collection('packages').updateOne(
      { _id: new require('mongodb').ObjectId(id) },
      { $set: updatedPackage }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: 'Package not found or not your package' });
    }

    res.json({ success: true, package: { ...updatedPackage, id } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deletePackage = async (req, res) => {
  try {
    const managerId = req.user?.id; // from auth middleware token

    if (!managerId) {
      return res.status(401).json({ success: false, message: 'Not signed in' });
    }

    // Soft delete: just set availability to false and add deletedAt
    const result = await db.collection('packages').updateOne(
      { _id: new require('mongodb').ObjectId(id), managerId },
      {
        $set: {
          availability: false,
          deletedAt: new Date()
        }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: 'Package not found or not your package' });
    }

    res.json({ success: true, message: 'Package soft deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
