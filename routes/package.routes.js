import express from 'express';
import {
  getPackages,
  createPackage,
  updatePackage,
  deletePackage
} from '../controllers/package.controller.js';

const router = express.Router();

// Manager: Get own packages (auth required, managerId from token)
router.get('/', getPackages);

// Manager: Create package (auth required)
router.post('/', requireAuth, createPackage);

// Manager: Update package (auth required, manager can only edit their own)
router.put('/:id', requireAuth, updatePackage);

// Manager: Soft delete package (auth required)
router.delete('/:id', requireAuth, deletePackage);

export default router;
