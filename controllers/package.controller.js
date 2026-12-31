import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getPackagesPublic = async function (req, res) {
  try {
    const db = await getDb();

    var search = req.query.search;
    var category = req.query.category;
    var minPrice = req.query.minPrice;
    var maxPrice = req.query.maxPrice;
    var sort = req.query.sort;
    var page = req.query.page;
    var limit = req.query.limit;

    var pageSize = Math.min(parseInt(limit) || 10, 50);
    var currentPage = parseInt(page) || 1;
    var skip = (currentPage - 1) * pageSize;

    var filter = {
      availability: true,
    };

    var searchRegex = null;
    if (search && typeof search === 'string') {
      var escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      searchRegex = new RegExp(escaped, 'i');
    }

    var query = {
      ...filter,
      ...(searchRegex && { name: searchRegex }),
      ...(category && { category }),
      ...(minPrice !== undefined && { pricePerPerson: { $gte: parseFloat(minPrice) } }),
      ...(maxPrice !== undefined && { pricePerPerson: { $lte: parseFloat(maxPrice) } })
    };

    var sortOption = { name: 1 };
    if (sort === 'price_asc') {
      sortOption = { pricePerPerson: 1 };
    } else if (sort === 'price_desc') {
      sortOption = { pricePerPerson: -1 };
    }

    var total = await db.collection('packages').countDocuments(query);

    var packages = await db.collection('packages')
      .find(query)
      .sort(sortOption)
      .skip(skip)
      .limit(pageSize)
      .toArray();

    res.json({
      success: true,
      packages: packages,
      total: total,
      page: currentPage,
      totalPages: Math.ceil(total / pageSize)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getPackageDetails = async function (req, res) {
  try {
    const id = req.params.id;
    const db = await getDb();

    const packageDoc = await db.collection('packages')
      .findOne({
        _id: new (require('mongodb')).ObjectId(id),
        availability: true
      });

    if (!packageDoc) {
      return res.status(404).json({ success: false, message: 'Package not found' });
    }

    res.json({
      success: true,
      package: packageDoc
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getPackages = async function (req, res) {
  try {
    const managerId = req.user?.id;

    if (!managerId) {
      return res.status(401).json({ success: false, message: 'Not signed in' });
    }

    const db = await getDb();
    const packages = await db.collection('packages')
      .find({ managerId })
      .sort({ name: 1 })
      .toArray();

    res.json({ success: true, packages: packages });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};