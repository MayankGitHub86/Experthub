import { generateKeyPairSync, sign as signJwt } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { User } from '../../../models/index.js';
import config from '../../../config/environment.js';
import authService from '../auth.service.js';
import authController from '../auth.controller.js';
import { resetGoogleKeyCacheForTests, verifyGoogleIdToken } from '../google-oauth.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-google-key', alg: 'RS256', use: 'sig' };

const createIdToken = (claims) => {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = signJwt('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  return `${header}.${payload}.${signature}`;
};

const fetchKeys = jest.fn(async () => ({
  ok: true,
  headers: { get: () => 'public, max-age=300' },
  json: async () => ({ keys: [jwk] }),
}));

describe('Google OpenID Connect', () => {
  beforeEach(() => resetGoogleKeyCacheForTests());
  afterEach(() => jest.restoreAllMocks());

  it('accepts a signed, verified Google identity for this client and nonce', async () => {
    const profile = await verifyGoogleIdToken(createIdToken({
      iss: 'https://accounts.google.com', aud: 'demo-client-id', exp: Math.floor(Date.now() / 1000) + 300,
      iat: Math.floor(Date.now() / 1000), nonce: 'expected-nonce', email_verified: true,
      email: 'CLIENT@EXAMPLE.TEST', sub: 'google-subject-1', given_name: 'Demo', family_name: 'Client',
    }), { clientId: 'demo-client-id', nonce: 'expected-nonce', fetchImpl: fetchKeys });

    expect(profile).toMatchObject({ googleId: 'google-subject-1', email: 'client@example.test', emailVerified: true, firstName: 'Demo', lastName: 'Client' });
  });

  it('rejects a wrong nonce, unverified email, invalid audience, and altered signature', async () => {
    const base = { iss: 'accounts.google.com', aud: 'demo-client-id', exp: Math.floor(Date.now() / 1000) + 300, nonce: 'n', email_verified: true, email: 'client@example.test', sub: 'google-subject-1' };
    await expect(verifyGoogleIdToken(createIdToken(base), { clientId: 'demo-client-id', nonce: 'wrong', fetchImpl: fetchKeys })).rejects.toThrow(/could not verify/i);
    await expect(verifyGoogleIdToken(createIdToken({ ...base, email_verified: false }), { clientId: 'demo-client-id', nonce: 'n', fetchImpl: fetchKeys })).rejects.toThrow(/could not verify/i);
    await expect(verifyGoogleIdToken(createIdToken(base), { clientId: 'another-client-id', nonce: 'n', fetchImpl: fetchKeys })).rejects.toThrow(/could not verify/i);
    const parts = createIdToken(base).split('.');
    parts[2] = parts[2].slice(0, 10) + (parts[2][10] === 'A' ? 'B' : 'A') + parts[2].slice(11);
    const token = parts.join('.');
    await expect(verifyGoogleIdToken(token, { clientId: 'demo-client-id', nonce: 'n', fetchImpl: fetchKeys })).rejects.toThrow(/could not verify/i);
  });

  it('links only a verified Google identity to an existing email account', async () => {
    const user = {
      _id: { toString: () => '507f1f77bcf86cd799439011' },
      email: 'client@example.test', role: 'client', status: 'active', tokenVersion: 0,
      save: jest.fn().mockResolvedValue(undefined),
      toObject: () => ({ email: 'client@example.test', role: 'client', password: 'hidden' }),
    };
    jest.spyOn(User, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(user);
    jest.spyOn(authService, 'generateAccessToken').mockReturnValue('access-demo');
    jest.spyOn(authService, 'generateRefreshToken').mockReturnValue('refresh-demo');

    const result = await authService.loginWithGoogle({ googleId: 'google-subject-1', email: 'client@example.test', emailVerified: true });
    expect(user.googleId).toBe('google-subject-1');
    expect(user.oauthProvider).toBe('google');
    expect(user.emailVerified).toBe(true);
    expect(user.save).toHaveBeenCalled();
    expect(result.user.password).toBeUndefined();
    expect(result.accessToken).toBe('access-demo');
    await expect(authService.loginWithGoogle({ googleId: 'google-subject-2', email: 'client@example.test', emailVerified: false })).rejects.toThrow(/verify/i);
  });

  it('returns to the frontend with a clear configuration error when credentials are absent', () => {
    const prior = { id: config.google.clientId, secret: config.google.clientSecret };
    config.google.clientId = '';
    config.google.clientSecret = '';
    const response = { redirect: jest.fn() };
    authController.googleLogin({}, response);
    expect(response.redirect).toHaveBeenCalledWith(expect.stringContaining('google_error=not_configured'));
    config.google.clientId = prior.id;
    config.google.clientSecret = prior.secret;
  });

  it('reports auth config with google enabled based on credentials presence', () => {
    const prior = { id: config.google.clientId, secret: config.google.clientSecret };
    config.google.clientId = '';
    config.google.clientSecret = '';
    const resNoCreds = { json: jest.fn() };
    authController.getAuthConfig({}, resNoCreds);
    expect(resNoCreds.json).toHaveBeenCalledWith({
      status: 'success',
      data: { google: { enabled: false } },
    });

    config.google.clientId = 'client-id';
    config.google.clientSecret = 'client-secret';
    const resWithCreds = { json: jest.fn() };
    authController.getAuthConfig({}, resWithCreds);
    expect(resWithCreds.json).toHaveBeenCalledWith({
      status: 'success',
      data: { google: { enabled: true } },
    });

    config.google.clientId = prior.id;
    config.google.clientSecret = prior.secret;
  });

  it('handles provider error and state mismatch safely without crashing', async () => {
    const res = { redirect: jest.fn(), clearCookie: jest.fn() };
    await authController.googleCallback({ query: { error: 'access_denied' } }, res);
    expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining('google_error=cancelled'));

    const resMismatch = { redirect: jest.fn(), clearCookie: jest.fn(), cookies: { googleOAuthState: 'expected' } };
    await authController.googleCallback({ query: { state: 'tampered', code: 'test' } }, resMismatch);
    expect(resMismatch.redirect).toHaveBeenCalledWith(expect.stringContaining('google_error=state_invalid'));
  });
});
