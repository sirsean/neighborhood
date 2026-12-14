import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 390, height: 844 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    permissions: ['geolocation'],
    geolocation: { longitude: -87.6775, latitude: 41.9097, accuracy: 5 },
  },
  webServer: {
    command: 'npm run preview -- --bypass-lock',
    url: 'http://127.0.0.1:4173',
    timeout: 15000,
  },
});
