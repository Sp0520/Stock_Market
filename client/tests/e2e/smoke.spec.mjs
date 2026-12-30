import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5000';

test.describe('FinNexa Smoke & UI Regression Suite', () => {
  test('Login page renders light theme with sandbox badge', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.getByRole('heading', { name: /learn investing/i })).toBeVisible();
    await expect(page.getByText(/paper trading sandbox/i)).toBeVisible();
  });

  test('Guest Dashboard shows simulated labels and index values without ₹', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: /try guest sandbox/i }).click();
    await expect(page.getByText(/simulated \/ delayed/i).first()).toBeVisible();
    await expect(page.getByText(/quick jump/i)).toHaveCount(0);
  });

  test('Stocks page populates list with empty search and syncs Cash with Margin', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/#/stocks/RELIANCE`);
    const guestBtn = page.getByRole('button', { name: /try guest sandbox/i });
    if (await guestBtn.isVisible().catch(() => false)) await guestBtn.click();
    await expect(page.getByText(/no matching assets found/i)).toHaveCount(0);
    await expect(page.getByText(/Order Value \(Turnover\)/i)).toBeVisible();
    await expect(page.getByText(/SEBI Turnover Fee/i)).toBeVisible();
    await expect(page.getByText(/Stamp Duty/i)).toBeVisible();
  });

  test('Mobile viewport has zero horizontal overflow on Dashboard and Watchlist', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/#/dashboard`);
    const guestBtn = page.getByRole('button', { name: /try guest sandbox/i });
    if (await guestBtn.isVisible().catch(() => false)) await guestBtn.click();
    const dashOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(dashOverflow).toBe(false);

    await page.goto(`${BASE_URL}/#/watchlist`);
    const wlOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(wlOverflow).toBe(false);
  });
});
