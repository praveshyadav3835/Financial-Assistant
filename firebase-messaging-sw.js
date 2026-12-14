const SHELL = 'the25th-shell-v2';   // v2 (app v176): saved in cors mode, so the copies pass the page's fingerprint check
const SHELL_HOSTS = ['www.gstatic.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', event => event.waitUntil((async () => {
  try {
    const scope = self.registration.scope, cache = await caches.open(SHELL);
    const page = await fetch(scope, {cache: 'no-cache'});
    if (page.ok) {
      await cache.put(scope, page.clone());
      const urls = [...(await page.text()).matchAll(/(?:src|href)="(https:\/\/(?:www\.gstatic\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com)\/[^"]+)"/g)].map(m => m[1]);
      await Promise.all(urls.map(u => fetch(u, {mode: 'cors'}).then(r => cache.put(u, r)).catch(() => {})));
    }
  } catch (e) { /* offline at install: the copy is saved on the next opening */ }
  self.skipWaiting();
})()));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url), own = u.href.startsWith(self.registration.scope);
  if (!own && !SHELL_HOSTS.includes(u.hostname)) return;   // the server, Google sign-in and the database are never touched
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const page = own && req.mode === 'navigate' && /\/(index\.html)?$/.test(u.pathname);   // the app page itself, whatever follows the ?
    const key = page ? self.registration.scope : req.url.split('#')[0];
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(key, res.clone()).catch(() => {});
      return res;
    } catch (e) {
      const hit = await cache.match(key, {ignoreSearch: own});
      if (hit) return hit;
      throw e;
    }
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => { try { for (const k of await caches.keys()) if (k.startsWith('the25th-shell-') && k !== SHELL) await caches.delete(k); } catch (err) {} await self.clients.claim(); })()));

self.addEventListener('push', event => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = {}; }
  const d = p.data || p || {};
  const title = d.title || 'The 25th';
  const body = d.body || "Today's spends, sorted in 15 sec.";
  const url = d.url || (self.registration.scope + '?rem=' + (d.slot || 'evening') + '&kind=' + (d.kind || 'log'));
  const tellApp = self.clients.matchAll({type: 'window', includeUncontrolled: true})
    .then(list => list.forEach(c => c.postMessage({type: 'rem-push', rid: d.rid || ''}))).catch(() => {});
  event.waitUntil(Promise.all([tellApp, self.registration.showNotification(title, {
    body,
    icon: 'icon-192.png',
    badge: 'badge-rupee.png',
    tag: 'the25th-reminder',          // a newer reminder replaces an older one
    renotify: true,
    data: {url, slot: d.slot || '', kind: d.kind || 'log', rid: d.rid || ''}
  })]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const d = event.notification.data || {};
  const target = new URL(d.url || self.registration.scope, self.registration.scope);
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const mine = all.find(c => c.url.startsWith(self.registration.scope));
    if (mine) {
      mine.postMessage({type: 'rem-open', slot: d.slot, kind: d.kind, rid: d.rid});
      return mine.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
