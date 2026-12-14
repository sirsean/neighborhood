import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const files = [
  '/',
  '/skyline.svg',
  '/skyline-32.png',
  '/skyline-180.png',
  '/font-license.txt',
  ...readdirSync('dist/assets').map((name) => '/assets/' + name),
];
const digest = (body) => createHash('sha256').update(body).digest('base64');
const hashes = Object.fromEntries(
  files.map((path) => [
    path,
    'sha256-' + digest(readFileSync('dist' + (path === '/' ? '/index.html' : path))),
  ]),
);
const template = readFileSync('scripts/sw.js', 'utf8');
const version = digest(template + JSON.stringify(hashes));
writeFileSync(
  'dist/sw.js',
  'const version=' +
    JSON.stringify(version) +
    ', files=' +
    JSON.stringify(hashes) +
    ';\n' +
    template,
);
