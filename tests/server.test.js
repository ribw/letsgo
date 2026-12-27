/* 레츠고! · Apps Script 서버 로직 테스트 (Google 서비스 목킹)
 * 러너가 apps_script.gs 를 이 파일보다 먼저 평가합니다.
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
function no(c, msg) { if (c) throw new Error(msg || '거짓이어야 함'); }

/* ---------- Google 서비스 목킹 ---------- */
var __props = {};
var __lockOk = true;
var __uuid = 0;

var PropertiesService = {
  getScriptProperties: function () {
    return {
      getProperty: function (k) { return Object.prototype.hasOwnProperty.call(__props, k) ? __props[k] : null; },
      setProperty: function (k, v) { __props[k] = String(v); },
      setProperties: function (o) { Object.keys(o).forEach(function (k) { __props[k] = String(o[k]); }); },
      deleteProperty: function (k) { delete __props[k]; },
      getProperties: function () {
        var c = {};
        Object.keys(__props).forEach(function (k) { c[k] = __props[k]; });
        return c;
      }
    };
  }
};
var LockService = {
  getScriptLock: function () {
    return {
      waitLock: function () { if (!__lockOk) throw new Error('lock timeout'); },
      releaseLock: function () {}
    };
  }
};
var ContentService = {
  MimeType: { JSON: 'json', JAVASCRIPT: 'js' },
  createTextOutput: function (txt) {
    return {
      _t: String(txt),
      setMimeType: function () { return this; },
      getContent: function () { return this._t; }
    };
  }
};
function __pad(n) { return n < 10 ? '0' + n : '' + n; }
var Utilities = {
  formatDate: function (d) {
    var n = new Date(d.getTime() + 9 * 3600 * 1000);
    return n.getUTCFullYear() + '-' + __pad(n.getUTCMonth() + 1) + '-' + __pad(n.getUTCDate());
  },
  getUuid: function () { __uuid++; return 'uuid-' + __uuid + '-' + Math.random().toString(16).slice(2, 8); }
};
var Logger = { log: function () {} };

var SETUP = 'TEST-SETUP-KEY-1';
function resetAll() { __props = {}; __lockOk = true; BACKUP_JSON = ''; }
function setSetupKey(k) { __props[SETUP_KEY_KEY] = (k === undefined ? SETUP : k); }
function post(payload) { return JSON.parse(doPost({ postData: { contents: JSON.stringify(payload) } }).getContent()); }
function get(params) { return JSON.parse(doGet({ parameter: params || {} }).getContent()); }
function initPin(pin) {
  if (!__props[SETUP_KEY_KEY]) setSetupKey();
  return post({ action: 'set_pin', new_pin: pin || '1234', issue_token: 1, setup_key: SETUP });
}
function withPin(p) { return Object.assign({ pin: '1234' }, p || {}); }
function kstToday() { return Utilities.formatDate(new Date()); }
function kstTomorrow() {
  var n = new Date(Date.now() + 9 * 3600 * 1000 + 86400000);
  return n.getUTCFullYear() + '-' + __pad(n.getUTCMonth() + 1) + '-' + __pad(n.getUTCDate());
}
function chunkKeys() {
  return Object.keys(__props).filter(function (k) { return /_v\d+_\d+$/.test(k); });
}
function sampleState() {
  var st = emptyState_();
  st.settings.names.a = '테스트A';
  st.days[kstToday()] = { a: { o: 1, c: 1, e: 1 } };
  st.workouts.push({ id: 'w1', who: 'a', date: kstToday(), type: '수영', amount: '1,000m', min: 40, memo: '', created_at: new Date().toISOString() });
  return st;
}

/* ==========================================================================
 *  1. 초기 보안(관리자 코드) · GET 최소화 · PIN
 * ========================================================================== */
t('GET 은 서비스 안내만 돌려주고 상태·인증을 받지 않는다', function () {
  resetAll();
  initPin();
  var r = get({});
  yes(r.ok);
  eq(r.service, 'letsgo');
  eq(r.api, 'post');
  eq(r.state, undefined, 'GET 으로 상태를 내보내지 않는다');
  eq(r.sessionToken, undefined);
  var r2 = get({ token: 'nope', pin: '1234', callback: 'cb' });
  eq(r2.state, undefined, '토큰·PIN 쿼리를 읽지 않는다');
  eq(r2.api, 'post');
});

