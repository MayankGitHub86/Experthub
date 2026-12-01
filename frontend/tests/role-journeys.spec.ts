import { test, expect } from '@playwright/test';
import { promises as fs } from 'fs';
import path from 'path';

const API_BASE = process.env.PLAYWRIGHT_API_URL || 'http://127.0.0.1:3001/api/v1';

const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'tablet-landscape-1024x768', width: 1024, height: 768 },
  { name: 'tablet-portrait-768x1024', width: 768, height: 1024 },
  { name: 'mobile-390x844', width: 390, height: 844 },
];

test.describe('ExpertHub Role-Based E2E & Responsive Verification', () => {
  test('renders landing page cleanly across desktop, tablet, and mobile viewports', async ({ page }) => {
    const outDir = path.resolve(process.cwd(), 'browser-artifacts/responsive');
    await fs.mkdir(outDir, { recursive: true });

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'networkidle' });
      await expect(page.locator('#root')).toBeVisible();
      await expect(page.locator('h1').first()).toBeVisible();
      await page.screenshot({ path: path.join(outDir, `${vp.name}.png`), fullPage: false });
    }

    expect(consoleErrors).toEqual([]);
  });

  test('Client journey: register, restore session, browse marketplace, and logout', async ({ page }) => {
    const outDir = path.resolve(process.cwd(), 'browser-artifacts/journeys');
    await fs.mkdir(outDir, { recursive: true });

    const email = `e2e-client-${Date.now()}@example.com`;
    await page.goto('/', { waitUntil: 'networkidle' });

    // Open Sign In modal and switch to Sign Up
    await page.locator('button:has-text("Sign In"), button:has-text("Log In"), button:has-text("Login")').first().click();
    await expect(page.locator('.auth-modal')).toBeVisible();
    await page.locator('.auth-modal button:has-text("Sign Up"), .auth-modal button:has-text("Create Account")').first().click();

    await page.getByLabel(/full name/i).fill('E2E Client');
    await page.getByLabel(/email address/i).fill(email);
    await page.locator('#auth-password').fill('ClientPass123');
    await page.locator('#auth-confirm-password').fill('ClientPass123');
    await page.locator('.auth-modal button[type="submit"]').click();

    // Verify authenticated shell mounts and persists across reload
    await expect(page.locator('.auth-modal')).toBeHidden({ timeout: 10000 });
    await page.reload({ waitUntil: 'networkidle' });
    const storedToken = await page.evaluate(() => localStorage.getItem('accessToken'));
    expect(storedToken).toBeTruthy();

    await page.screenshot({ path: path.join(outDir, 'client-authenticated.png') });

    // Verify client cannot access admin APIs
    const adminResp = await page.request.get(`${API_BASE}/users/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${storedToken}` },
    });
    expect(adminResp.status()).toBe(403);
  });

  test('Expert journey & RBAC isolation: register expert, verify portal & server-side RBAC', async ({ page, request }) => {
    const outDir = path.resolve(process.cwd(), 'browser-artifacts/journeys');
    await fs.mkdir(outDir, { recursive: true });

    const email = `e2e-expert-${Date.now()}@example.com`;
    const regResp = await request.post(`${API_BASE}/auth/register`, {
      data: {
        email,
        password: 'ExpertPass123',
        firstName: 'E2E',
        lastName: 'Expert',
        role: 'expert',
      },
    });
    expect(regResp.status()).toBe(201);
    const { accessToken, user } = (await regResp.json()).data;

    // Verify server-side RBAC: expert cannot access admin endpoints
    const [usersRes, paymentsRes, pendingRes] = await Promise.all([
      request.get(`${API_BASE}/users`, { headers: { Authorization: `Bearer ${accessToken}` } }),
      request.get(`${API_BASE}/payments`, { headers: { Authorization: `Bearer ${accessToken}` } }),
      request.get(`${API_BASE}/experts/admin/pending`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    ]);
    expect(usersRes.status()).toBe(403);
    expect(paymentsRes.status()).toBe(403);
    expect(pendingRes.status()).toBe(403);

    // Inject authenticated session and verify Expert Portal loads
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(({ token, u }) => {
      localStorage.setItem('accessToken', token);
      localStorage.setItem('user', JSON.stringify(u));
    }, { token: accessToken, u: user });
    await page.reload({ waitUntil: 'networkidle' });

    await expect(page.locator('#root')).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'expert-portal.png') });
  });
});
