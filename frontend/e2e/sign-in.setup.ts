import { expect, test } from '@playwright/test';

test('sign in to the demo family', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Username').fill('demo');
  await page.getByLabel('Password', { exact: true }).fill('Demo-family-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: /^Account menu/ })).toBeVisible();
  await page.context().storageState({ path: 'e2e/.auth/demo.json' });
});
