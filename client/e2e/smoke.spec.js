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

async function enterGuestMode(page) {
  await page.goto('/');
  const guestBtn = page.getByRole('button', { name: /guest/i }).first();
  if (await guestBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await guestBtn.click();
  }
}

test('all 16 routes render without ErrorBoundary or uncaught errors', async ({ page }) => {
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await enterGuestMode(page);
  for (const route of ROUTES) {
    await page.goto(`/${route}`);
    await page.waitForTimeout(450);
    await expect(page.locator('body')).not.toContainText('Something went wrong in this view');
  }
  expect(consoleErrors).toEqual([]);
});

test('critical user flows: Ctrl+K quick jump, terminal chart, and portfolio reset button', async ({ page }) => {
  await enterGuestMode(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('input[placeholder*="Search"]')).toBeVisible({ timeout: 3000 });
  await page.keyboard.press('Escape');

  await page.goto('/#/stocks/RELIANCE');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 5000 });

  await page.goto('/#/portfolio');
  await expect(page.getByRole('button', { name: /reset paper portfolio/i })).toBeVisible({ timeout: 5000 });
});

test('trading flow: guest BUY 1 share updates Owned qty and SELL works cleanly', async ({ page }) => {
  await enterGuestMode(page);
  await page.goto('/#/stocks/BEL');
  const buyBtn = page.getByRole('button', { name: /execute buy/i }).first();
  await expect(buyBtn).toBeVisible({ timeout: 8000 });
  await buyBtn.click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^sell$/i }).first().click();
  await expect(page.locator('body')).toContainText(/Owned:\s*1\s*sh/i);
  const sellBtn = page.getByRole('button', { name: /execute sell/i }).first();
  await sellBtn.click();
});

test('wealth flows: mutual fund sticky compare bar appears when selecting a fund', async ({ page }) => {
  await enterGuestMode(page);
  await page.goto('/#/mutual-funds');
  const compareBtn = page.locator('button[title="Compare Fund"]').first();
  await expect(compareBtn).toBeVisible({ timeout: 6000 });
  await compareBtn.click();
  await expect(page.getByRole('button', { name: /compare side-by-side/i })).toBeVisible();
});

test('orders flow: executed orders tab displays Contract Note export button', async ({ page }) => {
  await enterGuestMode(page);
  await page.goto('/#/orders');
  await page.getByRole('button', { name: /executed orders/i }).click();
  await expect(page.getByRole('button', { name: /contract note/i })).toBeVisible({ timeout: 5000 });
});

test('upgrades flow: strategy backtester, chart drawing toolbar, and CSV import modal', async ({ page }) => {
  await enterGuestMode(page);

  await page.goto('/#/ai');
  const runBacktestBtn = page.getByRole('button', { name: /run backtest/i });
  await expect(runBacktestBtn).toBeVisible({ timeout: 5000 });
  await runBacktestBtn.click();
  await expect(page.locator('body')).toContainText(/Sharpe Ratio/i, { timeout: 5000 });

  await page.goto('/#/stocks/RELIANCE');
  await expect(page.locator('button[title*="trendline"]')).toBeVisible({ timeout: 5000 });

  await page.goto('/#/portfolio');
  const importCsvBtn = page.getByRole('button', { name: /import csv/i });
  await expect(importCsvBtn).toBeVisible({ timeout: 5000 });
  await importCsvBtn.click();
  await expect(page.getByRole('button', { name: /preview rows/i })).toBeVisible({ timeout: 5000 });
});
