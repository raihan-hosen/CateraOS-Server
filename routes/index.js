var express = require('express');
var healthRoutes = require('./health.routes.js');
var usersRoutes = require('./users.routes.js');
var categoryRoutes = require('./category.routes.js');
var packageRoutes = require('./package.routes.js');

var router = express.Router();

router.use('/health', healthRoutes);
router.use('/api/users', usersRoutes);
router.use('/users', usersRoutes);
router.use('/api/categories', categoryRoutes);
router.use('/categories', categoryRoutes);
router.use('/api/packages', packageRoutes);
router.use('/packages', packageRoutes);

module.exports = router;
