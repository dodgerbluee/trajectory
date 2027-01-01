import { defineConfig, devices } from '@playwright/test';

/**
 * The built app in a browser. Needs both builds, and an empty database in E2E_DATABASE_URL, which is
 * filled with the demo family.
 */
const port = Number(process.env.E2E_PORT ?? 5117);
const address = `http://127.0.0.1:${port}`;
const shared = { storageState: 'e2e/.auth/demo.json' };

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // One server and one database
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: address,
    locale: 'en-US',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'sign-in', testMatch: 'sign-in.setup.ts' },
    {
      name: 'desktop',
      dependencies: ['sign-in'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 }, ...shared },
    },
    {
      name: 'phone',
      dependencies: ['sign-in'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true, ...shared },
    },
  ],
  webServer: {
    command: 'node ../backend/dist/scripts/seed-demo.js && node ../backend/dist/index.js',
    url: `${address}/`,
    env: {
      APP_PORT: String(port),
      HOST: '127.0.0.1',
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? '',
      TRUST_PROXY: '1',
      FRONTEND_DIR: 'dist',
      UPLOAD_DIR: 'e2e/.data/uploads',
      AVATAR_DIR: 'e2e/.data/avatars',
    },
  },
});
