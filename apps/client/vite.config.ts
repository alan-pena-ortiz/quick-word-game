import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/** Short commit of this build: Vercel provides it; locally and in CI we ask git. */
function buildCommit(): string {
  const fromEnv = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

const builtAt = new Date();

/** Calendar version from the build date (UTC), e.g. 2026.12.13: nobody has to bump it. */
const calendarVersion = [
  builtAt.getUTCFullYear(),
  String(builtAt.getUTCMonth() + 1).padStart(2, '0'),
  String(builtAt.getUTCDate()).padStart(2, '0'),
].join('.');

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(calendarVersion),
    __APP_COMMIT__: JSON.stringify(buildCommit()),
    __APP_BUILT_AT__: JSON.stringify(builtAt.toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon-48.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Quick Word Game',
        short_name: 'Quick Word',
        description: 'Elige una letra para tu amigo y escribe una palabra en 3 segundos.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#1B1033',
        background_color: '#1B1033',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Only the static shell is precached; the game itself needs the network.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/socket\.io/, /^\/health/],
        // No runtime caching: socket.io and /health live on another origin and must never be cached.
        runtimeCaching: [],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
