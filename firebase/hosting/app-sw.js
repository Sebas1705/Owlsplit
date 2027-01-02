// The web app's service worker (docs/designs/2027-01-01-web-app.md): keeps the shell so /app opens
// without a network. Network first, so a deployment is picked up on the next load. Data never goes
// through here: Firestore has its own cache, and /__/ (sign-in) and the Google APIs are left alone.
const CACHE = 'owlsplit-app-v2';
const SDK = 'https://www.gstatic.com/firebasejs/12.19.0';

const SHELL = [
  '/app',
  '/app.css',
  '/brand.css',
  '/favicon.svg',
  '/app.webmanifest',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/fonts/inter-regular.ttf',
  '/fonts/inter-medium.ttf',
  '/fonts/inter-semibold.ttf',
  '/fonts/inter-bold.ttf',
  '/js/money.js',
  '/js/payloads.js',
  '/js/app/firebase.js',
  '/js/app/model.js',
  '/js/app/store.js',
  '/js/app/auth.js',
  '/js/app/i18n.js',
  '/js/app/main.js',
  '/js/app/ui/icons.js',
  '/js/app/ui/common.js',
  '/js/app/ui/account.js',
  '/js/app/ui/home.js',
  '/js/app/ui/groups.js',
  '/js/app/ui/ledger.js',
  '/js/app/ui/expense.js',
  `${SDK}/firebase-app.js`,
  `${SDK}/firebase-app-check.js`,
  `${SDK}/firebase-auth.js`,
  `${SDK}/firebase-firestore.js`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('owlsplit-app-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

/** What may be kept: this site's files (not /__/) and the SDK and fonts it loads. */
function kept(url) {
  if (url.origin === self.location.origin) return !url.pathname.startsWith('/__/');
  return url.href.startsWith(SDK) || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !kept(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    } catch (error) {
      // Every route of the app is the same page (they are in the hash).
      const saved = await cache.match(event.request, { ignoreSearch: event.request.mode === 'navigate', ignoreVary: true });
      if (saved) return saved;
      throw error;
    }
  })());
});
