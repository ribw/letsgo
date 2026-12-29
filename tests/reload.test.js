/* 레츠고! · v1.9.1 재부팅 회귀 테스트
 * dom_env.js → (미리 심어 둔 localStorage) → jlpt-bank.js·opic-bank.js → index.html 인라인 스크립트 → 이 파일
 * __CASE 로 시나리오를 고른다: r1 · r2 · r3 · g1 · pending
 */
var results = [];
function t(name, fn) {
  try { fn(); results.push({ name: name, ok: true }); }
  catch (e) { results.push({ name: name, ok: false, err: String((e && e.message) || e) }); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg ? msg + ' · ' : '') + '기대 ' + JSON.stringify(b) + ' / 실제 ' + JSON.stringify(a));
}
function yes(c, msg) { if (!c) throw new Error(msg || '참이어야 함'); }
function all(node, pred, out) {
  out = out || [];
  if (!node) return out;
  if (pred(node)) out.push(node);
  (node.children || []).forEach(function (c) { all(c, pred, out); });
  return out;
}
function textOf(n) {
  if (!n) return '';
  var s = n.textContent || '';
  (n.children || []).forEach(function (c) { s += ' ' + textOf(c); });
  return s;
}
function viewText() { return textOf(__els['view']); }
function buttons() { return all(__els['view'], function (n) { return n.tagName === 'BUTTON'; }); }
function clickBtn(part, exact) {
  var hits = buttons().filter(function (b) {
    var tx = textOf(b).trim();
    return exact ? tx === part : tx.indexOf(part) >= 0;
  });
  yes(hits.length > 0, '버튼을 찾지 못함: ' + part);
  hits[0].click();
}
function p2(n) { return n < 10 ? '0' + n : '' + n; }
function kstToday() {
  var d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
}
function toDays(ymd) {
  var p = ymd.split('-');
  return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
}

/* 동기 Promise + 가짜 fetch 응답 (dom.test.js 의 MiniPromise 와 같은 방식) */
function SyncPromise(exec) {
  this.state = 'pending'; this.val = undefined; this.cbs = [];
  if (exec) {
    var self = this;
    exec(function (v) { self._settle(false, v); }, function (e) { self._settle(true, e); });
  }
}
SyncPromise.prototype._settle = function (rej, v) {
  if (this.state !== 'pending') return;
  if (!rej && v && typeof v.then === 'function') {
    var self = this;
    v.then(function (x) { self._settle(false, x); }, function (e) { self._settle(true, e); });
    return;
  }
  this.state = rej ? 'rej' : 'res'; this.val = v;
  var cbs = this.cbs; this.cbs = [];
  cbs.forEach(function (cb) { cb(); });
};
SyncPromise.prototype.then = function (onF, onR) {
  var self = this;
  return new SyncPromise(function (res, rej) {
    function run() {
      try {
        if (self.state === 'res') {
          if (typeof onF === 'function') res(onF(self.val)); else res(self.val);
        } else {
          if (typeof onR === 'function') res(onR(self.val)); else rej(self.val);
        }
      } catch (e) { rej(e); }
    }
    if (self.state === 'pending') self.cbs.push(run); else run();
  });
};
SyncPromise.prototype.catch = function (onR) { return this.then(null, onR); };
function resolvedSP(v) { return new SyncPromise(function (res) { res(v); }); }
function rejectedSP(e) { return new SyncPromise(function (res, rej) { rej(e); }); }
function okResponse(obj) {
  return {
    ok: true, status: 200,
    headers: { get: function (k) { return String(k).toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : ''; } },
    text: function () { return resolvedSP(JSON.stringify(obj)); }
  };
}

if (__CASE === 'r1') {
  t('R1 재부팅: 4자리 문항 jl1022 SRS 기록이 다시 열어도 남는다', function () {
    __els['tabOpic'].click(); /* ui.langTrack='jlpt' → JLPT 화면 */
    yes(!!__els['jlptProgTotalNum'], 'JLPT 진행 카드 표시');
    yes(__els['jlptProgTotalNum'].textContent.indexOf('N2 전체 1 / 798') === 0, 'N2 알겠음 1/798: ' + __els['jlptProgTotalNum'].textContent);
  });
}

