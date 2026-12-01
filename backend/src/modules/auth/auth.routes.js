import express from 'express';
import authController from './auth.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { isAdmin } from '../../middleware/authorize.js';
import { validateBody } from '../../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  mfaCodeSchema,
} from './auth.validation.js';

const router = express.Router();

/**
 * Authentication Routes
 * Base path: /api/v1/auth
 */

// Public routes
router.get('/config', authController.getAuthConfig);
router.get('/google', authController.googleLogin);
router.get('/google/callback', authController.googleCallback);
router.post('/register', validateBody(registerSchema), authController.register);
router.post('/login', validateBody(loginSchema), authController.login);
router.post('/refresh-token', authController.refreshToken);
router.get('/verify-email/:token', authController.verifyEmail);
router.post('/resend-verification', validateBody(forgotPasswordSchema), authController.resendVerification);
router.post('/forgot-password', validateBody(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', validateBody(resetPasswordSchema), authController.resetPassword);

// Protected routes (require authentication)
router.post('/logout', authenticate, authController.logout);
router.post('/change-password', authenticate, validateBody(changePasswordSchema), authController.changePassword);
router.get('/me', authenticate, authController.getCurrentUser);

// Admin MFA management routes
router.post('/mfa/setup', authenticate, isAdmin, authController.setupMfa);
router.post('/mfa/verify', authenticate, isAdmin, validateBody(mfaCodeSchema), authController.verifyMfa);
router.post('/mfa/disable', authenticate, isAdmin, validateBody(mfaCodeSchema), authController.disableMfa);

export default router;
