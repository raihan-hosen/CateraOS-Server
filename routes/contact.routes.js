import express from 'express';

const router = express.Router();

// 5 messages per minute per IP - rate limiting inline

const rateLimitStore = {};
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const MAX_MESSAGES_PER_WINDOW = 5;

router.post('/', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress;
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW;

  if (!rateLimitStore[ip]) {
    rateLimitStore[ip] = [];
  }

  rateLimitStore[ip] = rateLimitStore[ip].filter(timestamp => timestamp > windowStart);

  if (rateLimitStore[ip].length >= MAX_MESSAGES_PER_WINDOW) {
    return res.status(429).json({
      success: false,
      message: 'Too many messages. Please try again later.',
      errors: [{ field: 'rate_limit', message: 'Maximum 5 messages per minute per IP' }]
    });
  }

  rateLimitStore[ip].push(now);

  // Simple validation
  const { name, email, subject, message } = req.body;

  if (!name || !email || !subject || !message) {
    return res.status(400).json({
      success: false,
      message: 'All fields are required',
      errors: [{ field: 'required', message: 'All fields are required' }]
    });
  }

  // Simple email format check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid email format',
      errors: [{ field: 'email', message: 'Invalid email format' }]
    });
  }

  // Simple length checks
  if (name.length > 100) {
    return res.status(400).json({
      success: false,
      message: 'Name must be less than 100 characters',
      errors: [{ field: 'name', message: 'Name must be less than 100 characters' }]
    });
  }

  if (subject.length > 200) {
    return res.status(400).json({
      success: false,
      message: 'Subject must be less than 200 characters',
      errors: [{ field: 'subject', message: 'Subject must be less than 200 characters' }]
    });
  }

  if (message.length > 2000) {
    return res.status(400).json({
      success: false,
      message: 'Message must be less than 2000 characters',
      errors: [{ field: 'message', message: 'Message must be less than 2000 characters' }]
    });
  }

  res.json({
    success: true,
    message: 'Message sent successfully'
  });
});

export default router;