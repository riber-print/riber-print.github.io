/* RIBER PRINT — service worker único do site (ERP e página do cliente).
   1) Avisos do pedido no celular do cliente (Web Push).
   2) Páginas sempre atualizadas: toda abertura busca a versão mais nova no servidor
      (revalida com ETag, então só baixa de novo quando mudou). Sem internet, abre a última cópia. */
const CACHE_PAG = 'rp-paginas-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('rp-paginas-') && k !== CACHE_PAG) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return; // só as páginas; dados (Supabase) nunca passam por aqui
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const resp = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'follow' });
      if (resp.ok) { const c = await caches.open(CACHE_PAG); c.put(url.pathname, resp.clone()).catch(() => {}); }
      return resp;
    } catch (_) {
      const c = await caches.open(CACHE_PAG);
      const salvo = await c.match(url.pathname) || (url.pathname.endsWith('/') ? await c.match(url.pathname + 'index.html') : null);
      if (salvo) return salvo;
      return new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px system-ui;padding:40px 20px;text-align:center;background:#0b0b0d;color:#f4f4f5"><h2>Sem internet</h2><p>Conecte o celular e toque para tentar de novo.</p><button onclick="location.reload()" style="font:inherit;padding:12px 20px;border-radius:10px;border:0">Tentar de novo</button>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'RIBER PRINT', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'RIBER PRINT';
  const opts = {
    body: d.body || 'Seu pedido foi atualizado.',
    icon: 'icone-192.png',
    badge: 'badge-96.png',
    tag: d.tag || 'pedido',
    renotify: true,
    vibrate: [90, 50, 90, 50, 90, 50, 320], // "assinatura" de vibração da RIBER PRINT
    data: { url: d.url || 'acompanhar.html' },
  };
  e.waitUntil((async () => {
    await self.registration.showNotification(title, opts);
    // se a página do pedido estiver aberta, ela toca o som da RIBER PRINT e se atualiza
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cs.forEach((c) => c.postMessage({ tipo: 'push', etapa: d.etapa || '', title, body: opts.body }));
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || 'acompanhar.html', self.location.href).href;
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = cs.find((x) => x.url === url) || cs.find((x) => x.url.includes('acompanhar'));
    if (c) { await c.focus(); if (c.url !== url && 'navigate' in c) return c.navigate(url); return; }
    return self.clients.openWindow(url);
  })());
});
