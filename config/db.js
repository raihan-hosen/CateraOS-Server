import { MongoClient } from 'mongodb';
import { env } from './env.js';

/**
 * Cached MongoDB connection.
 *
 * On Vercel every request can run in a fresh (or warm) serverless instance,
 * so we stash the client promise on globalThis. Warm invocations then reuse
 * the same connection pool instead of opening a new one per request.
 */
const cached = globalThis.__cateraMongo ?? (globalThis.__cateraMongo = { client: null, promise: null });

export async function getDb() {
  // Connection already open → reuse it. Always pass the database name:
  // client.db() with no argument falls back to the driver default ("test").
  if (cached.client) return cached.client.db(env.MONGODB_DB);

  // First call → start connecting; concurrent calls await the same promise.
  if (!cached.promise) {
    cached.promise = new MongoClient(env.MONGODB_URI, { maxPoolSize: 10 })
      .connect()
      .then((client) => {
        cached.client = client;
        return client;
      })
      .catch((error) => {
        cached.promise = null; // allow a retry on the next request
        throw error;
      });
  }

  const client = await cached.promise;
  return client.db(env.MONGODB_DB);
}

/** Explicit startup connection (used by the local dev server). */
export async function connectDB() {
  return getDb();
}
