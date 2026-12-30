import { defineConfig } from 'vitest/config';

// Integration tests (*.int.test.ts) use a real Postgres. Without one they are left out,
// except in CI, where leaving them out would hide a broken setup.
const hasDatabase = Boolean(process.env.TEST_DATABASE_URL);
if (!hasDatabase) {
  const message = 'TEST_DATABASE_URL is not set: skipping the integration tests. See TESTING.md.';
  if (process.env.CI) throw new Error(message);
  console.warn(message);
}

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    exclude: hasDatabase ? [] : ['src/**/*.int.test.ts'],
    globalSetup: hasDatabase ? ['src/test/global-setup.ts'] : [],
    setupFiles: hasDatabase ? ['src/test/setup.ts'] : [],
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
