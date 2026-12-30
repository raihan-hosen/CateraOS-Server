import { asyncHandler } from '../utils/asyncHandler.js';
import { getDb } from '../config/db.js';

/**
 * GET /api/users/me
 * The signed-in user. Everything comes from `req.user`, which
 * requireAuth filled from MongoDB — nothing is read from the body,
 * so a client can never post its way into another id or role.
 */
export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Current user',
    data: { user: req.user },
  });
});

/**
 * GET /api/users  (admin only — behind requireRole('admin'))
 * Lists every account so an admin can see roles and active status.
 * Password hashes live in the `account` collection and are never touched.
 */
export const listUsers = asyncHandler(async (_req, res) => {
  const db = await getDb();
  const users = await db
    .collection('user')
    .find(
      {},
      {
        projection: {
          name: 1,
          email: 1,
          emailVerified: 1,
          image: 1,
          role: 1,
          isActive: 1,
          phone: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      }
    )
    .sort({ createdAt: -1 })
    .toArray();

  res.status(200).json({
    success: true,
    message: 'Users',
    data: {
      count: users.length,
      users: users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified ?? false,
        image: user.image ?? null,
        role: user.role ?? 'customer',
        isActive: user.isActive !== false,
        phone: user.phone ?? null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })),
    },
  });
});
