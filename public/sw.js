// 오프라인 캐시(호스팅 환경에서만 동작. 미리보기 아티팩트에서는 서비스워커가 차단됨)
const C = 'golfmate-v3';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(['./', './index.html']))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // 앱 자체 파일만 캐시: 함께하기 서버(실시간 스트림)·외부 요청은 건드리지 않음
  if (new URL(e.request.url).origin !== self.location.origin) return;
  if ((e.request.headers.get('accept') || '').includes('text/event-stream')) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
});
