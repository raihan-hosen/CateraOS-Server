import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getDb } from '../config/db.js';

/**
 * GET /health
 * Pings the database so this route proves both halves are working:
 * the API is up *and* MongoDB is reachable.
 */
export const getHealth = asyncHandler(async (req, res) => {
  const startedAt = Date.now();

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
  } catch (error) {
    throw new ApiError(503, 'Database is not reachable', {
      database: error.message,
    });
  }

  res.status(200).json({
    success: true,
    message: 'CateraOS server is healthy',
    data: {
      status: 'ok',
      database: 'connected',
      responseTimeMs: Date.now() - startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});
