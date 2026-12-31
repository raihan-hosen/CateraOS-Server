const rateLimitStore = {};
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const MAX_MESSAGES_PER_WINDOW = 5;

const rateLimitMiddleware = (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress;
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW;

  if (!rateLimitStore[ip]) {
    rateLimitStore[ip] = [];
  }

  // Remove old entries outside the window
  rateLimitStore[ip] = rateLimitStore[ip].filter(timestamp => timestamp > windowStart);

  // Check if the user has exceeded the rate limit
  if (rateLimitStore[ip].length >= MAX_MESSAGES_PER_WINDOW) {
    return res.status(429).json({
      success: false,
      message: 'Too many messages. Please try again later.',
      errors: [{ field: 'rate_limit', message: 'Maximum 5 messages per minute per IP' }]
    });
  }

  // Add current request timestamp
  rateLimitStore[ip].push(now);
  next();
};

// Export both the middleware function and a config object
module.exports = rateLimitMiddleware;
module.exports.default = rateLimitMiddleware;
module.exports.RATE_LIMIT_WINDOW = RATE_LIMIT_WINDOW;
module.exports.MAX_MESSAGES_PER_WINDOW = MAX_MESSAGES_PER_WINDOW;