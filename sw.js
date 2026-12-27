/* 레츠고! 서비스워커 · 오프라인 캐시 (v1.9.2 — jlpt-bank.js·opic-bank.js 프리캐시 포함)
 * - 앱 화면은 네트워크에서 먼저 받고, 실패하면 캐시로 엽니다(오프라인 대비).
 * - 정적 자산은 캐시 우선(캐시 이름을 올릴 때 새 버전으로 갱신).
 * - Apps Script 등 외부 도메인 요청은 절대 가로채지 않습니다. (동기화는 network)
 * - v1.9.1: 같은 출처의 다른 앱 캐시를 지우지 않도록 'letsgo-' 접두어 캐시만 정리하고,
 *   핵심 자산 프리캐시가 하나라도 실패하면 install 을 거부해 이전에 잘 동작하던 SW·캐시를 지킵니다.
 * - v1.9.2: 오픽 실전 질문 50개 추가(총 73개) — index.html 만 바뀌어 프리캐시 구성은 그대로입니다.
 */
var CACHE = 'letsgo-v1.9.2';
var ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-180.png',
  './assets/mascots/chestnut-lv1.png', './assets/mascots/chestnut-lv2.png', './assets/mascots/chestnut-lv3.png', './assets/mascots/chestnut-lv4.png',
  './assets/mascots/cat-lv1.png', './assets/mascots/cat-lv2.png', './assets/mascots/cat-lv3.png', './assets/mascots/cat-lv4.png'];
/* 핵심 자산: 하나라도 받지 못하면 새 SW 로 바꾸지 않는다(끊기는 망에서 반쪽 캐시로 교체되지 않게) */
var CORE_ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* 핵심이 아닌 아이콘은 없어도 나머지는 캐시되도록 각각 따로 저장하지만,
       * 핵심 자산 실패는 그대로 throw 해 install 자체를 실패시킨다. */
      return Promise.all(ASSETS.map(function (u) {
        var core = CORE_ASSETS.indexOf(u) >= 0;
        return fetch(u, { cache: 'reload' }).then(function (res) {
          if (res && res.ok) return c.put(u, res);
          if (core) throw new Error('core asset failed: ' + u + ' (' + (res ? res.status : 'no response') + ')');
        }).catch(function (err) {
          if (core) throw err;
        });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        /* 같은 출처(ribw.github.io)의 다른 앱 캐시는 건드리지 않고 레츠고 캐시만 정리한다 */
        if (k !== CACHE && k.indexOf('letsgo-') === 0) return caches.delete(k);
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
