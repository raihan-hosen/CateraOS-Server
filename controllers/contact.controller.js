const contactValidator = require('../validators/contact.validator.js');

const rateLimitStore = {};
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const MAX_MESSAGES_PER_WINDOW = 5;

const contactMessage = asyncHandler(async (req, res) => {
  // Rate limiting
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

  // Run validation
  const result = contactValidator.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }))
    });
  }

  const { name, email, subject, message } = result.data;

  // In a real implementation, you would send an email or save to database
  // For now, we'll just return a success response

  res.json({
    success: true,
    message: 'Message sent successfully'
  });
});

module.exports = contactMessage;
module.exports.contactMessage = contactMessage;