import { test, expect } from '@playwright/test';
import { promises as fs } from 'fs';

test('homepage loads and captures screenshot', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  const failedRequests: string[] = [];
  page.on('requestfailed', request => {
    failedRequests.push(`${request.method()} ${request.url()} - ${request.failure()?.errorText}`);
  });

  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle' });
  await expect(page.locator('#root')).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: 'frontend/browser-artifacts/live-run/homepage.png', fullPage: true });

  // Open Sign In modal
  const signInButton = page.locator('button:has-text("Sign In"), button:has-text("Log In")').first();
  if (await signInButton.isVisible()) {
    await signInButton.click();
    await expect(page.locator('.auth-modal')).toBeVisible({ timeout: 5000 });

    // Click Google button to test behavior
    const googleButton = page.locator('button.auth-social-btn:has-text("Google")');
    await expect(googleButton).toBeVisible();
    await googleButton.click();

    // Verify clear configuration banner appears
    const errorBanner = page.locator('.auth-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('Google sign-in is not configured');

    // Capture screenshot of login modal
    await page.screenshot({ path: 'frontend/browser-artifacts/live-run/auth-modal.png' });
  }

  const results = { consoleErrors, failedRequests };
  await fs.writeFile('frontend/browser-artifacts/live-run/results.json', JSON.stringify(results, null, 2));
});
