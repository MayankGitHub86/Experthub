import express from 'express';
import { listUsers, getUserDetails, listAuditLogs } from './user.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { isAdmin } from '../../middleware/authorize.js';

const router = express.Router();

// Admin only routes
router.get('/', authenticate, isAdmin, listUsers);
router.get('/admin/audit-logs', authenticate, isAdmin, listAuditLogs);
router.get('/:id', authenticate, isAdmin, getUserDetails);

export default router;