if (__CASE === 'r2') {
  t('R2 재부팅: 파트너 B JLPT 목표 띠 D-day 는 설정값 2027-12-05 (예상)', function () {
    __els['tabOpic'].click();
    var left = toDays('2027-12-05') - toDays(kstToday());
    var exp = 'D-' + left + ' (예상)';
    yes(!!__els['jlptGoalDday'], '목표 띠 D-day 표시');
    eq(__els['jlptGoalDday'].textContent, exp, '목표 띠 D-day');
    clickBtn('실전 도구', true);
    yes(viewText().indexOf('내 시험일 2027.12.05') >= 0 && viewText().indexOf(exp) >= 0, '시험 정보 D-day 연동: ' + viewText().slice(0, 240));
  });
}

if (__CASE === 'r3') {
  t('R3 재부팅: 새 설정의 "이 기기에서 기억" 기본값 ON + 오프라인 안내', function () {
    __els['tabSet'].click();
    yes(!!__els['remember'] && __els['remember'].checked === true, '체크박스 기본 ON');
    yes(!!__els['rememberNote'] && textOf(__els['rememberNote']).indexOf('오프라인') >= 0, '오프라인 안내 문구');
    yes(viewText().indexOf('오프라인 학습에도 필요') >= 0, '라벨에 오프라인 필요 표시');
  });
}

if (__CASE === 'g1') {
  t('G1: PIN 해제(absorb) 때 오프라인 대기 변경이 서버 상태로 덮이지 않고 rebase 후 저장된다', function () {
    eq(__els['lock'].hidden, false, 'boot 직후 PIN 잠금 화면');
    var td = kstToday();
    var serverState = { rev: 5, days: {} };
    serverState.days[td] = { a: { o: 1 } }; /* 서버에는 오프라인 변경(c)이 없는 구버전 */
    var latest = serverState;
    var sent = [];
    fetch = function (url, opt) {
      var body = JSON.parse(opt.body);
      sent.push(body);
      if (body.action === 'auth') return resolvedSP(okResponse({ ok: true, pin_set: true, state: latest, rev: latest.rev }));
      if (body.action === 'save_state') {
        var st = JSON.parse(JSON.stringify(body.state));
        st.rev = 6;
        latest = st;
        return resolvedSP(okResponse({ ok: true, rev: 6, state: st }));
      }
      if (body.action === 'get_state') return resolvedSP(okResponse({ ok: true, pin_set: true, rev: latest.rev, state: latest }));
      return resolvedSP(okResponse({ ok: true }));
    };
    var pad = __els['lockPad'].children;
    ['1', '2', '3', '4'].forEach(function (d) {
      pad.filter(function (x) { return x.textContent === d; })[0].click();
    });
    eq(__els['lock'].hidden, true, 'PIN 해제');
    var save = sent.filter(function (b) { return b.action === 'save_state'; })[0];
    yes(!!save, 'save_state 전송');
    eq(save.baseRev, 5, 'baseRev = 서버 rev');
    eq(save.state.days[td].a.c, 1, '오프라인 대기 변경(c)이 rebase 되어 저장됨');
    eq(save.state.days[td].a.o, 1, '서버의 기존 기록(o)도 유지');
    var saved = JSON.parse(localStorage.getItem('letsgo.state.v1') || '{}');
    eq(saved.days[td].a.c, 1, '기기에도 오프라인 변경 저장');
    eq((JSON.parse(localStorage.getItem('letsgo.pending.v1') || '[]')).length, 0, '대기 큐 비움');
  });
}

if (__CASE === 'pending') {
  t('인스: 오프라인에서 변경이 대기하면 상태줄에 "대기 N건" 을 표시한다', function () {
    /* boot 의 refresh 실패 → 연결 실패 문구 */
    yes(__els['syncLine'].textContent.indexOf('연결 실패') >= 0, 'boot 연결 실패 문구: ' + __els['syncLine'].textContent);
    /* fetch 는 dom_env 기본(Promise.reject) → mutate 후 flush 실패 */
    clickBtn('오늘의 어학');
    yes(__els['syncLine'].textContent.indexOf('대기 1건') >= 0, '대기 1건 표시: ' + __els['syncLine'].textContent);
    eq(JSON.parse(localStorage.getItem('letsgo.pending.v1') || '[]').length, 1, 'pending 1건 저장');
  });
}

/* ==========================================================================
 * v1.9.3 마무리 패치 회귀 테스트
 * ========================================================================== */

