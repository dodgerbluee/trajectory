import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });
test.beforeEach(({ context }, { project }) => context.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.1.${project.name.length}.1` }));

/** Makes the copy for offline use hold a page whose main script is gone, and its real script too. */
async function breakSavedCopy(page: Page, script: string, withRecovery: boolean) {
  await page.goto('/');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(
    async ({ script, withRecovery }) => {
      await (await caches.open('kept')).put('/kept', new Response('still here'));
      const name = (await caches.keys()).find((key) => key.includes('precache'))!;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const { pathname } = new URL(request.url);
        if (/^\/assets\/index-.*\.js$/.test(pathname)) await cache.delete(request);
        if (pathname !== '/index.html') continue;
        let html = (await (await cache.match(request))!.text()).replace(/\/assets\/index-[\w-]+\.js/, script);
        if (!withRecovery) html = html.replace('<script src="/recover.js"></script>', '');
        await cache.put(request, new Response(html, { headers: { 'Content-Type': 'text/html' } }));
      }
    },
    { script, withRecovery }
  );
}

for (const [name, script, withRecovery] of [
  ['a page from before the repair existed', '/assets/index-Gone1234.js', false],
  ['a page that can repair itself', '/assets/gone.js', true],
] as const) {
  test(`${name} loads again when its main script is gone`, async ({ page }) => {
    await breakSavedCopy(page, script, withRecovery);
    const asked = page.waitForRequest((request) => request.url().endsWith(script));
    await page.goto('/');
    await asked;
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Only the copy of the app goes, not what else is kept
    expect(await page.evaluate(async () => (await caches.match('/kept'))?.text())).toBe('still here');
  });
}

test('a server that cannot give the main script is not asked in a loop', async ({ page }) => {
  let pages = 0;
  page.on('request', (request) => request.isNavigationRequest() && pages++);
  await page.route(/\/assets\/index-[\w-]+\.js$/, (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page.waitForTimeout(3000);
  expect(pages).toBe(2);
});
