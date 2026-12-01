import authService from './auth.service.js';
import { logger } from '../../utils/logger.js';
import config from '../../config/environment.js';
import { randomBytes, createHash } from 'crypto';
import { safeEqual, verifyGoogleIdToken } from './google-oauth.js';
import emailService from '../../services/email.service.js';
import { recordAuditLog } from '../../models/AuditLog.js';

const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'lax',
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const verifyCsrfOrigin = (req) => {
  const origin = req.headers?.origin;
  if (!origin) return true;
  const allowed = Array.isArray(config.cors?.origin) ? config.cors.origin : [config.frontendUrl];
  return allowed.includes(origin) || origin === config.frontendUrl || origin === config.baseUrl;
};

/**
 * Authentication Controller
 * 
 * HTTP handlers for authentication endpoints
 */

class AuthController {
  getAuthConfig = (req, res) => {
    res.json({
      status: 'success',
      data: {
        google: {
          enabled: Boolean(config.google.clientId && config.google.clientSecret),
        },
      },
    });
  };

  googleLogin = (req, res) => {
    if (!config.google.clientId || !config.google.clientSecret) {
      const returnUrl = new URL(config.frontendUrl);
      returnUrl.searchParams.set('google_error', 'not_configured');
      return res.redirect(returnUrl.toString());
    }

    let returnOrigin = config.frontendUrl;
    const referer = req.headers?.referer;
    const allowedOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'];
    if (referer) {
      try {
        const refUrl = new URL(referer);
        if (allowedOrigins.includes(refUrl.origin)) {
          returnOrigin = refUrl.origin;
        }
      } catch {}
    }

    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(48).toString('base64url');
    const cookieOptions = {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'lax',
      path: '/api/v1/auth/google',
      maxAge: 10 * 60 * 1000,
    };
    res.cookie('googleOAuthState', state, cookieOptions);
    res.cookie('googleOAuthNonce', nonce, cookieOptions);
    res.cookie('googleOAuthVerifier', codeVerifier, cookieOptions);
    res.cookie('googleOAuthReturnOrigin', returnOrigin, cookieOptions);

    const params = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: config.google.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }

