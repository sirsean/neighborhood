import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Integrity-check each static layer, including after a cache restore.
const hashes = Object.fromEntries(
  ['neighborhoods', 'communities', 'map'].map((name) => [
    name,
    'sha256-' +
      createHash('sha256')
        .update(readFileSync('data/' + name + '.json'))
        .digest('base64'),
  ]),
);
export default defineConfig({
  define: { __HASHES__: JSON.stringify(hashes) },
  build: { target: 'es2020' },
});
