import { expect, test } from '@playwright/test';

test('turns a HEIC photo into a profile photo', async ({ page }) => {
  await page.goto('/people/1');
  await page.locator('input[type="file"]').setInputFiles('e2e/photo.heic');
  const dialog = page.getByRole('dialog', { name: 'Crop the photo' });
  const use = dialog.getByRole('button', { name: 'Use photo' });
  await expect(use).toBeEnabled({ timeout: 15_000 });
  const saved = page.waitForResponse('**/api/people/1/avatar');
  await use.click();
  expect((await saved).ok()).toBe(true);
  await expect(dialog).toBeHidden();
});
