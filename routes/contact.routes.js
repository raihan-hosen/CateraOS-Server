import express from 'express';
import { contactMessage } from '../controllers/contact.controller.js';
import { rateLimit } from '../middleware/security.middleware.js';

const router = express.Router();

router.post('/', rateLimit({ windowMs: 60_000, max: 5, keyPrefix: 'contact' }), contactMessage);

export default router;
