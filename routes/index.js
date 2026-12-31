import express from 'express';
import healthRoutes from './health.routes.js';
import usersRoutes from './users.routes.js';
import categoryRoutes from './category.routes.js';
import packageRoutes from './package.routes.js';
import contactRoutes from './contact.routes.js';
import bookingRoutes from './booking.routes.js';
import paymentRoutes from './payment.routes.js';
import profileRoutes from './profile.routes.js';
import transactionRoutes from './transaction.routes.js';
import analyticsRoutes from './analytics.routes.js';
import adminRoutes from './admin.routes.js';
import chatRoutes from './chat.routes.js';
import notificationRoutes from './notification.routes.js';

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/api/users', usersRoutes);
router.use('/users', usersRoutes);
router.use('/api/categories', categoryRoutes);
router.use('/categories', categoryRoutes);
router.use('/api/packages', packageRoutes);
router.use('/packages', packageRoutes);
router.use('/contact', contactRoutes);
router.use('/api/contact', contactRoutes);
router.use('/api/bookings', bookingRoutes);
router.use('/api/payments', paymentRoutes);
router.use('/api/profile', profileRoutes);
router.use('/api/transactions', transactionRoutes);
router.use('/api/analytics', analyticsRoutes);
router.use('/api/admin', adminRoutes);
router.use('/api/chat', chatRoutes);
router.use('/api/notifications', notificationRoutes);

export default router;