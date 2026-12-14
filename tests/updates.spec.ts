import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';

// A real origin lets Chromium run its normal service worker update lifecycle.
// Switch builds without changing the origin or closing either window.
async function deployment() {
  const worker = readFileSync('scripts/sw.js', 'utf8');
  let release = 'one';
  let down = false;
  const server = createServer((req, res) => {
    const html =
      '<h1>' + release + '</h1><script>navigator.serviceWorker.register("/sw.js")</script>';
    const hashes = { '/': 'sha256-' + createHash('sha256').update(html).digest('base64') };
    res.setHeader('Cache-Control', 'no-cache');
    if (down) {
      res.writeHead(503).end('Maintenance');
    } else if (req.url === '/') {
      res.setHeader('Content-Type', 'text/html');
      res.end(html);
    } else if (req.url === '/sw.js') {
      res.setHeader('Content-Type', 'text/javascript');
      if (release === 'legacy') {
        res.end(`
          self.oninstall = event => event.waitUntil(caches.open('neighborhood-old').then(c => c.add('/')));
          self.onfetch = event => event.respondWith(caches.match('/'));
        `);
      } else {
        res.end(
          'const version=' +
            JSON.stringify(release) +
            ',files=' +
            JSON.stringify(hashes) +
            ';\n' +
            worker,
        );
      }
    } else {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP server');
  return {
    url: 'http://127.0.0.1:' + address.port + '/',
    deploy(name: string) {
      release = name;
    },
    outage() {
      down = true;
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

for (const initial of ['one', 'legacy']) {
  test(
    'refresh upgrades ' + initial + ' with another tab open and retains offline use',
    async ({ context, page }) => {
      const site = await deployment();
      try {
        site.deploy(initial);
        const other = await context.newPage();
        await other.goto(site.url);
        await other.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await page.bringToFront();
        await page.goto(site.url);
        await expect(page.locator('h1')).toHaveText(initial);
        site.deploy('two');
        await page.reload();
        await expect(page.locator('h1')).toHaveText('two', { timeout: 10000 });
        await expect
          .poll(() => page.evaluate(() => caches.keys()))
          .toEqual(['neighborhood-v2-two']);
        await expect(other.locator('h1')).toHaveText(initial);

        site.outage();
        await page.reload();
        await expect(page.locator('h1')).toHaveText('two');
        await context.setOffline(true);
        await other.reload();
        await expect(other.locator('h1')).toHaveText('two');
      } finally {
        site.close();
      }
    },
  );
}
