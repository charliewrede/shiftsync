import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the site from /<repo-name>/. Locally we serve from /.
// The deploy workflow sets BASE_PATH=/shiftsync/.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  // FullCalendar is most of the bundle (~170 kB gzipped total); that's fine for a calendar app.
  build: { chunkSizeWarningLimit: 700 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'ShiftSync',
        short_name: 'ShiftSync',
        description: 'One calendar for all your jobs and errands.',
        theme_color: '#1a73e8',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // A DST-observing zone so daylight-saving edge cases are exercised in CI.
    env: { TZ: 'America/Denver' },
  },
});
