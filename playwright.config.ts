import { defineConfig, devices } from '@playwright/test';

// Must match the client default VITE_SERVER_URL (http://localhost:3001).
const SERVER_PORT = 3001;
const CLIENT_PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${CLIENT_PORT}`,
    trace: 'off',
    ...devices['Pixel 7'],
  },
  webServer: [
    {
      command: 'node apps/server/dist/index.js',
      url: `http://localhost:${SERVER_PORT}/health`,
      env: { PORT: String(SERVER_PORT), CORS_ORIGIN: `http://localhost:${CLIENT_PORT}` },
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @qwg/client exec vite preview --port ${CLIENT_PORT} --strictPort`,
      url: `http://localhost:${CLIENT_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
