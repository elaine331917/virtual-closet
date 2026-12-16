import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

/**
 * The version shown in Settings: major.minor from package.json, then the number of commits, so every commit
 * raises it by itself. Without git (or its history), package.json's own version.
 */
function appVersion(): string {
  try {
    const commits = execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
    return `${pkg.version.split('.').slice(0, 2).join('.')}.${commits}`;
  } catch {
    return pkg.version;
  }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Virtual Closet',
        short_name: 'Closet',
        description: 'Your clothes, on your phone.',
        theme_color: '#4a2c1a',
        background_color: '#f3e7d3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        // Fonts too, so the closet's wardrobe labels look right offline.
        globPatterns: ['**/*.{js,wasm,css,html,woff2}'],
      },
      devOptions: { enabled: true },
    }),
  ],
});
