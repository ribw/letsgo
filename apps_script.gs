/**
 * ============================================================================
 *  레츠고! · Google Apps Script 백엔드 (복붙용 단일 파일) · v1.1
 *  ---------------------------------------------------------------------------
 *  두 사람의 폰에서 스터디·운동 기록을 무료로 동기화합니다.
 *  저장: PropertiesService (같은 스크립트에 딸린 키-값 저장소, 무료)
 *  통신:
 *    POST (Content-Type: text/plain)  → 본문 {action, pin|token, ...} → JSON
 *    GET  → 서비스 안내만 반환 (상태·인증 정보 없음. PIN·토큰을 쿼리로 받지 않음)
 *
 *  보안 원칙
 *   - PIN·토큰은 POST 본문으로만 받는다. 주소창·방문 기록·리퍼러·프록시 로그에 남기지 않는다.
 *   - 첫 PIN 설정(그리고 PIN 이 없을 때의 모든 상태 접근)은 관리자 코드가 있어야 한다.
 *     관리자 코드는 스크립트 속성 letsgo_setup_key_v1 에 둔다(편집기에서 issueSetupKey() 실행).
 *     설정하지 않으면 fail-closed: 아무도 첫 PIN 을 만들거나 상태를 읽고 쓸 수 없다.
 *   - PIN 5회 연속 실패 → 5분 잠금. PIN 확인·실패 횟수·잠금 판정은 ScriptLock 안에서 직렬화.
 *   - LockService fail-closed: 락을 못 잡으면 저장하지 않고 busy(503)를 돌려준다.
 *   - state.rev 단조 증가 + baseRev 충돌 감지 → 오래된 기기가 최신 기록을 덮지 않는다.
 *   - 저장은 '세대(generation) + 포인터' 방식: 중간 실패에도 이전 기록이 살아 있다.
 *   - 청크 2,500자 (PropertiesService 값 1개 9KB 한도, 한글 3바이트/자 대비).
 *   - 저장 크기 100KB 안전선: 넘으면 too_large 로 거부한다(앱 화면에 사용량 표시).
 *   - 사용자 입력은 서버에서 한 번 더 정규화·길이 제한한다.
 *
 *  배포: 배포 → 새 배포 → 유형 '웹 앱'
 *        실행 계정 '나', 액세스 권한 '모든 사용자'
 *        → 나온 /exec 주소를 앱 설정 화면에 붙여넣기.
 *        (코드를 고친 뒤에는 배포 → 배포 관리 → 연필(편집) → 버전 '새 버전' → 배포)
 * ============================================================================
 */

var STATE_KEY = 'letsgo_state_v1';
var STATE_PTR_KEY = 'letsgo_state_v1_ptr';
var PIN_KEY = 'letsgo_pin_v1';
var SETUP_KEY_KEY = 'letsgo_setup_key_v1';
var TOKENS_KEY = 'letsgo_tokens_v1';
var PIN_FAIL_KEY = 'letsgo_pin_fail_v1';
var PIN_LOCK_KEY = 'letsgo_pin_lock_v1';
var REV_KEY = 'letsgo_rev_v1';

var CHUNK_SIZE = 2500;
var MAX_BYTES = 100 * 1024;
var MAX_POST_CHARS = 400 * 1024;
var PIN_MAX_FAILS = 5;
var PIN_LOCK_MS = 5 * 60 * 1000;
var MAX_TOKENS = 10;
var SETUP_KEY_LEN = 12;

var LIM = {
  days: 800, workouts: 500, cheers: 80, mocks: 40, cards: 400, units: 60,
  learned: 60, cheerLen: 80, memoLen: 500, workoutMemo: 120, mockMemo: 200,
  shop: 20, wear: 8
};
var TRACKS = ['fire', 'acct', 'jlpt', 'joju'];
var WORK_TYPES = ['수영', '러닝', '자전거', '홈트'];
var DEF_NAMES = { a: '파트너 A', b: '파트너 B' };
/* v1.9.1: 확정 매핑 — A = 회계 자격증 + JLPT N1, B = 조주기능사 + 소방설비기사 실기 + JLPT N2(하반기) */
var DEF_FOCUS = { a: ['acct', 'jlpt'], b: ['joju', 'fire'] };
var DEF_DD = {
  a: { fire: '2027-04-18', joju: '2027-03-13', acct: '2027-01-30', jlpt: '2027-07-04' },
  b: { fire: '2027-04-18', joju: '2027-03-13', acct: '2027-01-30', jlpt: '2027-12-05' }
};

/* ==========================================================================
 *  1. HTTP 진입점
 * ========================================================================== */

