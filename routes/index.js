import { Router } from 'express';
import healthRoutes from './health.routes.js';
import usersRoutes from './users.routes.js';
import categoryRoutes from './category.routes.js';
import packageRoutes from './package.routes.js';

const router = Router();

router.use('/health', healthRoutes);

// The users API is documented as /api/users/... — mounted with the /api
// prefix, plus without it because the Vercel rewrite (vercel.json sends
// everything to /api) may forward the stripped path to this app.
router.use('/api/users', usersRoutes);
router.use('/users', usersRoutes);

// Categories API
router.use('/api/categories', categoryRoutes);
router.use('/categories', categoryRoutes);

// Packages API
router.use('/api/packages', packageRoutes);
router.use('/packages', packageRoutes);

export default router;
