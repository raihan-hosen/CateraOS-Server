import cors from 'cors';
import { env } from '../config/env.js';

/**
 * CORS is locked down to a single origin: CLIENT_URL.
 * Nothing else can call this API from a browser.
 */
export const corsMiddleware = cors({
  // Only CLIENT_URL gets CORS headers; any other origin gets none.
  // Requests without an Origin header (curl, server-to-server) are allowed.
  origin: (origin, callback) => {
    if (!origin || origin === env.CLIENT_URL) return callback(null, true);
    callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
});
