/* 레츠고! 서비스워커 · 오프라인 캐시 (v1.8.0 — jlpt-bank.js·opic-bank.js 프리캐시 포함)
 * - 앱 화면은 네트워크에서 먼저 받고, 실패하면 캐시로 엽니다(오프라인 대비).
 * - 정적 자산은 캐시 우선, 백그라운드에서 새 버전을 받아 둡니다.
 * - Apps Script 등 외부 도메인 요청은 절대 가로채지 않습니다. (동기화는 network)
 */
var CACHE = 'letsgo-v1.8.0';
var ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-180.png',
  './assets/mascots/chestnut-lv1.png', './assets/mascots/chestnut-lv2.png', './assets/mascots/chestnut-lv3.png', './assets/mascots/chestnut-lv4.png',
  './assets/mascots/cat-lv1.png', './assets/mascots/cat-lv2.png', './assets/mascots/cat-lv3.png', './assets/mascots/cat-lv4.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* 일부 아이콘이 없어도 나머지는 캐시되도록 각각 따로 저장 */
      return Promise.all(ASSETS.map(function (u) {
        return fetch(u, { cache: 'reload' }).then(function (res) {
          if (res && res.ok) return c.put(u, res);
        }).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) { return hit || caches.match('./'); });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
