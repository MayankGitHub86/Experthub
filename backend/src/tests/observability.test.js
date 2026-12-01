import request from 'supertest';
import app from '../app.js';
import { redactSensitive } from '../utils/logger.js';

describe('Observability & Log Redaction', () => {
  it('attaches X-Request-Id correlation header to responses and preserves valid client IDs', async () => {
    const res1 = await request(app).get('/health');
    expect(res1.status).toBe(200);
    expect(res1.headers['x-request-id']).toBeTruthy();
    expect(res1.body.requestId).toBe(res1.headers['x-request-id']);

    const customId = 'req-trace-12345';
    const res2 = await request(app).get('/health').set('X-Request-Id', customId);
    expect(res2.status).toBe(200);
    expect(res2.headers['x-request-id']).toBe(customId);
    expect(res2.body.requestId).toBe(customId);
  });

  it('reports database readiness on /ready', async () => {
    const res = await request(app).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.database).toBe('connected');
    expect(typeof res.body.dbPingMs).toBe('number');
  });

  it('redacts sensitive fields recursively without mutating safe metadata', () => {
    const sanitized = redactSensitive({
      requestId: 'abc',
      password: 'plain-password',
      refreshToken: 'jwt-refresh',
      nested: {
        clientSecret: 'GOCSPX-secret',
        authorization: 'Bearer xyz',
        safeField: 'visible',
      },
    });

    expect(sanitized.requestId).toBe('abc');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(sanitized.refreshToken).toBe('[REDACTED]');
    expect(sanitized.nested.clientSecret).toBe('[REDACTED]');
    expect(sanitized.nested.authorization).toBe('[REDACTED]');
    expect(sanitized.nested.safeField).toBe('visible');
  });
});
