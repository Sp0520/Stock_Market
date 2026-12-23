// End-to-end smoke test guarding all 16 FinNexa routes against runtime crashes & ErrorBoundary.
// Usage: npx playwright install chromium && npx playwright test
import { test, expect } from '@playwright/test';

const ROUTES = [
  '#/dashboard',
  '#/markets',
  '#/stocks/NIFTY%20INFRA',
  '#/stocks/RELIANCE',
  '#/fno',
  '#/wallet',
  '#/portfolio',
  '#/orders',
  '#/watchlist',
  '#/ipo',
  '#/mutual-funds',
  '#/sip',
  '#/calculators',
  '#/news',
  '#/ai',
  '#/profile'
];

test('all 16 routes render without ErrorBoundary or uncaught errors', async ({ page }) => {
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.goto('/');
  const guestBtn = page.getByRole('button', { name: /guest/i }).first();
  if (await guestBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await guestBtn.click();
  }

  for (const route of ROUTES) {
    await page.goto(`/${route}`);
    await page.waitForTimeout(500);
    await expect(page.locator('body')).not.toContainText('Something went wrong in this view');
  }

  expect(consoleErrors).toEqual([]);
});
