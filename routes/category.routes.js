import express from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory
} from '../controllers/category.controller.js';

const router = express.Router();

// Public: Get all categories (no auth required)
router.get('/', getCategories);

// Admin-only: Create category
router.post('/', requireAuth, requireRole('admin'), createCategory);

// Admin-only: Update category
router.put('/:id', requireAuth, requireRole('admin'), updateCategory);

// Admin-only: Delete category
router.delete('/:id', requireAuth, requireRole('admin'), deleteCategory);

export default router;