t('PIN 이 없을 때: 관리자 코드가 없으면 PIN 설정과 상태 접근이 모두 막힌다 (fail-closed)', function () {
  resetAll();
  eq(post({ action: 'set_pin', new_pin: '1234' }).error, 'setup_key_not_configured');
  eq(getPin_(), '', 'PIN 이 만들어지지 않는다');
  var r = post({ action: 'save_state', baseRev: 0, state: sampleState() });
  eq(r.error, 'setup_key_not_configured');
  var g = post({ action: 'get_state' });
  yes(g.ok);
  eq(g.pin_set, false);
  eq(g.setup_required, true);
  eq(g.setup_key_set, false);
  eq(g.state, undefined, '상태를 내보내지 않는다');
  no(!!__props[SETUP_KEY_KEY], '아직 관리자 코드가 설정되지 않음');
});

t('관리자 코드가 설정돼도: PIN 전에는 잘못된 코드로 set_pin·save_state 불가', function () {
  resetAll();
  setSetupKey();
  eq(post({ action: 'set_pin', new_pin: '1234' }).error, 'bad_setup_key');
  eq(post({ action: 'set_pin', new_pin: '1234', setup_key: 'WRONG-CODE-99' }).error, 'bad_setup_key');
  eq(getPin_(), '');
  eq(post({ action: 'save_state', baseRev: 0, state: sampleState(), setup_key: 'WRONG' }).error, 'setup_required');
  eq(Object.keys(__props).filter(function (k) { return k.indexOf('_v') > 0 && k.indexOf('setup') < 0; }).length, 0, '저장된 상태 없음');
  var g = post({ action: 'get_state' });
  yes(g.ok);
  eq(g.setup_required, true);
  eq(g.setup_key_set, true);
  eq(g.state, undefined);
});

t('초기 set_pin: 올바른 관리자 코드가 있어야 하고 4자리 검증·토큰 발급', function () {
  resetAll();
  setSetupKey();
  eq(post({ action: 'set_pin', new_pin: '12', setup_key: SETUP }).error, 'bad_pin');
  eq(post({ action: 'set_pin', new_pin: '1234', setup_key: 'WRONG' }).error, 'bad_setup_key');
  eq(getPin_(), '');
  var ok = post({ action: 'set_pin', new_pin: '1234', issue_token: 1, setup_key: SETUP });
  yes(ok.ok);
  eq(ok.pin_set, true);
  yes(ok.sessionToken && ok.sessionToken.length > 10);
  eq(post({ action: 'set_pin', new_pin: '5678' }).error, 'pin_required', '이미 PIN 이 있으면 관리자 코드만으로는 못 바꾼다');
});

t('set_pin: new_pin 필드가 없으면 PIN 을 지우지 않고 bad_request', function () {
  resetAll();
  initPin();
  eq(post({ action: 'set_pin', pin: '1234' }).error, 'bad_request');
  eq(getPin_(), '1234', 'PIN 유지');
});

t('PIN 이 있으면 get_state 는 PIN·토큰을 POST 본문으로 요구한다', function () {
  resetAll();
  var tok = initPin().sessionToken;
  eq(post({ action: 'get_state' }).error, 'pin_required');
  eq(post({ action: 'get_state', pin: '0000' }).error, 'pin_required');
  var withToken = post({ action: 'get_state', token: tok });
  yes(withToken.ok);
  eq(withToken.pin_set, true);
  eq(withToken.state.settings.names.a, '파트너 A');
  var withPin = post({ action: 'get_state', pin: '1234' });
  yes(withPin.ok);
  eq(withPin.state.settings.dd.a.joju, '2027-03-13');
});

t('GET 에 토큰·PIN 을 실어도 인증되지 않는다', function () {
  resetAll();
  var tok = initPin().sessionToken;
  eq(get({ token: tok }).state, undefined);
  eq(get({ pin: '1234' }).state, undefined);
  eq(get({ token: tok, pin: '1234' }).sessionToken, undefined);
});

t('auth: 틀린 PIN 5회 → 5분 잠금(429)', function () {
  resetAll();
  initPin();
  var r1 = post({ action: 'auth', pin: '0000' });
  eq(r1.remaining, 4);
  post({ action: 'auth', pin: '0000' });
  post({ action: 'auth', pin: '0000' });
  post({ action: 'auth', pin: '0000' });
  var r5 = post({ action: 'auth', pin: '0000' });
  eq(r5.error, 'pin_locked');
  eq(r5.status, 429);
  var r6 = post({ action: 'auth', pin: '1234' });
  eq(r6.error, 'pin_locked', '잠금 중에는 맞는 PIN 도 막힌다');
  resetPinLock();
  eq(post({ action: 'auth', pin: '1234' }).ok, true);
});

