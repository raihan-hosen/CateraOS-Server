var express = require('express');
var {
  getPackagesPublic,
  getPackageDetails
} = require('../controllers/package.controller.js');

var router = express.Router();

// Public: Get packages with search, filter, sort and pagination
router.get('/', getPackagesPublic);

// Public: Get package details with business info
router.get('/:id', getPackageDetails);

module.exports = router;
