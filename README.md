# CateraOS Server

Express + official MongoDB driver API for **CateraOS**, an online catering booking platform. Fixed price per person; the server always calculates totals from stored package prices.

Live URL: set `SERVER_URL` in production (see `.env.example`). Health check: `GET /health`.

## Setup

```bash
npm install
cp .env.example .env   # fill every value
npm run dev            # http://localhost:5000
npm run seed:admin     # optional: create/promote the admin from env
npm run seed:demo      # optional once: demo categories + 3 public packages
```

Required env: `PORT`, `MONGODB_URI`, `MONGODB_DB`, `CLIENT_URL`, `SERVER_URL`, `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWORD`, `SSLCZ_IS_LIVE`, `GEMINI_API_KEY`, `GEMINI_MODEL`. Optionally `JWKS_URL` (defaults to `{CLIENT_URL}/api/auth/jwks`).

SSLCommerz sandbox: register a store at <https://sandbox.sslcommerz.com/>, copy its Store ID/Password, keep `SSLCZ_IS_LIVE=false`. Add `SERVER_URL/api/payments/ipn` as the IPN/callback base the gateway can reach (a public URL in production).

Gemini: create a key at <https://aistudio.google.com/apikey> and set `GEMINI_MODEL` (for example `gemini-2.0-flash`).

## Auth

BetterAuth runs in the client. Send `Authorization: Bearer <JWT>` (from `GET {CLIENT_URL}/api/auth/token` while signed in). Express verifies the JWT against the client's JWKS, then loads the user's current role and active status from MongoDB — token role claims are never trusted. Roles: `customer`, `manager`, `admin`.

## Key routes

| Area | Routes |
| --- | --- |
| Health | `GET /health` |
| Packages | public list/details; manager CRUD at `/api/packages` (`GET /manager`, `POST`, `PUT`, `DELETE`) |
| Bookings | `POST/GET /api/bookings`, detail, customer cancel/report-issue, manager accept/reject/move (one step, atomic) |
| Notifications | `GET /api/notifications`, `POST /api/notifications/:id/read` |
| Payments | `POST /api/payments/initiate/:bookingId`, status, success/fail/cancel/IPN callbacks |
| Profile & reviews | `GET/PUT /api/profile/me`, reviews, package reviews, testimonials |
| Admin | `/api/admin/*` users, packages, bookings, issues |
| Transactions | admin list/details/refund, manager list, revenue stats |
| Analytics | `/api/analytics/customer|manager|admin|dashboard` (aggregation, Asia/Dhaka months, Paid-only revenue) |
| AI chat | `POST /api/chat` (rate-limited, grounded in real available packages) |

Booking flow: `Pending → Confirmed → Preparation → In Progress → Completed`, plus `Rejected`/`Cancelled` (customer cancel only from `Pending`). Payment only for `Completed` bookings; marked `Paid` only after SSLCommerz validation API verification. Awaiting Payment = `Completed` and payment not `Paid`/`Refunded`.

## Deploy (Vercel)

This repo is a Vercel serverless deployment: `api/index.js` exports the Express app and `vercel.json` rewrites all paths to it. The MongoDB client is cached on `globalThis` so warm invocations reuse it. Set every env var in the Vercel project (Production + Preview), set `CLIENT_URL` to the live client origin, and allow the live domain in MongoDB Atlas Network Access. Rate limits are per-instance in-memory guards for abuse smoothing; they are not a distributed quota.

## Packages

Express 5, MongoDB driver 8, `jose` (JWT/JWKS), `zod`, `cors`, `dotenv`.
