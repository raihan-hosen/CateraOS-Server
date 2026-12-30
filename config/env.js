import 'dotenv/config';
import { z } from 'zod';

/**
 * All environment variables are validated here, once, at startup.
 * If something is missing or malformed the process exits immediately
 * instead of failing later with a confusing error.
 */
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .refine(
      (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://'
    ),
  MONGODB_DB: z.string().min(1, 'MONGODB_DB is required'),
  CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL'),
  // Public JWKS endpoint exposed by the client's BetterAuth.
  // Optional — defaults to {CLIENT_URL}/api/auth/jwks below.
  JWKS_URL: z.string().url('JWKS_URL must be a valid URL').optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment variables:\n${details}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  // Default JWKS endpoint: the client's BetterAuth (no trailing slash).
  JWKS_URL:
    parsed.data.JWKS_URL ??
    `${parsed.data.CLIENT_URL.replace(/\/$/, '')}/api/auth/jwks`,
};
