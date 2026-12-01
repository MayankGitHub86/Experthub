import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../../app.js';
import { User } from '../../../models/index.js';
import AuditLog from '../../../models/AuditLog.js';
import authService from '../auth.service.js';
import { generateTotpCode } from '../../../utils/totp.js';

describe('Authentication Security & Admin MFA', () => {
  const createdEmails = [];

  const uniqueEmail = (prefix) => {
    const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    createdEmails.push(email);
    return email;
  };

  afterAll(async () => {
    if (createdEmails.length > 0) {
      const users = await User.find({ email: { $in: createdEmails } }).select('_id');
      const ids = users.map((u) => u._id);
      await AuditLog.deleteMany({ actorId: { $in: ids } });
      await User.deleteMany({ _id: { $in: ids } });
    }
  });

  it('rotates refresh tokens on refresh and revokes all sessions on replay', async () => {
    const email = uniqueEmail('rotate');
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: 'Password123', firstName: 'Rot', lastName: 'User', role: 'client' });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.emailDelivery.reason).toBe('EMAIL_PROVIDER_NOT_CONFIGURED');

    const cookies1 = regRes.headers['set-cookie'];
    expect(cookies1).toBeDefined();
    const refreshCookie1 = cookies1.find((c) => c.startsWith('refreshToken=')).split(';')[0];

    // First refresh rotates token
    const refreshRes1 = await request(app)
      .post('/api/v1/auth/refresh-token')
      .set('Cookie', refreshCookie1);
    expect(refreshRes1.status).toBe(200);
    expect(refreshRes1.body.data.accessToken).toBeTruthy();
    const refreshCookie2 = refreshRes1.headers['set-cookie']
      .find((c) => c.startsWith('refreshToken='))
      .split(';')[0];
    expect(refreshCookie2).not.toBe(refreshCookie1);

    // Replaying old refreshCookie1 must fail and revoke the whole session family
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh-token')
      .set('Cookie', refreshCookie1);
    expect(replayRes.status).toBeGreaterThanOrEqual(400);

    // Even the newer refreshCookie2 is now revoked because tokenVersion was incremented
    const postReplayRes = await request(app)
      .post('/api/v1/auth/refresh-token')
      .set('Cookie', refreshCookie2);
    expect(postReplayRes.status).toBeGreaterThanOrEqual(400);
  });

  it('blocks cross-origin CSRF attempts on refresh-token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh-token')
      .set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('throttles rapid verification resend requests and verifies email once', async () => {
    const email = uniqueEmail('verify');
    const reg = await authService.register({
      email,
      password: 'Password123',
      firstName: 'Verify',
      lastName: 'User',
      role: 'client',
    });

    // Rapid resend within 60s cooldown should return 429
    const resendRes = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email });
    expect(resendRes.status).toBe(429);

    // Single-use email verification succeeds once, fails second time
    const v1 = await request(app).get(`/api/v1/auth/verify-email/${reg.verificationToken}`);
    expect(v1.status).toBe(200);
    const v2 = await request(app).get(`/api/v1/auth/verify-email/${reg.verificationToken}`);
    expect(v2.status).toBeGreaterThanOrEqual(400);
  });

  it('invalidates existing sessions on password reset and protects against email enumeration', async () => {
    const enumRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nonexistent-user@example.com' });
    expect(enumRes.status).toBe(200);

    const email = uniqueEmail('pwreset');
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: 'Password123', firstName: 'Reset', lastName: 'User', role: 'client' });
    const oldToken = regRes.body.data.accessToken;

    const resetReq = await authService.requestPasswordReset(email);
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetReq.resetToken, password: 'NewPassword123' });
    expect(resetRes.status).toBe(200);

    // Old access token must be rejected due to tokenVersion increment
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(meRes.status).toBe(401);
  });

  it('enforces Admin MFA setup, TOTP login challenge, recovery code, and audit logging', async () => {
    const clientEmail = uniqueEmail('nonadmin');
    const clientReg = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: clientEmail, password: 'Password123', firstName: 'Client', lastName: 'Only', role: 'client' });

    const clientMfaRes = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${clientReg.body.data.accessToken}`);
    expect(clientMfaRes.status).toBe(403);

    const adminEmail = uniqueEmail('adminmfa');
    const adminUser = await User.create({
      email: adminEmail,
      password: 'AdminPassword123',
      firstName: 'Admin',
      lastName: 'Tester',
      role: 'admin',
      emailVerified: true,
    });

    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: 'AdminPassword123' });
    expect(login1.status).toBe(200);
    const adminToken = login1.body.data.accessToken;

    const setupRes = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(setupRes.status).toBe(200);
    const { secret, recoveryCodes } = setupRes.body.data;
    expect(secret).toBeTruthy();
    expect(recoveryCodes).toHaveLength(8);

    const totp = generateTotpCode(secret);
    const verifyRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: totp });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.mfaEnabled).toBe(true);

    // Login without MFA code must be rejected
    const loginNoMfa = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: 'AdminPassword123' });
    expect(loginNoMfa.status).toBe(403);

    // Login with recovery code must succeed and consume that recovery code
    const loginRecovery = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: 'AdminPassword123', mfaCode: recoveryCodes[0] });
    expect(loginRecovery.status).toBe(200);

    // Audit log endpoint must return recorded MFA events for admin and reject client
    const auditRes = await request(app)
      .get('/api/v1/users/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.logs.some((l) => l.action === 'ADMIN_MFA_ENABLED' && String(l.actorId?._id || l.actorId) === String(adminUser._id))).toBe(true);

    const clientAuditRes = await request(app)
      .get('/api/v1/users/admin/audit-logs')
      .set('Authorization', `Bearer ${clientReg.body.data.accessToken}`);
    expect(clientAuditRes.status).toBe(403);
  });
});
