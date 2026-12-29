/* 레츠고! 서비스워커 · 오프라인 캐시 (v1.9.4 — JLPT 세부 카테고리 매핑·2단 필터)
 * - 앱 화면(HTML 내비게이션)과 정적 은행 파일(jlpt-bank.js·opic-bank.js)은 캐시를 먼저 돌려주고,
 *   새 응답은 백그라운드(event.waitUntil)에서 받아 캐시를 갱신합니다(stale-while-revalidate).
 *   느린 지하철 망에서도 흰 화면으로 멈추지 않습니다.
 * - 나머지 정적 자산은 캐시 우선(캐시 이름을 올릴 때 새 버전으로 갱신).
 * - Apps Script 등 외부 도메인 요청은 절대 가로채지 않습니다. (동기화는 network)
 * - v1.9.1: 같은 출처의 다른 앱 캐시를 지우지 않도록 'letsgo-' 접두어 캐시만 정리하고,
 *   핵심 자산 프리캐시가 하나라도 실패하면 install 을 거부해 이전에 잘 동작하던 SW·캐시를 지킵니다.
 * - v1.9.2: 오픽 실전 질문 50개 추가(총 73개) — index.html 만 바뀌어 프리캐시 구성은 그대로입니다.
 * - v1.9.3: 내비게이션·은행 파일을 stale-while-revalidate 로 바꾸고(CACHE letsgo-v1.9.3),
 *   마스커블 512px 아이콘(icon-512-maskable.png)을 프리캐시에 추가했습니다.
 * - v1.9.4: jlpt-bank.js 끝에 JLPT 세부 카테고리 매핑(__JLPT_SUBCAT)을 추가하고 index.html 에
 *   2단 세부 필터·배지·공식 대문제 표를 넣었습니다(CACHE letsgo-v1.9.4). 프리캐시 구성은 그대로입니다.
 */
var CACHE = 'letsgo-v1.9.4';
var ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-512-maskable.png', './icon-180.png',
  './assets/mascots/chestnut-lv1.png', './assets/mascots/chestnut-lv2.png', './assets/mascots/chestnut-lv3.png', './assets/mascots/chestnut-lv4.png',
  './assets/mascots/cat-lv1.png', './assets/mascots/cat-lv2.png', './assets/mascots/cat-lv3.png', './assets/mascots/cat-lv4.png'];
/* 핵심 자산: 하나라도 받지 못하면 새 SW 로 바꾸지 않는다(끊기는 망에서 반쪽 캐시로 교체되지 않게) */
var CORE_ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json'];
/* v1.9.3: 화면(내비게이션)과 이 두 은행 파일은 캐시 우선 + 백그라운드 갱신(stale-while-revalidate) */
var SWR_FILES = ['./jlpt-bank.js', './opic-bank.js'];

function isSwrFile(url) {
  var p = (url && url.pathname) ? url.pathname : '';
  return /\/jlpt-bank\.js$/.test(p) || /\/opic-bank\.js$/.test(p);
}

/* 받은 응답을 캐시에 저장한다. clone 은 본문을 읽기 전에 동기적으로 만든다. */
function storeCache(key, res) {
  if (!res || !res.ok || res.type !== 'basic' || typeof res.clone !== 'function') return Promise.resolve();
  var copy = res.clone();
  return caches.open(CACHE).then(function (c) { return c.put(key, copy); });
}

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
    /* v1.9.3: 내비게이션은 캐시 우선 + 백그라운드 갱신.
     * 캐시가 있으면 바로 보여 주고, 네트워크 응답은 받는 대로 ./index.html 캐시를 갱신한다. */
    var netNav = fetch(req).then(function (res) {
      return storeCache('./index.html', res).then(function () { return res; });
    });
    e.respondWith(
      caches.match('./index.html').then(function (hit) {
        if (hit) {
          e.waitUntil(netNav.catch(function () {}));
          return hit;
        }
        return netNav.catch(function () {
          return caches.match('./').then(function (h) { return h || hit; });
        });
      })
    );
    return;
  }

  if (isSwrFile(url)) {
    /* v1.9.3: jlpt-bank.js·opic-bank.js — 캐시 우선, 받은 응답으로 뒤에서 조용히 갱신 */
    var netBank = fetch(req).then(function (res) {
      return storeCache(req, res).then(function () { return res; });
    });
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) {
          e.waitUntil(netBank.catch(function () {}));
          return hit;
        }
        return netBank;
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
