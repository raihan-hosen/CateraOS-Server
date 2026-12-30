import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';

/**
 * Local development entry point.
 * Tries to connect to MongoDB at startup (a failure is logged but does not
 * stop the server — /health will report the database as unreachable).
 */
async function start() {
  try {
    await connectDB();
    console.log('MongoDB connected');
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
  }

  app.listen(env.PORT, () => {
    console.log(`CateraOS server listening on http://localhost:${env.PORT}`);
  });
}

start();
