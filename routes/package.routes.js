import express from 'express';
import * as packageController from '../controllers/package.controller.js';

const router = express.Router();

// Public: Get packages with search, filter, sort and pagination
router.get('/', packageController.getPackagesPublic);

// Public: Get package details with business info
router.get('/:id', packageController.getPackageDetails);

export default router;