function doGet(e) {
  /* GET 은 서비스 안내만 돌려준다. 상태·PIN·토큰은 GET 쿼리로 받지 않는다. */
  return out_({
    ok: true, service: 'letsgo', api: 'post',
    message: '레츠고! 동기화 서버입니다. 앱에서 POST 본문으로만 이용할 수 있어요.'
  }, '');
}

function doPost(e) {
  var result;
  try {
    /* v1.9.1(S2): 인증 payload 는 POST 본문(e.postData.contents)으로만 받는다.
     * 예전 e.parameter.data 폴백은 URL 쿼리로도 인증 정보가 흐를 수 있어 제거했다. */
    var raw = '';
    if (e && e.postData && e.postData.contents) raw = String(e.postData.contents);
    if (!raw) return out_({ ok: false, error: 'bad_request', message: 'POST 본문(JSON)이 필요합니다.' }, '');
    if (raw.length > MAX_POST_CHARS) return out_({ ok: false, error: 'payload_too_large', limit: MAX_POST_CHARS }, '');

    var payload;
    try {
      payload = JSON.parse(raw);
    } catch (parseErr) {
      return out_({ ok: false, error: 'bad_json', message: 'POST 본문이 올바른 JSON 이 아닙니다.' }, '');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return out_({ ok: false, error: 'bad_request', message: 'POST 본문은 JSON 객체여야 합니다.' }, '');
    }

    /* ---- 락 확보 (fail-closed) ---- */
    var lock = null;
    try {
      lock = LockService.getScriptLock();
      lock.waitLock(10000);
    } catch (lockErr) {
      lock = null;
    }
    if (!lock) return out_(busyBody_(), '');

    try {
      result = handlePost_(payload);
    } finally {
      try { lock.releaseLock(); } catch (ignore) {}
    }
  } catch (err) {
    result = errorBody_(err);
  }
  return out_(result, '');
}

function handlePost_(payload) {
  var stored = getPin_();
  var locked = pinLockState_();
  if (locked.locked) return lockedBody_(locked);

  var action = str_(payload.action);
  var setupKey = getSetupKey_();
  var adminOk = setupKey !== '' && safeEqual_(str_(payload.setup_key), setupKey);

  if (stored) {
    var gate = authGate_(payload, stored);
    if (gate) return gate;
  } else {
    /* PIN 이 아직 없을 때: 첫 PIN 설정을 포함한 모든 상태 접근을 관리자 코드로 제한한다(fail-closed). */
    if (!adminOk) {
      if (action === 'set_pin') {
        return {
          ok: false,
          error: setupKey ? 'bad_setup_key' : 'setup_key_not_configured',
          pin_set: false,
          message: setupKey ? '관리자 코드가 맞지 않아요.' : '스크립트 속성 letsgo_setup_key_v1 을 먼저 설정해 주세요.'
        };
      }
      if (action === 'auth' || action === 'get_state') {
        return { ok: true, pin_set: false, setup_required: true, setup_key_set: !!setupKey, rev: 0 };
      }
      return { ok: false, error: setupKey ? 'setup_required' : 'setup_key_not_configured', pin_set: false };
    }
  }

  /* ---- 읽기 전용 ---- */
  if (action === 'auth' || action === 'get_state') {
    var ro = loadState_();
    var res = { ok: true, pin_set: !!stored, rev: Number(ro.rev) || 0, state: publicState_(ro) };
    if (action === 'auth' && stored && isFlag_(payload.issue_token)) res.sessionToken = issueToken_();
    return res;
  }

  /* ---- PIN 설정/변경/해제 (상태 rev 는 건드리지 않는다) ---- */
  if (action === 'set_pin') {
    if (!Object.prototype.hasOwnProperty.call(payload, 'new_pin')) return { ok: false, error: 'bad_request' };
    var np = str_(payload.new_pin);
    if (np && !/^\d{4}$/.test(np)) return { ok: false, error: 'bad_pin' };
    setPin_(np);
    revokeTokens_();
    wipePinGuards_();
    var cur = currentRev_();
    var out = { ok: true, pin_set: !!getPin_(), rev: cur, state: publicState_(loadState_()) };
    if (np && isFlag_(payload.issue_token)) out.sessionToken = issueToken_();
    return out;
  }

  if (action !== 'save_state' && action !== 'import_state') {
    return { ok: false, error: 'unknown_action' };
  }

  var st = loadState_();

  /* ---- 충돌 감지 ---- */
  if (hasBaseRev_(payload)) {
    var curRev = Number(st.rev) || 0;
    if (curRev > 0 && Number(payload.baseRev) !== curRev) {
      return { ok: false, error: 'conflict', rev: curRev, state: publicState_(st) };
    }
  }

  var next;
  try {
    next = normalizeState_(payload.state);
  } catch (e) {
    return { ok: false, error: 'bad_state' };
  }

  /* ---- 미래 날짜 차단 (서버 오늘 KST 기준) ---- */
  if (hasFutureDate_(next)) return { ok: false, error: 'future_date_not_allowed' };

  /* ---- 크기 안전선 ---- */
  var json = JSON.stringify(next);
  if (json.length > MAX_BYTES) {
    return { ok: false, error: 'too_large', bytes: json.length, limit: MAX_BYTES };
  }

  next.rev = (Number(st.rev) || 0) + 1;
  next.updated_at = new Date().toISOString();
  saveState_(next);

  return {
    ok: true,
    pin_set: !!getPin_(),
    rev: Number(next.rev) || 0,
    state: publicState_(next),
    bytes: json.length
  };
}

