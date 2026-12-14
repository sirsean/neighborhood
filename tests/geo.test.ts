import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, locate, type Region } from '../src/geo.ts';

const data = (name: string): Region[] => JSON.parse(readFileSync('data/' + name + '.json', 'utf8'));
const neighborhoods = data('neighborhoods'),
  communities = data('communities');

test('snapshots retain every closed ring and community component', () => {
  assert.equal(neighborhoods.length, 228);
  assert.equal(neighborhoods.flatMap((r) => r[2]).length, 233);
  assert.equal(new Set(communities.map((r) => r[0])).size, 77);
  for (const [, bounds, encoded] of [...neighborhoods, ...communities]) {
    for (const line of encoded) {
      const ring = decode(line, 1e6);
      assert.ok(ring.length >= 4);
      assert.deepEqual(ring.at(-1), ring[0]);
      for (const [x, y] of ring) {
        assert.ok(
          x >= bounds[0] - 1e-6 &&
            y >= bounds[1] - 1e-6 &&
            x <= bounds[2] + 1e-6 &&
            y <= bounds[3] + 1e-6,
        );
      }
    }
  }
});
for (const [name, x, y] of [
  ['Palmer Square', -87.698861, 41.920227],
  ['Prairie District', -87.621482, 41.858156],
  ['The Loop', -87.6359, 41.8789],
  ['Wrigleyville', -87.6553, 41.9484],
  ['Wicker Park', -87.6775, 41.9097],
  ['Pill Hill', -87.576244, 41.727912],
  ['Lincoln Square', -87.688601, 41.969922],
] as const) {
  test(name, () => assert.equal(locate(neighborhoods, [x, y], 5)?.name, name));
}
test('Cloud Gate needs a labeled fallback, New York is outside both layers', () => {
  assert.equal(locate(neighborhoods, [-87.6226, 41.8826], 5), undefined);
  assert.equal(locate(communities, [-87.6226, 41.8826], 5)?.name, 'Loop');
  assert.equal(locate([...neighborhoods, ...communities], [-74, 40.7], 5), undefined);
});
test('GPS uncertainty and boundary points', () => {
  const ring = neighborhoods[0][2][0];
  assert.ok(locate(neighborhoods, [ring[0] / 1e6, ring[1] / 1e6], 1)?.approximate);
  assert.ok(locate(neighborhoods, [-87.6775, 41.9097], 150)?.approximate);
  assert.equal(locate(neighborhoods, [-87.6775, 41.9097], 5)?.approximate, false);
});
