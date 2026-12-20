import { defineConfig, devices } from '@playwright/test';

// Its own port (3400 unless E2E_PORT says otherwise; the database takes PORT + 2000): never 3100 (the landing's
// e2e), 3200 (dev) or 3300 (a demo). scripts/test-server.mjs starts a throwaway in-memory database with the sample data, builds against it and runs
// next start, with every adapter a stand-in and every live key blank. It never reuses a server
const port = Number(process.env.E2E_PORT ?? 3400);
const baseURL = `http://localhost:${port}`;
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure' },
  // Light and dark, on a desktop and a phone: the page follows prefers-color-scheme
  projects: [
    { name: 'desktop-light', use: { ...desktop, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { ...desktop, colorScheme: 'dark' } },
    { name: 'phone-light', use: { ...phone, colorScheme: 'light' } },
    { name: 'phone-dark', use: { ...phone, colorScheme: 'dark' } },
  ],
  webServer: {
    command: 'node scripts/test-server.mjs',
    url: `${baseURL}/es/blog`,
    reuseExistingServer: false,
    // A build comes first
    timeout: 300_000,
    env: { E2E_PORT: String(port) },
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
