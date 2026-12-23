// Playwright configuration for automated FinNexa route & regression smoke checks.
// Run locally once Playwright is installed: npx playwright test
export default {
  testDir: './e2e',
  timeout: 30000,
  retries: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:5000',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  reporter: [['list']]
};
