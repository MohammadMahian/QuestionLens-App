// Lets phones install the admin panel as an app. Every request still goes to the server
// (admin data must always be live), so nothing is cached here.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;display:grid;place-items:center;height:90vh;background:#0f172a;color:#e2e8f0;text-align:center"><div><h2>ইন্টারনেট সংযোগ নেই</h2><p>সংযোগ ফিরলে আবার খুলুন।</p></div>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })))
})