/* ---- 인증 ---- */
function authGate_(payload, stored) {
  var pin = str_(payload.pin);
  var token = str_(payload.token);

  if (pin !== '' && safeEqual_(pin, stored)) { notePinSuccess_(); return null; }
  if (tokenValid_(token)) return null;

  if (pin === '' && token !== '') {
    return { ok: false, error: 'pin_required', pin_set: true, stale_token: true, remaining: remainingTries_() };
  }
  if (pin === '' && token === '') {
    return { ok: false, error: 'pin_required', pin_set: true, remaining: remainingTries_() };
  }
  return failBody_(notePinFail_());
}

function busyBody_() {
  return { ok: false, status: 503, error: 'busy', message: '다른 기기가 저장 중입니다. 잠시 후 다시 시도해 주세요.' };
}
function errorBody_(err) {
  var msg = String((err && err.message) || err);
  if (msg.indexOf('state_corrupted') === 0) return { ok: false, error: 'state_corrupted', message: msg };
  return { ok: false, error: 'server_error', message: msg };
}
function lockedBody_(locked) {
  return { ok: false, status: 429, error: 'pin_locked', pin_set: true, retry_after: locked.retry_after };
}
function failBody_(miss) {
  if (miss && miss.locked) return lockedBody_(miss);
  return { ok: false, error: 'pin_required', pin_set: true, remaining: miss && miss.remaining !== undefined ? miss.remaining : PIN_MAX_FAILS };
}
function hasBaseRev_(payload) {
  var v = payload ? payload.baseRev : undefined;
  return v !== undefined && v !== null && v !== '';
}
function out_(obj, callback) {
  var text = JSON.stringify(obj);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + text + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

/* ==========================================================================
 *  2. 진단 · 관리자 도구 (편집기에서 직접 실행)
 * ========================================================================== */

function setupCheck() {
  var locked = pinLockState_();
  var st = null, readErr = '';
  try { st = loadState_(); } catch (err) { readErr = String((err && err.message) || err); }
  var lines = ['레츠고! 백엔드 점검 (v1.1)'];
  if (st) {
    lines.push('일별 기록: ' + Object.keys(st.days).length + '일');
    lines.push('운동 기록: ' + st.workouts.length + '건');
    lines.push('응원: ' + st.cheers.length + '건');
    lines.push('모의고사: ' + st.mocks.length + '건');
    lines.push('상태 버전(rev): ' + (Number(st.rev) || 0));
    lines.push('저장 크기: ' + JSON.stringify(st).length + '자 / 안전선 ' + MAX_BYTES + '자');
    lines.push('마지막 수정: ' + st.updated_at);
  } else {
    lines.push('상태 읽기: 실패 — ' + readErr);
    lines.push('포인터: ' + String(props_().getProperty(STATE_PTR_KEY) || '없음'));
  }
  lines.push('PIN 설정됨: ' + (getPin_() ? '예' : '아니오'));
  lines.push('관리자 코드(초기 PIN용): ' + (getSetupKey_() ? '설정됨' : '없음 — 편집기에서 issueSetupKey() 실행'));
  lines.push('PIN 잠금: ' + (locked.locked ? '잠김 · ' + locked.retry_after + '초 남음' : '아니오'));
  lines.push('기억된 기기(토큰): ' + readTokens_().length + '개');
  var msg = lines.join('\n');
  Logger.log(msg);
  return msg;
}

/* 처음 한 번, 편집기에서 실행해 관리자 코드(초기 PIN 설정용)를 만들고 스크립트 속성에 저장합니다.
   나온 코드는 앱 설정 → PIN 잠금에서 첫 PIN 을 만들 때 한 번 입력합니다. */
function issueSetupKey() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var key = '';
  for (var i = 0; i < SETUP_KEY_LEN; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
  props_().setProperty(SETUP_KEY_KEY, key);
  var msg = [
    '레츠고! 관리자 코드(초기 PIN 설정용)를 만들었습니다.',
    '코드: ' + key,
    '앱 → 설정 → PIN 잠금에서 첫 PIN 4자리를 정할 때 이 코드를 함께 입력하세요.',
    '이 코드는 다시 표시되지 않으니 안전한 곳에 보관하세요.'
  ].join('\n');
  Logger.log(msg);
  return msg;
}

function resetPinLock() {
  wipePinGuards_();
  var msg = [
    '레츠고! PIN 잠금을 해제했습니다.',
    '연속 실패 횟수·남은 잠금 시간을 지웠습니다 (PIN 값은 그대로).',
    'PIN 설정됨: ' + (getPin_() ? '예' : '아니오')
  ].join('\n');
  Logger.log(msg);
  return msg;
}

var BACKUP_JSON = ''; // ← 백업 JSON 전문을 붙여넣고 restoreStateFromBackup 실행

function restoreStateFromBackup() {
  if (!String(BACKUP_JSON || '').trim()) {
    throw new Error('BACKUP_JSON 이 비어 있습니다. 내보낸 JSON 전문을 이 변수에 붙여넣은 뒤 다시 실행해 주세요.');
  }
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) {
    throw new Error('다른 기기가 저장 중이라 복원을 시작하지 못했습니다. 잠시 뒤 다시 실행해 주세요.');
  }
  try {
    var parsed = JSON.parse(BACKUP_JSON);
    var st = normalizeState_(parsed && parsed.state ? parsed.state : parsed);
    var curRev = currentRev_();
    var backupRev = Math.max(0, Math.floor(Number(parsed && parsed.rev) || 0));
    st.rev = Math.max(curRev, backupRev) + 1;
    st.updated_at = new Date().toISOString();
    var len = saveState_(st);
    var msg = [
      '백업 JSON 으로 기록을 복원했습니다.',
      '일별 기록: ' + Object.keys(st.days).length + '일',
      '운동 기록: ' + st.workouts.length + '건',
      '상태 버전(rev): ' + st.rev + ' (복원 전 ' + curRev + ')',
      '저장 크기: ' + len + '자'
    ].join('\n');
    Logger.log(msg);
    return msg;
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function currentRev_() {
  var fromKey = 0;
  try { fromKey = Math.max(0, Math.floor(Number(props_().getProperty(REV_KEY)) || 0)); } catch (e) { fromKey = 0; }
  var fromState = 0;
  try { fromState = Math.max(0, Number(loadState_().rev) || 0); } catch (e2) { fromState = 0; }
  return Math.max(fromKey, fromState);
}

/* ==========================================================================
 *  3. 저장소 (세대 포인터 + 청크)
 * ========================================================================== */

function props_() { return PropertiesService.getScriptProperties(); }
function genKey_(gen, i) { return STATE_KEY + '_v' + gen + '_' + i; }

function readPtr_() {
  var raw = props_().getProperty(STATE_PTR_KEY);
  if (!raw) return null;
  try {
    var o = JSON.parse(raw);
    if (o && typeof o === 'object' && Number(o.gen)) return o;
  } catch (e) {}
  return null;
}

function listGenerations_(props) {
  var gens = [];
  var all = null;
  try { all = props.getProperties ? props.getProperties() : null; } catch (e) { all = null; }
  if (!all) return gens;
  var re = new RegExp('^' + STATE_KEY + '_v(\\d+)_\\d+$');
  Object.keys(all).forEach(function (k) {
    var m = re.exec(k);
    if (!m) return;
    var g = Number(m[1]);
    if (gens.indexOf(g) === -1) gens.push(g);
  });
  return gens;
}

function loadState_() {
  var props = props_();
  var ptr = readPtr_();
  if (ptr) {
    var st = readGeneration_(props, ptr);
    if (st) return normalizeState_(st);

    var gens = listGenerations_(props).filter(function (g) { return g < Number(ptr.gen); }).sort(function (a, b) { return b - a; });
    for (var i = 0; i < gens.length; i++) {
      var alt = readGeneration_(props, { gen: gens[i] });
      if (alt) return normalizeState_(alt);
    }
    throw new Error('state_corrupted: 저장된 기록을 읽지 못했습니다. JSON 백업이 있으면 restoreStateFromBackup() 으로 복원해 주세요.');
  }

  /* 예전 형식 호환 */
  var n = Number(props.getProperty(STATE_KEY + '_n') || 0);
  var json = '';
  if (n > 0) {
    for (var k = 0; k < n; k++) {
      var part = props.getProperty(STATE_KEY + '_' + k);
      if (part === null) { json = ''; break; }
      json += part;
    }
  } else {
    json = props.getProperty(STATE_KEY) || '';
  }
  var parsed = null;
  try { parsed = json ? JSON.parse(json) : null; } catch (e) { parsed = null; }
  return normalizeState_(parsed);
}

function readGeneration_(props, ref) {
  var gen = Number(ref && ref.gen);
  if (!gen) return null;
  var n = Number(ref && ref.n) || 0;
  if (n <= 0) {
    n = 0;
    while (n < 5000 && props.getProperty(genKey_(gen, n)) !== null) n++;
  }
  if (n <= 0) return null;
  var json = '';
  for (var i = 0; i < n; i++) {
    var part = props.getProperty(genKey_(gen, i));
    if (part === null) return null;
    json += part;
  }
  if (ref.len !== undefined && ref.len !== null && ref.len !== '' && Number(ref.len) !== json.length) return null;
  if (ref.sum !== undefined && ref.sum !== null && ref.sum !== '' && Number(ref.sum) !== sum_(json)) return null;
  try { return JSON.parse(json); } catch (e) { return null; }
}

function saveState_(st) {
  var props = props_();
  var norm = normalizeState_(st);
  var json = JSON.stringify(norm);
  var chunks = [];
  for (var i = 0; i < json.length; i += CHUNK_SIZE) chunks.push(json.slice(i, i + CHUNK_SIZE));
  if (!chunks.length) chunks.push('');

  var prev = readPtr_();
  var gen = (prev && Number(prev.gen) ? Number(prev.gen) : 0) + 1;

  var obj = {};
  for (var j = 0; j < chunks.length; j++) obj[genKey_(gen, j)] = chunks[j];
  props.setProperties(obj, false);

  props.setProperty(STATE_PTR_KEY, JSON.stringify({
    gen: gen, n: chunks.length, len: json.length, sum: sum_(json), at: new Date().toISOString()
  }));
  try { props.setProperty(REV_KEY, String(Math.max(0, Number(norm.rev) || 0))); } catch (revErr) {}

  cleanupOldChunks_(props, gen, prev);
  return json.length;
}

function cleanupOldChunks_(props, keepGen, prevPtr) {
  var keys = null;
  try {
    var all = props.getProperties ? props.getProperties() : null;
    if (all) keys = Object.keys(all);
  } catch (e) { keys = null; }

  if (keys) {
    var genRe = new RegExp('^' + STATE_KEY + '_v(\\d+)_\\d+$');
    var legacyRe = new RegExp('^' + STATE_KEY + '(_n|_\\d+)?$');
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var m = genRe.exec(k);
      if (m) {
        var g = Number(m[1]);
        if (g !== keepGen && g !== keepGen - 1) props.deleteProperty(k);
        continue;
      }
      if (legacyRe.test(k)) props.deleteProperty(k);
    }
    return;
  }

  if (prevPtr && Number(prevPtr.gen)) {
    var pn = Number(prevPtr.n) || 0;
    for (var p = 0; p < pn; p++) props.deleteProperty(genKey_(Number(prevPtr.gen), p));
  }
  props.deleteProperty(STATE_KEY + '_n');
  props.deleteProperty(STATE_KEY);
  for (var q = 0; q < 64; q++) props.deleteProperty(STATE_KEY + '_' + q);
}

function sum_(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) {
    h = (h ^ s.charCodeAt(i)) >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/* ==========================================================================
 *  4. PIN · 토큰 · 시도 제한
 * ========================================================================== */

function getPin_() { return String(props_().getProperty(PIN_KEY) || ''); }
function getSetupKey_() { return String(props_().getProperty(SETUP_KEY_KEY) || ''); }
function safeEqual_(a, b) {
  a = String(a === null || a === undefined ? '' : a);
  b = String(b === null || b === undefined ? '' : b);
  if (!b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function setPin_(pin) {
  var props = props_();
  if (pin) props.setProperty(PIN_KEY, pin);
  else props.deleteProperty(PIN_KEY);
}
function remainingTries_() {
  return Math.max(0, PIN_MAX_FAILS - Number(props_().getProperty(PIN_FAIL_KEY) || 0));
}
function readTokens_() {
  var raw = '';
  try { raw = props_().getProperty(TOKENS_KEY) || ''; } catch (e) { raw = ''; }
  var arr = [];
  try { arr = raw ? JSON.parse(raw) : []; } catch (e) { arr = []; }
  return Array.isArray(arr) ? arr : [];
}
function issueToken_() {
  var t = uid_() + uid_().slice(0, 8) + Math.floor(Math.random() * 1e9).toString(36);
  var arr = readTokens_();
  arr.push({ t: t, at: new Date().toISOString() });
  if (arr.length > MAX_TOKENS) arr = arr.slice(arr.length - MAX_TOKENS);
  props_().setProperty(TOKENS_KEY, JSON.stringify(arr));
  return t;
}
function tokenValid_(token) {
  var s = String(token || '');
  if (!s) return false;
  var arr = readTokens_();
  for (var i = 0; i < arr.length; i++) if (arr[i] && String(arr[i].t) === s) return true;
  return false;
}
function revokeTokens_() { props_().deleteProperty(TOKENS_KEY); }
function wipePinGuards_() {
  var props = props_();
  props.deleteProperty(PIN_FAIL_KEY);
  props.deleteProperty(PIN_LOCK_KEY);
}
function pinLockState_() {
  var props = props_();
  var until = Number(props.getProperty(PIN_LOCK_KEY) || 0);
  if (!until) return { locked: false, retry_after: 0 };
  var now = Date.now();
  if (until > now) return { locked: true, retry_after: Math.ceil((until - now) / 1000) };
  props.deleteProperty(PIN_LOCK_KEY);
  props.deleteProperty(PIN_FAIL_KEY);
  return { locked: false, retry_after: 0 };
}
function notePinFail_() {
  var props = props_();
  var n = Number(props.getProperty(PIN_FAIL_KEY) || 0) + 1;
  props.setProperty(PIN_FAIL_KEY, String(n));
  if (n >= PIN_MAX_FAILS) {
    props.setProperty(PIN_LOCK_KEY, String(Date.now() + PIN_LOCK_MS));
    return { locked: true, retry_after: Math.ceil(PIN_LOCK_MS / 1000) };
  }
  return { locked: false, retry_after: 0, remaining: PIN_MAX_FAILS - n };
}
function notePinSuccess_() { wipePinGuards_(); }
function isFlag_(v) { return v === true || v === 1 || String(v) === '1' || String(v) === 'true'; }
function sanCall_(v) {
  var s = String(v || '');
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s) ? s : '';
}
function publicState_(st) {
  var copy = normalizeState_(st);
  if (copy.settings) delete copy.settings.pin;
  return copy;
}

/* ==========================================================================
 *  5. 상태 정규화 (앱의 Core.normalize 와 같은 규칙·같은 한도)
 * ========================================================================== */

function normalizeState_(raw) {
  var src = raw && typeof raw === 'object' ? raw : {};
  var s = src.settings && typeof src.settings === 'object' ? src.settings : {};
  var names = s.names && typeof s.names === 'object' ? s.names : {};
  var ico = s.icons && typeof s.icons === 'object' ? s.icons : {};
  var goal = s.weekGoal && typeof s.weekGoal === 'object' ? s.weekGoal : {};
  var hlv = s.homeLevel && typeof s.homeLevel === 'object' ? s.homeLevel : {};
  var spc = s.species && typeof s.species === 'object' ? s.species : {};
  var focus = s.focus && typeof s.focus === 'object' ? s.focus : {};
  var dd = s.dd && typeof s.dd === 'object' ? s.dd : {};

  var out = emptyState_();
  out.rev = Math.max(0, Math.floor(Number(src.rev) || 0));
  out.settings.appName = str_(s.appName).trim().slice(0, 20) || '레츠고!';
  out.settings.names = {
    a: str_(names.a).trim().slice(0, 12) || DEF_NAMES.a,
    b: str_(names.b).trim().slice(0, 12) || DEF_NAMES.b
  };
  out.settings.icons = { a: cleanIcon_(ico.a, '🔥'), b: cleanIcon_(ico.b, '✨') };
  out.settings.weekGoal = { a: clampInt_(goal.a, 1, 7, 3), b: clampInt_(goal.b, 1, 7, 3) };
  out.settings.homeLevel = { a: clampInt_(hlv.a, 1, 3, 1), b: clampInt_(hlv.b, 1, 3, 1) };
  out.settings.species = {
    a: str_(spc.a) === 'cat' ? 'cat' : 'chestnut',
    b: str_(spc.b) === 'chestnut' ? 'chestnut' : 'cat'
  };

  ['a', 'b'].forEach(function (w) {
    var f = Array.isArray(focus[w]) ? focus[w] : DEF_FOCUS[w];
    out.settings.focus[w] = f.filter(function (t) { return TRACKS.indexOf(t) >= 0; }).slice(0, 4);
    if (!out.settings.focus[w].length) out.settings.focus[w] = DEF_FOCUS[w].slice();
    var d = dd[w] && typeof dd[w] === 'object' ? dd[w] : {};
    TRACKS.forEach(function (t) {
      out.settings.dd[w][t] = isYmd_(str_(d[t])) ? str_(d[t]) : DEF_DD[w][t];
    });
  });

  /* 일별 체크 */
  var days = src.days && typeof src.days === 'object' ? src.days : {};
  var keys = Object.keys(days).filter(isYmd_).sort();
  if (keys.length > LIM.days) keys = keys.slice(keys.length - LIM.days);
  keys.forEach(function (k) {
    var d = days[k] && typeof days[k] === 'object' ? days[k] : {};
    var day = {};
    ['a', 'b'].forEach(function (w) {
      var v = d[w] && typeof d[w] === 'object' ? d[w] : {};
      var o = { o: v.o ? 1 : 0, c: v.c ? 1 : 0, e: v.e ? 1 : 0 };
      var t = str_(v.t);
      if (WORK_TYPES.indexOf(t) >= 0) o.t = t;
      var m = str_(v.m).slice(0, 40).trim();
      if (m) o.m = m;
      if (o.o || o.c || o.e || o.t || o.m) day[w] = o;
    });
    if (Object.keys(day).length) out.days[k] = day;
  });

  /* 운동 */
  var works = Array.isArray(src.workouts) ? src.workouts : [];
  var seenW = {};
  for (var i = 0; i < works.length && out.workouts.length < LIM.workouts; i++) {
    var w = works[i];
    if (!w || (w.who !== 'a' && w.who !== 'b') || !isYmd_(str_(w.date)) || WORK_TYPES.indexOf(str_(w.type)) < 0) continue;
    var wid = str_(w.id) || uid_();
    if (seenW[wid]) continue;
    seenW[wid] = 1;
    out.workouts.push({
      id: wid, who: w.who, date: str_(w.date), type: str_(w.type),
      amount: str_(w.amount).slice(0, 30), min: clampInt_(w.min, 0, 600, 0),
      memo: str_(w.memo).slice(0, LIM.workoutMemo), created_at: str_(w.created_at) || new Date().toISOString()
    });
  }

  /* 응원 */
  var cheers = Array.isArray(src.cheers) ? src.cheers : [];
  var seenC = {};
  for (var c = 0; c < cheers.length && out.cheers.length < LIM.cheers; c++) {
    var ch = cheers[c];
    if (!ch) continue;
    var text = str_(ch.text).slice(0, LIM.cheerLen).trim();
    if (!text || (ch.from !== 'a' && ch.from !== 'b')) continue;
    var chid = str_(ch.id) || uid_();
    if (seenC[chid]) continue;
    seenC[chid] = 1;
    out.cheers.push({ id: chid, from: ch.from, text: text, created_at: str_(ch.created_at) || new Date().toISOString() });
  }

  /* 카드 진도 */
  var cards = src.cards && typeof src.cards === 'object' ? src.cards : {};
  Object.keys(cards).filter(function (k) { return /^[a-z]{1,3}\d{1,3}$/.test(k); }).slice(0, LIM.cards).forEach(function (id) {
    var v = cards[id] && typeof cards[id] === 'object' ? cards[id] : {};
    var o = {};
    ['a', 'b'].forEach(function (w) {
      var m = Number(v[w]);
      if (m === 1 || m === 2) o[w] = m;
    });
    if (Object.keys(o).length) out.cards[id] = o;
  });

  ['a', 'b'].forEach(function (w) {
    var cw = src.cert && src.cert[w] && typeof src.cert[w] === 'object' ? src.cert[w] : {};
    TRACKS.forEach(function (t) { out.cert[w][t] = normIds_(cw[t], LIM.units); });
    var nw = src.notes && src.notes[w] && typeof src.notes[w] === 'object' ? src.notes[w] : {};
    TRACKS.forEach(function (t) { out.notes[w][t] = str_(nw[t]).slice(0, LIM.memoLen); });
    var kw = src.cock && src.cock[w] && typeof src.cock[w] === 'object' ? src.cock[w] : {};
    out.cock[w].learned = normIds_(kw.learned, LIM.learned).filter(function (id) { return /^ck\d{1,2}$/.test(id); });
    out.cock[w].memo = str_(kw.memo).slice(0, 600);
    var qw = src.quiz && src.quiz[w] && typeof src.quiz[w] === 'object' ? src.quiz[w] : {};
    out.quiz[w] = { n: clampInt_(qw.n, 0, 99999, 0), ok: clampInt_(qw.ok, 0, 99999, 0) };
    if (out.quiz[w].ok > out.quiz[w].n) out.quiz[w].ok = out.quiz[w].n;
    out.shop[w] = normIds_(src.shop && src.shop[w], LIM.shop).filter(function (id) { return /^[a-z]{1,12}$/.test(id); });
    out.wear[w] = normIds_(src.wear && src.wear[w], LIM.wear).filter(function (id) {
      return /^[a-z]{1,12}$/.test(id) && out.shop[w].indexOf(id) >= 0;
    });
  });

  /* 모의고사 */
  var mocks = Array.isArray(src.mocks) ? src.mocks : [];
  var seenM = {};
  for (var m = 0; m < mocks.length && out.mocks.length < LIM.mocks; m++) {
    var mk = mocks[m];
    if (!mk || (mk.who !== 'a' && mk.who !== 'b') || !isYmd_(str_(mk.d))) continue;
    var ids = normIds_(mk.ids, 3).filter(function (x) { return /^ck\d{1,2}$/.test(x); });
    if (ids.length !== 3) continue;
    var mid = str_(mk.id) || uid_();
    if (seenM[mid]) continue;
    seenM[mid] = 1;
    out.mocks.push({
      id: mid, who: mk.who, d: str_(mk.d), ids: ids,
      ok: clampInt_(mk.ok, 0, 3, 0), memo: str_(mk.memo).slice(0, LIM.mockMemo)
    });
  }

  out.updated_at = str_(src.updated_at) || new Date().toISOString();
  return out;
}

function emptyState_() {
  return {
    rev: 0,
    settings: {
      appName: '레츠고!',
      names: { a: DEF_NAMES.a, b: DEF_NAMES.b },
      icons: { a: '🔥', b: '✨' },
      weekGoal: { a: 3, b: 3 },
      homeLevel: { a: 1, b: 1 },
      species: { a: 'chestnut', b: 'cat' },
      focus: { a: DEF_FOCUS.a.slice(), b: DEF_FOCUS.b.slice() },
      dd: { a: Object.assign({}, DEF_DD.a), b: Object.assign({}, DEF_DD.b) }
    },
    days: {}, workouts: [], cheers: [], cards: {},
    cert: { a: {}, b: {} }, notes: { a: {}, b: {} },
    cock: { a: { learned: [], memo: '' }, b: { learned: [], memo: '' } },
    shop: { a: [], b: [] }, wear: { a: [], b: [] },
    mocks: [], quiz: { a: { n: 0, ok: 0 }, b: { n: 0, ok: 0 } },
    updated_at: new Date().toISOString()
  };
}

function normIds_(raw, max) {
  var out = [];
  var arr = Array.isArray(raw) ? raw : [];
  for (var i = 0; i < arr.length && out.length < max; i++) {
    var v = str_(arr[i]).slice(0, 40);
    if (v && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}

/* ---- 미래 날짜 검사 (서버 오늘 KST) ---- */
function hasFutureDate_(st) {
  var today = todayKst_();
  var bad = false;
  Object.keys(st.days || {}).forEach(function (k) { if (k > today) bad = true; });
  (st.workouts || []).forEach(function (w) { if (w.date > today) bad = true; });
  (st.mocks || []).forEach(function (m) { if (m.d > today) bad = true; });
  return bad;
}

/* ==========================================================================
 *  6. 유틸
 * ========================================================================== */

function todayKst_() {
  try {
    var s = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    if (isYmd_(s)) return s;
  } catch (e) {}
  var n = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return n.getUTCFullYear() + '-' + pad2_(n.getUTCMonth() + 1) + '-' + pad2_(n.getUTCDate());
}
function pad2_(n) { return n < 10 ? '0' + n : '' + n; }
function isYmd_(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-');
  var y = Number(p[0]), mo = Number(p[1]), d = Number(p[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  var dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
function clampInt_(v, lo, hi, dflt) {
  var n = Number(v);
  if (!isFinite(n)) return dflt;
  n = Math.round(n);
  return n < lo ? lo : n > hi ? hi : n;
}
function str_(v) {
  if (v === null || v === undefined) return '';
  return String(v);
}
/* 파트너 아이콘: 앞의 1~2글자(이모지 1~2개)만 남긴다. 비면 기본값 (앱 Core.cleanIcon 과 같은 규칙) */
function cleanIcon_(v, dflt) {
  var t = str_(v).trim();
  if (!t) return dflt || '';
  var arr = [];
  for (var i = 0; i < t.length; i++) {
    var c = t.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < t.length) { arr.push(t.substr(i, 2)); i++; }
    else arr.push(t.charAt(i));
    if (arr.length >= 2) break;
  }
  return arr.join('') || dflt || '';
}
function uid_() {
  try { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); } catch (e) {
    return 'x' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }
}
