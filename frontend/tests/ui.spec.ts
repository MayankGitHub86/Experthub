import { test, expect } from '@playwright/test';
import { promises as fs } from 'fs';
import path from 'path';

test('homepage loads, opens sign-in modal, and checks Google OAuth state', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  const failedRequests: string[] = [];
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.method()} ${request.url()} - ${request.failure()?.errorText}`);
  });

  const artifactsDir = path.resolve(process.cwd(), 'browser-artifacts/live-run');
  await fs.mkdir(artifactsDir, { recursive: true });

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#root')).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: path.join(artifactsDir, 'homepage.png'), fullPage: true });

  // Open Sign In modal
  const signInButton = page.locator('button:has-text("Sign In"), button:has-text("Log In"), button:has-text("Login")').first();
  await expect(signInButton).toBeVisible({ timeout: 5000 });
  await signInButton.click();
  await expect(page.locator('.auth-modal')).toBeVisible({ timeout: 5000 });

  // Inspect Google OAuth button state based on /api/v1/auth/config
  const googleButton = page.locator('button.auth-social-btn:has-text("Google")');
  await expect(googleButton).toBeVisible();

  const configResp = await page.request.get('http://127.0.0.1:3001/api/v1/auth/config').catch(() => null);
  const configJson = configResp && configResp.ok() ? await configResp.json() : null;
  const googleEnabled = Boolean(configJson?.data?.google?.enabled);

  if (!googleEnabled) {
    await googleButton.click();
    const errorBanner = page.locator('.auth-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('Google sign-in is not configured');
  } else {
    await expect(googleButton).toBeEnabled();
  }

  await page.screenshot({ path: path.join(artifactsDir, 'auth-modal.png') });

  const results = { googleEnabled, consoleErrors, failedRequests };
  await fs.writeFile(path.join(artifactsDir, 'results.json'), JSON.stringify(results, null, 2));

  expect(consoleErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});
