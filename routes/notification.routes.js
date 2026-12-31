import express from 'express';
import { listNotifications, markNotificationRead } from '../controllers/booking.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
const router = express.Router();
router.get('/', requireAuth, listNotifications);
router.post('/:id/read', requireAuth, markNotificationRead);
export default router;
