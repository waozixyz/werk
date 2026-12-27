// The packager supplies the exact shell, runtime and installation metadata.
const scope = self.registration.scope;
const prefix = `werkzeug:${scope}:`;
const current = prefix + version;
const urls = new Set(Object.keys(assets).map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  // addAll commits the set atomically. Keep the previous worker active until
  // its last tab closes so its shell and worker scripts stay together.
  const requests = Object.entries(assets).map(([path, integrity]) => {
    // Only runtime URLs include the build hash. Reuse their fresh preload responses
    // while checking every byte against the manifest, including on first install.
    const cache = path.startsWith('runtime/') ? 'default' : 'no-cache';
    return new Request(new URL(path, scope), { integrity, cache, credentials: 'omit', redirect: 'error' });
  });
  event.waitUntil(caches.open(current).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => name.startsWith(prefix) && name !== current)
    .map(name => caches.delete(name)))));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    // Launch arguments stay in the address bar for the ZX runtime.
    url.search = '';
    if (url.href === new URL('index.html', scope).href) url.href = scope;
  }
  if (urls.has(url.href)) {
    event.respondWith(caches.match(url.href, { cacheName: current }));
  }
});