t('auth: 성공하면 실패 횟수 초기화', function () {
  resetAll();
  initPin();
  post({ action: 'auth', pin: '0000' });
  post({ action: 'auth', pin: '1234' });
  eq(post({ action: 'auth', pin: '0000' }).remaining, 4);
});

t('무효 토큰만 온 요청은 실패 횟수를 쓰지 않는다', function () {
  resetAll();
  initPin();
  var r = post({ action: 'auth', token: 'nope' });
  eq(r.error, 'pin_required');
  eq(r.stale_token, true);
  eq(r.remaining, 5);
});

t('PIN 변경: 기존 PIN 필요 · 기존 토큰 폐기 · 새 PIN 으로 로그인', function () {
  resetAll();
  var oldTok = initPin().sessionToken;
  eq(post({ action: 'set_pin', new_pin: '9999' }).error, 'pin_required');
  eq(post({ action: 'set_pin', pin: '0000', new_pin: '9999' }).error, 'pin_required');
  var ok = post({ action: 'set_pin', pin: '1234', new_pin: '9999', issue_token: 1 });
  yes(ok.ok);
  yes(ok.sessionToken && ok.sessionToken !== oldTok);
  eq(post({ action: 'get_state', token: oldTok }).error, 'pin_required', '이전 기기 토큰 폐기');
  eq(post({ action: 'get_state', token: ok.sessionToken }).ok, true);
  eq(post({ action: 'auth', pin: '9999' }).ok, true);
  eq(post({ action: 'auth', pin: '1234' }).ok, false);
});

t('PIN 해제: 즉시 잠금 상태로 돌아가고 다시 만들려면 관리자 코드가 필요', function () {
  resetAll();
  initPin();
  var r = post({ action: 'set_pin', pin: '1234', new_pin: '' });
  yes(r.ok);
  eq(r.pin_set, false);
  var g = post({ action: 'get_state' });
  yes(g.ok);
  eq(g.setup_required, true);
  eq(g.state, undefined, 'PIN 없는 서버는 상태를 열지 않는다');
  eq(post({ action: 'set_pin', new_pin: '1234' }).error, 'bad_setup_key');
  var again = post({ action: 'set_pin', new_pin: '1234', setup_key: SETUP });
  yes(again.ok);
});

t('issueSetupKey: 12자리 코드를 만들어 스크립트 속성에 저장', function () {
  resetAll();
  var msg = issueSetupKey();
  yes(msg.indexOf('코드: ') >= 0);
  var key = getSetupKey_();
  eq(key.length, 12);
  yes(msg.indexOf(key) >= 0);
  var r = post({ action: 'set_pin', new_pin: '1234', setup_key: key });
  yes(r.ok, '방금 만든 코드로 설정 가능');
});

/* ==========================================================================
 *  2. 저장 · rev 충돌 · 검증
 * ========================================================================== */
t('save_state: PIN 없이는 거부, PIN 과 함께 rev 증가·저장', function () {
  resetAll();
  var st = sampleState();
  eq(post({ action: 'save_state', baseRev: 0, state: st }).error, 'setup_key_not_configured');
  setSetupKey();
  eq(post({ action: 'save_state', baseRev: 0, state: st }).error, 'setup_required');
  initPin();
  eq(post({ action: 'save_state', baseRev: 0, state: st }).error, 'pin_required');
  var r = post(withPin({ action: 'save_state', baseRev: 0, state: st }));
  yes(r.ok);
  eq(r.rev, 1);
  var r2 = post(withPin({ action: 'save_state', baseRev: 1, state: st }));
  eq(r2.rev, 2);
  var pulled = post({ action: 'get_state', pin: '1234' });
  eq(pulled.rev, 2);
  eq(pulled.state.settings.names.a, '테스트A');
});

t('save_state: 오래된 baseRev 는 conflict + 최신 상태', function () {
  resetAll();
  initPin();
  var st = sampleState();
  post(withPin({ action: 'save_state', baseRev: 0, state: st }));
  st.settings.names.b = '새이름';
  post(withPin({ action: 'save_state', baseRev: 1, state: st }));
  var stale = emptyState_();
  stale.settings.names.a = '옛기기';
  var r = post(withPin({ action: 'save_state', baseRev: 1, state: stale }));
  eq(r.error, 'conflict');
  eq(r.rev, 2);
  eq(r.state.settings.names.b, '새이름', '최신 상태를 돌려준다');
});

