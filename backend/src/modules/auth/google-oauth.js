import { createPublicKey, timingSafeEqual, verify as verifySignature } from 'crypto';

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let cachedKeys = [];
let cachedUntil = 0;

export const safeEqual = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
};

const getGoogleKey = async (kid, fetchImpl = fetch) => {
  if (Date.now() >= cachedUntil || !cachedKeys.some((key) => key.kid === kid)) {
    const response = await fetchImpl(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Google signing keys unavailable');
    const body = await response.json();
    if (!Array.isArray(body.keys)) throw new Error('Invalid Google signing keys');
    cachedKeys = body.keys;
    const cacheSeconds = Number(response.headers?.get?.('cache-control')?.match(/max-age=(\d+)/)?.[1] || 300);
    cachedUntil = Date.now() + Math.min(cacheSeconds, 3600) * 1000;
  }
  const key = cachedKeys.find((candidate) => candidate.kid === kid && candidate.kty === 'RSA' && candidate.use === 'sig');
  if (!key) throw new Error('Unknown Google signing key');
  return key;
};

export const verifyGoogleIdToken = async (idToken, { clientId, nonce, fetchImpl = fetch, now = Date.now() }) => {
  try {
    if (typeof idToken !== 'string' || !clientId || !nonce) throw new Error('Missing identity token data');
    const segments = idToken.split('.');
    if (segments.length !== 3) throw new Error('Malformed identity token');

    const header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'));
    if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported identity token signature');

    const jwk = await getGoogleKey(header.kid, fetchImpl);
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const verified = verifySignature(
      'RSA-SHA256',
      Buffer.from(`${segments[0]}.${segments[1]}`),
      publicKey,
      Buffer.from(segments[2], 'base64url'),
    );
    if (!verified) throw new Error('Invalid identity token signature');

    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(clientId)) throw new Error('Invalid identity token audience');
    if (audiences.length > 1 && claims.azp !== clientId) throw new Error('Invalid authorized party');
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw new Error('Invalid identity token issuer');
    if (!Number.isFinite(claims.exp) || claims.exp * 1000 <= now) throw new Error('Expired identity token');
    if (claims.iat && claims.iat * 1000 > now + 60_000) throw new Error('Identity token issued in the future');
    if (!safeEqual(claims.nonce, nonce)) throw new Error('Invalid identity token nonce');
    if (claims.email_verified !== true || typeof claims.email !== 'string' || !claims.email.includes('@')) {
      throw new Error('Google email address is not verified');
    }
    if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Missing Google account identifier');

    return {
      googleId: claims.sub,
      email: claims.email.trim().toLowerCase(),
      emailVerified: true,
      firstName: typeof claims.given_name === 'string' && claims.given_name.trim() ? claims.given_name.trim() : 'Google',
      lastName: typeof claims.family_name === 'string' && claims.family_name.trim() ? claims.family_name.trim() : 'User',
      profilePicture: typeof claims.picture === 'string' && claims.picture.startsWith('https://') ? claims.picture : null,
    };
  } catch {
    throw new Error('Google sign-in could not verify your identity. Please try again.');
  }
};

export const resetGoogleKeyCacheForTests = () => {
  cachedKeys = [];
  cachedUntil = 0;
};
