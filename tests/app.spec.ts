import { test, expect } from '@playwright/test';

test('lookup stays local, renders a map, and works offline after installation', async ({
  page,
  context,
  baseURL,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Wicker Park');
  await expect(page.locator('#pin')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  expect(requests.every((url) => url.startsWith(baseURL + '/') && !url.includes('?'))).toBeTruthy();
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean(
          (await caches.keys()).length &&
          (await (await caches.open((await caches.keys())[0])).keys()).some((req) =>
            req.url.includes('/assets/map-'),
          ),
        ),
      ),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('Wicker Park');
  await expect(page.locator('#pin')).toBeVisible();
  await context.setOffline(false);
  await page.locator('#about').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
test('Cloud Gate, outside Chicago, then retry', async ({ page, context }) => {
  await context.setGeolocation({ longitude: -87.6226, latitude: 41.8826, accuracy: 5 });
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Loop');
  await expect(page.locator('#label')).toHaveText('Community area');
  await context.setGeolocation({ longitude: -74, latitude: 40.7, accuracy: 5 });
  await page.locator('#go').click();
  await expect(page.locator('h1')).toHaveText('Outside Chicago');
  await context.setGeolocation({ longitude: -87.698861, latitude: 41.920227, accuracy: 5 });
  await page.locator('#go').click();
  await expect(page.locator('h1')).toHaveText('Palmer Square');
});
for (const [code, title] of [
  [0, 'Location unavailable'],
  [1, 'Allow location'],
  [2, 'No location'],
  [3, 'Still waiting'],
] as const) {
  test('location error ' + code, async ({ page }) => {
    await page.addInitScript(
      (code) =>
        Object.defineProperty(navigator, 'geolocation', {
          value: code
            ? {
                getCurrentPosition: (_: unknown, f: (err: { code: number }) => void) => f({ code }),
              }
            : undefined,
        }),
      code,
    );
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('#go')).toHaveText('Try again');
  });
}
test('pending permission is visible and times out', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition() {} } }),
  );
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Locating…');
  await page.clock.fastForward(13000);
  await expect(page.locator('h1')).toHaveText('Still waiting');
});
test('cancel ignores late position', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition(cb: PositionCallback) {
          document.addEventListener('late', () =>
            cb({
              coords: { longitude: -87.6775, latitude: 41.9097, accuracy: 5 },
            } as GeolocationPosition),
          );
        },
      },
    }),
  );
  await page.goto('/');
  await page.locator('#go').click();
  await page.evaluate(() => document.dispatchEvent(new Event('late')));
  await expect(page.locator('h1')).toHaveText('What Neighborhood?');
});
test('failed map retains name and retry', async ({ page }) => {
  await page.route('**/map-*.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#detail')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Wicker Park');
  await expect(page.locator('#go')).toBeVisible();
});
test('corrupt data is not mistaken for outside Chicago', async ({ page }) => {
  await page.route('**/neighborhoods-*.json', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Can’t load boundaries');
  await page.unroute('**/neighborhoods-*.json');
  await page.locator('#go').click();
  await expect(page.locator('h1')).toHaveText('Wicker Park');
});
test('blocked bundle leaves a recovery link', async ({ page }) => {
  await page.route('**/index-*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#reload')).toBeVisible();
  await expect(page.locator('#hint')).toContainText('connection');
});
test('the optional street layer waits for a successful lookup', async ({ page }) => {
  let fetched = false;
  page.on('request', (req) => {
    if (req.url().includes('/assets/map-')) fetched = true;
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'geolocation', { value: undefined }),
  );
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  expect(fetched).toBe(false);
});
test('a long result fits on a small phone with reduced motion', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.setGeolocation({ longitude: -87.66, latitude: 41.866, accuracy: 4 });
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('University Village / Little Italy');
  await expect(page.locator('h1')).toHaveCSS('animation-name', 'none');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  await expect(page.locator('#go')).toBeInViewport();
});