t('save_state: 오늘 이후 기록은 거부', function () {
  resetAll();
  initPin();
  var st = emptyState_();
  st.days[kstTomorrow()] = { a: { o: 1 } };
  var r = post(withPin({ action: 'save_state', baseRev: 0, state: st }));
  eq(r.error, 'future_date_not_allowed');
  var st2 = emptyState_();
  st2.workouts.push({ who: 'a', date: kstTomorrow(), type: '러닝' });
  eq(post(withPin({ action: 'save_state', baseRev: 0, state: st2 })).error, 'future_date_not_allowed');
  var st3 = emptyState_();
  st3.mocks.push({ who: 'a', d: kstTomorrow(), ids: ['ck1', 'ck2', 'ck3'], ok: 1 });
  eq(post(withPin({ action: 'save_state', baseRev: 0, state: st3 })).error, 'future_date_not_allowed');
});

t('save_state: 100KB 안전선 초과는 too_large', function () {
  resetAll();
  initPin();
  var st = emptyState_();
  var ymd;
  for (var i = 0; i < 800; i++) {
    ymd = '2024-01-01';
    var d = new Date(Date.UTC(2024, 0, 1) + i * 86400000);
    ymd = d.getUTCFullYear() + '-' + __pad(d.getUTCMonth() + 1) + '-' + __pad(d.getUTCDate());
    st.days[ymd] = {
      a: { o: 1, c: 1, e: 1, t: '수영', m: '아주 긴 메모를 넣어 용량을 키웁니다 정말로 길게 길게' },
      b: { o: 1, c: 1, e: 1, t: '러닝', m: '아주 긴 메모를 넣어 용량을 키웁니다 정말로 길게 길게' }
    };
  }
  for (var j = 0; j < 500; j++) {
    st.workouts.push({ who: 'a', date: '2024-01-02', type: '수영', amount: '1,000m', min: 40, memo: '메모메모메모메모메모메모메모메모메모메모', created_at: '2024-01-02T00:00:00.000Z' });
  }
  var r = post(withPin({ action: 'save_state', baseRev: 0, state: st }));
  eq(r.error, 'too_large');
  yes(r.bytes > 100 * 1024, '실제 ' + r.bytes);
});

t('비정상적으로 큰 본문은 payload_too_large 로 거부', function () {
  resetAll();
  initPin();
  var big = { action: 'save_state', pin: '1234', pad: '' };
  var s = '';
  while (s.length < MAX_POST_CHARS + 10) s += 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
  big.pad = s;
  var r = post(big);
  eq(r.error, 'payload_too_large');
});

t('락을 못 잡으면 busy(503) — fail-closed', function () {
  resetAll();
  initPin();
  var before = JSON.stringify(__props);
  __lockOk = false;
  var r = post(withPin({ action: 'save_state', baseRev: 0, state: emptyState_() }));
  eq(r.error, 'busy');
  eq(r.status, 503);
  eq(JSON.stringify(__props), before, '아무것도 저장되지 않음');
  __lockOk = true;
});

t('알 수 없는 action 거부', function () {
  resetAll();
  initPin();
  eq(post(withPin({ action: 'delete_everything' })).error, 'unknown_action');
});

t('read 전용 action 은 rev 를 올리지 않는다', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  var before = post({ action: 'get_state', pin: '1234' }).rev;
  post({ action: 'get_state', pin: '1234' });
  post({ action: 'auth', pin: '1234' });
  eq(post({ action: 'get_state', pin: '1234' }).rev, before);
});

/* ==========================================================================
 *  3. 정규화 · 저장소
 * ========================================================================== */
t('normalizeState_: 이름·목표·트랙·카드키 정리', function () {
  var s = normalizeState_({
    settings: { names: { a: '0123456789abcdef', b: '' }, weekGoal: { a: 0, b: 99 }, focus: { a: ['bad'], b: ['jlpt'] } },
    cards: { op1: { a: 9, b: 2 }, 'BAD KEY': { a: 1 } },
    workouts: [{ who: 'z', date: kstToday(), type: '수영' }]
  });
  eq(s.settings.names.a.length, 12);
  eq(s.settings.names.b, '파트너 B');
  eq(s.settings.weekGoal.a, 1);
  eq(s.settings.weekGoal.b, 7);
  eq(s.settings.focus.a[0], 'acct', 'A 기본 주력은 회계 자격증 (v1.9.1 확정 매핑)');
  eq(s.cards.op1.a, undefined);
  eq(s.cards.op1.b, 2);
  eq(s.cards['BAD KEY'], undefined);
  eq(s.workouts.length, 0);
});

