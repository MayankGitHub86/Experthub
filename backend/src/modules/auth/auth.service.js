import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../../models/User.js';
import config from '../../config/environment.js';
import { logger } from '../../utils/logger.js';
import {
  generateBase32Secret,
  verifyTotpCode,
  generateRecoveryCodes,
  hashCode,
} from '../../utils/totp.js';

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/**
 * Authentication Service
 * 
 * Handles user registration, login, token generation, and password management
 */

class AuthService {
  /**
   * Generate JWT access token
   */
  generateAccessToken(user) {
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      type: 'access',
      ver: user.tokenVersion || 0,
    };
    
    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
    });
  }
  
  /**
   * Generate JWT refresh token
   */
  generateRefreshToken(user) {
    const payload = {
      sub: user._id.toString(),
      type: 'refresh',
      ver: user.tokenVersion || 0,
      jti: crypto.randomUUID(),
    };
    
    return jwt.sign(payload, config.jwt.refreshSecret, {
      expiresIn: config.jwt.refreshExpiresIn,
    });
  }
  
  /**
   * Verify JWT token
   */
  verifyToken(token, type = 'access') {
    try {
      const secret = type === 'refresh' ? config.jwt.refreshSecret : config.jwt.secret;
      const decoded = jwt.verify(token, secret);
      
      // Check token type matches
      if (decoded.type !== type) {
        throw new Error('Invalid token type');
      }
      
      return decoded;
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new Error('Token expired');
      }
      if (error.name === 'JsonWebTokenError') {
        throw new Error('Invalid token');
      }
      throw error;
    }
  }
  
  /**
   * Register new user
   */
  async register({ email, password, firstName, lastName, role = 'client' }) {
    try {
      // Check if user already exists
      const existingUser = await User.findOne({ email: email.toLowerCase() });
      if (existingUser) {
        throw new Error('Email already registered');
      }
      
      // Create user
      const user = new User({
        email: email.toLowerCase(),
        password,
        firstName,
        lastName,
        role,
      });
      
      // Generate email verification token
      const verificationToken = crypto.randomBytes(32).toString('hex');
      user.verificationToken = crypto.createHash('sha256').update(verificationToken).digest('hex');
      user.verificationTokenExpires = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
      user.lastVerificationEmailSentAt = new Date();
      
      // Generate tokens for immediate login
      const accessToken = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);
      user.activeRefreshTokenHash = hashToken(refreshToken);

      await user.save();
      
      logger.info('User registered successfully', { 
        userId: user._id, 
        email: user.email, 
        role: user.role 
      });
      
      // Return user without password
      const userObj = user.toObject();
      delete userObj.password;
      
      return {
        user: userObj,
        accessToken,
        refreshToken,
        verificationToken, // Send this via email
      };
    } catch (error) {
      logger.error('Registration failed', { email, error: error.message });
      throw error;
    }
  }
  
  /**
   * Login user
   */
  async login({ email, password, mfaCode = null }) {
    try {
      // Find user by email (with password & MFA fields)
      const user = await User.findOne({ email: email.toLowerCase() })
        .select('+password +loginAttempts +lockUntil +tokenVersion +mfaSecret +mfaRecoveryCodeHashes');
      
      if (!user) {
        throw new Error('Invalid email or password');
      }
      
      // Check if account is locked
      if (user.isLocked) {
        const lockTime = Math.ceil((user.lockUntil - Date.now()) / 60000); // minutes
        throw new Error(`Account locked due to too many failed login attempts. Try again in ${lockTime} minutes.`);
      }
      
      // Check if account is active
      if (user.status !== 'active') {
        throw new Error(`Account is ${user.status}`);
      }
      
      // Verify password
      const isMatch = await user.comparePassword(password);
      
      if (!isMatch) {
        // Increment login attempts
        await user.incLoginAttempts();
        throw new Error('Invalid email or password');
      }
      
      // Reset login attempts on successful login
      if (user.loginAttempts > 0) {
        await user.resetLoginAttempts();
      }

      // Enforce MFA for admin accounts when enabled
      if (user.role === 'admin' && user.mfaEnabled) {
        if (!mfaCode) {
          const err = new Error('MFA code required for admin sign-in');
          err.statusCode = 403;
          err.code = 'MFA_REQUIRED';
          throw err;
        }
        const mfaValid = await this.consumeMfaCode(user, mfaCode);
        if (!mfaValid) {
          const err = new Error('Invalid MFA verification code');
          err.statusCode = 401;
          err.code = 'INVALID_MFA_CODE';
          throw err;
        }
      }
      
      // Generate tokens and store active refresh token hash
      const accessToken = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);
      user.activeRefreshTokenHash = hashToken(refreshToken);

      // Update last login
      user.lastLogin = Date.now();
      await user.save();
      
      logger.info('User logged in successfully', { 
        userId: user._id, 
        email: user.email 
      });
      
      // Return user without password
      const userObj = user.toObject();
      delete userObj.password;
      
      return {
        user: userObj,
        accessToken,
        refreshToken,
      };
    } catch (error) {
      logger.error('Login failed', { email, error: error.message });
      throw error;
    }
  }

  async loginWithGoogle(profile) {
    if (!profile?.emailVerified || !profile.googleId || !profile.email) {
      throw new Error('Google sign-in could not verify your identity. Please try again.');
    }

    const email = profile.email.toLowerCase();
    let user = await User.findOne({ googleId: profile.googleId });
    if (!user) user = await User.findOne({ email });

    if (user) {
      if (user.status !== 'active') throw new Error('This account is not available for sign-in.');
      if (user.googleId && user.googleId !== profile.googleId) {
        throw new Error('This email is already linked to another Google account.');
      }
      user.googleId = profile.googleId;
      user.oauthProvider = 'google';
      user.emailVerified = true;
      if (!user.profilePicture && profile.profilePicture) user.profilePicture = profile.profilePicture;
      await user.save();
    } else {
      user = await User.create({
        email,
        password: crypto.randomBytes(32).toString('base64url'),
        firstName: profile.firstName || 'Google',
        lastName: profile.lastName || 'User',
        profilePicture: profile.profilePicture || null,
        role: 'client',
        emailVerified: true,
        googleId: profile.googleId,
        oauthProvider: 'google',
      });
    }

    const accessToken = this.generateAccessToken(user);
    const refreshToken = this.generateRefreshToken(user);
    user.activeRefreshTokenHash = hashToken(refreshToken);
    if (typeof user.save === 'function') {
      await user.save();
    }

    const userObject = user.toObject();
    delete userObject.password;
    return {
      user: userObject,
      accessToken,
      refreshToken,
    };
  }
  
  /**
   * Refresh access token with rotation & replay detection
   */
  async refreshAccessToken(refreshToken) {
    try {
      // Verify refresh token
      const decoded = this.verifyToken(refreshToken, 'refresh');
      
      // Find user with token family state
      const user = await User.findById(decoded.sub).select('+tokenVersion +activeRefreshTokenHash +usedRefreshTokenHashes');
      
      if (!user || user.status !== 'active' || (decoded.ver ?? 0) !== (user.tokenVersion ?? 0)) {
        throw new Error('Invalid refresh token');
      }

      const incomingHash = hashToken(refreshToken);

      // Replay/reuse detection: if a previously rotated refresh token is presented again,
      // revoke the entire session family immediately.
      if (Array.isArray(user.usedRefreshTokenHashes) && user.usedRefreshTokenHashes.includes(incomingHash)) {
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        user.activeRefreshTokenHash = null;
        user.usedRefreshTokenHashes = [];
        await user.save();
        logger.warn('Refresh token reuse detected; all sessions revoked', { userId: user._id });
        throw new Error('Refresh token reuse detected. Please sign in again.');
      }

      if (user.activeRefreshTokenHash && user.activeRefreshTokenHash !== incomingHash) {
        throw new Error('Invalid refresh token');
      }

      // Rotate refresh token and issue new access token
      const nextAccessToken = this.generateAccessToken(user);
      const nextRefreshToken = this.generateRefreshToken(user);
      const used = Array.isArray(user.usedRefreshTokenHashes) ? [...user.usedRefreshTokenHashes, incomingHash] : [incomingHash];
      user.usedRefreshTokenHashes = used.slice(-10);
      user.activeRefreshTokenHash = hashToken(nextRefreshToken);
      await user.save();
      
      logger.info('Access token refreshed and refresh token rotated', { userId: user._id });
      
      return { accessToken: nextAccessToken, refreshToken: nextRefreshToken };
    } catch (error) {
      logger.error('Token refresh failed', { error: error.message });
      throw error;
    }
  }

  async revokeSessions(userId) {
    await User.updateOne(
      { _id: userId },
      {
        $inc: { tokenVersion: 1 },
        $set: { activeRefreshTokenHash: null, usedRefreshTokenHashes: [] },
      }
    );
  }

  async resendVerification(email) {
    const user = await User.findOne({ email: String(email || '').toLowerCase() })
      .select('+verificationToken +verificationTokenExpires +lastVerificationEmailSentAt');

    if (!user || user.emailVerified) {
      return {
        message: 'If your account requires verification, a verification email has been queued.',
        throttled: false,
      };
    }

    const cooldownMs = 60 * 1000;
    if (user.lastVerificationEmailSentAt && (Date.now() - user.lastVerificationEmailSentAt.getTime()) < cooldownMs) {
      const err = new Error('Please wait before requesting another verification email.');
      err.statusCode = 429;
      throw err;
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    user.verificationToken = hashToken(verificationToken);
    user.verificationTokenExpires = Date.now() + (24 * 60 * 60 * 1000);
    user.lastVerificationEmailSentAt = new Date();
    await user.save();

    return {
      message: 'If your account requires verification, a verification email has been queued.',
      verificationToken,
      email: user.email,
      throttled: false,
    };
  }

  async consumeMfaCode(user, code) {
    if (!code) return false;
    if (user.mfaSecret && verifyTotpCode(user.mfaSecret, code)) {
      return true;
    }
    const hashed = hashCode(code);
    if (Array.isArray(user.mfaRecoveryCodeHashes) && user.mfaRecoveryCodeHashes.includes(hashed)) {
      user.mfaRecoveryCodeHashes = user.mfaRecoveryCodeHashes.filter((h) => h !== hashed);
      return true;
    }
    return false;
  }

  async setupMfa(userId) {
    const user = await User.findById(userId).select('+mfaSecret +mfaRecoveryCodeHashes');
    if (!user) throw new Error('User not found');

    const secret = generateBase32Secret();
    const recoveryCodes = generateRecoveryCodes(8);

    user.mfaSecret = secret;
    user.mfaRecoveryCodeHashes = recoveryCodes.map(hashCode);
    user.mfaEnabled = false; // Enabled once user verifies first TOTP code
    await user.save();

    const issuer = 'ExpertHub';
    const label = encodeURIComponent(`${issuer}:${user.email}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

    return { secret, otpauthUrl, recoveryCodes };
  }

  async verifyAndEnableMfa(userId, code) {
    const user = await User.findById(userId).select('+mfaSecret');
    if (!user || !user.mfaSecret) {
      throw new Error('MFA setup has not been initiated');
    }
    if (!verifyTotpCode(user.mfaSecret, code)) {
      const err = new Error('Invalid TOTP verification code');
      err.statusCode = 400;
      throw err;
    }
    user.mfaEnabled = true;
    await user.save();
    return { mfaEnabled: true };
  }

  async disableMfa(userId, code) {
    const user = await User.findById(userId).select('+mfaSecret +mfaRecoveryCodeHashes');
    if (!user) throw new Error('User not found');
    const valid = await this.consumeMfaCode(user, code);
    if (!valid) {
      const err = new Error('Invalid MFA or recovery code');
      err.statusCode = 401;
      throw err;
    }
    user.mfaEnabled = false;
    user.mfaSecret = null;
    user.mfaRecoveryCodeHashes = [];
    await user.save();
    return { mfaEnabled: false };
  }
  
  /**
   * Verify email
   */
  async verifyEmail(token) {
    try {
      const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
      
      const user = await User.findOne({
        verificationToken: hashedToken,
        verificationTokenExpires: { $gt: Date.now() },
      }).select('+verificationToken +verificationTokenExpires');
      
      if (!user) {
        throw new Error('Invalid or expired verification token');
      }
      
      user.emailVerified = true;
      user.verificationToken = undefined;
      user.verificationTokenExpires = undefined;
      await user.save();
      
      logger.info('Email verified', { userId: user._id });
      
      return { message: 'Email verified successfully' };
    } catch (error) {
      logger.error('Email verification failed', { error: error.message });
      throw error;
    }
  }
  
  /**
   * Request password reset
   */
  async requestPasswordReset(email) {
    try {
      const user = await User.findOne({ email: email.toLowerCase() });
      
      if (!user) {
        // Don't reveal if email exists
        return { message: 'If email exists, password reset link has been sent' };
      }
      
      // Generate reset token
      const resetToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
      user.resetPasswordExpires = Date.now() + (1 * 60 * 60 * 1000); // 1 hour
      
      await user.save();
      
      logger.info('Password reset requested', { userId: user._id });
      
      return {
        message: 'If email exists, password reset link has been sent',
        resetToken, // Send this via email
      };
    } catch (error) {
      logger.error('Password reset request failed', { email, error: error.message });
      throw error;
    }
  }
  
  /**
   * Reset password
   */
  async resetPassword(token, newPassword) {
    try {
      const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
      
      const user = await User.findOne({
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: Date.now() },
      }).select('+resetPasswordToken +resetPasswordExpires +tokenVersion');
      
      if (!user) {
        throw new Error('Invalid or expired reset token');
      }
      
      user.password = newPassword;
      user.tokenVersion += 1;
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();
      
      logger.info('Password reset successful', { userId: user._id });
      
      return { message: 'Password reset successfully' };
    } catch (error) {
      logger.error('Password reset failed', { error: error.message });
      throw error;
    }
  }
  
  /**
   * Change password (authenticated user)
   */
  async changePassword(userId, currentPassword, newPassword) {
    try {
      const user = await User.findById(userId).select('+password +tokenVersion');
      
      if (!user) {
        throw new Error('User not found');
      }
      
      // Verify current password
      const isMatch = await user.comparePassword(currentPassword);
      
      if (!isMatch) {
        throw new Error('Current password is incorrect');
      }
      
      user.password = newPassword;
      user.tokenVersion += 1;
      await user.save();
      
      logger.info('Password changed', { userId: user._id });
      
      return { message: 'Password changed successfully' };
    } catch (error) {
      logger.error('Password change failed', { userId, error: error.message });
      throw error;
    }
  }
}

export default new AuthService();
