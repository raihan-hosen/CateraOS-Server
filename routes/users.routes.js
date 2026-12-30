import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { getMe, listUsers } from '../controllers/user.controller.js';

const router = Router();

// Any signed-in user: who am I?
router.get('/me', requireAuth, getMe);

// Admin only: list all users (this is where requireRole answers 403).
router.get('/', requireAuth, requireRole('admin'), listUsers);

export default router;
