import { randomBytes, scrypt } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../config/db.js';

/*
 * Seeds the CateraOS admin account from env values.
 *
 *   ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD   (required)
 *   ADMIN_IMAGE                              (optional, full URL)
 *
 * Usage:  npm run seed:admin
 *
 * Idempotent — safe to run as many times as you like:
 *   - email missing  → creates the user (role: admin, isActive: true)
 *                      and its credential account
 *   - email exists   → promotes it to admin, reactivates it and resets
 *                      the password to ADMIN_PASSWORD (env wins)
 *
 * The user document lives in the `user` collection and the password
 * hash in `account` (providerId "credential") — the exact layout the
 * client's BetterAuth reads at sign-in.
 */

// Same rules the client's register form and BetterAuth hook enforce.
const schema = z.object({
  ADMIN_EMAIL: z
    .string()
    .min(1, 'ADMIN_EMAIL is required')
    .email('ADMIN_EMAIL must be a valid email'),
  ADMIN_NAME: z.string().min(2, 'ADMIN_NAME must be at least 2 characters'),
  ADMIN_PASSWORD: z
    .string()
    .min(8, 'ADMIN_PASSWORD must be at least 8 characters')
    .regex(/[A-Z]/, 'ADMIN_PASSWORD must contain an uppercase letter')
    .regex(/[a-z]/, 'ADMIN_PASSWORD must contain a lowercase letter')
    .regex(/\d/, 'ADMIN_PASSWORD must contain a number'),
  ADMIN_IMAGE: z
    .string()
    .url('ADMIN_IMAGE must be a full URL')
    .or(z.literal(''))
    .optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment variables:\n${details}`);
  process.exit(1);
}

const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD, ADMIN_IMAGE } = parsed.data;
const email = ADMIN_EMAIL.trim().toLowerCase();

/**
 * Password hash in BetterAuth's default format:
 *   scrypt(password.normalize("NFKC"), salt, 64) with N=16384, r=16, p=1
 *   → "<hex salt>:<hex key>"
 * Reproduced with node:crypto so the seeded admin can sign in through
 * the client exactly like a self-registered user.
 */
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = randomBytes(16).toString('hex');
    scrypt(
      password.normalize('NFKC'),
      salt,
      64,
      { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 },
      (err, key) => {
        if (err) reject(err);
        else resolve(`${salt}:${key.toString('hex')}`);
      }
    );
  });
}

async function seedAdmin() {
  const db = await getDb();
  const users = db.collection('user');
  const accounts = db.collection('account');
  const now = new Date();
  const passwordHash = await hashPassword(ADMIN_PASSWORD);

  // 1) User document (role + active status are enforced by the API
  //    from this record — never from anything the client sends).
  let user = await users.findOne({ email });
  let created = false;

  if (!user) {
    created = true;
    const doc = {
      name: ADMIN_NAME,
      email,
      emailVerified: false,
      role: 'admin',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...(ADMIN_IMAGE ? { image: ADMIN_IMAGE } : {}),
    };
    const result = await users.insertOne(doc);
    user = { ...doc, _id: result.insertedId };
    console.log(`Created admin user: ${email}`);
  } else {
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          name: ADMIN_NAME,
          role: 'admin',
          isActive: true,
          updatedAt: now,
          ...(ADMIN_IMAGE ? { image: ADMIN_IMAGE } : {}),
        },
      }
    );
    console.log(
      `Existing user ${email}: role → admin, isActive → true, name updated`
    );
  }

  // 2) Credential account — this is what makes password sign-in work.
  //    accountId is the user id as a string; userId mirrors BetterAuth
  //    and is stored as an ObjectId.
  const accountId = user._id.toString();
  const account = await accounts.findOne({
    providerId: 'credential',
    accountId,
  });

  if (account) {
    await accounts.updateOne(
      { _id: account._id },
      { $set: { password: passwordHash, updatedAt: now } }
    );
    console.log('Credential account: password reset to ADMIN_PASSWORD');
  } else {
    await accounts.insertOne({
      accountId,
      providerId: 'credential',
      userId: user._id,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
    console.log('Created credential account for password sign-in');
  }

  console.log(`\nDone. Sign in at the client with: ${email} / ADMIN_PASSWORD`);
}

seedAdmin()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
