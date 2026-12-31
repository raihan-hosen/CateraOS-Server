import express from 'express';
import * as c from '../controllers/analytics.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
const router = express.Router();
router.get('/customer', requireAuth, requireRole('customer'), c.getCustomerStats);
router.get('/manager', requireAuth, requireRole('manager', 'admin'), c.getManagerStats);
router.get('/admin', requireAuth, requireRole('admin'), c.getAdminStats);
router.get('/dashboard', requireAuth, c.getDashboardStats);
export default router;
