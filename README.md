# CateraOS-Server

Express + MongoDB API for CateraOS.

## Run locally

```bash
npm install
npm run dev            # http://localhost:5000
```

`.env` must point at the **same MongoDB database the Next.js client uses**
(otherwise tokens verify but user lookups miss) — see `.env.example`.

## Auth

Requests carry a **Bearer JWT** signed by the client's BetterAuth and are
verified here against the client's public JWKS (`{CLIENT_URL}/api/auth/jwks`,
override with `JWKS_URL`). The server never handles BetterAuth's secret.

| Status | Meaning |
| ------ | ------- |
| `401`  | Not signed in — missing, malformed, expired or forged token, or the user is gone |
| `403`  | Signed in but not allowed — deactivated account or wrong role |

On every request the user id comes from the **verified token**, then the
**role and active status are loaded fresh from MongoDB** — nothing about
identity or role is ever read from the request body.

| Route | Access | Purpose |
| ----- | ------ | ------- |
| `GET /api/users/me` | any signed-in user | The current user |
| `GET /api/users` | `admin` role | List all users (403 for other roles) |

## Seeding the admin account

```bash
npm run seed:admin
```

Reads `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` (8+ chars, upper + lower +
number) and optional `ADMIN_IMAGE` from env. **Idempotent** — running it twice
just promotes/reactivates the same user and resets the password to the env
value.

## Testing with Postman (or curl)

The JWT expires in **15 minutes**, so mint a fresh one per test session.

**1. Copy a token — two options:**

- *Option A (easiest):* sign in once, then read the token from the response:

  ```
  POST http://localhost:3000/api/auth/sign-in/email
  Headers: Content-Type: application/json, Origin: http://localhost:3000
  Body:    { "email": "admin@cateraos.dev", "password": "AdminPass123" }
  ```

  The JSON body contains the **session** token — for the API you need the
  JWT instead, so follow with:

  ```
  GET http://localhost:3000/api/auth/token        (send the session cookie)
  → { "token": "eyJhbGciOiJFZERTQSIs…" }         ← this is the Bearer JWT
  ```

  In Postman: run the sign-in request → *Code → cURL* shows the
  `better-auth.session_token` cookie → add it to the second request's
  Cookies, or simply use *Code → cURL* for both and paste the JWT.

- *Option B (browser):* log in at `http://localhost:3000/login`, open
  DevTools → **Network** → any `get-session` request → Response Headers →
  **`set-auth-jwt`** → copy its value.

**2. Send it:**

```
GET http://localhost:5000/api/users/me
Authorization: Bearer <paste JWT here>
```

**3. Expected results:**

| Request | Result |
| ------- | ------ |
| `GET /api/users/me` with no header | **401** Not signed in |
| `GET /api/users/me` with a customer JWT | **200** that customer's profile |
| `GET /api/users` with a customer JWT | **403** requires role: admin |
| `GET /api/users` with the admin JWT | **200** user list |
| Any request with a tampered/forged JWT | **401** Invalid or expired token |
