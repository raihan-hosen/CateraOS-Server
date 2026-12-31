import { ApiError } from '../utils/ApiError.js';

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function hasUnsafeKey(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return false;
  for (const [key, child] of Object.entries(value)) {
    if (key.includes('$') || key.includes('[') || key.includes('.') || key.includes('\0')) return true;
    if (hasUnsafeKey(child, depth + 1)) return true;
  }
  return false;
}

// Block MongoDB operator injection from client-controlled objects.
export function sanitizeInput(req, _res, next) {
  if (hasUnsafeKey(req.body) || hasUnsafeKey(req.query)) {
    return next(new ApiError(400, 'Invalid request data.'));
  }
  next();
}

const store = globalThis.__cateraRateLimits ?? (globalThis.__cateraRateLimits = new Map());

export function rateLimit({ windowMs = 60_000, max = 30, keyPrefix = 'rl' } = {}) {
  return (req, res, next) => {
    const key = `${keyPrefix}:${req.user?.id || req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const hits = (store.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= max) {
      res.setHeader('Retry-After', Math.ceil((windowMs - (now - hits[0])) / 1000));
      return next(new ApiError(429, 'Too many requests. Please try again shortly.'));
    }
    hits.push(now);
    store.set(key, hits);
    next();
  };
}