  googleCallback = async (req, res) => {
    const clearOAuthCookies = () => {
      const options = { httpOnly: true, secure: config.isProduction, sameSite: 'lax', path: '/api/v1/auth/google' };
      ['googleOAuthState', 'googleOAuthNonce', 'googleOAuthVerifier', 'googleOAuthReturnOrigin'].forEach((name) => res.clearCookie(name, options));
    };
    const allowedOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'];
    let returnOrigin = config.frontendUrl;
    const candidateOrigin = req.cookies?.googleOAuthReturnOrigin;
    if (candidateOrigin && allowedOrigins.includes(candidateOrigin)) {
      returnOrigin = candidateOrigin;
    }
    const finishWithError = (code) => {
      clearOAuthCookies();
      const returnUrl = new URL(returnOrigin);
      returnUrl.searchParams.set('google_error', code);
      return res.redirect(returnUrl.toString());
    };

    if (req.query.error) {
      const qError = String(req.query.error);
      logger.warn('Google OAuth provider callback error', { error: qError });
      if (qError === 'access_denied') return finishWithError('cancelled');
      if (qError === 'redirect_uri_mismatch') return finishWithError('redirect_uri_mismatch');
      return finishWithError('provider_error');
    }
    const { code, state } = req.query;
    if (!safeEqual(state, req.cookies?.googleOAuthState)) {
      logger.warn('Google OAuth state mismatch or missing');
      return finishWithError('state_invalid');
    }
    if (!code || !req.cookies?.googleOAuthNonce || !req.cookies?.googleOAuthVerifier) {
      logger.warn('Google OAuth code or session cookies missing');
      return finishWithError('session_expired');
    }

    try {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(code),
          client_id: config.google.clientId,
          client_secret: config.google.clientSecret,
          redirect_uri: config.google.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: req.cookies.googleOAuthVerifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!tokenResponse.ok) {
        const errorBody = await tokenResponse.json().catch(() => ({}));
        logger.warn('Google token exchange failed', {
          status: tokenResponse.status,
          error: errorBody.error,
          errorDescription: errorBody.error_description,
        });
        if (errorBody.error === 'invalid_client') return finishWithError('invalid_client');
        if (errorBody.error === 'invalid_grant') return finishWithError('invalid_grant');
        if (errorBody.error === 'redirect_uri_mismatch') return finishWithError('redirect_uri_mismatch');
        return finishWithError('provider_error');
      }
      const tokenPayload = await tokenResponse.json();
      const profile = await verifyGoogleIdToken(tokenPayload.id_token, {
        clientId: config.google.clientId,
        nonce: req.cookies.googleOAuthNonce,
      });
      const result = await authService.loginWithGoogle(profile);

      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'lax',
        path: '/api/v1/auth',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      clearOAuthCookies();
      const returnUrl = new URL(returnOrigin);
      returnUrl.hash = new URLSearchParams({ access_token: result.accessToken }).toString();
      return res.redirect(returnUrl.toString());
    } catch (error) {
      logger.warn('Google sign-in verification failed', {
        reason: error?.message?.includes('already linked') ? 'account_conflict' :
                error?.message?.includes('not available') ? 'account_unavailable' : 'identity_verification_failed',
      });
      if (error?.message?.includes('already linked')) return finishWithError('account_conflict');
      return finishWithError('verification_failed');
    }
  }

  /**
   * Register new user
   * POST /api/v1/auth/register
   */
  async register(req, res, next) {
    try {
      const { email, password, firstName, lastName, role } = req.body;
      
      const result = await authService.register({ email, password, firstName, lastName, role });

      const emailStatus = await emailService.sendVerificationEmail(result.user.email, result.verificationToken);

      res.cookie('refreshToken', result.refreshToken, getRefreshCookieOptions());

      res.status(201).json({
        status: 'success',
        message: emailStatus.sent
          ? 'Registration successful. Please check your email to verify your account.'
          : 'Registration successful. Email delivery is not configured on this environment.',
        data: {
          user: result.user,
          accessToken: result.accessToken,
          emailDelivery: emailStatus,
        },
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Login user
   * POST /api/v1/auth/login
   */
  async login(req, res, next) {
    try {
      const { email, password, mfaCode } = req.body;
      
      const result = await authService.login({ email, password, mfaCode });
      
      // Set refresh token in HTTP-only cookie
      res.cookie('refreshToken', result.refreshToken, getRefreshCookieOptions());
      
      res.json({
        status: 'success',
        message: 'Login successful',
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Logout user
   * POST /api/v1/auth/logout
   */
  async logout(req, res, next) {
    try {
      if (!verifyCsrfOrigin(req)) {
        return res.status(403).json({ status: 'error', code: 'CSRF_ORIGIN_MISMATCH', message: 'Invalid request origin.' });
      }
      // Clear refresh token cookie
      res.clearCookie('refreshToken', { httpOnly: true, secure: config.isProduction, sameSite: 'lax', path: '/api/v1/auth' });
      
      await authService.revokeSessions(req.user._id);
      
      logger.info('User logged out', { userId: req.user?._id });
      
      res.json({
        status: 'success',
        message: 'Logout successful',
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Refresh access token (with rotation & CSRF origin check)
   * POST /api/v1/auth/refresh-token
   */
  async refreshToken(req, res, next) {
    try {
      if (!verifyCsrfOrigin(req)) {
        return res.status(403).json({ status: 'error', code: 'CSRF_ORIGIN_MISMATCH', message: 'Invalid request origin.' });
      }
      const refreshToken = req.cookies?.refreshToken;
      
      if (!refreshToken) {
        return res.status(401).json({
          status: 'error',
          message: 'Refresh token is required',
        });
      }
      
      const result = await authService.refreshAccessToken(refreshToken);

      if (result.refreshToken) {
        res.cookie('refreshToken', result.refreshToken, getRefreshCookieOptions());
      }
      
      res.json({
        status: 'success',
        data: {
          accessToken: result.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Verify email
   * GET /api/v1/auth/verify-email/:token
   */
  async verifyEmail(req, res, next) {
    try {
      const { token } = req.params;
      
      await authService.verifyEmail(token);
      
      res.json({
        status: 'success',
        message: 'Email verified successfully',
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Forgot password
   * POST /api/v1/auth/forgot-password
   */
  async forgotPassword(req, res, next) {
    try {
      const { email } = req.body;
      
      const result = await authService.requestPasswordReset(email);
      
      let emailDelivery = { sent: false, reason: 'NO_RECIPIENT' };
      if (result.resetToken) {
        emailDelivery = await emailService.sendPasswordResetEmail(email, result.resetToken);
      }
      
      res.json({
        status: 'success',
        message: result.message,
        data: { emailDelivery },
      });
    } catch (error) {
      next(error);
    }
  }

  async resendVerification(req, res, next) {
    try {
      const { email } = req.body;
      const result = await authService.resendVerification(email);
      let emailDelivery = { sent: false, reason: 'NO_RECIPIENT' };
      if (result.verificationToken && result.email) {
        emailDelivery = await emailService.sendVerificationEmail(result.email, result.verificationToken);
      }
      res.json({
        status: 'success',
        message: result.message,
        data: { emailDelivery },
      });
    } catch (error) {
      next(error);
    }
  }

  async setupMfa(req, res, next) {
    try {
      const data = await authService.setupMfa(req.user._id);
      await recordAuditLog({
        actorId: req.user._id,
        actorRole: req.user.role,
        action: 'ADMIN_MFA_SETUP_INITIATED',
        targetType: 'User',
        targetId: req.user._id,
        req,
      });
      res.json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async verifyMfa(req, res, next) {
    try {
      const data = await authService.verifyAndEnableMfa(req.user._id, req.body.code);
      await recordAuditLog({
        actorId: req.user._id,
        actorRole: req.user.role,
        action: 'ADMIN_MFA_ENABLED',
        targetType: 'User',
        targetId: req.user._id,
        req,
      });
      res.json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }

  async disableMfa(req, res, next) {
    try {
      const data = await authService.disableMfa(req.user._id, req.body.code);
      await recordAuditLog({
        actorId: req.user._id,
        actorRole: req.user.role,
        action: 'ADMIN_MFA_DISABLED',
        targetType: 'User',
        targetId: req.user._id,
        req,
      });
      res.json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Reset password
   * POST /api/v1/auth/reset-password
   */
  async resetPassword(req, res, next) {
    try {
      const { token, password } = req.body;
      
      await authService.resetPassword(token, password);
      
      res.json({
        status: 'success',
        message: 'Password reset successfully',
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Change password (authenticated)
   * POST /api/v1/auth/change-password
   */
  async changePassword(req, res, next) {
    try {
      const { currentPassword, newPassword } = req.body;
      const userId = req.user._id;
      
      await authService.changePassword(userId, currentPassword, newPassword);
      
      res.json({
        status: 'success',
        message: 'Password changed successfully',
      });
    } catch (error) {
      next(error);
    }
  }
  
  /**
   * Get current user
   * GET /api/v1/auth/me
   */
  async getCurrentUser(req, res, next) {
    try {
      res.json({
        status: 'success',
        data: {
          user: req.user,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

export default new AuthController();
