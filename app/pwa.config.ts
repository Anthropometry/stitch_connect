import type { VitePWAOptions } from 'vite-plugin-pwa'

/**
 * PWA settings (AD-03). The service worker precaches only this app's own built files.
 * /api and /media (photos, M2) are never answered from cache. Camera files (/models/) have their own cache (M5).
 * Updates install themselves (autoUpdate): a new version takes over on the next app open and
 * the page reloads once. 'prompt' needed an update button the app never had, so phones kept
 * the first version they saw. Registration is in src/main.tsx (bundled, no inline script: CSP holds).
 */
export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: 'autoUpdate',
  injectRegister: false,
  includeAssets: ['brand/stitch-logo.png', 'brand/stitch-logo-light.png', 'carousel/*.jpg'],
  manifest: {
    name: 'Stitch Connect',
    short_name: 'Stitch Connect',
    description: 'Clients and tailors, together.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any', // owner: allow both upright and sideways (AD-42)
    background_color: '#f6f1ea',
    theme_color: '#39251f',
    // M0 uses the 320 px brand logo; proper 192/512 and maskable icons come before launch (M7).
    icons: [{ src: '/brand/stitch-logo.png', sizes: '320x320', type: 'image/png' }],
  },
  workbox: {
    // jpg included so the welcome carousel photos show even offline on first screen (AD-39).
    globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
    // M5: the camera files are not precached. They download on first camera use into their own
    // cache, then the camera works offline. Each engine version has its own folder, so a cached
    // file never goes stale, and the app checks every file's hash anyway.
    globIgnores: ['models/**'],
    runtimeCaching: [
      {
        urlPattern: ({ url }) => url.pathname.startsWith('/models/'),
        handler: 'CacheFirst',
        options: { cacheName: 'camera-files', expiration: { maxEntries: 12 } },
      },
    ],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /^\/media\//, /^\/models\//],
    // A new version replaces the old one at once, even when the old one was the 'prompt' kind
    // that is already on testers' phones.
    skipWaiting: true,
    clientsClaim: true,
    // M3b: push notifications (public/push-sw.js), added to the generated worker; no custom build.
    importScripts: ['/push-sw.js'],
  },
}
