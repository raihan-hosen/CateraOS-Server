import app from '../app.js';

/**
 * Vercel serverless entry point.
 * The MongoDB connection is cached on globalThis inside config/db.js,
 * so warm invocations reuse the same connection pool.
 */
export default app;
