import express from 'express';
import { chat } from '../controllers/chat.controller.js';
import { rateLimit } from '../middleware/security.middleware.js';
const router = express.Router();
router.post('/', rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'chat' }), chat);
export default router;
