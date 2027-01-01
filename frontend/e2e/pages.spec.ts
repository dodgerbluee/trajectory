import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// The server allows an address only so many requests a minute, so each page has one of its own
let visits = 0;
test.beforeEach(({ context }, { project }) =>
  context.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.0.${project.name.length}.${++visits}` })
);

const PAGES = [
  '/',
  '/visits',
  '/visits/1',
  '/illnesses',
  '/trends',
  '/people/1',
  '/people/1/edit',
  '/visits/new',
  '/settings/account',
  '/settings/family',
  '/settings/appearance',
  '/settings/data',
  '/admin/users',
  '/admin/sign-in',
  '/admin/logs',
  '/nowhere',
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    for (const url of PAGES) {
      test(`${url} is accessible, fits the screen and has controls large enough to hit`, async ({ page }, { project }) => {
        const problems: string[] = [];
        page.on('pageerror', (error) => problems.push(String(error)));
        page.on('console', (message) => message.type() === 'error' && !message.text().includes('404') && problems.push(message.text()));
        await page.goto(url);
        await expect(page.getByRole('heading').first()).toBeVisible();
        await page.waitForLoadState('networkidle', { timeout: 10_000 });
        if (process.env.E2E_SCREENS) {
          await page.screenshot({ path: `${process.env.E2E_SCREENS}/${project.name}-${colorScheme}${url.replaceAll('/', '_')}.png` });
        }

        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          // Takes the letter in a round photo and the numbers along a chart for part of the label
          .disableRules('label-content-name-mismatch')
          .analyze();
        expect.soft(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(', ')}`)).toEqual([]);
        const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect.soft(tooWide).toBeLessThanOrEqual(0);

        const least = project.name === 'phone' ? 44 : 40;
        const small = await page.getByRole('button').or(page.locator('input.form-input, select.form-input')).evaluateAll(
          (controls, least) =>
            controls
              // Days in a chart are as small as a year needs them to be
              .filter((control) => !/^\w+ \d+: /.test(control.getAttribute('aria-label') ?? ''))
              .map((control) => ({ name: control.getAttribute('aria-label') ?? control.textContent, height: control.getBoundingClientRect().height }))
              .filter(({ height }) => height > 0 && height < least - 0.5)
              .map(({ name, height }) => `${name}: ${Math.round(height)}px`),
          least
        );
        expect.soft(small).toEqual([]);
        expect.soft(problems).toEqual([]);
      });
    }
  });
}
