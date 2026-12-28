// 사료 주문 화면 캐시: 새 화면을 먼저 받아 보고, 1.2초 안에 안 오면 저장해 둔 화면을 바로 엶(새 화면은 다음에)
const SHELL = 'saryo-shell-v3';
const FILES = ['./', './index.html', './admin.html', './voice.html', './style.css', './common.js', './config.js', './icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('saryo-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 주문 서버 요청은 건드리지 않음
  const net = fetch(e.request).then(async res => {
    if (res.ok) { const copy = res.clone(); await caches.open(SHELL).then(c => c.put(url.origin + url.pathname, copy)); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(url.origin + url.pathname, { cacheName: SHELL });
    if (!saved) return net;
    const slow = new Promise(r => setTimeout(r, 1200, saved));
    return Promise.race([net.catch(() => saved), slow]);
  })());
});
