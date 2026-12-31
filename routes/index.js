import express from 'express';
import healthRoutes from './health.routes.js';
import usersRoutes from './users.routes.js';
import categoryRoutes from './category.routes.js';
import packageRoutes from './package.routes.js';
import contactRoutes from './contact.routes.js';
import bookingRoutes from './booking.routes.js';

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/api/users', usersRoutes);
router.use('/users', usersRoutes);
router.use('/api/categories', categoryRoutes);
router.use('/categories', categoryRoutes);
router.use('/api/packages', packageRoutes);
router.use('/packages', packageRoutes);
router.use('/contact', contactRoutes);
router.use('/api/bookings', bookingRoutes);

export default router;