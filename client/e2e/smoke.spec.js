// End-to-end smoke & critical flow tests guarding FinNexa routes.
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
    await page.waitForTimeout(450);
    await expect(page.locator('body')).not.toContainText('Something went wrong in this view');
  }

  expect(consoleErrors).toEqual([]);
});

test('critical user flows: Ctrl+K quick jump, terminal chart, and portfolio reset button', async ({ page }) => {
  await page.goto('/');
  const guestBtn = page.getByRole('button', { name: /guest/i }).first();
  if (await guestBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await guestBtn.click();
  }

  // Open Command Palette via Ctrl+K and close via Escape
  await page.keyboard.press('Control+k');
  await expect(page.locator('input[placeholder*="Search"]')).toBeVisible({ timeout: 3000 });
  await page.keyboard.press('Escape');

  // Trading Terminal renders interactive canvas chart
  await page.goto('/#/stocks/RELIANCE');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 5000 });

  // Portfolio view renders reset sandbox control
  await page.goto('/#/portfolio');
  await expect(page.getByRole('button', { name: /reset paper portfolio/i })).toBeVisible({ timeout: 5000 });
});