if (__CASE === 'lock1') {
  t('v1.9.3 L1: \'지금 잠그기\' 플래그가 있으면 토큰이 있어도 PIN 화면을 먼저 보여 주고, 정상 PIN 해제 때 플래그를 지운다', function () {
    eq(__els['lock'].hidden, false, 'boot 직후 PIN 잠금 화면(토큰이 있어도 우선)');
    eq(localStorage.getItem('letsgo.locked.v1'), '1', '영구 잠금 플래그 유지');
    var sent = [];
    fetch = function (url, opt) {
      var body = JSON.parse(opt.body);
      sent.push(body);
      if (body.action === 'auth') return resolvedSP(okResponse({ ok: true, pin_set: true, state: { rev: 1 }, rev: 1 }));
      if (body.action === 'get_state') return resolvedSP(okResponse({ ok: true, pin_set: true, rev: 1, state: { rev: 1 } }));
      return resolvedSP(okResponse({ ok: true }));
    };
    var pad = __els['lockPad'].children;
    ['1', '2', '3', '4'].forEach(function (d) {
      pad.filter(function (x) { return x.textContent === d; })[0].click();
    });
    eq(__els['lock'].hidden, true, 'PIN 해제 후 잠금 화면 닫힘');
    eq(localStorage.getItem('letsgo.locked.v1'), null, '정상 PIN 해제 시 영구 잠금 플래그 삭제');
    var auth = sent.filter(function (b) { return b.action === 'auth'; })[0];
    yes(!!auth && auth.pin === '1234', 'PIN 1234 서버 확인 요청');
  });
}

if (__CASE === 'lock2') {
  t('v1.9.3 L2: 플래그가 없으면 기존처럼 토큰으로 열리고, \'지금 잠그기\'를 누르면 letsgo.locked.v1 이 저장된다', function () {
    eq(__els['lock'].hidden, true, '플래그 없음 → 저장된 토큰으로 바로 열림(기존 동작 보존)');
    eq(localStorage.getItem('letsgo.locked.v1'), null, '처음에는 잠금 플래그 없음');
    __els['tabSet'].click();
    clickBtn('지금 잠그기', true);
    eq(__els['lock'].hidden, false, '지금 잠그기 → 잠금 화면');
    eq(localStorage.getItem('letsgo.locked.v1'), '1', 'letsgo.locked.v1 저장');
  });
}

if (__CASE === 'lock3') {
  t('v1.9.3 L3: 백그라운드 3분 뒤 자동 재잠금도 영구 잠금 플래그를 남긴다', function () {
    eq(__els['lock'].hidden, true, 'boot 직후 열림');
    eq(localStorage.getItem('letsgo.locked.v1'), null, '플래그 없음');
    document.hidden = true; __docEv['visibilitychange'].forEach(function (f) { f(); });
    __now += 4 * 60 * 1000;
    document.hidden = false; __docEv['visibilitychange'].forEach(function (f) { f(); });
    eq(__els['lock'].hidden, false, '4분 뒤 복귀 → 재잠금');
    eq(localStorage.getItem('letsgo.locked.v1'), '1', '자동 재잠금도 플래그 저장');
  });
}

if (__CASE === 'install1') {
  t('v1.9.3 I1: 안드로이드 첫 실행 한 줄 배너 — Chrome 메뉴 안내·닫기 기억·설정 카드 안내', function () {
    eq(__els['installBanner'].hidden, false, '첫 실행 배너 표시');
    yes(textOf(__els['installBannerText']).indexOf('홈 화면에 추가') >= 0 && textOf(__els['installBannerText']).indexOf('Chrome') >= 0, 'Android 안내 문구: ' + textOf(__els['installBannerText']));
    eq(__els['installBannerGo'].hidden, true, 'beforeinstallprompt 전에는 추가 버튼 숨김');
    __els['tabSet'].click();
    var v = viewText();
    yes(v.indexOf('홈 화면에 추가') >= 0 && v.indexOf('Chrome 오른쪽 위') >= 0 && v.indexOf('Safari 하단 공유 버튼 → 홈 화면에 추가') >= 0, '설정 카드에 Android·iPhone 안내');
    __els['installBannerClose'].click();
    eq(__els['installBanner'].hidden, true, '닫기 → 배너 숨김');
    eq(localStorage.getItem('letsgo.install.v1'), '1', '닫기 기억(letsgo.install.v1)');
  });
}

