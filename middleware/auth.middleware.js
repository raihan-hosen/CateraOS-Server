import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ObjectId } from 'mongodb';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { getDb } from '../config/db.js';

/*
 * Authentication for the CateraOS API.
 *
 * Tokens are signed by the client's BetterAuth (JWT plugin) and verified
 * here against the client's public JWKS — the Express server never sees
 * BetterAuth's secret.
 *
 * Rules:
 *   - 401 = not signed in (missing / malformed / unverifiable token)
 *   - 403 = signed in but not allowed (inactive account, wrong role)
 *   - The user id comes from the *verified* JWT, never from the body.
 *   - The role and active status are loaded fresh from MongoDB on every
 *     request — claims in the token are never trusted for authorization.
 */

// Cache the JWKS client across warm serverless invocations (same
// pattern as the Mongo connection in config/db.js).
const jwksCache =
  globalThis.__cateraJwks ?? (globalThis.__cateraJwks = { set: null });

function getJwks() {
  if (!jwksCache.set) {
    jwksCache.set = createRemoteJWKSet(new URL(env.JWKS_URL), {
      timeoutDuration: 10_000,
      cooldownDuration: 30_000,
    });
  }
  return jwksCache.set;
}

// The client signs iss/aud with its origin — same value CORS allows.
const expectedIssuer = new URL(env.CLIENT_URL).origin;

/** Fields returned on req.user (and by GET /users/me). Never passwords. */
const USER_FIELDS = {
  name: 1,
  email: 1,
  emailVerified: 1,
  image: 1,
  role: 1,
  isActive: 1,
  phone: 1,
  createdAt: 1,
  updatedAt: 1,
};

/** Pull "<token>" out of `Authorization: Bearer <token>` (header only). */
function readBearerToken(req) {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token, ...rest] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) {
    return null;
  }
  return token;
}

/**
 * requireAuth — verifies the Bearer JWT against the client's JWKS,
 * then loads the user from MongoDB. Attaches `req.user` and calls next().
 *
 *   router.get('/me', requireAuth, getMe);
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = readBearerToken(req);
  if (!token) {
    throw new ApiError(
      401,
      'Not signed in. Send your token as: Authorization: Bearer <token>'
    );
  }

  // 1) Cryptographic verification (signature, expiry, issuer, audience).
  let payload;
  try {
    const result = await jwtVerify(token, getJwks(), {
      issuer: expectedIssuer,
      audience: expectedIssuer,
      algorithms: ['EdDSA'],
    });
    payload = result.payload;
  } catch {
    throw new ApiError(401, 'Invalid or expired token.');
  }

  // 2) User id comes from the verified token — never from the request body.
  const userId = payload.id ?? payload.sub;
  if (typeof userId !== 'string' || !ObjectId.isValid(userId)) {
    throw new ApiError(401, 'Invalid or expired token.');
  }

  // 3) Load the user fresh: current role and active status live in MongoDB.
  const db = await getDb();
  const user = await db
    .collection('user')
    .findOne({ _id: new ObjectId(userId) }, { projection: USER_FIELDS });

  if (!user) {
    throw new ApiError(401, 'This account no longer exists.');
  }

  // 4) Block deactivated accounts (valid token, not allowed in).
  if (user.isActive === false) {
    throw new ApiError(403, 'This account has been deactivated.');
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified ?? false,
    image: user.image ?? null,
    // Role always from the database — the token's role claim may be stale.
    role: user.role ?? 'customer',
    isActive: user.isActive !== false,
    phone: user.phone ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  next();
});

/**
 * requireRole(...roles) — 403 unless the signed-in user's database role
 * is one of `roles`. Always place it after requireAuth:
 *
 *   router.get('/', requireAuth, requireRole('admin'), listUsers);
 */
export function requireRole(...roles) {
  if (roles.length === 0) {
    throw new Error('requireRole(...) needs at least one role');
  }
  return (req, _res, next) => {
    if (!req.user) {
      // Arrived without requireAuth — treat as not signed in.
      return next(new ApiError(401, 'Not signed in.'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          `Not allowed. This action requires role: ${roles.join(' or ')}.`
        )
      );
    }
    return next();
  };
}
