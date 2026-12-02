import { defineConfig, devices } from '@playwright/test';

const chrome = process.env.CHROME_PATH ?? (process.env.CI ? undefined : '/usr/bin/google-chrome');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4791/',
    headless: true,
    launchOptions: chrome ? { executablePath: chrome } : {},
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx vite preview --port 4791 --strictPort',
    url: 'http://localhost:4791/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