if (__CASE === 'install2') {
  t('v1.9.3 I2: iOS 는 공유 → 홈 화면에 추가를 안내하고, beforeinstallprompt 가 오면 추가 버튼·설치 창을 연결한다', function () {
    eq(__els['installBanner'].hidden, false, '배너 표시');
    yes(textOf(__els['installBannerText']).indexOf('공유 → 홈 화면에 추가') >= 0, 'iOS 안내 문구: ' + textOf(__els['installBannerText']));
    __els['tabSet'].click();
    yes(viewText().indexOf('iPhone') >= 0 && viewText().indexOf('Safari 하단 공유 버튼 → 홈 화면에 추가') >= 0, '설정 카드 iPhone 안내');
    var prompted = 0;
    var evt = {
      prevented: false, preventDefault: function () { evt.prevented = true; },
      prompt: function () { prompted++; },
      userChoice: { then: function (cb) { cb({ outcome: 'accepted' }); return { catch: function () {} }; }, catch: function () {} }
    };
    (__winEv['beforeinstallprompt'] || []).forEach(function (f) { f(evt); });
    eq(evt.prevented, true, 'beforeinstallprompt preventDefault');
    eq(__els['installBannerGo'].hidden, false, '배너 추가 버튼 표시');
    var addBtn = buttons().filter(function (b) { return textOf(b).trim() === '홈 화면에 추가'; })[0];
    yes(!!addBtn, '설정 카드에 홈 화면에 추가 버튼');
    addBtn.click();
    eq(prompted, 1, '설치 창 prompt() 호출');
    eq(__els['installBanner'].hidden, true, '설치 수락 → 배너 숨김');
  });
}

if (__CASE === 'install3') {
  t('v1.9.3 I3: 이미 홈 화면(standalone)에서 열면 배너를 숨기고 설정에 설치됨으로 표시한다', function () {
    eq(__els['installBanner'].hidden, true, 'standalone → 배너 숨김');
    __els['tabSet'].click();
    var v = viewText();
    yes(v.indexOf('이미 홈 화면에서 앱처럼 열고 있어요') >= 0 && v.indexOf('설치됨') >= 0, '설정 카드 설치됨 표시');
  });
}

if (__CASE === 'wake1') {
  t('v1.9.3 W1: 홈트 타이머 시작 시 화면 잠금 요청(screen), 일시정지·숨김·종료 때 해제, 복귀 시 재요청', function () {
    eq(window.__wl.req, 0, 'boot 직후에는 요청 없음');
    __els['tabWork'].click();
    clickBtn('타이머 시작', true);
    eq(window.__wl.req, 1, '타이머 시작 → wakeLock.request 1회');
    eq(window.__wl.type, 'screen', 'screen 잠금 요청');
    __now += 5000;
    clickBtn('일시정지', true);
    eq(window.__wl.rel, 1, '일시정지 → 해제');
    clickBtn('이어서', true);
    eq(window.__wl.req, 2, '이어서 → 재요청');
    document.hidden = true; __docEv['visibilitychange'].forEach(function (f) { f(); });
    eq(window.__wl.rel, 2, '탭 숨김 → 해제');
    document.hidden = false; __docEv['visibilitychange'].forEach(function (f) { f(); });
    eq(window.__wl.req, 3, '탭 복귀(타이머 진행 중) → 재요청');
    __now += 60 * 60 * 1000;
    __runIntervals();
    eq(window.__wl.rel, 3, '타이머 종료 → 해제');
    eq(window.__wl.req, 3, '종료 뒤에는 새 요청 없음');
    yes(__els['toast'].textContent.indexOf('홈트 타이머 종료') >= 0, '타이머 종료 안내');
  });
}

if (__CASE === 'wake2') {
  t('v1.9.3 W2: Wake Lock 미지원 브라우저에서도 타이머는 그대로 동작하고 오류가 없다', function () {
    yes(!navigator.wakeLock, '테스트 환경에는 wakeLock 없음');
    __els['tabWork'].click();
    clickBtn('타이머 시작', true);
    yes(!!__els['homeTimer'], '타이머 정상 표시');
    __now += 5000;
    clickBtn('일시정지', true);
    yes(viewText().indexOf('이어서') >= 0, '일시정지 후 이어서 버튼');
  });
}
