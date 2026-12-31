import express from 'express';
import { corsMiddleware } from './middleware/cors.middleware.js';
import { jsonParser, urlencodedParser } from './middleware/parse.middleware.js';
import routes from './routes/index.js';
import { notFound } from './middleware/notFound.middleware.js';
import { errorHandler } from './middleware/errorHandler.middleware.js';
import { securityHeaders, sanitizeInput } from './middleware/security.middleware.js';

const app = express();
// Needed on Vercel/proxies so req.ip and rate limiting see the real client IP.
app.set('trust proxy', 1);

app.disable('x-powered-by');

// Order matters: CORS first (handles preflight), then bodies, then routes,
// then 404 for unknown routes, then the central error handler last.
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(jsonParser);
app.use(urlencodedParser);
app.use(sanitizeInput);

app.use(routes);

app.use(notFound);
app.use(errorHandler);

export default app;
