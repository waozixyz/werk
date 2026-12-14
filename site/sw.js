// Retire the former canvas app's caching worker without touching user data.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) =>
  event.waitUntil(self.registration.unregister())
);