t('normalizeState_: 조주 40 id 만, 응원 80자', function () {
  var long = '';
  for (var i = 0; i < 100; i++) long += '가';
  var s = normalizeState_({ cheers: [{ from: 'a', text: long }], cock: { a: { learned: ['ck1', 'bad', 'ck40'] } } });
  eq(s.cheers[0].text.length, 80);
  eq(s.cock.a.learned.length, 2);
  eq(s.cock.a.learned[1], 'ck40');
});

t('청크 저장: 나눠 쓰고 그대로 읽는다', function () {
  resetAll();
  initPin();
  var st = emptyState_();
  for (var i = 0; i < 120; i++) {
    var d = new Date(Date.UTC(2026, 0, 1) + i * 86400000);
    var ymd = d.getUTCFullYear() + '-' + __pad(d.getUTCMonth() + 1) + '-' + __pad(d.getUTCDate());
    st.days[ymd] = { a: { o: 1, c: 1, e: 1, t: '수영', m: '메모' + i } };
  }
  var r = post(withPin({ action: 'save_state', baseRev: 0, state: st }));
  yes(r.ok);
  yes(chunkKeys().length > 1, '청크 수 ' + chunkKeys().length);
  var loaded = loadState_();
  eq(Object.keys(loaded.days).length, 120);
  eq(loaded.days['2026-04-30'].a.m, '메모119');
  eq(loaded.rev, 1);
});

t('저장 후 이전 세대는 스페어로 남고 나머지는 정리', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  post(withPin({ action: 'save_state', baseRev: 1, state: sampleState() }));
  post(withPin({ action: 'save_state', baseRev: 2, state: sampleState() }));
  var gens = {};
  chunkKeys().forEach(function (k) { gens[k.split('_v')[1].split('_')[0]] = 1; });
  yes(Object.keys(gens).length <= 2, '보관 세대 ' + Object.keys(gens).join(','));
});

t('setupCheck: 상태 요약 문자열과 관리자 코드 상태', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  var msg = setupCheck();
  yes(msg.indexOf('레츠고!') >= 0);
  yes(msg.indexOf('일별 기록') >= 0);
  yes(msg.indexOf('PIN 설정됨') >= 0);
  yes(msg.indexOf('관리자 코드') >= 0);
});

t('restoreStateFromBackup: rev 를 올려 복원', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  var before = post({ action: 'get_state', pin: '1234' }).rev;
  var backup = emptyState_();
  backup.settings.names.a = '복원A';
  backup.rev = 0;
  BACKUP_JSON = JSON.stringify(backup);
  var msg = restoreStateFromBackup();
  yes(msg.indexOf('복원') >= 0);
  var after = post({ action: 'get_state', pin: '1234' }).rev;
  yes(after > before, before + ' → ' + after);
  eq(post({ action: 'get_state', pin: '1234' }).state.settings.names.a, '복원A');
});

t('state 손상 시 빈 상태로 덮지 않고 오류', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  /* 포인터는 있는데 청크를 모두 지운다 */
  var ptrKey = Object.keys(__props).filter(function (k) { return k.indexOf('_ptr') >= 0; })[0];
  yes(!!ptrKey, '포인터 키');
  chunkKeys().forEach(function (k) { delete __props[k]; });
  var err = null;
  try { loadState_(); } catch (e) { err = String(e.message); }
  yes(err && err.indexOf('state_corrupted') === 0, '실제 ' + err);
});

t('normalizeState_: 같은 id 운동·응원·모의고사는 한 번만', function () {
  var s = normalizeState_({
    workouts: [
      { id: 'w1', who: 'a', date: kstToday(), type: '수영' },
      { id: 'w1', who: 'a', date: kstToday(), type: '수영' }
    ],
    cheers: [{ id: 'c1', from: 'a', text: 'hi' }, { id: 'c1', from: 'a', text: 'hi' }],
    mocks: [
      { id: 'm1', who: 'a', d: kstToday(), ids: ['ck1', 'ck2', 'ck3'], ok: 1 },
      { id: 'm1', who: 'a', d: kstToday(), ids: ['ck1', 'ck2', 'ck3'], ok: 1 }
    ]
  });
  eq(s.workouts.length, 1);
  eq(s.cheers.length, 1);
  eq(s.mocks.length, 1);
});

t('save_state: 미래 날짜 저장 후 rev 는 그대로', function () {
  resetAll();
  initPin();
  post(withPin({ action: 'save_state', baseRev: 0, state: sampleState() }));
  var before = post({ action: 'get_state', pin: '1234' }).rev;
  var st = emptyState_();
  st.days[kstTomorrow()] = { a: { o: 1 } };
  eq(post(withPin({ action: 'save_state', baseRev: before, state: st })).error, 'future_date_not_allowed');
  eq(post({ action: 'get_state', pin: '1234' }).rev, before, '거부된 저장은 rev 를 올리지 않는다');
});

t('normalizeState_: 홈트 레벨·종족·상점·착용 보정', function () {
  var s = normalizeState_({
    settings: {
      homeLevel: { a: 9, b: 0 },
      species: { a: 'dragon', b: 'chestnut' }
    },
    shop: { a: ['ribbon', 'crown', 'BAD ID'], b: [] },
    wear: { a: ['ribbon', 'ghost'], b: ['crown'] }
  });
  eq(s.settings.homeLevel.a, 3, '1~3 보정');
  eq(s.settings.homeLevel.b, 1);
  eq(s.settings.species.a, 'chestnut', '모르는 종족은 기본값');
  eq(s.settings.species.b, 'chestnut');
  eq(s.shop.a.join(','), 'ribbon,crown');
  eq(s.wear.a.join(','), 'ribbon', '미보유 착용은 버린다');
  eq(s.wear.b.length, 0, '보유하지 않은 아이템');
  eq(emptyState_().settings.species.b, 'cat', 'B 기본은 고양이');
});

/* v1.3.3: 파트너 아이콘 정규화 (앱 Core.cleanIcon 과 같은 규칙) */
t('normalizeState_: icons 가 없으면 기본값, 있으면 1~2글자만 남긴다', function () {
  var s = normalizeState_({ settings: { names: { a: 'A' } } });
  eq(s.settings.icons.a, '🔥');
  eq(s.settings.icons.b, '✨');
  eq(emptyState_().settings.icons.b, '✨');
  var s2 = normalizeState_({ settings: { icons: { a: ' 🐻 ', b: '🐰🐻🐱' } } });
  eq(s2.settings.icons.a, '🐻');
  eq(s2.settings.icons.b, '🐰🐻');
  var s3 = normalizeState_({ settings: { icons: { a: '', b: null } } });
  eq(s3.settings.icons.a, '🔥');
  eq(s3.settings.icons.b, '✨');
});

/* v1.9.1(Y1·R2): 기본 트랙·D-day 매핑 (앱 Core 와 같은 값) */
t('normalizeState_: 기본 트랙 매핑 — A 회계·JLPT, B 조주·소방 · B JLPT 기본값 12.5', function () {
  var s = emptyState_();
  eq(s.settings.focus.a.join(','), 'acct,jlpt');
  eq(s.settings.focus.b.join(','), 'joju,fire');
  eq(s.settings.dd.a.jlpt, '2027-07-04');
  eq(s.settings.dd.b.jlpt, '2027-12-05');
});

/* v1.9.1(S2): 인증 payload 는 POST 본문으로만 — URL 파라미터(data) 폴백 제거 */
t('doPost: 본문이 없으면 URL 파라미터(data)가 있어도 거부 · 깨진 JSON 은 bad_json', function () {
  resetAll();
  initPin();
  var r = JSON.parse(doPost({ parameter: { data: JSON.stringify({ action: 'get_state', pin: '1234' }) } }).getContent());
  eq(r.ok, false);
  eq(r.error, 'bad_request');
  eq(r.state, undefined, '파라미터 경로로 상태를 내보내지 않는다');
  var r2 = JSON.parse(doPost({ postData: { contents: '{not json' } }).getContent());
  eq(r2.ok, false);
  eq(r2.error, 'bad_json');
  var r3 = JSON.parse(doPost({ postData: { contents: '[]' } }).getContent());
  eq(r3.error, 'bad_request');
  var r4 = JSON.parse(doPost({}).getContent());
  eq(r4.error, 'bad_request');
  var ok = post(withPin({ action: 'get_state' }));
  eq(ok.ok, true, 'POST 본문으로 오면 정상');
});
