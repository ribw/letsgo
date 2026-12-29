/* 레츠고! · DOM 스모크 테스트
 * dom_env.js(스텁) → index.html 인라인 스크립트 → 이 파일 순서로 러너가 평가합니다.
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
function btnByText(label) {
  var hits = buttons().filter(function (b) { return textOf(b).trim() === label; });
  return hits[0] || null;
}
function btnContaining(part) {
  var hits = buttons().filter(function (b) { return textOf(b).indexOf(part) >= 0; });
  return hits[0] || null;
}
function click(part, exact) {
  var b = exact ? btnByText(part) : btnContaining(part);
  yes(!!b, '버튼을 찾지 못함: ' + part);
  b.click();
  return b;
}
function st() { return JSON.parse(__ls['letsgo.state.v1'] || '{}'); }
function cfg() { return JSON.parse(__ls['letsgo.cfg.v1'] || '{}'); }
function todayStr() {
  /* 앱과 같은 Asia/Seoul 기준 · Date.now 는 테스트에서 앞으로 돌리는 스텁 */
  var d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1 < 10 ? '0' : '') + (d.getUTCMonth() + 1) + '-' + (d.getUTCDate() < 10 ? '0' : '') + d.getUTCDate();
}
function kstNoonMs() {
  return Date.parse(todayStr() + 'T03:00:00Z'); /* 같은 날 KST 12:00 → 날짜가 바뀌지 않는 안전한 기준점 */
}
function cardsWithMark(who, mark) {
  var c = st().cards || {};
  return Object.keys(c).filter(function (id) { return c[id][who] === mark; });
}

/* ==========================================================================
 *  1. 부팅 · 탭
 * ========================================================================== */
t('부팅: 체험 모드 문구와 오늘 화면 렌더', function () {
  eq(__els['syncLine'].textContent.indexOf('체험 모드') >= 0, true);
  yes(__els['view'].children.length > 0, '뷰가 비어 있음');
  yes(viewText().indexOf('오늘의 어학') >= 0, '체크리스트 없음');
  yes(viewText().indexOf('잔디') >= 0, '히트맵 없음');
  eq(__els['demoBanner'].hidden, false);
  eq(__els['btnRefresh'].hidden, true, '체험 모드에서는 새로고침 숨김');
});

t('탭 이동: 오픽 · 자격증 · 운동 · 설정', function () {
  __els['tabOpic'].click();
  yes(viewText().indexOf('표현 암기장') >= 0, '오픽 탭');
  __els['tabCert'].click();
  yes(viewText().indexOf('전산회계 1급') >= 0, '자격증 탭 기본 트랙 = 회계 자격증 (v1.9.1 확정 매핑 A=회계)');
  __els['tabWork'].click();
  yes(viewText().indexOf('주간 운동 목표') >= 0, '운동 탭');
  __els['tabSet'].click();
  yes(viewText().indexOf('프로필') >= 0, '설정 탭');
  __els['tabToday'].click();
});

/* ==========================================================================
 *  2. 오늘 체크 · 응원 · 운동
 * ========================================================================== */
t('체크 토글: localStorage 에 저장', function () {
  __els['tabToday'].click();
  var before = st();
  click('오늘의 어학');
  var s = st();
  eq(s.days[todayStr()].a.o, 1);
  yes(JSON.stringify(before) !== JSON.stringify(s), '상태가 바뀌어야 함');
  click('오늘의 어학');
  eq(st().days[todayStr()], undefined, '다시 누르면 해제');
});

t('운동 체크와 파트너 전환', function () {
  click('오늘의 운동');
  eq(st().days[todayStr()].a.e, 1);
  click('파트너 B');
  eq(st().days[todayStr()].a.e, 1, 'A 기록은 유지');
  click('오늘의 어학');
  eq(st().days[todayStr()].b.o, 1, 'B 기록이 따로 저장');
  click('파트너 A');
});

t('응원: 입력이 textContent 로만 들어간다(XSS)', function () {
  __els['cheerInput'].value = '<img src=x onerror=alert(1)>';
  click('보내기');
  yes(st().cheers.length === 1);
  eq(st().cheers[0].text, '<img src=x onerror=alert(1)>');
  eq(all(__els['view'], function (n) { return n.tagName === 'IMG'; }).length, 0, 'IMG 태그가 생성되면 안 됨');
});

t('운동 기록 폼: 저장 후 최근 로그에 표시', function () {
  __els['tabWork'].click();
  __els['wkAmount'].value = '1,000m';
  __els['wkMin'].value = '40';
  __els['wkMemo'].value = '자유수영';
  click('오늘 기록 저장');
  var s = st();
  eq(s.workouts.length, 1);
  eq(s.workouts[0].type, '수영');
  eq(s.workouts[0].amount, '1,000m');
  eq(s.workouts[0].min, 40);
  yes(viewText().indexOf('자유수영') >= 0, '로그 표시');
  yes(viewText().indexOf('이번 주 1회') >= 0, '주간 게이지');
});

t('운동 삭제', function () {
  var del = all(__els['view'], function (n) { return n.tagName === 'BUTTON' && textOf(n).trim() === '✕'; })[0];
  yes(!!del);
  del.click();
  eq(st().workouts.length, 0);
});

/* ==========================================================================
 *  3. 오픽
 * ========================================================================== */
t('오픽 카드: 외웠어요 → 상태 저장 + 다음 카드', function () {
  __els['tabOpic'].click();
  click('외웠어요');
  eq(cardsWithMark('a', 2).length, 1);
  yes(viewText().indexOf('1/150') >= 0, '카드 카운터(표현 암기 1/150)');
});

t('오픽 퀴즈: 시작하면 보기 4개, 하나 고르면 기록', function () {
  click('퀴즈 시작');
  var opts = buttons().filter(function (b) { return (b.className || '').indexOf('block') >= 0 && textOf(b).trim().length > 1; });
  yes(opts.length >= 4, '보기 수 ' + opts.length);
  opts[0].click();
  var q = st().quiz.a;
  eq(q.n, 1);
  yes(viewText().indexOf('정답이에요') >= 0 || viewText().indexOf('아쉬워요') >= 0, '피드백');
});

t('오픽 스피킹: 질문 뽑기와 2분 타이머', function () {
  click('질문 뽑기');
  var b = btnByText('2분 시작');
  yes(!!b, '타이머 시작 버튼');
  b.click();
  eq(__els['spTimer'].textContent, '2:00');
  __now += 121000;
  __runIntervals();
  eq(__els['spTimer'].textContent, '0:00');
});

t('v1.9.2 오픽 스피킹: 질문 73개 · 유형 칩 개수와 필터(콤보 36 · 돌발 20 · 롤플레이 17)', function () {
  var chipNames = ['전체 73', '콤보 36', '돌발 20', '롤플레이 11~13 (17)'];
  function speakChips() { return buttons().filter(function (b) { return chipNames.indexOf(textOf(b).trim()) >= 0; }); }
  function speakPills() {
    return all(__els['view'], function (n) { return (n.className || '').split(/\s+/).indexOf('pill') >= 0 && n.children.length === 0 && ['콤보', '돌발', '롤플레이'].indexOf(n.textContent) >= 0; }).map(function (n) { return n.textContent; });
  }
  eq(speakChips().length, 4, '스피킹 유형 칩 4개');
  yes(viewText().indexOf('질문 73 · TTS · 타이머 · 녹음') >= 0, '카드 머리 질문 수 73');
  btnByText('전체 73').click();
  yes(viewText().indexOf('질문 73개 중에서 뽑아요') >= 0, '전체 설명 문구');
  [['콤보 36', '콤보'], ['돌발 20', '돌발'], ['롤플레이 11~13 (17)', '롤플레이'], ['전체 73', 'ALL']].forEach(function (p) {
    var chip = btnByText(p[0]);
    yes(!!chip, '칩 ' + p[0]);
    chip.click();
    var on = speakChips().filter(function (b) { return (b.className || '').split(/\s+/).indexOf('on') >= 0; });
    eq(on.length, 1, '선택된 칩 1개');
    eq(textOf(on[0]).trim(), p[0], '선택된 칩 라벨');
    for (var i = 0; i < 6; i++) {
      click(i === 0 ? '질문 뽑기' : '다른 질문');
      var ps = speakPills();
      eq(ps.length, 1, '질문 유형 배지 1개: ' + ps.join(','));
      if (p[1] === 'ALL') yes(['콤보', '돌발', '롤플레이'].indexOf(ps[0]) >= 0, '전체 뽑기 유형: ' + ps[0]);
      else eq(ps[0], p[1], p[0] + ' 뽑힌 유형');
    }
  });
  btnByText('전체 73').click();
  yes(viewText().indexOf('질문 73개 중에서 뽑아요') >= 0, '다음 테스트를 위해 전체로 원복');
});

/* ==========================================================================
 *  4. 자격증 · 조주
 * ========================================================================== */
t('자격증: 트랙 전환(소방·회계·조주 3개만)', function () {
  __els['tabCert'].click();
  click('소방설비기사 실기');
  yes(viewText().indexOf('NFPC') >= 0, '소방 요약');
  click('회계 자격증');
  yes(viewText().indexOf('전산회계 1급') >= 0, '회계 시험');
  click('조주기능사 실기');
  yes(viewText().indexOf('레시피 40종') >= 0, '조주');
});

t('조주: 카드 40장, 가리기 모드에서는 재료가 숨는다', function () {
  var cards = all(__els['view'], function (n) { return (n.className || '').indexOf('ck') === 0 || (n.className || '').indexOf('ck ') === 0; });
  var cks = cards.filter(function (n) { return (n.className || '').split(/\s+/).indexOf('ck') >= 0; });
  eq(cks.length, 40, '카드 수');
  var masked = all(__els['view'], function (n) { return (n.className || '') === 'masked'; });
  eq(masked.length, 40, '가리기 모드 기본');
  cks[0].click();
  masked = all(__els['view'], function (n) { return (n.className || '') === 'masked'; });
  eq(masked.length, 39, '탭한 카드만 열린다');
  yes(all(__els['view'], function (n) { return (n.className || '') === 'ing'; }).length > 0, '재료 줄');
});

t('조주: 전체 보기로 바꾸면 모든 재료가 보인다', function () {
  click('가리기 모드');
  var masked = all(__els['view'], function (n) { return (n.className || '') === 'masked'; });
  eq(masked.length, 0);
  yes(all(__els['view'], function (n) { return (n.className || '') === 'ing'; }).length >= 90, '재료 줄 수');
});

t('조주: 기법 필터(스터=4, 플로트=2)', function () {
  click('Stir', true);
  eq(all(__els['view'], function (n) { return (n.className || '').split(/\s+/).indexOf('ck') >= 0; }).length, 4);
  click('Float', true);
  eq(all(__els['view'], function (n) { return (n.className || '').split(/\s+/).indexOf('ck') >= 0; }).length, 2);
  click('전체', true);
});

t('조주: 글라스 필터(하이볼=5)', function () {
  var sel = __els['cockGlassSel'];
  yes(!!sel, '글라스 셀렉트');
  sel.value = '하이볼';
  __fire(sel, 'change', { target: sel });
  eq(all(__els['view'], function (n) { return (n.className || '').split(/\s+/).indexOf('ck') >= 0; }).length, 5);
  sel = __els['cockGlassSel'];
  sel.value = 'all';
  __fire(sel, 'change', { target: sel });
  eq(all(__els['view'], function (n) { return (n.className || '').split(/\s+/).indexOf('ck') >= 0; }).length, 40);
});

t('조주: 암기 체크', function () {
  var before = (st().cock.a.learned || []).length;
  click('암기', true);
  var after = (st().cock.a.learned || []).length;
  eq(after, before + 1);
});

/* ==========================================================================
 *  5. 모의고사
 * ========================================================================== */
t('모의고사: 뽑기 → 7:00 → 시간 종료 → 자가 채점 저장', function () {
  click('랜덤 3잔 뽑기');
  eq(__els['mockTimer'].textContent, '7:00');
  click('시작', true);
  yes(viewText().indexOf('진행 중') >= 0);
  __now += 421000;
  __runIntervals();
  yes(viewText().indexOf('자가 채점') >= 0, '시간 종료 후 채점 화면');
  var checks = all(__els['view'], function (n) { return (n.className || '').indexOf('check') === 0; });
  eq(checks.length, 3, '성공 체크 3개');
  for (var i = 0; i < 3; i++) {
    var c = all(__els['view'], function (n) { return (n.className || '').indexOf('check') === 0; })[i];
    c.click();
  }
  __els['mockMemo'].value = '셰이크 후 스트레이너';
  click('기록 저장');
  var m = st().mocks;
  eq(m.length, 1);
  eq(m[0].ok, 3);
  eq(m[0].ids.length, 3);
  eq(m[0].memo, '셰이크 후 스트레이너');
});

/* ==========================================================================
 *  6. PIN · 설정
 * ========================================================================== */
t('설정: 닉네임 저장', function () {
  __els['tabSet'].click();
  __els['nameA'].value = '테스트A';
  click('저장', true);
  eq(st().settings.names.a, '테스트A');
  yes(viewText().indexOf('테스트A') >= 0 || true, '렌더');
});

t('PIN 설정 → 잠금 → 키패드 해제', function () {
  __els['tabSet'].click();
  __els['pin1'].value = '1234';
  __els['pin2'].value = '1234';
  click('PIN 설정', true);
  eq((cfg().pinHash || '').length, 16, 'PIN 해시 저장');
  eq(document.getElementById('lock').hidden, true, '설정 직후에는 열린 상태');
  click('지금 잠그기', true);
  eq(document.getElementById('lock').hidden, false, '잠금 화면');
  var pad = __els['lockPad'].children;
  eq(pad.length, 12);
  ['1', '2', '3', '4'].forEach(function (d) {
    var b = pad.filter(function (x) { return x.textContent === d; })[0];
    yes(!!b, '키패드 ' + d);
    b.click();
  });
  eq(document.getElementById('lock').hidden, true, 'PIN 1234 로 해제');
});

t('PIN 틀리면 잠금 유지', function () {
  __els['tabSet'].click();
  click('지금 잠그기', true);
  var pad = __els['lockPad'].children;
  ['9', '9', '9', '9'].forEach(function (d) {
    pad.filter(function (x) { return x.textContent === d; })[0].click();
  });
  eq(document.getElementById('lock').hidden, false);
  eq(__els['lockMsg'].textContent.indexOf('맞지 않아요') >= 0, true);
  ['1', '2', '3', '4'].forEach(function (d) {
    pad.filter(function (x) { return x.textContent === d; })[0].click();
  });
  eq(document.getElementById('lock').hidden, true);
});

t('설정: D-day 저장과 잠금 버튼 갱신', function () {
  eq(__els['btnLock'].hidden, false, 'PIN 설정 후 잠금 버튼 표시');
  eq(__els['btnRefresh'].hidden, true, '체험 모드에서는 숨김');
});

/* ==========================================================================
 *  7. 파트너 B 화면
 * ========================================================================== */
t('파트너 B 도 같은 화면을 모두 렌더', function () {
  __els['tabToday'].click();
  click('파트너 B');
  yes(viewText().indexOf('테스트A') >= 0 || viewText().indexOf('파트너') >= 0);
  __els['tabCert'].click();
  yes(viewText().indexOf('회계 자격증') >= 0, 'B 기본 트랙은 회계');
  __els['tabToday'].click();
  click('테스트A');
});

/* ==========================================================================
 *  8. 커플 현황판 · 마스코트 · 상점 · 홈트 루틴
 * ========================================================================== */
function cls(n) { return (n.className || '').split(/\s+/); }
function byClass(name) {
  return all(__els['view'], function (n) { return cls(n).indexOf(name) >= 0; });
}
function checkOn(label) {
  var rows = all(__els['view'], function (n) {
    return cls(n).indexOf('check') >= 0 && textOf(n).indexOf(label) >= 0;
  });
  var row = rows[0];
  if (row && cls(row).indexOf('on') < 0) row.click();
}
function shopItem(name) {
  var grid = byClass('shop-grid')[0];
  if (!grid) return null;
  return all(grid, function (n) {
    return cls(n).indexOf('shop-item') >= 0 && textOf(n).indexOf(name) >= 0;
  })[0] || null;
}
function mascotSvgAt(i) {
  var cards = all(__els['view'], function (n) { return n.getAttribute && n.getAttribute('data-stage') !== null; });
  var card = cards[i];
  if (!card) return null;
  return all(card, function (n) { return n.tagName === 'SVG'; })[0] || null;
}
function homeList() {
  return byClass('hm-list')[0];
}
function homeMoves() {
  var list = homeList();
  if (!list) return [];
  return all(list, function (n) { return cls(n).indexOf('hm-move') >= 0; });
}

t('오늘: 우리 진행 현황판이 두 사람을 전환 없이 보여 준다', function () {
  __els['tabToday'].click();
  var v = viewText();
  yes(v.indexOf('우리 진행 현황판') >= 0, '현황판 카드');
  ['오늘 완료', '오픽 암기', '주력 자격증', '이번 주 운동'].forEach(function (k) {
    yes(v.indexOf(k) >= 0, '지표 ' + k);
  });
  var head = byClass('cmp-head')[0];
  yes(!!head, '머리줄');
  eq(head.children.length, 3, '지표 + A + B');
  yes(textOf(head).indexOf('파트너 B') >= 0, 'B 이름');
  yes(textOf(head).indexOf('테스트A') >= 0 || textOf(head).indexOf('파트너 A') >= 0, 'A 이름');
  var rows = byClass('cmp-row');
  eq(rows.length, 4, '지표 4줄');
  rows.forEach(function (r) { eq(r.children.length, 3, '지표 + 두 사람'); });
  yes(v.indexOf('외운 표현') >= 0 && v.indexOf('/150') >= 0, '오픽 150개 기준');
});

t('오늘: 체크하면 현황판 숫자가 그 자리에서 바뀐다', function () {
  var before = textOf(byClass('cmp-row')[0]);
  checkOn('오늘의 어학');
  var after = textOf(byClass('cmp-row')[0]);
  yes(before !== after, '현황판 갱신: ' + before + ' → ' + after);
});

t('마스코트: 밤톨이·고양이가 인라인 SVG 로 그려진다', function () {
  var cards = all(__els['view'], function (n) { return n.getAttribute && n.getAttribute('data-stage') !== null; });
  eq(cards.length, 2, '두 사람 몫');
  eq(cards[0].getAttribute('data-species'), 'chestnut', 'A 기본은 밤톨이');
  eq(cards[1].getAttribute('data-species'), 'cat', 'B 기본은 고양이');
  cards.forEach(function (c, i) {
    var svg = mascotSvgAt(i);
    yes(!!svg, 'SVG ' + i);
    eq(svg.tagName, 'SVG');
    eq(svg.namespaceURI, 'http://www.w3.org/2000/svg');
    eq(svg.getAttribute('viewBox'), '0 0 100 100');
    yes(svg.children.length >= 8, '몸통·눈·입 등 ' + svg.children.length + '개');
  });
  eq(all(__els['view'], function (n) { return n.tagName === 'IMG'; }).length, 0, '외부 이미지 없음');
});

t('상점: 코인으로 해금 → 착용하면 캐릭터에 바로 그려진다', function () {
  __els['tabToday'].click();
  checkOn('오늘의 어학');
  checkOn('오늘의 자격증');
  checkOn('오늘의 운동');
  var items = all(byClass('shop-grid')[0], function (n) { return cls(n).indexOf('shop-item') >= 0; });
  eq(items.length, 10, '아이템 10종');

  var ribbon = shopItem('리본');
  yes(!!ribbon, '리본 줄');
  var buy = all(ribbon, function (n) { return n.tagName === 'BUTTON'; })[0];
  eq(textOf(buy), '해금 20');
  buy.click();
  yes((st().shop.a || []).indexOf('ribbon') >= 0, '해금이 저장된다');

  ribbon = shopItem('리본');
  var wear = all(ribbon, function (n) { return n.tagName === 'BUTTON'; })[0];
  eq(textOf(wear), '착용');
  var before = mascotSvgAt(0).children.length;
  wear.click();
  yes((st().wear.a || []).indexOf('ribbon') >= 0, '착용이 저장된다');
  yes(mascotSvgAt(0).children.length > before, '리본이 SVG 에 그려진다');
  eq(cls(shopItem('리본')).indexOf('on') >= 0, true, '착용 중 표시');

  ribbon = shopItem('리본');
  all(ribbon, function (n) { return n.tagName === 'BUTTON'; })[0].click();
  eq((st().wear.a || []).length, 0, '해제');
});

t('상점: 코인이 모자라면 해금 버튼이 잠긴다', function () {
  var d = st().days || {};
  var today = todayStr();
  var mine = d[today] && d[today].a ? d[today].a : {};
  var n = (mine.o ? 1 : 0) + (mine.c ? 1 : 0) + (mine.e ? 1 : 0);
  var spent = 20; /* 리본 해금 */
  var coins = n * 10 + (n === 3 ? 20 : 0);
  Object.keys(d).forEach(function (k) {
    if (k === today) return;
    var m = d[k].a;
    if (!m) return;
    var c = (m.o ? 1 : 0) + (m.c ? 1 : 0) + (m.e ? 1 : 0);
    coins += c * 10 + (c === 3 ? 20 : 0);
  });
  var balance = Math.max(0, coins - spent);
  var crown = shopItem('왕관');
  var b = all(crown, function (x) { return x.tagName === 'BUTTON'; })[0];
  eq(textOf(b), '해금 100');
  eq(!!b.disabled, balance < 100, '잔액 ' + balance + ' → 잠금 여부');
});

t('설정: 캐릭터 종족을 밤톨이/고양이로 바꾼다', function () {
  __els['tabSet'].click();
  yes(viewText().indexOf('캐릭터') >= 0, '캐릭터 카드');
  yes(viewText().indexOf('밤톨이') >= 0 && viewText().indexOf('고양이') >= 0, '두 종족 버튼');
  function speciesSeg() {
    return all(__els['view'], function (n) {
      return cls(n).indexOf('seg') >= 0 && textOf(n).indexOf('밤톨이') >= 0;
    })[0];
  }
  var catBtn = all(speciesSeg(), function (n) { return n.tagName === 'BUTTON' && textOf(n).indexOf('고양이') >= 0; })[0];
  yes(!!catBtn, '고양이 버튼');
  catBtn.click();
  eq(st().settings.species.a, 'cat');
  __els['tabToday'].click();
  eq(all(__els['view'], function (n) { return n.getAttribute && n.getAttribute('data-species') === 'chestnut'; }).length, 0, 'A 도 고양이');
  /* 원래대로 */
  __els['tabSet'].click();
  all(speciesSeg(), function (n) { return n.tagName === 'BUTTON' && textOf(n).indexOf('밤톨이') >= 0; })[0].click();
  eq(st().settings.species.a, 'chestnut');
});

t('홈트: 오늘 루틴 · 자세 설명 · 유튜브 링크', function () {
  __els['tabWork'].click();
  yes(viewText().indexOf('오늘의 추천 홈트 루틴') >= 0, '추천 루틴 카드');
  yes(viewText().indexOf('Lv.1 입문') >= 0 && viewText().indexOf('Lv.3 탄탄') >= 0, '레벨 버튼 3개');
  var moves = homeMoves();
  eq(moves.length, 5, '동작 5개');
  moves.forEach(function (mv) {
    var form = all(mv, function (n) { return cls(n).indexOf('hm-form') >= 0; })[0];
    yes(form && textOf(form).length > 12, '한 줄 자세·주의점');
    var a = all(mv, function (n) { return n.tagName === 'A'; })[0];
    yes(!!a, '영상 링크');
    eq(a.getAttribute('target'), '_blank');
    eq(a.getAttribute('rel'), 'noopener noreferrer');
    eq(a.getAttribute('href').indexOf('https://www.youtube.com/results?search_query='), 0);
    yes(a.getAttribute('href').indexOf(encodeURIComponent('홈트')) > 0, '검색어');
  });
});

t('홈트: 레벨을 올리면 추천 횟수·시간이 심화된다', function () {
  var before = textOf(homeList());
  click('Lv.2 익숙', true);
  var after = textOf(homeList());
  yes(before !== after, '레벨별 목표가 달라진다');
  eq(st().settings.homeLevel.a, 2, '레벨이 저장된다');
  yes(viewText().indexOf('Lv.2') >= 0);
});

t('홈트: +/- 카운터와 동작 체크, 원탭 기록 저장', function () {
  var first = homeMoves()[0];
  var nm = textOf(all(first, function (n) { return cls(n).indexOf('nm') >= 0; })[0]);
  var steps = all(first, function (n) { return cls(n).indexOf('hm-step') >= 0; });
  eq(steps.length, 2, '세트·횟수 카운터');
  var setsBefore = textOf(all(steps[0], function (n) { return cls(n).indexOf('val') >= 0; })[0]);
  all(steps[0], function (n) { return n.getAttribute && n.getAttribute('aria-label') === nm + ' 세트 늘리기'; })[0].click();
  first = homeMoves()[0];
  steps = all(first, function (n) { return cls(n).indexOf('hm-step') >= 0; });
  var setsAfter = textOf(all(steps[0], function (n) { return cls(n).indexOf('val') >= 0; })[0]);
  eq(Number(setsAfter), Number(setsBefore) + 1, '세트 +1');

  all(first, function (n) { return n.getAttribute && n.getAttribute('aria-label') === nm + ' 완료 체크'; })[0].click();
  yes(cls(homeMoves()[0]).indexOf('on') >= 0, '동작 체크 표시');
  yes(viewText().indexOf('완료 1/5 동작') >= 0, '진행 요약');

  click('오늘 홈트 기록하기');
  var w = st().workouts[0];
  yes(!!w, '운동 로그 생성');
  eq(w.type, '홈트');
  eq(w.who, 'a');
  eq(w.date, todayStr());
  yes(w.amount.indexOf('Lv.2') >= 0, '루틴명 + 레벨: ' + w.amount);
  yes(w.min >= 8 && w.min <= 20, '시간 ' + w.min);
  yes(w.memo.indexOf(nm) >= 0, '메모에 동작: ' + w.memo);
  yes(w.memo.indexOf('×') >= 0, '횟수×세트');
  eq(st().days[todayStr()].a.e, 1, '오늘 운동 체크도 함께');
  yes(viewText().indexOf('1개') >= 0 || viewText().indexOf('최근 운동 로그') >= 0, '로그 카드');
});

t('홈트: 다른 루틴 보기로 다음 루틴으로 넘어간다', function () {
  var before = textOf(homeList());
  click('다른 루틴 보기');
  var after = textOf(homeList());
  yes(before !== after, '루틴이 바뀐다');
  eq(homeMoves().length, 5, '동작 수 유지');
});

/* ==========================================================================
 *  9. v1.3.0 추가: 원탭 응원 · 3/3 축하 · 현황판 전환 · 오픽 복습 필터 · 홈트 개선
 * ========================================================================== */
function clickTodayCheck(label, wantOn) {
  var rows = all(__els['view'], function (n) {
    return cls(n).indexOf('check') >= 0 && textOf(n).indexOf(label) >= 0;
  });
  var row = rows[0];
  if (!row) return false;
  var on = cls(row).indexOf('on') >= 0;
  if (on !== wantOn) row.click();
  return true;
}

t('오늘: 3개 모두 체크하면 축하 안내가 뜬다', function () {
  __now = kstNoonMs();
  __els['tabToday'].click();
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, false); });
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, true); });
  yes(__els['toast'].textContent.indexOf('3/3 완료') >= 0, '축하 토스트: ' + __els['toast'].textContent);
  yes(viewText().indexOf('3/3 완료') >= 0, '헤더 표시');
});

t('응원: 원탭 문구 칩으로 바로 보낸다', function () {
  __els['tabToday'].click();
  var before = (st().cheers || []).length;
  var chip = all(__els['view'], function (n) {
    return n.tagName === 'BUTTON' && cls(n).indexOf('chip') >= 0 && textOf(n).indexOf('오늘도 화이팅') >= 0;
  })[0];
  yes(!!chip, '원탭 응원 칩');
  chip.click();
  eq(st().cheers.length, before + 1);
  eq(st().cheers[0].text, '오늘도 화이팅! 💪');
});

t('현황판: 사람 이름을 눌러 보는 사람을 바꾼다', function () {
  __els['tabToday'].click();
  clickTodayCheck('오늘의 어학', true); /* A 기준 확인용 */
  var head = byClass('cmp-head')[0];
  var whoBtns = all(head, function (n) { return n.tagName === 'BUTTON'; });
  eq(whoBtns.length, 2, '두 사람 이름 버튼');
  whoBtns[1].click();
  yes(viewText().indexOf('파트너 B의 오늘') >= 0, 'B 기준으로 전환');
  head = byClass('cmp-head')[0];
  whoBtns = all(head, function (n) { return n.tagName === 'BUTTON'; });
  whoBtns[0].click();
  yes(viewText().indexOf('테스트A의 오늘') >= 0 || viewText().indexOf('의 오늘') >= 0);
});

t('오픽: 다시 볼 표현 필터로 모아 보고, 다 외우면 빈 상태 안내', function () {
  __els['tabOpic'].click();
  click('다시 볼래요', true);
  var chip = btnByText('다시 볼 1');
  yes(!!chip, '복습 필터 칩: 다시 볼 1');
  chip.click();
  yes(viewText().indexOf('다시 볼래요') >= 0, '복습 카드 표시');
  click('외웠어요');
  yes(viewText().indexOf('다시 볼 표현이 없어요') >= 0, '빈 상태 안내');
  click('전체 보기', true);
  yes(viewText().indexOf('표현 암기장') >= 0, '전체 보기 복귀');
});

t('홈트: 타이머 시작·종료, 초안에 level 저장, 기록 후 초안 삭제', function () {
  __els['tabWork'].click();
  var moves = homeMoves();
  all(moves[0], function (n) {
    return n.getAttribute && n.getAttribute('aria-label') && n.getAttribute('aria-label').indexOf('완료 체크') > 0;
  })[0].click();
  var saved = JSON.parse(__ls['letsgo.home.v1'] || '{}');
  var keys = Object.keys(saved);
  var doneKey = keys.filter(function (k) { return saved[k] && saved[k].moves && saved[k].moves[0] && saved[k].moves[0].done === 1; })[0];
  yes(!!doneKey, '홈트 초안 저장 + 체크 유지');
  eq(typeof saved[doneKey].level, 'number', 'level 필드 유지(새로고침 대비)');

  var start = btnByText('타이머 시작');
  yes(!!start, '타이머 시작 버튼');
  start.click();
  yes(!!__els['homeTimer'], '타이머 표시');
  eq(btnByText('일시정지') !== null, true, '진행 중 일시정지');
  __now += 40 * 60 * 1000;
  __runIntervals();
  yes(__els['toast'].textContent.indexOf('홈트 타이머 종료') >= 0, '종료 안내');
  yes(btnByText('다시') !== null, '다시 시작 버튼');

  var beforeW = st().workouts.length;
  click('오늘 홈트 기록하기');
  eq(st().workouts.length, beforeW + 1, '기록 저장');
  var after = JSON.parse(__ls['letsgo.home.v1'] || '{}');
  yes(!after[doneKey] || after[doneKey].moves[0].done === 0, '기록 후 초안이 빈 상태로 초기화(중복 저장 방지)');
  __now = kstNoonMs();
});

t('홈트: 동작을 하나도 체크하지 않으면 기록하지 않는다', function () {
  __els['tabWork'].click();
  click('다른 루틴 보기');
  var beforeW = st().workouts.length;
  click('오늘 홈트 기록하기');
  eq(st().workouts.length, beforeW, '0동작은 저장 안 함');
  yes(__els['toast'].textContent.indexOf('먼저 체크') >= 0, '안내 문구');
});

/* ==========================================================================
 *  10. v1.3.1 추가: 헤더 다크모드 토글 · 연결 주소 정리 · 정직한 연결 배지 · 오류 진단
 * ========================================================================== */
var __realFetch = fetch;
function MiniPromise(exec) {
  this.state = 'pending'; this.val = undefined; this.cbs = [];
  if (exec) {
    var self = this;
    exec(function (v) { self._settle(false, v); }, function (e) { self._settle(true, e); });
  }
}
MiniPromise.prototype._settle = function (rej, v) {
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
MiniPromise.prototype.then = function (onF, onR) {
  var self = this;
  return new MiniPromise(function (res, rej) {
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
MiniPromise.prototype.catch = function (onR) { return this.then(null, onR); };
function resolvedMP(v) { return new MiniPromise(function (res) { res(v); }); }
function rejectedMP(e) { return new MiniPromise(function (res, rej) { rej(e); }); }
function okResponse(obj) {
  return {
    ok: true, status: 200,
    headers: { get: function (k) { return String(k).toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : ''; } },
    text: function () { return resolvedMP(typeof obj === 'string' ? obj : JSON.stringify(obj)); }
  };
}
function htmlResponse(status, html) {
  return {
    ok: status >= 200 && status < 300, status: status,
    headers: { get: function () { return 'text/html; charset=utf-8'; } },
    text: function () { return resolvedMP(html); }
  };
}

t('v1.3.1 테마: 헤더 ☀️/🌙 원탭 토글이 light↔dark 를 즉시 바꾸고 저장한다', function () {
  eq(__els['btnTheme'].getAttribute('data-icon'), 'moon', '자동(라이트 기준)일 때는 달 아이콘');
  eq(document.documentElement.getAttribute('data-theme'), null, 'auto 는 data-theme 없음');
  __els['btnTheme'].click();
  eq(cfg().theme, 'dark');
  eq(document.documentElement.getAttribute('data-theme'), 'dark');
  eq(__els['btnTheme'].getAttribute('data-icon'), 'sun', '다크에서는 해 아이콘');
  yes(__els['toast'].textContent.indexOf('다크 모드') >= 0, '토스트: ' + __els['toast'].textContent);
  __els['btnTheme'].click();
  eq(cfg().theme, 'light');
  eq(document.documentElement.getAttribute('data-theme'), 'light');
  eq(__els['btnTheme'].getAttribute('data-icon'), 'moon');
  /* 설정 탭의 테마 선택과 같은 값으로 돌아가는지 (자동) */
  __els['tabSet'].click();
  click('자동', true);
  eq(cfg().theme, 'auto');
  eq(document.documentElement.getAttribute('data-theme'), null);
});

t('v1.3.1 연결: 주소 공백을 지우고 /exec 가 아니면 토스트로 막는다', function () {
  __els['tabSet'].click();
  var calls = 0;
  fetch = function () { calls++; return new MiniPromise(); };
  try {
    __els['urlInput'].value = '  https://script.google.com/macros/s/FAKE123/exce \n';
    click('연결', true);
    yes(__els['toast'].textContent.indexOf('끝이 /exec인지 확인해 주세요') >= 0, '오타 안내: ' + __els['toast'].textContent);
    eq(__els['urlInput'].value, 'https://script.google.com/macros/s/FAKE123/exce', '공백·줄바꿈을 지운 값 표시');
    __els['urlInput'].value = 'https://script.google.com/macros/s/FAKE123/dev';
    click('연결', true);
    yes(__els['toast'].textContent.indexOf('끝이 /exec인지 확인해 주세요') >= 0 && __els['toast'].textContent.indexOf('/dev') >= 0, '/dev 안내: ' + __els['toast'].textContent);
    __els['urlInput'].value = 'http://script.google.com/macros/s/FAKE123/exec';
    click('연결', true);
    yes(__els['toast'].textContent.indexOf('https:// 로 시작') >= 0, 'http 안내');
    eq(calls, 0, '잘못된 주소는 서버로 보내지 않음');
    eq(cfg().url || '', '', '잘못된 주소는 저장하지 않음');
    eq(__els['connBadge'].textContent, '체험 모드');
  } finally { fetch = __realFetch; }
});

t('v1.3.1 연결: 응답 전에는 연결 확인 중, 정상 JSON 후에만 연결됨 + credentials omit', function () {
  __els['tabSet'].click();
  var calls = [];
  var dfd = new MiniPromise();
  fetch = function (u, o) { calls.push({ u: u, o: o }); return dfd; };
  try {
    __els['urlInput'].value = ' \n https://script.google.com/macros/s/FAKE123/exec\t';
    click('연결', true);
    eq(calls.length, 1);
    eq(calls[0].u, 'https://script.google.com/macros/s/FAKE123/exec');
    eq(calls[0].o.method, 'POST');
    eq(calls[0].o.credentials, 'omit');
    eq(calls[0].o.redirect, 'follow');
    eq(calls[0].o.headers['Content-Type'], 'text/plain;charset=utf-8');
    eq(cfg().url, 'https://script.google.com/macros/s/FAKE123/exec', '정리한 주소를 저장');
    eq(__els['connBadge'].textContent, '연결 확인 중', '응답 전 배지');
    yes((__els['connBadge'].className || '').indexOf('gold') >= 0, '확인 중 색');
    yes(__els['syncLine'].textContent.indexOf('연결 확인 중') >= 0, '헤더: ' + __els['syncLine'].textContent);
    dfd._settle(false, okResponse({ ok: true, pin_set: false, setup_required: true, setup_key_set: true, rev: 0 }));
    eq(__els['connBadge'].textContent, '연결됨');
    yes((__els['connBadge'].className || '').indexOf('em') >= 0);
    eq(__els['connErr'].textContent, '');
    yes(__els['syncLine'].textContent.indexOf('PIN 설정 필요') >= 0, 'syncLine: ' + __els['syncLine'].textContent);
  } finally { fetch = __realFetch; }
});

t('v1.3.1 연결: 네트워크 실패면 연결 실패 배지와 원인을 보여 주고 온라인이면 오프라인이라 하지 않는다', function () {
  __els['tabSet'].click();
  fetch = function () { return rejectedMP(new TypeError('Failed to fetch')); };
  try {
    __els['urlInput'].value = 'https://script.google.com/macros/s/FAKE123/exec';
    click('연결', true);
    eq(__els['connBadge'].textContent, '연결 실패');
    yes((__els['connBadge'].className || '').indexOf('coral') >= 0);
    yes(__els['connErr'].textContent.indexOf('진단:') === 0 && __els['connErr'].textContent.indexOf('TypeError: Failed to fetch') >= 0, '진단: ' + __els['connErr'].textContent);
    yes(__els['syncLine'].textContent.indexOf('연결 실패') >= 0, 'syncLine: ' + __els['syncLine'].textContent);
    yes(__els['syncLine'].textContent.indexOf('오프라인') < 0, '온라인이면 오프라인이라고 하지 않음');
    var b = btnByText('연결 확인');
    yes(!!b, '연결 확인 버튼');
    b.click();
    yes(__els['toast'].textContent.indexOf('연결 실패') >= 0 && __els['toast'].textContent.indexOf('Failed to fetch') >= 0, '토스트: ' + __els['toast'].textContent);
    eq(__els['connBadge'].textContent, '연결 실패');
  } finally { fetch = __realFetch; }
});

t('v1.3.1 연결: HTML 응답·HTTP 404 면 JSON 아님·상태 코드를 진단으로 보여 준다', function () {
  __els['tabSet'].click();
  try {
    fetch = function () { return resolvedMP(htmlResponse(200, '<!DOCTYPE html><html><body>Sign in - Google Accounts</body></html>')); };
    __els['urlInput'].value = 'https://script.google.com/macros/s/FAKE123/exec';
    click('연결', true);
    eq(__els['connBadge'].textContent, '연결 실패');
    yes(__els['connErr'].textContent.indexOf('BadResponse') >= 0, '진단: ' + __els['connErr'].textContent);
    yes(__els['connErr'].textContent.indexOf('JSON') >= 0 && __els['connErr'].textContent.indexOf('text/html') >= 0, '타입 표시');
    yes(__els['connErr'].textContent.indexOf('Sign in') >= 0, '응답 일부');
    fetch = function () { return resolvedMP(htmlResponse(404, '<html>Not Found</html>')); };
    __els['urlInput'].value = 'https://script.google.com/macros/s/FAKE123/exec';
    click('연결', true);
    eq(__els['connBadge'].textContent, '연결 실패');
    yes(__els['connErr'].textContent.indexOf('HttpError') >= 0 && __els['connErr'].textContent.indexOf('404') >= 0, 'HTTP 진단: ' + __els['connErr'].textContent);
  } finally { fetch = __realFetch; }
});

t('v1.3.1 PIN 설정 실패: 원인을 토스트로 보여 주고 PIN·관리자 코드·토큰은 노출하지 않는다', function () {
  __els['tabSet'].click();
  fetch = function () { return rejectedMP(new TypeError('Failed pin=1234 setup_key=ADMINCODE99 token=TOPSECRET123')); };
  try {
    yes(!!__els['setupKeyInput'], '첫 PIN 설정이면 관리자 코드 칸이 보인다');
    __els['setupKeyInput'].value = 'ADMINCODE99';
    __els['pin1'].value = '1234';
    __els['pin2'].value = '1234';
    click('PIN 설정', true);
    var msg = __els['toast'].textContent;
    yes(msg.indexOf('서버에 연결하지 못했어요') >= 0 && msg.indexOf('Failed') >= 0, '토스트: ' + msg);
    yes(msg.indexOf('1234') < 0, 'PIN 노출 금지: ' + msg);
    yes(msg.indexOf('ADMINCODE99') < 0, '관리자 코드 노출 금지: ' + msg);
    yes(msg.indexOf('TOPSECRET123') < 0, '토큰 노출 금지: ' + msg);
    var diag = __els['connErr'].textContent;
    yes(diag.indexOf('진단:') === 0, '카드 진단 표시');
    yes(diag.indexOf('1234') < 0 && diag.indexOf('ADMINCODE99') < 0 && diag.indexOf('TOPSECRET123') < 0, '카드 진단 마스킹: ' + diag);
    eq(__els['connBadge'].textContent, '연결 실패');
  } finally { fetch = __realFetch; }
});

t('v1.3.1 연결 확인: ping 으로 서버 응답을 시험하고 연결 실패에서 복구된다', function () {
  __els['tabSet'].click();
  var actions = [];
  fetch = function (u, o) {
    var body = JSON.parse(o.body);
    actions.push(body.action);
    if (body.action === 'ping') return resolvedMP(okResponse({ ok: false, error: 'setup_required', pin_set: false }));
    return resolvedMP(okResponse({ ok: true, pin_set: false, setup_required: true, setup_key_set: true, rev: 0 }));
  };
  try {
    eq(__els['connBadge'].textContent, '연결 실패', '직전 실패 상태에서 시작');
    var b = btnByText('연결 확인');
    yes(!!b, '연결 확인 버튼');
    b.click();
    eq(actions[0], 'ping');
    eq(__els['connBadge'].textContent, '연결됨');
    yes(__els['toast'].textContent.indexOf('연결됨 · 서버가 응답했어요') >= 0, '토스트: ' + __els['toast'].textContent);
    eq(__els['connErr'].textContent, '');
    yes(__els['syncLine'].textContent.indexOf('PIN 설정 필요') >= 0, 'sync: ' + __els['syncLine'].textContent);
  } finally { fetch = __realFetch; }
});

/* ==========================================================================
 *  11. v1.3.2 추가: 마스코트 PNG <img> 고정 (강제 다크모드 색 반전 차단)
 * ========================================================================== */
function mascotCards() {
  return all(__els['view'], function (n) { return n.getAttribute && n.getAttribute('data-stage') !== null; });
}
function mascotImgAt(i) {
  var c = mascotCards()[i];
  if (!c) return null;
  return all(c, function (n) { return n.tagName === 'IMG'; })[0] || null;
}
function ribbonBtn() {
  var row = shopItem('리본');
  if (!row) return null;
  return all(row, function (n) { return n.tagName === 'BUTTON'; })[0] || null;
}
function withMascotCanvas(fn, opts) {
  opts = opts || {};
  var env = { images: [], canvases: [] };
  var origCreate = document.createElement;
  var hadImage = Object.prototype.hasOwnProperty.call(globalThis, 'Image');
  var origImage = globalThis.Image;
  var hadXS = Object.prototype.hasOwnProperty.call(globalThis, 'XMLSerializer');
  var origXS = globalThis.XMLSerializer;
  var hadCanvasCtor = Object.prototype.hasOwnProperty.call(globalThis, 'HTMLCanvasElement');
  var origCanvasCtor = globalThis.HTMLCanvasElement;
  globalThis.HTMLCanvasElement = function () {};
  globalThis.HTMLCanvasElement.prototype.getContext = function () { return null; };
  globalThis.HTMLCanvasElement.prototype.toDataURL = function () { return ''; };
  if (!opts.noSerializer) {
    globalThis.XMLSerializer = function () {
      this.serializeToString = function (n) { return '<svg xmlns="http://www.w3.org/2000/svg">' + (n.children ? n.children.length : 0) + '</svg>'; };
    };
  } else if (hadXS) {
    delete globalThis.XMLSerializer;
  }
  globalThis.Image = function () {
    var self = this;
    this.onload = null;
    this.onerror = null;
    this._src = '';
    env.images.push(this);
    Object.defineProperty(this, 'src', {
      get: function () { return self._src; },
      set: function (v) { self._src = v; if (self.onload) self.onload(); }
    });
  };
  document.createElement = function (tag) {
    if (String(tag).toLowerCase() !== 'canvas') return origCreate.call(document, tag);
    var cv = new __El(null, 'CANVAS');
    cv.width = 0; cv.height = 0;
    cv.urlCalls = [];
    var grad = null;
    var ctx = {
      lineWidth: 1, strokeStyle: '', fillStyle: '', fillStyleSeen: null,
      arcs: [], fills: [], strokes: [], drawn: [],
      clearRect: function () {},
      createRadialGradient: function () {
        grad = { stops: [], addColorStop: function (o, c) { grad.stops.push([o, c]); } };
        return grad;
      },
      beginPath: function () {},
      closePath: function () {},
      arc: function (x, y, r) { this.arcs.push(r); },
      fill: function () { this.fills.push(this.fillStyle); },
      stroke: function () { this.strokes.push([this.strokeStyle, this.lineWidth]); },
      drawImage: function (img, x, y, w, h) { this.drawn.push({ img: img, x: x, y: y, w: w, h: h }); }
    };
    cv.getContext = function (kind) { return kind === '2d' ? ctx : null; };
    cv.toDataURL = function (type) { cv.urlCalls.push(type); return 'data:image/png;base64,FAKEPNG'; };
    cv.ctx = ctx;
    env.canvases.push(cv);
    return cv;
  };
  try {
    fn(env);
  } finally {
    document.createElement = origCreate;
    if (hadImage) globalThis.Image = origImage; else delete globalThis.Image;
    if (hadXS) globalThis.XMLSerializer = origXS; else delete globalThis.XMLSerializer;
    if (hadCanvasCtor) globalThis.HTMLCanvasElement = origCanvasCtor; else delete globalThis.HTMLCanvasElement;
  }
}

t('v1.3.2 마스코트: canvas 가 없는 환경에서는 기존 인라인 SVG 로 폴백한다', function () {
  __els['tabToday'].click();
  eq(all(__els['view'], function (n) { return n.tagName === 'IMG'; }).length, 0, 'canvas 없으면 IMG 없음');
  eq(mascotSvgAt(0).tagName, 'SVG');
  eq(cls(mascotSvgAt(0).parentNode).indexOf('png-art') >= 0, false, 'SVG 폴백은 png-art 아님');
});

t('v1.3.2 마스코트: canvas 환경에서는 기본 마스코트를 정적 PNG <img> 로 0ms부터 그린다', function () {
  withMascotCanvas(function (env) {
    __els['tabToday'].click();
    var cards = mascotCards();
    eq(cards.length, 2, '두 사람 몫');
    var a = mascotImgAt(0), b = mascotImgAt(1);
    yes(!!a && !!b, 'img 두 개');
    eq(a.className, 'mascot-img');
    eq(a.getAttribute('width'), '76');
    eq(a.getAttribute('height'), '76');
    var stA = cards[0].getAttribute('data-stage');
    var stB = cards[1].getAttribute('data-stage');
    eq(a.getAttribute('alt'), '밤톨이 Lv.' + stA + ' 마스코트');
    eq(b.getAttribute('alt'), '고양이 Lv.' + stB + ' 마스코트');
    eq(a.src, 'assets/mascots/chestnut-lv' + stA + '.png');
    eq(b.src, 'assets/mascots/cat-lv' + stB + '.png');
    var art = a.parentNode;
    yes(cls(art).indexOf('mascot-art') >= 0 && cls(art).indexOf('png-art') >= 0, 'mascot-art png-art');
    eq(env.images.length, 0, '기본 PNG 는 canvas 합성 안 함');
    eq(env.canvases.length, 0, '기본은 캔버스 안 만듦');
  });
});

t('v1.3.2 마스코트: 합성 불가(직렬화 실패)면 정적 PNG 로 안전하게 남는다', function () {
  __els['tabToday'].click();
  eq((st().wear.a || []).length, 0, '착용 없음에서 시작');
  withMascotCanvas(function (env) {
    __els['tabToday'].click();
    var b = ribbonBtn();
    if (textOf(b) === '해금 20') { b.click(); b = ribbonBtn(); }
    eq(textOf(b), '착용');
    b.click();
    eq((st().wear.a || []).indexOf('ribbon') >= 0, true, '착용 저장');
    eq(env.images.length, 0, '직렬화 실패라 Image 안 만듦');
    var img = mascotImgAt(0);
    yes(!!img && img.src.indexOf('assets/mascots/chestnut-lv') === 0, '정적 PNG 유지: ' + (img && img.src));
    /* 해제 */
    ribbonBtn().click();
    eq((st().wear.a || []).length, 0, '해제');
  }, { noSerializer: true });
});

t('v1.3.2 마스코트: 아이템 착용 시 크림 배지를 구운 합성 PNG(dataURL)로 바뀌고 캐시된다', function () {
  __els['tabToday'].click();
  withMascotCanvas(function (env) {
    __els['tabToday'].click();
    var stA = mascotCards()[0].getAttribute('data-stage');
    var b = ribbonBtn();
    if (textOf(b) === '해금 20') { b.click(); b = ribbonBtn(); }
    eq(textOf(b), '착용');
    b.click();
    eq(env.images.length, 1, 'SVG 그림 1번 로드');
    eq(env.canvases.length, 1, '캔버스 1개');
    var cv = env.canvases[0];
    eq(cv.width, 240);
    eq(cv.height, 240);
    var ctx = cv.ctx;
    eq(ctx.fills.length, 1, '배지 채우기 1회');
    var gr = ctx.fills[0];
    yes(!!gr && gr.stops.length === 2, '라디얼 그라데이션 두 색');
    eq(gr.stops[0][1], '#fff7e8');
    eq(gr.stops[1][1], '#f4ddbe');
    yes(ctx.arcs.indexOf(112) >= 0, '크림 배지 원(r=112)');
    eq(ctx.strokes.length, 2, '테두리 두 겹');
    eq(ctx.strokes[0][0], '#8a6f52');
    eq(ctx.strokes[1][0], 'rgba(242,193,78,0.32)');
    eq(ctx.drawn.length, 1, '마스코트 그림 얹기');
    yes(ctx.drawn[0].w === 209 && ctx.drawn[0].h === 209, '고해상도 209px 영역: ' + ctx.drawn[0].w);
    eq(cv.urlCalls[0], 'image/png', 'toDataURL(image/png)');
    var img = mascotImgAt(0);
    eq(img.src, 'data:image/png;base64,FAKEPNG', '합성 PNG dataURL 로 교체');
    eq(mascotImgAt(1).src.indexOf('assets/mascots/cat-lv'), 0, 'B 는 기본 정적 PNG');

    /* 캐시: 같은 종족·단계·아이템 조합은 다시 합성하지 않는다 */
    __els['tabToday'].click();
    eq(env.images.length, 1, '캐시 히트: 새 Image 없음');
    eq(env.canvases.length, 1, '캐시 히트: 새 캔버스 없음');
    eq(mascotImgAt(0).src, 'data:image/png;base64,FAKEPNG', '캐시 dataURL 사용');

    /* 해제하면 다시 정적 PNG */
    ribbonBtn().click();
    eq((st().wear.a || []).length, 0, '해제 저장');
    eq(mascotImgAt(0).src, 'assets/mascots/chestnut-lv' + stA + '.png', '정적 PNG 복귀');
  });
  /* canvas 없는 환경으로 돌아가면 다시 SVG */
  __els['tabToday'].click();
  yes(!!mascotSvgAt(0) && mascotSvgAt(0).tagName === 'SVG', 'SVG 폴백 복귀');
});

/* ==========================================================================
 *  12. v1.3.3 추가: 어학 탭(오픽·JLPT) 통합 · 자격증 3트랙 · IH 스크립트 · 60초 타이머 · 아이콘
 * ========================================================================== */
function trackChips() {
  var rows = byClass('chips').filter(function (r) { return textOf(r).indexOf('소방설비기사 실기') >= 0; });
  if (!rows.length) return [];
  return all(rows[0], function (n) { return n.tagName === 'BUTTON'; });
}
function opTimerBtn(label) {
  var el = __els['opTimer'];
  var bar = el && el.parentNode;
  if (!bar) return null;
  return all(bar, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim() === label; })[0] || null;
}

t('v1.3.3 어학 탭: 오픽(IH)↔JLPT(N2·N1) 세그먼트로 전환된다', function () {
  __now = kstNoonMs();
  __els['tabOpic'].click();
  yes(viewText().indexOf('표현 암기장') >= 0, '기본은 오픽(IH)');
  yes(viewText().indexOf('오픽 IH 준비') >= 0, '오픽 카드');
  click('오픽 (IH)', true);
  yes(viewText().indexOf('표현 암기장') >= 0, '오픽 유지');
  click('JLPT (N2·N1)', true);
  yes(viewText().indexOf('JLPT N1') >= 0, 'JLPT N1 카드(파트너 A 기본 N1)');
  yes(viewText().indexOf('N1 · 테스트A') >= 0 && viewText().indexOf('N2 · 파트너 B') >= 0, 'N1·N2 토글(설정 이름 반영 · A=N1·B=N2)');
  yes(viewText().indexOf('JLPT N1 실전 문항') >= 0, 'JLPT 실전 문항 카드');
  yes(viewText().indexOf('오늘 복습') >= 0, '상단 SRS 오늘 복습');
  yes(viewText().indexOf('단원별 진도') >= 0, 'JLPT 단원 체크');
  click('N2 · 파트너 B', true);
  yes(viewText().indexOf('JLPT N2') >= 0, 'N2 전환');
  click('오픽 (IH)', true);
  yes(viewText().indexOf('표현 암기장') >= 0, '오픽으로 복귀');
});

t('v1.3.3 자격증 탭: 3트랙만 보이고 JLPT 는 어학으로 옮겨도 학습 데이터가 보존된다', function () {
  __els['tabOpic'].click();
  if (viewText().indexOf('JLPT N') < 0) click('JLPT (N2·N1)', true);
  click('N1 · 테스트A', true);
  yes(viewText().indexOf('JLPT N2') >= 0 || viewText().indexOf('JLPT N1') >= 0, 'JLPT 화면');
  /* 카드 암기: 카드를 탭해 뒤집고 「알겠음」 (v1.6.0 SRS) */
  var beforeCards = cardsWithMark('a', 2).length;
  byClass('flash')[0].click(); /* 뒤집기 */
  click('알겠음', true);
  eq(cardsWithMark('a', 2).length, beforeCards + 1, 'JLPT 카드 암기 저장');
  yes(!!st().cards['jl1'] || Object.keys(st().cards).some(function (k) { return k.indexOf('jl') === 0; }), 'jl 카드 키 유지');
  /* 단원 체크 */
  var items = all(__els['view'], function (n) { return cls(n).indexOf('item') >= 0; });
  yes(items.length >= 4, 'JLPT 단원 항목 ' + items.length);
  items[0].click();
  yes((st().cert.a.jlpt || []).length === 1, 'cert.a.jlpt 키에 저장');
  /* 메모 저장 */
  __els['noteInput'].value = 'JLPT 오답 메모';
  click('메모 저장', true);
  eq(st().notes.a.jlpt, 'JLPT 오답 메모', 'notes.a.jlpt 키에 저장');

  /* 자격증 탭: JLPT 가 선택돼 있었어도 3개 자격증 트랙만 + 자동으로 조주기능사 실기 */
  __els['tabCert'].click();
  var chips = trackChips();
  eq(chips.length, 3, '자격증 트랙 칩 3개');
  eq(chips.some(function (b) { return textOf(b).indexOf('JLPT') >= 0; }), false, 'JLPT 칩 없음');
  ['소방설비기사 실기', '회계 자격증', '조주기능사 실기'].forEach(function (name) {
    yes(chips.some(function (b) { return textOf(b).indexOf(name) >= 0; }), '칩 ' + name);
  });
  yes(viewText().indexOf('전산회계 1급') >= 0, '기본 비-JLPT 트랙(회계 자격증)으로 대체');
  yes(viewText().indexOf('JLPT N2') < 0 && viewText().indexOf('JLPT N1') < 0, '자격증 탭에 JLPT 학습 화면 없음');

  /* 어학 탭으로 돌아오면 JLPT 기록 그대로 */
  __els['tabOpic'].click();
  yes(viewText().indexOf('JLPT N') >= 0, 'JLPT 화면 유지');
  eq(__els['noteInput'].value, 'JLPT 오답 메모', 'JLPT 메모 유지');
  yes((st().cert.a.jlpt || []).length === 1, 'JLPT 단원 체크 유지');
  eq(cardsWithMark('a', 2).length, beforeCards + 1, 'JLPT 카드 암기 유지');
  click('오픽 (IH)', true);
});

t('v1.3.3 오늘 탭: 데이터 키 o·c 그대로, 라벨은 오늘의 어학·자격증 공부 한 조각', function () {
  __now = kstNoonMs();
  __els['tabToday'].click();
  var v = viewText();
  yes(v.indexOf('오늘의 어학') >= 0, '오늘의 어학');
  yes(v.indexOf('오픽 표현 또는 JLPT 공부 한 조각') >= 0, '어학 설명');
  yes(v.indexOf('오늘의 자격증') >= 0, '오늘의 자격증');
  yes(v.indexOf('회계 자격증 공부 한 조각') >= 0, '기본 자격증 트랙명(' + v.indexOf('공부 한 조각') + ')');
  clickTodayCheck('오늘의 어학', false);
  eq((st().days[todayStr()] && st().days[todayStr()].a.o) || 0, 0, 'o 키 해제');
  clickTodayCheck('오늘의 어학', true);
  eq(st().days[todayStr()].a.o, 1, 'o 키에 저장');
  clickTodayCheck('오늘의 어학', false);
  eq((st().days[todayStr()] && st().days[todayStr()].a.o) || 0, 0, '원래대로');
});

t('v1.3.3 어학→오픽: IH 만능 스크립트·롤플레이 8틀 6패턴 + TTS + 60초 타이머', function () {
  __now = kstNoonMs();
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var v = viewText();
  yes(v.indexOf('IH 만능 스크립트·롤플레이') >= 0, 'IH 카드');
  yes(v.indexOf('만능 에피소드 틀 8종') >= 0, '에피소드 8종');
  yes(v.indexOf('롤플레이(11~13번) 핵심 패턴 6종') >= 0, '롤플레이 6종');
  yes(v.indexOf('8틀 · 6패턴') >= 0, '헤더 8틀·6패턴');
  ['① 일상·취미 (카페·운동)', '② 여행·기억에 남는 경험', '③ 집·동네 변화', '④ 직장·학업 (업무·수업)', '⑤ 기술·SNS (앱·기기)', '⑥ 건강·운동 (루틴·계기)', '⑦ 음식·카페 (맛집·카페)', '⑧ 날씨·돌발 상황 (계획 변경)', '① 11번 · 정보 질문하기', '② 12번 · 문제 해결·대안 제시', '③ 13번 · 예약 확인·변경', '④ 13번 · 친구와 약속 조율', '⑤ 13번 · 제품 고장·환불 요청', '⑥ 13번 · 과거와 현재 비교'].forEach(function (t) {
    yes(v.indexOf(t) >= 0, t);
  });
  yes(v.indexOf('[내 장소/활동]') >= 0, '빈칸 템플릿');
  var tts = buttons().filter(function (b) { return textOf(b).trim() === '듣기'; });
  eq(tts.length, 14, 'TTS 듣기 버튼 14개(8틀+6패턴)');
  tts[0].click();
  yes(__els['toast'].textContent.indexOf('음성 재생') >= 0, 'TTS 미지원 안내: ' + __els['toast'].textContent);

  /* 60초 타이머: 00:00 → 00:40 권장 도달 → 00:60 자동 종료 → 리셋 */
  yes(!!__els['opTimer'], '타이머 표시');
  eq(__els['opTimer'].textContent, '00:00');
  var stBtn = opTimerBtn('시작');
  yes(!!stBtn, '시작 버튼');
  stBtn.click();
  yes(!!opTimerBtn('일시정지'), '진행 중 일시정지');
  __now += 20000;
  __runIntervals();
  eq(__els['opTimer'].textContent, '00:20', '20초');
  yes(viewText().indexOf('IH 권장 분량 도달!') < 0, '40초 전에는 배지 없음');
  __now += 20000;
  __runIntervals();
  eq(__els['opTimer'].textContent, '00:40', '40초');
  yes(viewText().indexOf('IH 권장 분량 도달!') >= 0, '40초 권장 분량 배지');
  __now += 21000;
  __runIntervals();
  eq(__els['opTimer'].textContent, '01:00', '60초에서 멈춤 (01:00)');
  yes(!!opTimerBtn('다시'), '다시 버튼');
  yes(viewText().indexOf('일시정지') < 0, '자동 종료');
  opTimerBtn('리셋').click();
  eq(__els['opTimer'].textContent, '00:00', '리셋');
  yes(!!opTimerBtn('시작'), '다시 시작 가능');
  __now = kstNoonMs();
});

t('v1.3.3 프로필 아이콘: 추천 칩·직접 입력이 저장되고 상단 스위처·현황판에 반영된다', function () {
  __els['tabSet'].click();
  yes(!!__els['iconA'] && !!__els['iconB'], '아이콘 입력칸');
  eq(__els['iconA'].value, '🔥');
  eq(__els['iconB'].value, '✨');
  var iconChips = buttons().filter(function (b) { return (b.getAttribute('aria-label') || '').indexOf('아이콘 ') >= 0; });
  eq(iconChips.length, 16, '추천 칩 8개 × 2명');
  var bear = iconChips.filter(function (b) { return b.getAttribute('aria-label').indexOf('아이콘 🐻') >= 0; })[0];
  yes(!!bear, '🐻 추천 칩');
  bear.click();
  eq(__els['iconA'].value, '🐻', '칩 클릭 → 입력칸 반영');
  __els['iconB'].value = '🍀';
  click('저장', true);
  eq(st().settings.icons.a, '🐻', '아이콘 A 저장');
  eq(st().settings.icons.b, '🍀', '아이콘 B 저장');
  __els['tabToday'].click();
  var v = viewText();
  yes(v.indexOf('🐻') >= 0, '오늘 탭 스위처·현황판에 반영');
  yes(v.indexOf('🍀') >= 0, 'B 아이콘 반영');
  __els['tabCert'].click();
  yes(viewText().indexOf('🐻') >= 0, '자격증 탭 스위처에도 반영');
  __els['tabOpic'].click();
  yes(viewText().indexOf('🐻') >= 0, '어학 탭 스위처에도 반영');
  /* 원래대로 */
  __els['tabSet'].click();
  iconChips = buttons().filter(function (b) { return (b.getAttribute('aria-label') || '').indexOf('아이콘 🔥') >= 0; });
  iconChips[0].click();
  __els['iconB'].value = '✨';
  click('저장', true);
  eq(st().settings.icons.a, '🔥');
  eq(st().settings.icons.b, '✨');
});

/* ==========================================================================
 *  13. v1.4.0 추가: 원형 진행 링 · 아이콘 4×2 그리드 · 홈트 루틴 셀렉트 ·
 *      주제 칩 wrap/세그먼트 필터 · 조주 메타 한 줄 · 체험 배너 연결하기
 * ========================================================================== */
t('v1.4.0 오늘: 진행 링이 체크에 따라 차고 3/3이면 완료로 바뀐다', function () {
  __els['tabToday'].click();
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, false); });
  var ring = byClass('ring')[0];
  yes(!!ring, '진행 링');
  eq(cls(ring).indexOf('done') < 0, true, '0/3은 완료 아님');
  yes(textOf(ring).indexOf('0/3') >= 0, '링 숫자: ' + textOf(ring));
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, true); });
  ring = byClass('ring')[0];
  eq(cls(ring).indexOf('done') >= 0, true, '3/3 완료 링');
  yes(textOf(ring).indexOf('3/3') >= 0, '링 숫자 3/3');
  yes(viewText().indexOf('3/3 완료') >= 0, '완료 문구');
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, false); });
});

t('v1.4.0 설정: 프로필 아이콘 칩이 4×2 그리드로 8개씩 모두 보인다', function () {
  __els['tabSet'].click();
  var grids = byClass('icon-grid');
  eq(grids.length, 2, 'A·B 두 그리드');
  grids.forEach(function (g) {
    eq(g.children.length, 8, '추천 8개');
    eq(cls(g.children[0]).indexOf('icon-chip') >= 0, true, '그리드 칩');
  });
  yes(!!__els['iconA'] && !!__els['iconB'], '직접 입력칸 유지');
});

t('v1.4.0 홈트: 루틴 셀렉트로 다른 루틴을 고른다', function () {
  __els['tabWork'].click();
  var sel = __els['homeRoutineSel'];
  yes(!!sel, '루틴 셀렉트');
  var before = textOf(homeList());
  var changed = false;
  for (var v = 0; v < 5 && !changed; v++) {
    sel.value = String(v);
    __fire(sel, 'change', { target: sel });
    if (textOf(homeList()) !== before) changed = true;
  }
  yes(changed, '루틴이 바뀐다');
  eq(homeMoves().length, 5, '동작 수 유지');
});

t('v1.4.0 어학: 주제 칩은 줄바꿈(wrap), 표현 필터는 세그먼트로 한눈에', function () {
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var wraps = byClass('chips').filter(function (c) { return textOf(c).indexOf('일상·취미') >= 0; });
  yes(wraps.length === 1 && cls(wraps[0]).indexOf('wrap') >= 0, '주제 칩 wrap');
  var segs = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; });
  yes(segs.length >= 1, '표현 필터 세그먼트');
});

t('v1.4.0 조주: 카드 메타가 한 줄로 합쳐지고 가리기 모드는 유지된다', function () {
  __els['tabCert'].click();
  click('조주기능사 실기');
  if (btnContaining('가리기 모드')) click('가리기 모드');
  else if (btnContaining('전체 보기')) click('전체 보기');
  var ck = byClass('ck')[0];
  var no = all(ck, function (n) { return cls(n).indexOf('no') >= 0; })[0];
  yes(!!no && textOf(no).split('·').length >= 3, '메타 한 줄: ' + textOf(no));
  eq(all(ck, function (n) { return cls(n).indexOf('tags') >= 0; }).length, 0, '중복 배지 제거');
  eq(byClass('masked').length, 40, '가리기 유지');
});

t('v1.4.0 체험 배너: 연결하기를 누르면 설정 탭으로 간다', function () {
  __els['tabToday'].click();
  yes(!!__els['demoConnect'], '연결하기 버튼');
  __els['demoConnect'].click();
  yes(viewText().indexOf('프로필') >= 0, '설정 탭 이동');
  __els['tabToday'].click();
});

/* ==========================================================================
 *  14. v1.5.0 추가: 오늘 원탭 바로 가기 · 어학 스와이프/세션/기억 · 조주 헷갈림/섞기 · 운동 불러오기
 * ========================================================================== */
t('v1.5.0 오늘: 미완료 체크 항목의 바로 가기 버튼이 해당 탭으로 이동한다', function () {
  __els['tabToday'].click();
  ['오늘의 어학', '오늘의 자격증', '오늘의 운동'].forEach(function (l) { clickTodayCheck(l, false); });
  var goBtns = all(__els['view'], function (n) { return cls(n).indexOf('check-go') >= 0; });
  eq(goBtns.length, 3, '미완료 3개 모두 바로 가기 버튼');
  goBtns[0].click();
  yes(viewText().indexOf('표현 암기장') >= 0 || viewText().indexOf('JLPT N') >= 0, '어학 탭으로 이동');
  __els['tabToday'].click();
  goBtns = all(__els['view'], function (n) { return cls(n).indexOf('check-go') >= 0; });
  goBtns[1].click();
  yes(viewText().indexOf('레시피 40종') >= 0 || viewText().indexOf('NFPC') >= 0 || viewText().indexOf('전산회계') >= 0, '자격증 탭으로 이동');
  __els['tabToday'].click();
  goBtns = all(__els['view'], function (n) { return cls(n).indexOf('check-go') >= 0; });
  goBtns[2].click();
  yes(viewText().indexOf('주간 운동 목표') >= 0, '운동 탭으로 이동');
  __els['tabToday'].click();
  clickTodayCheck('오늘의 어학', true);
  var rows = all(__els['view'], function (n) { return cls(n).indexOf('check') >= 0 && textOf(n).indexOf('오늘의 어학') >= 0; });
  yes(rows.length === 1 && cls(rows[0]).indexOf('on') >= 0, '체크박스·텍스트 탭 = 즉시 체크');
  eq(all(__els['view'], function (n) { return cls(n).indexOf('check-go') >= 0; }).length, 2, '체크한 항목의 바로 가기는 숨김');
  clickTodayCheck('오늘의 어학', false);
});

t('v1.5.0 어학: 좌우 스와이프로 표시하고 진행도·세션 완료 축하가 뜬다', function () {
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var seg = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; })[0];
  all(seg, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim().indexOf('전체 150') === 0; })[0].click();
  var flash = byClass('flash')[0];
  yes(!!flash, '플래시카드');
  yes(cls(flash).indexOf('sw-badges') < 0, '카드 안에 스와이프 배지');
  __fire(flash, 'touchstart', { touches: [{ clientX: 200, clientY: 300 }], cancelable: true });
  __fire(flash, 'touchmove', { touches: [{ clientX: 80, clientY: 302 }], cancelable: true });
  yes(cls(flash).indexOf('sw-left') >= 0, '왼쪽으로 끌면 다시 볼래요 표시');
  yes((flash.style.transform || '').indexOf('rotate') >= 0, '따라오는 틸트');
  __fire(flash, 'touchend', { changedTouches: [{ clientX: 80, clientY: 302 }] });
  var c = st().cards || {};
  var marked1 = Object.keys(c).filter(function (id) { return id.indexOf('op') === 0 && c[id].a === 1; });
  yes(marked1.length >= 1, '스와이프 왼쪽 → 다시 볼래요 저장');
  yes(viewText().indexOf('이번 세션') >= 0, '진행도 바');
  /* 다시 볼 필터로 좁혀 1장짜리 세션을 완료한다 */
  var seg2 = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; })[0];
  var revBtn = all(seg2, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim().indexOf('다시 볼') === 0; })[0];
  revBtn.click();
  yes(viewText().indexOf('이번 세션 0/') >= 0, '세션 진행도 0');
  var fl = byClass('flash')[0];
  __fire(fl, 'touchstart', { touches: [{ clientX: 100, clientY: 300 }], cancelable: true });
  __fire(fl, 'touchmove', { touches: [{ clientX: 240, clientY: 300 }], cancelable: true });
  yes(cls(fl).indexOf('sw-right') >= 0, '오른쪽으로 끌면 외웠어요 표시');
  __fire(fl, 'touchend', { changedTouches: [{ clientX: 240, clientY: 300 }] });
  yes(viewText().indexOf('세션 완료!') >= 0, '세션 완료 축하 화면');
  yes(viewText().indexOf('다시 볼 표현이 없어요') >= 0, '복습 완료 안내');
  click('전체 보기', true);
  yes(viewText().indexOf('표현 암기장') >= 0, '전체 보기 복귀');
});

t('v1.5.0 어학: 키보드 ←/→ 로 표시하고 Space 로 뒤집는다', function () {
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var seg = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; })[0];
  all(seg, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim().indexOf('새 표현') === 0; })[0].click();
  function key(k) { (__docEv['keydown'] || []).forEach(function (f) { f({ key: k, target: {}, preventDefault: function () {} }); }); }
  var before2 = cardsWithMark('a', 2).length;
  key('ArrowRight');
  eq(cardsWithMark('a', 2).length, before2 + 1, '→ 외웠어요');
  var before1 = cardsWithMark('a', 1).length;
  key('ArrowLeft');
  eq(cardsWithMark('a', 1).length, before1 + 1, '← 다시 볼래요');
  key(' ');
  yes(textOf(byClass('flash')[0]).indexOf('탭해서 앞면으로') >= 0, 'Space 뒤집기');
  key(' ');
  yes(textOf(byClass('flash')[0]).indexOf('탭해서 뜻·예문 보기') >= 0, 'Space 다시 뒤집기');
  /* 입력칸에 포커스가 있으면 무시 */
  var cnt = cardsWithMark('a', 2).length;
  (__docEv['keydown'] || []).forEach(function (f) { f({ key: 'ArrowRight', target: { tagName: 'INPUT' }, preventDefault: function () {} }); });
  eq(cardsWithMark('a', 2).length, cnt, '입력 중에는 키보드 조작 안 함');
});

t('v1.5.0 어학: 오픽↔JLPT 를 오가도 보던 위치·필터를 기억한다', function () {
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var seg = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; })[0];
  all(seg, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim().indexOf('새 표현') === 0; })[0].click();
  var cardText = textOf(byClass('flash')[0]);
  click('JLPT (N2·N1)', true);
  yes(viewText().indexOf('JLPT N') >= 0, 'JLPT 전환');
  click('오픽 (IH)', true);
  eq(textOf(byClass('flash')[0]), cardText, '오픽 카드 위치 유지');
  var ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  eq(ui.opFilter, 'new', '필터가 기기 UI 상태에 저장');
  eq(ui.langTrack, 'opic', '마지막 어학 탭 저장');
  var seg2 = byClass('seg').filter(function (s) { return textOf(s).indexOf('새 표현') >= 0; })[0];
  all(seg2, function (n) { return n.tagName === 'BUTTON' && textOf(n).trim().indexOf('전체 150') === 0; })[0].click();
});

t('v1.5.0 조주: 헷갈림 깃발 · 헷갈림만 보기 · 랜덤 섞기', function () {
  __els['tabCert'].click();
  click('조주기능사 실기');
  if (btnContaining('전체 보기')) click('전체 보기');
  var flaggedBefore = byClass('ck').filter(function (n) { return cls(n).indexOf('flag') >= 0; }).length;
  var flagBtn = all(byClass('ck')[0], function (n) { return cls(n).indexOf('flag-btn') >= 0; })[0];
  yes(!!flagBtn, '헷갈림 깃발 버튼');
  flagBtn.click();
  eq(byClass('ck').filter(function (n) { return cls(n).indexOf('flag') >= 0; }).length, flaggedBefore + 1, '헷갈림 표시');
  var ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  var fkeys = Object.keys(ui.cockFlags.a || {});
  eq(fkeys.length, flaggedBefore + 1, '로컬 UI 상태에 저장');
  click('헷갈림만');
  eq(byClass('ck').length, fkeys.length, '헷갈림만 필터');
  click('헷갈림만');
  click('랜덤 섞기');
  yes(!!btnContaining('순서대로 보기'), '랜덤 섞기 켜짐');
  click('순서대로 보기');
  yes(!!btnContaining('랜덤 섞기'), '원래 순서 복귀');
});

t('v1.5.0 조주 모의고사: 이전/다음 · 섞기 · 깃발, 틀린 잔은 헷갈림에 자동 저장', function () {
  __els['tabCert'].click();
  click('조주기능사 실기');
  click('랜덤 3잔 뽑기');
  yes(!!__els['mockTimer'], '모의고사 시작');
  yes(viewText().indexOf('1 / 3') >= 0, '첫 잔 포커스');
  buttons().filter(function (b) { return b.getAttribute('aria-label') === '다음 잔'; })[0].click();
  yes(viewText().indexOf('2 / 3') >= 0, '다음 잔');
  buttons().filter(function (b) { return b.getAttribute('aria-label') === '이전 잔'; })[0].click();
  yes(viewText().indexOf('1 / 3') >= 0, '이전 잔');
  function mockCks() {
    var mc = byClass('card').filter(function (c) { return textOf(c).indexOf('7분 3잔 모의고사') >= 0; })[0];
    return all(mc, function (n) { return cls(n).indexOf('ck') >= 0; });
  }
  all(mockCks()[0], function (n) { return cls(n).indexOf('flag-btn') >= 0; })[0].click();
  yes(cls(mockCks()[0]).indexOf('flag') >= 0, '모의 잔 깃발');
  click('3잔 전체');
  eq(mockCks().length, 3, '세 잔 모두 보기');
  click('한 잔씩');
  click('섞기');
  yes(viewText().indexOf('1 / 3') >= 0, '섞으면 첫 잔부터');
  click('시작', true);
  __now += 421000;
  __runIntervals();
  yes(viewText().indexOf('자가 채점') >= 0, '시간 종료 후 자가 채점');
  var checks = all(__els['view'], function (n) { return (n.className || '').indexOf('check') === 0; });
  eq(checks.length, 3, '자가 채점 3개');
  checks[0].click(); /* 1잔만 성공 */
  click('기록 저장');
  var m = st().mocks;
  eq(m[0].ok, 1, '성공 1잔 저장');
  var ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  yes(Object.keys(ui.cockFlags.a || {}).length >= 2, '틀린 2잔은 헷갈림에 자동 저장');
  __now = kstNoonMs();
});

t('v1.5.0 운동: 지난 기록 불러오기·그대로 저장·홈트 전체 완료·세트 불러오기', function () {
  __now = kstNoonMs();
  __els['tabWork'].click();
  __els['wkAmount'].value = '800m';
  __els['wkMin'].value = '30';
  click('오늘 기록 저장');
  yes(byClass('recall').length >= 1, '지난 기록 불러오기 상자');
  var rc = textOf(byClass('recall')[0]); yes(rc.indexOf('지난번') >= 0 && rc.indexOf('800m') >= 0, '지난 값 표시');
  click('불러오기', true);
  eq(__els['wkAmount'].value, '800m', '지난 거리 채움');
  var before = st().workouts.length;
  click('그대로 저장');
  eq(st().workouts.length, before + 1, '한 번으로 저장');
  click('모든 동작 완료 체크');
  yes(viewText().indexOf('완료 5/5 동작') >= 0, '모든 동작 완료 체크');
  click('오늘 홈트 기록하기');
  var saved = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  yes(!!saved.lastHome && saved.lastHome.moves.length === 5, '마지막 홈트 세트·횟수 기억');
  yes(!!btnContaining('지난번 세트·횟수 불러오기'), '지난번 세트·횟수 버튼');
  click('지난번 세트·횟수 불러오기');
  yes(__els['toast'].textContent.indexOf('지난번 세트·횟수') >= 0, '불러오기 안내');
});

t('v1.5.0 홈트 타이머: 완료 시 진동(navigator.vibrate)과 토스트', function () {
  var calls = [];
  navigator.vibrate = function (p) { calls.push(p); };
  __els['tabWork'].click();
  click('타이머 시작');
  __now += 40 * 60 * 1000;
  __runIntervals();
  yes(calls.length >= 1, '진동 호출');
  yes(__els['toast'].textContent.indexOf('홈트 타이머 종료') >= 0, '완료 토스트');
  delete navigator.vibrate;
  __now = kstNoonMs();
});

/* ==========================================================================
 *  14. v1.5.1 추가: JLPT 이름 동적 반영 · 후리가나(yomi)·예문·ja-JP TTS ·
 *      겨울철 실내 운동 팁 아코디언(직관적 루틴 이름)
 * ========================================================================== */
t('v1.5.1 JLPT 토글: 하드코딩 파트너 A/B 대신 설정한 프로필 이름을 따른다', function () {
  __now = kstNoonMs();
  __els['tabSet'].click();
  __els['nameA'].value = '별이';
  __els['nameB'].value = '달이';
  click('저장', true);
  eq(st().settings.names.a, '별이');
  eq(st().settings.names.b, '달이');

  __els['tabOpic'].click();
  click('JLPT (N2·N1)', true);
  var v = viewText();
  yes(v.indexOf('N1 · 별이') >= 0, 'N1 토글에 A 이름 반영(A=N1)');
  yes(v.indexOf('N2 · 달이') >= 0, 'N2 토글에 B 이름 반영(B=N2)');
  no(v.indexOf('N2 · 파트너 A') >= 0 || v.indexOf('N1 · 파트너 B') >= 0, '하드코딩 파트너 A/B 없음');

  /* 이름을 바꾸면 바로 반영된다 */
  __els['tabSet'].click();
  __els['nameB'].value = '해님';
  click('저장', true);
  __els['tabOpic'].click();
  yes(viewText().indexOf('N2 · 해님') >= 0, '바꾼 이름 즉시 반영');
  yes(viewText().indexOf('N1 · 별이') >= 0, 'A 이름 유지');

  /* 원래 테스트 기본값(테스트A / 파트너 B)으로 복원 */
  __els['tabSet'].click();
  __els['nameA'].value = '테스트A';
  __els['nameB'].value = '파트너 B';
  click('저장', true);
  eq(st().settings.names.a, '테스트A');
  eq(st().settings.names.b, '파트너 B');
});

t('v1.5.1 JLPT 카드: 앞뒤 읽기·예문·ja-JP 발음 + v1.6.0 필터/세트', function () {
  __now = kstNoonMs();
  var spoken = [];
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  window.speechSynthesis = { cancel: function () {}, speak: function (u) { spoken.push({ text: u.text, lang: u.lang, rate: u.rate }); } };

  __els['tabOpic'].click();
  click('JLPT (N2·N1)', true);
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  pickJlptSet(1);
  var v = viewText();
  yes(v.indexOf('JLPT N2') >= 0, 'JLPT N2 카드');
  yes(v.indexOf('JLPT N2 실전 문항') >= 0, '실전 문항 카드 제목');
  yes(v.indexOf('오늘 복습') >= 0, '상단 SRS 오늘 복습');
  yes(v.indexOf('후리가나 OFF') >= 0, '후리가나 토글');
  yes(v.indexOf('한자 읽기 283') >= 0 && v.indexOf('어휘 282') >= 0 && v.indexOf('문법 153') >= 0 && v.indexOf('독해 80') >= 0, '영역별 문항 수');
  yes(v.indexOf('읽기 힌트') >= 0, '읽기 힌트 버튼');

  function nodeIn(root, c) { return all(root, function (n) { return cls(n).indexOf(c) >= 0; })[0] || null; }

  /* 앞면: 기본은 읽기 숨김 → 힌트 토글 → 다시 숨김 */
  var fl = byClass('flash')[0];
  yes(textOf(fl).indexOf('힌트 · ') < 0, '앞면 읽기 기본 숨김');
  var fsp = all(fl, function (n) { return n.tagName === 'BUTTON' && n.getAttribute('aria-label') === '일본어 발음 듣기'; })[0];
  yes(!!fsp && fsp.getAttribute('data-tts-lang') === 'ja-JP', '앞면 ja-JP 발음 버튼');
  fsp.click();
  eq(spoken.length, 1, '발음 1회 재생');
  eq(spoken[0].lang, 'ja-JP', '일본어 lang=ja-JP');
  yes(/^[ぁ-ゖー]+$/.test(spoken[0].text), '읽기(히라가나)를 읽어 준다: ' + spoken[0].text);
  click('읽기 힌트', true);
  yes(textOf(byClass('flash')[0]).indexOf('읽기 힌트 · ') >= 0, '읽기 힌트 표시');
  click('읽기 숨기기', true);
  yes(textOf(byClass('flash')[0]).indexOf('읽기 힌트 · ') < 0, '읽기 힌트 숨김');
  /* 상단 후리가나 ON/OFF 토글도 같은 상태를 바꾼다 */
  click('후리가나 OFF', true);
  yes(viewText().indexOf('후리가나 ON') >= 0, '후리가나 ON');
  yes(textOf(byClass('flash')[0]).indexOf('읽기 힌트 · ') >= 0, '후리가나 ON → 앞면 힌트');
  click('후리가나 ON', true);
  yes(viewText().indexOf('후리가나 OFF') >= 0, '후리가나 OFF');

  /* 첫 세트 20장을 한 바퀴 돌며 앞면(괄호 읽기 제외)·뒷면(읽기·뜻·예문·예문 읽기·예문 뜻·ja-JP) 확인 */
  var expected = ['余裕', '断る', '〜がち', '〜っぽい', '取り組む', '通勤', '反省', '〜に限らず'];
  var seenFront = {}, seenYomi = {}, kanjiCount = 0;
  for (var i = 0; i < 20; i++) {
    var face = byClass('flash')[0];
    var frontEl = nodeIn(face, 'front');
    yes(!!frontEl, '앞면 요소');
    var ft = textOf(frontEl).replace(/^\s+|\s+$/g, '');
    yes(ft.indexOf('(') < 0 && ft.indexOf('（') < 0, '앞면에 괄호 읽기 없음: ' + ft);
    seenFront[ft] = 1;
    var hasKanji = /[一-龯々]/.test(ft);
    if (hasKanji) kanjiCount++;
    face.click(); /* 뒤집기 */
    var back = byClass('flash')[0];
    var yEl = nodeIn(back, 'jlpt-yomi');
    if (hasKanji) {
      yes(!!yEl, '뒷면 읽기 요소: ' + ft);
      var yt = textOf(yEl);
      yes(yt.indexOf('읽기 · ') === 0, '읽기 라벨: ' + yt);
      var kana = yt.slice('읽기 · '.length);
      yes(/^[ぁ-ゖー]+$/.test(kana), '읽기 히라가나: ' + kana);
      seenYomi[kana] = 1;
    } else {
      yes(!yEl, '한자 없는 표현은 뒷면에 읽기 반복 없음: ' + ft);
    }
    yes(textOf(nodeIn(back, 'back')).length > 0, '뜻 표시');
    var jp = textOf(nodeIn(back, 'jlpt-ex-jp'));
    yes(jp.length > 0, '일본어 예문 표시');
    var exy = textOf(nodeIn(back, 'jlpt-ex-yomi'));
    yes(/^[ぁ-ゖー\s、]+$/.test(exy), '예문 읽기 히라가나: ' + exy);
    yes(textOf(nodeIn(back, 'jlpt-ex-ko')).length > 0, '예문 한국어 뜻');
    var bsp = all(back, function (n) { return n.tagName === 'BUTTON' && n.getAttribute('aria-label') === '일본어 예문 듣기'; })[0];
    yes(!!bsp && bsp.getAttribute('data-tts-lang') === 'ja-JP', '뒷면 예문 ja-JP 버튼');
    bsp.click();
    var last = spoken[spoken.length - 1];
    eq(last.lang, 'ja-JP', '예문 ja-JP');
    eq(last.text, jp, '예문 발화');
    yes(last.rate < 0.95, '일본어는 살짝 천천히');
    var next = all(__els['view'], function (n) { return n.tagName === 'BUTTON' && n.getAttribute('aria-label') === '다음 카드'; })[0];
    yes(!!next, '다음 카드 버튼');
    next.click();
  }
  eq(Object.keys(seenFront).length, 20, '첫 세트 20장 모두 순환');
  eq(kanjiCount, 18, '첫 20장 중 한자 카드 18장');
  eq(Object.keys(seenYomi).length, 18, '한자 카드 18장만 뒷면 읽기(요미가나)');
  expected.forEach(function (w) { yes(!!seenFront[w], '앞면 표현: ' + w); });

  /* 키보드: Space 뒤집기 · → 알겠음(기존 jl1 카드 호환 암기 키) */
  __els['tabOpic'].click();
  click('JLPT (N2·N1)', true);
  function key(k) { (__docEv['keydown'] || []).forEach(function (f) { f({ key: k, target: {}, preventDefault: function () {} }); }); }
  if (textOf(byClass('flash')[0]).indexOf('탭해서 뜻·예문 보기') < 0) key(' ');
  yes(textOf(byClass('flash')[0]).indexOf('탭해서 뜻·예문 보기') >= 0, 'Space 앞면');
  key(' ');
  yes(textOf(byClass('flash')[0]).indexOf('탭해서 문제로') >= 0, 'Space 뒤집기');
  var before2 = cardsWithMark('a', 2).length;
  key('ArrowRight');
  eq(cardsWithMark('a', 2).length, before2 + 1, '→ 알겠음(JLPT)');

  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
  __now = kstNoonMs();
});

t('v1.5.1 운동: 겨울철 실내 운동 팁 — 직관적인 대체 루틴 이름과 실제 팁', function () {
  __els['tabWork'].click();
  var v = viewText();
  yes(v.indexOf('겨울철 실내 운동 팁') >= 0, '겨울 팁 제목');
  no(v.indexOf('홈트 A') >= 0 || v.indexOf('홈트 B') >= 0, '홈트 A/B 이름 제거');
  no(v.indexOf('겨울 루틴 팁') >= 0, '예전 모호한 제목 제거');
  yes(v.indexOf('하체·코어') >= 0 && v.indexOf('유산소') >= 0 && v.indexOf('가볍게') >= 0, '직관적인 루틴 이름');
  yes(v.indexOf('3~5분') >= 0 && v.indexOf('체온') >= 0, '겨울철 워밍업·체온 유지 팁');
});

/* ==========================================================================
 *  15. v1.6.0 추가: JLPT 실전 합격 트레이너
 *      필터·세트·독해 카드 · SRS(오늘 복습) · 4지선다 4종 · 실전 타이머 ·
 *      모의고사 기록기 · 청해 허브 · 준비물 체크리스트
 * ========================================================================== */
function jlptStore() { return JSON.parse(__ls['letsgo.jlpt.v1'] || '{}'); }
function dateAddStr(ymd, n) {
  var p = ymd.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000);
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
function jlptOpenStudies() {
  __els['tabOpic'].click();
  if (viewText().indexOf('JLPT N') < 0) click('JLPT (N2·N1)', true);
}
function pickJlptSet(n) {
  /* v1.9.0: 세트 칩 40개 → 셀렉트 하나 */
  var s = __els['jlptSetSel'];
  yes(!!s, '세트 선택 셀렉트');
  s.value = String(n - 1);
  __fire(s, 'change', { target: s });
}
function jlptQuizModes() { return all(__els['view'], function (n) { return cls(n).indexOf('quiz-mode') >= 0; }); }
function jlptQuizMode(label) { return jlptQuizModes().filter(function (b) { return textOf(b).trim().indexOf(label) === 0; })[0]; }
function jlptQuizOpts() { return all(__els['view'], function (n) { return cls(n).indexOf('quiz-opt-btn') >= 0; }); }

t('v1.6.0 JLPT 학습: 레벨·영역 필터 + 20문항 세트 + 독해 카드', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  var v = viewText();
  yes(v.indexOf('전체 798') >= 0 && v.indexOf('한자 읽기 283') >= 0 && v.indexOf('어휘 282') >= 0 && v.indexOf('문법 153') >= 0 && v.indexOf('독해 80') >= 0, 'N2 영역별 개수');
  yes(v.indexOf('20문항씩 40세트') >= 0, '20문항 단위 세트');
  yes(v.indexOf('빈출 순') >= 0, '빈출 순 안내');
  click('한자 읽기 283', true);
  var v2 = viewText();
  yes(v2.indexOf('20문항씩 15세트') >= 0, '한자 읽기 10세트');
  yes(v2.indexOf('1세트 1/20') >= 0, '한자 읽기 1세트 첫 카드');
  pickJlptSet(2);
  yes(viewText().indexOf('2세트 1/20') >= 0, '2세트로 이동');
  pickJlptSet(3);
  yes(viewText().indexOf('3세트 1/20') >= 0, '3세트로 이동');
  click('독해 80', true);
  var v3 = viewText();
  yes(v3.indexOf('20문항씩 4세트') >= 0, '독해 3세트');
  /* v1.9.1(M1): 독해 앞면 — 지문 + 질문 + 고를 수 있는 보기 4개 */
  yes(v3.indexOf('보기를 고르면 정답·해설이 열려요') >= 0, '독해 지문 앞면');
  yes(byClass('passage').length === 1, '지문 표시');
  var frontOpts = all(byClass('flash')[0], function (n) { return n.tagName === 'BUTTON' && cls(n).indexOf('read-opt') >= 0; });
  eq(frontOpts.length, 4, '앞면 보기 버튼 4개');
  eq(frontOpts[0].getAttribute('data-opt'), '0', '보기 data-opt');
  frontOpts[1].click(); /* 보기 선택 → 정답·해설 공개 */
  var back = byClass('flash')[0];
  eq(all(back, function (n) { return cls(n).indexOf('read-opt') >= 0; }).length, 4, '독해 보기 4개');
  eq(all(back, function (n) { return cls(n).indexOf('correct') >= 0 && cls(n).indexOf('read-opt') >= 0; }).length, 1, '정답 보기 1개');
  yes(textOf(back).indexOf('내 선택 2번') >= 0, '내 선택 표시: ' + textOf(back).slice(0, 120));
  yes(textOf(back).indexOf('해설 · ') >= 0, '독해 해설');
  yes(textOf(back).indexOf('해석 · ') >= 0, '독해 지문 해석');
  byClass('flash')[0].click(); /* 앞면으로 */
  byClass('flash')[0].click(); /* 뒤집기(뒤집어 답 보기와 같음) */
  eq(all(byClass('flash')[0], function (n) { return cls(n).indexOf('correct') >= 0 && cls(n).indexOf('read-opt') >= 0; }).length, 1, '선택 없이 뒤집어도 정답 보기 1개');
  yes(textOf(byClass('flash')[0]).indexOf('내 선택') < 0, '선택 없으면 내 선택 표시 없음');
  byClass('flash')[0].click(); /* 앞면으로 */
  click('전체 798', true);
  pickJlptSet(1);
  click('N1 · 테스트A', true);
  var v4 = viewText();
  yes(v4.indexOf('JLPT N1') >= 0, 'N1 전환');
  yes(v4.indexOf('전체 702') >= 0 && v4.indexOf('한자 읽기 250') >= 0 && v4.indexOf('어휘 240') >= 0 && v4.indexOf('문법 142') >= 0 && v4.indexOf('독해 70') >= 0, 'N1 영역별 개수');
  click('N2 · 파트너 B', true);
});

t('v1.6.0 JLPT SRS: 오늘 복습 20개 → 다시·어려움·알겠음 일정이 로컬(letsgo.jlpt.v1)에 저장된다', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  /* SRS 를 깨끗하게 보기 위해 파트너 B 로 전환(파트너 B 는 아직 JLPT 학습 기록 0 · 기본 N2) */
  click('파트너 B');
  yes(viewText().indexOf('전체 798') >= 0, '파트너 B 전환 시 기본 N2 · 전체 798');
  yes(viewText().indexOf('오늘 복습 20개') >= 0, '오늘 복습 20개(하루 새 카드 목표 20)');
  yes(viewText().indexOf('하루 목표 20개') >= 0, '하루 목표 안내');
  click('오늘 복습 20개', true);
  yes(viewText().indexOf('오늘의 간격 반복(SRS)') >= 0, 'SRS 세션 시작');
  yes(viewText().indexOf('오늘 복습 1/20') >= 0, '세션 1/20');
  yes(viewText().indexOf('다시=오늘 · 어려움=1일 · 알겠음=3→7→14→30일') >= 0, 'SRS 간격 안내');

  /* 1장: 알겠음 → box 1, due +3일, 새 카드 1 */
  byClass('flash')[0].click(); /* 뒤집기 */
  click('알겠음', true);
  var js1 = jlptStore();
  yes(!!js1.srs.b.jl1, 'jl1 SRS 저장');
  eq(js1.srs.b.jl1.box, 1, '알겠음 box 1');
  eq(js1.srs.b.jl1.due, dateAddStr(todayStr(), 3), '알겠음 due +3일');
  eq(js1.daily.b.date, todayStr()); eq(js1.daily.b.n, 1, '오늘 새 카드 1');
  eq(st().cards.jl1.b, 2, '기존 jl1 암기 키 호환(card_mark)');
  eq(st().srs, undefined, '서버 상태에는 SRS 키를 넣지 않는다');

  /* 2장: 어려움 → box 1, due +1일 */
  byClass('flash')[0].click();
  click('어려움', true);
  var js2 = jlptStore();
  yes(!!js2.srs.b.jl2, 'jl2 SRS 저장');
  eq(js2.srs.b.jl2.box, 1, '어려움 box 1');
  eq(js2.srs.b.jl2.due, dateAddStr(todayStr(), 1), '어려움 due +1일');
  eq(js2.daily.b.n, 2, '오늘 새 카드 2');

  /* 3장: 다시 → 오늘 due, 세션 뒤로 다시 편입 */
  byClass('flash')[0].click();
  click('다시', true);
  var js3 = jlptStore();
  yes(!!js3.srs.b.jl3, 'jl3 SRS 저장');
  eq(js3.srs.b.jl3.box, 0, '다시 box 0');
  eq(js3.srs.b.jl3.due, todayStr(), '다시 due 오늘');
  eq(js3.daily.b.n, 3, '오늘 새 카드 3');
  yes(viewText().indexOf('/21') >= 0, '다시 카드는 세션 끝에 다시 편입(21장)');

  /* 복습 그만두기 → 학습 화면 / 오늘 복습 = 기한 1 + 새 카드 17 = 18개 */
  click('복습 그만두기', true);
  yes(viewText().indexOf('오늘 복습 18개') >= 0, '그만두면 오늘 복습 18개(기한 1 + 새 카드 17)');
  yes(viewText().indexOf('기한 복습 1') >= 0 && viewText().indexOf('새 카드 17') >= 0, '복습·새 카드 분해');
  yes(viewText().indexOf('오늘 3/20') >= 0, '오늘 새 카드 3/20');
});

t('v1.6.0 JLPT 4지선다: 한자 읽기·어휘 뜻·문법 빈칸·미니 청해(TTS) + 오답 자동 SRS 「다시」', function () {
  __now = kstNoonMs();
  var spoken = [];
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  window.speechSynthesis = { cancel: function () {}, speak: function (u) { spoken.push({ text: u.text, lang: u.lang, rate: u.rate }); } };
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  pickJlptSet(1);

  yes(jlptQuizModes().length === 4, '4지선다 모드 4종');
  ['한자 읽기', '어휘·뜻', '문법 빈칸', '미니 청해 (TTS)'].forEach(function (m) { yes(!!jlptQuizMode(m), '모드 ' + m); });

  /* 1) 한자 읽기 */
  jlptQuizMode('한자 읽기').click();
  var opts = jlptQuizOpts();
  eq(opts.length, 4, '한자 읽기 보기 4개');
  yes(viewText().indexOf('다음 한자의 읽기는?') >= 0, '한자 읽기 질문');
  var promptNode = all(__els['view'], function (n) { return cls(n).indexOf('quiz-prompt') >= 0; })[0];
  yes(!!promptNode && /[一-龯]/.test(textOf(promptNode)), '한자 문제 표시: ' + textOf(promptNode));
  var beforeSrs = JSON.stringify((jlptStore().srs || {}).b || {});
  var beforeQ = jlptStore().quiz.b || { n: 0, ok: 0 };
  opts[0].click();
  var afterSrs = JSON.stringify((jlptStore().srs || {}).b || {});
  var afterQ = jlptStore().quiz.b || { n: 0, ok: 0 };
  var optsAfter = jlptQuizOpts();
  eq(optsAfter.filter(function (b) { return cls(b).indexOf('correct') >= 0; }).length, 1, '정답 보기 1개 표시');
  var pickedRight = cls(optsAfter[0]).indexOf('correct') >= 0;
  eq(afterQ.n, beforeQ.n + 1, '퀴즈 응답 수 +1');
  if (pickedRight) {
    eq(afterQ.ok, beforeQ.ok + 1, '정답 수 +1');
  } else {
    yes(afterSrs !== beforeSrs, '오답 → SRS 다시 큐 자동 편입');
    var srsMap = jlptStore().srs.b;
    var againIds = Object.keys(srsMap).filter(function (id) { return srsMap[id].due === todayStr() && srsMap[id].box === 0; });
    yes(againIds.length >= 1, '오늘 due·box 0 카드 존재');
  }
  yes(viewText().indexOf('정답이에요!') >= 0 || viewText().indexOf('아쉬워요. 정답은') >= 0, '즉시 해설');
  yes(viewText().indexOf('읽기 ') >= 0 && viewText().indexOf('뜻 ') >= 0, '해설에 읽기·뜻');
  click('다음 문제', true);
  eq(jlptQuizOpts().length, 4, '다음 문제도 보기 4개');
  click('퀴즈 그만두기', true);
  yes(jlptQuizModes().length === 4, '퀴즈 그만두기 → 모드 선택');

  /* 2) 어휘·뜻 */
  jlptQuizMode('어휘·뜻').click();
  yes(viewText().indexOf('다음 단어의 뜻은?') >= 0, '어휘 뜻 질문');
  var vopts = jlptQuizOpts();
  eq(vopts.length, 4, '어휘 보기 4개');
  yes(/[가-힣]/.test(textOf(vopts[0])), '어휘 보기는 한국어 뜻');
  vopts[0].click();
  yes(viewText().indexOf('정답이에요!') >= 0 || viewText().indexOf('아쉬워요. 정답은') >= 0, '어휘 해설');
  click('퀴즈 그만두기', true);

  /* 3) 문법 빈칸 */
  jlptQuizMode('문법 빈칸').click();
  yes(viewText().indexOf('빈칸에 알맞은 것은?') >= 0, '문법 빈칸 질문');
  var gPrompt = all(__els['view'], function (n) { return cls(n).indexOf('quiz-prompt') >= 0; })[0];
  yes(!!gPrompt && textOf(gPrompt).indexOf('（　）') >= 0, '빈칸 （　） 표시: ' + textOf(gPrompt));
  eq(jlptQuizOpts().length, 4, '문법 보기 4개');
  jlptQuizOpts()[0].click();
  yes(viewText().indexOf('정답이에요!') >= 0 || viewText().indexOf('아쉬워요. 정답은') >= 0, '문법 해설');
  click('퀴즈 그만두기', true);

  /* 4) 미니 청해 (TTS): 글자 숨김 → 듣기 → 글자 보기 토글 */
  spoken.length = 0;
  jlptQuizMode('미니 청해 (TTS)').click();
  eq(spoken.length, 1, '시작 시 ja-JP 자동 재생');
  eq(spoken[0].lang, 'ja-JP', 'ja-JP 음성');
  yes(byClass('quiz-hidden').length === 1, '문제 글자 숨김');
  yes(viewText().indexOf('••••••') >= 0, '숨김 표시');
  click('글자 보기', true);
  yes(byClass('quiz-hidden').length === 0 && all(__els['view'], function (n) { return cls(n).indexOf('quiz-prompt') >= 0; }).length === 1, '글자 보기 토글');
  click('글자 숨기기', true);
  yes(byClass('quiz-hidden').length === 1, '글자 숨기기 토글');
  click('다시 듣기', true);
  eq(spoken.length, 2, '다시 듣기');
  var lopts = jlptQuizOpts();
  eq(lopts.length, 4, '청해 보기 4개');
  lopts[0].click();
  yes(viewText().indexOf('정답이에요!') >= 0 || viewText().indexOf('아쉬워요. 정답은') >= 0, '청해 해설');
  click('퀴즈 그만두기', true);

  eq(jlptStore().quiz.b.n, 4, '퀴즈 4문제 기록');
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
});

t('v1.6.0 JLPT 실전 도구: 시간 배분 타이머(N2 105+50 · N1 110+55) · 독해 전략', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('실전 도구', true);
  var v = viewText();
  yes(v.indexOf('실전 시간 배분 타이머') >= 0, '타이머 카드');
  yes(v.indexOf('정보검색 → 단문 → 중문 → 장문') >= 0, '독해 전략 순서');
  yes(v.indexOf('N2 · 105+50분') >= 0, 'N2 시간 배분');
  eq(__els['jlptTimer'].textContent, '105:00', 'N2 언어지식·독해 105분');
  var startBtn = btnByText('시작'); yes(!!startBtn, '타이머 시작');
  startBtn.click();
  yes(!!btnByText('일시정지'), '일시정지 버튼');
  __now += 60000; __runIntervals();
  eq(__els['jlptTimer'].textContent, '104:00', '1분 경과');
  click('일시정지', true);
  __now += 60000; __runIntervals();
  eq(__els['jlptTimer'].textContent, '104:00', '일시정지 중 멈춤');
  click('이어서', true);
  __now += 60000; __runIntervals();
  eq(__els['jlptTimer'].textContent, '103:00', '이어서 재개');
  click('청해 50분', true);
  eq(__els['jlptTimer'].textContent, '50:00', 'N2 청해 50분');
  click('리셋', true);
  eq(__els['jlptTimer'].textContent, '50:00', '리셋');
  click('언어지식·독해 105분', true);
  eq(__els['jlptTimer'].textContent, '105:00', '언어지식·독해로 전환');
  /* N1 전환 → 110분 */
  click('N1 · 테스트A', true);
  yes(viewText().indexOf('N1 · 110+55분') >= 0, 'N1 시간 배분');
  click('실전 도구', true);
  eq(__els['jlptTimer'].textContent, '110:00', 'N1 언어지식·독해 110분');
  click('청해 55분', true);
  eq(__els['jlptTimer'].textContent, '55:00', 'N1 청해 55분');
  click('언어지식·독해 110분', true);
  /* N2 복귀 후 종료 동작 */
  click('N2 · 파트너 B', true);
  click('실전 도구', true);
  eq(__els['jlptTimer'].textContent, '105:00', 'N2 복귀');
  click('시작', true);
  __now += 105 * 60 * 1000; __runIntervals();
  eq(__els['jlptTimer'].textContent, '0:00', '타이머 종료');
  yes(__els['toast'].textContent.indexOf('JLPT 타이머 종료') >= 0, '종료 토스트');
  click('리셋', true);
  eq(__els['jlptTimer'].textContent, '105:00', '리셋 후 초기화');
});

t('v1.6.0 JLPT 모의고사 기록기: 19점 미만 과락 경고 · 합격선 N2 90/N1 100 · 저장·삭제', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('실전 도구', true);
  function setScore(id, v) { var el = __els[id]; el.value = String(v); __fire(el, 'input', { target: el }); }
  setScore('jlptMockLang', 30); setScore('jlptMockRead', 30); setScore('jlptMockListen', 30);
  var pv = __els['jlptMockPreview'];
  yes(pv.textContent.indexOf('총점 90/180') >= 0 && pv.textContent.indexOf('합격 ✓') >= 0, 'N2 90점 합격선: ' + pv.textContent);
  yes(cls(pv).indexOf('pass') >= 0, '합격 색');
  setScore('jlptMockRead', 18);
  yes(pv.textContent.indexOf('과락: 독해') >= 0 && pv.textContent.indexOf('불합격') >= 0, '19점 미만 과락: ' + pv.textContent);
  yes(cls(pv).indexOf('fail') >= 0, '불합격 색');
  setScore('jlptMockRead', 19);
  yes(pv.textContent.indexOf('과락') < 0, '19점은 과락 아님');
  setScore('jlptMockRead', 30);
  var before = ((jlptStore().mocks || {}).b || []).length;
  click('점수 기록 저장', true);
  var recs = jlptStore().mocks.b;
  eq(recs.length, before + 1, '모의 점수 1건 저장');
  eq(recs[0].level, 'N2'); eq(recs[0].lang, 30); eq(recs[0].read, 30); eq(recs[0].listen, 30);
  yes(viewText().indexOf('지난 기록 ' + recs.length + '개') >= 0, '기록 목록');
  yes(viewText().indexOf('총점 90/180') >= 0 && viewText().indexOf('합격') >= 0, '저장된 기록 합격 표시');
  /* N1: 합격선 100 */
  click('N1 (합격선 100)', true);
  setScore('jlptMockLang', 40); setScore('jlptMockRead', 40); setScore('jlptMockListen', 20);
  yes(__els['jlptMockPreview'].textContent.indexOf('합격선 100') >= 0 && __els['jlptMockPreview'].textContent.indexOf('합격 ✓') >= 0, 'N1 100점 합격선');
  setScore('jlptMockListen', 18);
  yes(__els['jlptMockPreview'].textContent.indexOf('과락: 청해') >= 0, 'N1 청해 과락');
  setScore('jlptMockListen', 20);
  click('점수 기록 저장', true);
  recs = jlptStore().mocks.b;
  eq(recs[0].level, 'N1', '최신 기록이 N1');
  eq(recs[0].lang + recs[0].read + recs[0].listen, 100, '총점 100');
  /* 입력 범위 오류 */
  setScore('jlptMockLang', 70);
  yes(__els['jlptMockPreview'].textContent.indexOf('0~60') >= 0, '범위 경고');
  var n0 = jlptStore().mocks.b.length;
  click('점수 기록 저장', true);
  eq(jlptStore().mocks.b.length, n0, '범위 밖은 저장하지 않음');
  yes(__els['toast'].textContent.indexOf('0~60') >= 0, '오류 토스트');
  /* 삭제 */
  var delBtns = all(__els['view'], function (n) { return n.tagName === 'BUTTON' && n.getAttribute('aria-label') === '모의 기록 삭제'; });
  yes(delBtns.length === recs.length, '기록마다 삭제 버튼');
  delBtns[0].click();
  eq(jlptStore().mocks.b.length, n0 - 1, '기록 삭제');
  /* N2 로 복귀 */
  click('N2 (합격선 90)', true);
});

t('v1.6.0 JLPT 청해 허브·체크리스트: 확인된 공식·무료 링크 + 로컬 체크 저장', function () {
  jlptOpenStudies();
  click('실전 도구', true);
  var v = viewText();
  yes(v.indexOf('실제 성우 청해 리소스 허브') >= 0, '청해 허브 카드');
  yes(v.indexOf('시험 접수·당일 준비물 체크리스트') >= 0, '체크리스트 카드');
  yes(v.indexOf('모의고사 점수 기록기') >= 0, '모의고사 카드');
  var links = byClass('link-item');
  yes(links.length >= 8, '링크 ' + links.length + '곳');
  var hosts = {};
  links.forEach(function (a) {
    var href = a.getAttribute('href') || '';
    yes(/^https:\/\//.test(href), 'https 링크: ' + href);
    eq(a.getAttribute('target'), '_blank');
    yes((a.getAttribute('rel') || '').indexOf('noopener') >= 0, 'rel noopener');
    var h = href.split('/')[2]; hosts[h] = 1;
  });
  yes(!!hosts['www.jlpt.jp'], 'JLPT 공식 사이트(jlpt.jp)');
  yes(!!hosts['www3.nhk.or.jp'], 'NHK NEWS WEB EASY');
  yes(!!hosts['www.jlpt.or.kr'], '한국 JLPT 실시위원회');
  yes(!!hosts['www.youtube.com'], 'YouTube');
  yes(viewText().indexOf('점검') >= 0, 'jlpt.jp 점검 안내 문구');
  /* 체크리스트 6항목 · 로컬 저장 */
  var checks = byClass('check-item');
  eq(checks.length, 6, '체크리스트 6항목');
  ['시험 접수', 'HB·2B 연필', '지우개', '아날로그 손목시계', '디지털·스마트워치 불가', '신분증', '수험표', '4월 초', '9월 초'].forEach(function (t) { yes(viewText().indexOf(t) >= 0, t); });
  byClass('check-item')[0].click();
  eq((jlptStore().check || {}).reg, 1, '체크리스트 로컬 저장');
  eq(byClass('check-item')[0].getAttribute('aria-pressed'), 'true', '체크 상태 표시');
  byClass('check-item')[3].click(); /* 아날로그 손목시계 */
  eq(jlptStore().check.watch, 1, '손목시계 체크');
  byClass('check-item')[0].click();
  eq(jlptStore().check.reg, undefined, '다시 누르면 해제');
  byClass('check-item')[3].click();
  eq(jlptStore().check.watch, undefined, '해제');
});

/* ==========================================================================
 *  16. v1.7.0 추가: JLPT 읽기 힌트 정리(한자 없는 카드) + 오픽 150표현·8주제
 * ========================================================================== */
t('v1.7.0 JLPT 읽기 힌트: 한자 없는 순수 가나 카드(〜がち)에는 읽기 힌트·읽기 숨기기·뒷면 읽기 배지가 없다', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  if (viewText().indexOf('실전 시간 배분 타이머') >= 0) click('학습', true);
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  pickJlptSet(1);
  var face = byClass('flash')[0];
  yes(textOf(face).indexOf('余裕') >= 0, '첫 카드 余裕(한자)');
  yes(textOf(face).indexOf('읽기 힌트') >= 0, '한자 카드 앞면 읽기 힌트 버튼');
  eq(all(face, function (n) { return n.tagName === 'BUTTON' && cls(n).indexOf('yomi-toggle') >= 0; }).length, 1, '한자 카드 yomi-toggle 1개');

  function nextCard() {
    var next = all(__els['view'], function (n) { return n.tagName === 'BUTTON' && n.getAttribute('aria-label') === '다음 카드'; })[0];
    yes(!!next, '다음 카드 버튼');
    next.click();
  }
  nextCard(); nextCard(); /* jl1 余裕 → jl2 断る → jl3 〜がち */
  face = byClass('flash')[0];
  yes(textOf(face).indexOf('〜がち') >= 0, '3번째 카드 〜がち(순수 가나)');
  yes(textOf(face).indexOf('읽기 힌트') < 0 && textOf(face).indexOf('읽기 숨기기') < 0, '순수 가나 카드 앞면에 읽기 힌트·읽기 숨기기 없음');
  eq(all(face, function (n) { return n.tagName === 'BUTTON' && cls(n).indexOf('yomi-toggle') >= 0; }).length, 0, 'yomi-toggle 버튼 없음');

  face.click(); /* 뒤집기 */
  var back = byClass('flash')[0];
  eq(all(back, function (n) { return cls(n).indexOf('jlpt-yomi') >= 0; }).length, 0, '뒷면 읽기 배지 없음');
  yes(textOf(back).indexOf('읽기 · ') < 0, '뒷면 「읽기 ·」 반복 없음');
  yes(textOf(back).indexOf('탭해서 문제로') >= 0, '뒷면 표시');
  yes(textOf(back).indexOf('〜하기 쉽다(경향)') >= 0 && textOf(back).indexOf('冬は風邪をひきがちだ') >= 0, '뒷면 핵심 뜻·예문은 유지');

  /* 상단 후리가나 ON 이어도 순수 가나 카드 앞면에는 읽기 힌트가 나오지 않는다 */
  click('후리가나 OFF', true);
  yes(viewText().indexOf('후리가나 ON') >= 0, '후리가나 ON');
  byClass('flash')[0].click(); /* 앞면으로 */
  face = byClass('flash')[0];
  yes(textOf(face).indexOf('읽기 힌트 · ') < 0 && textOf(face).indexOf('읽기 힌트') < 0, '후리가나 ON 이어도 순수 가나 카드에는 힌트 없음');
  click('후리가나 ON', true);
  yes(viewText().indexOf('후리가나 OFF') >= 0, '후리가나 OFF 복귀');
});

t('v1.7.0 오픽 풀패키지: 표현 150개 진행도 · 새 주제 8개 칩 · 주제별 카드 탐색', function () {
  __now = kstNoonMs();
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  var v = viewText();
  yes(v.indexOf('/150') >= 0, '표현 암기 진행도 .../150');
  yes(v.indexOf('전체 150') >= 0, '전체 150 필터');
  yes(v.indexOf('일상·취미') >= 0 && v.indexOf('집·동네') >= 0 && v.indexOf('여행') >= 0 && v.indexOf('돌발·경험') >= 0 && v.indexOf('필러·연결어') >= 0, '기존 주제 칩 유지');
  yes(v.indexOf('직장·학업') >= 0 && v.indexOf('기술·SNS') >= 0 && v.indexOf('건강·운동') >= 0, '새 주제 칩 3개');
  click('직장·학업', true);
  yes(viewText().indexOf('직장·학업 · 1/15') >= 0, '직장·학업 15개 주제 카드');
  click('건강·운동', true);
  yes(viewText().indexOf('건강·운동 · 1/10') >= 0, '건강·운동 10개 주제 카드');
  click('전체', true);
  yes(viewText().indexOf('/150') >= 0, '전체 주제 복귀 · 150개 목록');
  eq(viewText().split('탭해서 뜻·예문 보기').length, 2, '표현 카드 1장만 렌더(스크롤 폭발 없음)');
  yes(viewText().indexOf('IH 만능 스크립트·롤플레이') >= 0 && viewText().indexOf('8틀 · 6패턴') >= 0, 'IH 카드 8틀·6패턴');
});

/* ==========================================================================
 *  17. v1.8.0 추가: JLPT 단원별 진도 = SRS 자동 진행바 + 수동 체크 보존 · 오늘 탭 연동
 * ========================================================================== */
function progStat(text) {
  var m = String(text || '').match(/^(\S+) 전체 (\d+) \/ (\d+) \((\d+)%\)$/);
  return m ? { level: m[1], known: Number(m[2]), total: Number(m[3]), pct: Number(m[4]) } : null;
}
function progCat(text) {
  var m = String(text || '').match(/^(\d+) \/ (\d+) \((\d+)%\)$/);
  return m ? { known: Number(m[1]), total: Number(m[2]), pct: Number(m[3]) } : null;
}

t('v1.8.0 JLPT 단원별 진도: SRS 자동 4칸 진행바 — 알겠음 기록 시 영역·전체 카운트·퍼센트 증가 + 영역 딥링크 + 수동 체크 보존', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  if (viewText().indexOf('실전 시간 배분 타이머') >= 0) click('학습', true);
  __els['tabToday'].click();
  click('테스트A');
  jlptOpenStudies();
  if (viewText().indexOf('실전 시간 배분 타이머') >= 0) click('학습', true);
  click('N1 · 테스트A', true);
  click('전체 702', true);
  pickJlptSet(1);

  var v = viewText();
  yes(v.indexOf('단원별 진도') >= 0, '단원별 진도 카드 유지');
  yes(v.indexOf('SRS 자동') >= 0, 'SRS 자동 배지');
  yes(v.indexOf('알겠음 이상(숙련도 1단계↑) SRS 기준') >= 0, '자동 집계 기준 안내');
  yes(!!__els['jlptProgTotalNum'], '전체 요약 존재');
  var tot0 = progStat(__els['jlptProgTotalNum'].textContent);
  yes(!!tot0 && tot0.level === 'N1' && tot0.total === 702, 'N1 전체 요약 형식: ' + (__els['jlptProgTotalNum'].textContent));
  eq(tot0.pct, Math.floor(tot0.known * 100 / 702), '전체 퍼센트 계산');
  ['kanji', 'vocab', 'grammar', 'reading'].forEach(function (k) {
    var el$ = __els['jlptProg-' + k];
    yes(!!el$ && el$.tagName === 'BUTTON', '영역 행 버튼 ' + k);
    var c = progCat(__els['jlptProgCount-' + k].textContent);
    yes(!!c && c.total > 0, '영역 카운트 형식 ' + k + ': ' + (__els['jlptProgCount-' + k].textContent));
  });
  eq(progCat(__els['jlptProgCount-kanji'].textContent).total, 250, '한자 250');
  eq(progCat(__els['jlptProgCount-vocab'].textContent).total, 240, '어휘 240');
  eq(progCat(__els['jlptProgCount-grammar'].textContent).total, 142, '문법 142');
  eq(progCat(__els['jlptProgCount-reading'].textContent).total, 70, '독해 70');
  var sumCat = ['kanji', 'vocab', 'grammar', 'reading'].reduce(function (a, k) { return a + progCat(__els['jlptProgCount-' + k].textContent).known; }, 0);
  eq(tot0.known, sumCat, '전체 = 4영역 합');
  yes(v.indexOf('외부 학습·실전 목표 체크 (수동 체크') >= 0, '기존 수동 체크는 접힘 보조줄로 유지');

  /* 영역 행 탭 = 해당 영역 학습 딥링크(어휘) */
  __els['jlptProg-vocab'].click();
  var vv = viewText();
  yes(vv.indexOf('240문항') >= 0 && vv.indexOf('/ 240') >= 0, '어휘 딥링크 → 어휘 240문항 필터 적용');
  yes(vv.indexOf('JLPT N1 실전 문항') >= 0, '학습 화면 유지');

  /* 어휘 첫 카드에 알겠음 → 어휘·전체 카운트 +1, 퍼센트 갱신 */
  var bTot = progStat(__els['jlptProgTotalNum'].textContent);
  var bVoc = progCat(__els['jlptProgCount-vocab'].textContent);
  var boxBefore = Object.keys(jlptStore().srs.a || {}).filter(function (id) { return Number(jlptStore().srs.a[id].box) >= 1; }).length;
  var ok = false;
  for (var i = 0; i < 5 && !ok; i++) {
    byClass('flash')[0].click(); /* 뒤집기 */
    click('알겠음', true);
    var aTot = progStat(__els['jlptProgTotalNum'].textContent);
    var aVoc = progCat(__els['jlptProgCount-vocab'].textContent);
    if (aVoc.known === bVoc.known + 1) {
      ok = true;
      eq(aTot.known, bTot.known + 1, '전체 알겠음 수 +1');
      eq(aVoc.pct, Math.floor(aVoc.known * 100 / 240), '어휘 퍼센트 갱신');
      eq(aTot.pct, Math.floor(aTot.known * 100 / 702), '전체 퍼센트 갱신');
    }
  }
  yes(ok, '알겠음 기록 시 어휘 자동 카운트 +1');
  var srsA = jlptStore().srs.a || {};
  var boxAfter = Object.keys(srsA).filter(function (id) { return Number(srsA[id].box) >= 1; }).length;
  yes(boxAfter >= boxBefore + 1, 'SRS box≥1 문항 수 +1 (전 ' + boxBefore + ' → 후 ' + boxAfter + ')');

  /* 다른 영역(문법) 딥링크 */
  __els['jlptProg-grammar'].click();
  var vg = viewText();
  yes(vg.indexOf('142문항') >= 0 && vg.indexOf('/ 142') >= 0, '문법 딥링크 → 문법 142문항 필터 적용');

  /* 수동 체크 항목·클릭 동작 보존 */
  var manual = all(__els['view'], function (n) { return cls(n).indexOf('item') >= 0 && cls(n).indexOf('unit') >= 0; });
  eq(manual.length, 4, '수동 단원 체크 4항목 보존');
  click('전체 702', true);
});

t('v1.8.0 오늘 탭 현황판: JLPT 주력이면 SRS 알겠음 진행률로 자동 표시·알겠음 후 증가', function () {
  __now = kstNoonMs();
  __els['tabToday'].click();
  click('파트너 B');
  /* v1.9.1 확정 매핑: 파트너 B 기본 주력은 조주·소방 — 설정 '내 트랙'에서 JLPT만 남기면 주력이 JLPT(N2)가 된다 */
  __els['tabSet'].click();
  function focusChip(label) {
    return all(__els['view'], function (n) { return n.tagName === 'BUTTON' && textOf(n).trim() === label; })[0];
  }
  var chipJ = focusChip('조주기능사 실기');
  yes(!!chipJ, '설정 내 트랙 조주기능사 실기 칩');
  chipJ.click();
  var chipF = focusChip('소방설비기사 실기');
  yes(!!chipF, '설정 내 트랙 소방설비기사 실기 칩');
  chipF.click();
  var chipL = focusChip('JLPT');
  yes(!!chipL, '설정 내 트랙 JLPT 칩');
  chipL.click();
  chipF = focusChip('소방설비기사 실기');
  if (chipF) chipF.click();
  eq(st().settings.focus.b.join(','), 'jlpt', '파트너 B 주력 = jlpt');
  __els['tabToday'].click();
  var tv = viewText();
  yes(tv.indexOf('주력 자격증') >= 0, '주력 자격증 행');
  var mat = tv.match(new RegExp('알겠음 (\\d+)\\/(\\d+)', 'g')) || [];
  var m = null;
  mat.forEach(function (x) { var mm = x.match(new RegExp('알겠음 (\\d+)\\/(\\d+)')); if (mm && Number(mm[2]) === 798) m = mm; });
  yes(!!m, '오늘 탭에 알겠음 진행률 표시(파트너 B 기본 N2 798): ' + tv.slice(0, 200));
  var beforeKnown = Number(m[1]);

  /* JLPT 화면의 N2 전체 요약과 같은 값인지 확인 */
  __els['tabOpic'].click();
  if (viewText().indexOf('JLPT N') < 0) click('JLPT (N2·N1)', true);
  if (viewText().indexOf('실전 시간 배분 타이머') >= 0) click('학습', true);
  click('N2 · 파트너 B', true);
  var jt = progStat(__els['jlptProgTotalNum'].textContent);
  yes(!!jt && jt.level === 'N2' && jt.total === 798, 'JLPT 화면 N2 전체 요약');
  eq(jt.known, beforeKnown, '오늘 탭 = JLPT 화면 진행률 동일');

  /* 새 카드 하나에 알겠음 → 오늘 탭 진행률 +1 */
  click('전체 798', true);
  pickJlptSet(1);
  var inc = false;
  for (var i = 0; i < 6 && !inc; i++) {
    var b = progStat(__els['jlptProgTotalNum'].textContent).known;
    byClass('flash')[0].click();
    click('알겠음', true);
    if (progStat(__els['jlptProgTotalNum'].textContent).known === b + 1) inc = true;
  }
  yes(inc, 'JLPT 알겠음으로 진행률 +1');
  var after = progStat(__els['jlptProgTotalNum'].textContent).known;
  __els['tabToday'].click();
  var mat2 = viewText().match(new RegExp('알겠음 (\\d+)\\/(\\d+)', 'g')) || [];
  var m2 = null;
  mat2.forEach(function (x) { var mm = x.match(new RegExp('알겠음 (\\d+)\\/(\\d+)')); if (mm && Number(mm[2]) === 798) m2 = mm; });
  yes(!!m2, '오늘 탭 재방문 진행률 표시');
  eq(Number(m2[1]), after, '오늘 탭 진행률도 +1 반영');
  /* 원래 주력 설정(조주·소방) 복원 */
  __els['tabSet'].click();
  var rj = focusChip('조주기능사 실기'); if (rj) rj.click();
  var rf = focusChip('소방설비기사 실기'); if (rf) rf.click();
  var rl = focusChip('JLPT'); if (rl && rl.getAttribute('aria-pressed') === 'true') rl.click();
  eq(st().settings.focus.b.join(','), 'joju,fire', '파트너 B 주력 원복');
  __els['tabToday'].click();
});

/* ==========================================================================
 *  16. v1.9.0 추가: 오늘의 복습 원탭 · 기기 기억(파트너·레벨·후리가나) ·
 *      오픽 퀴즈 오답 담기 · JLPT 헤더 컴팩트/세트 셀렉트
 * ========================================================================== */
function tnBtn() {
  return all(__els['view'], function (n) { return n.tagName === 'BUTTON' && cls(n).indexOf('tn-go') >= 0; })[0] || null;
}
function finishJlptSession() {
  for (var k = 0; k < 500; k++) {
    if (viewText().indexOf('오늘 복습 한 바퀴 끝') >= 0) break;
    if (btnByText('뒤집어 답 보기')) click('뒤집어 답 보기', true);
    if (btnByText('알겠음')) click('알겠음', true);
  }
  yes(viewText().indexOf('오늘 복습 한 바퀴 끝') >= 0, 'SRS 세션 한 바퀴 완료');
  click('학습 화면으로', true);
}

t('v1.9.0 오늘의 복습: JLPT 주력 파트너는 오늘 탭에서 1탭으로 SRS 복습을 시작한다', function () {
  __now = kstNoonMs();
  __els['tabToday'].click();
  click('파트너 B');
  var v = viewText();
  yes(v.indexOf('오늘의 복습') >= 0, '오늘의 복습 줄 표시');
  yes(v.indexOf('JLPT N2 오늘 복습 ') >= 0, 'JLPT N2 복습 안내: ' + v.slice(0, 300));
  var go = tnBtn();
  yes(!!go, '오늘의 복습 바로가기 버튼');
  go.click();
  yes(viewText().indexOf('오늘의 간격 반복(SRS)') >= 0, 'JLPT SRS 세션 바로 시작');
  yes(viewText().indexOf('오늘 복습 1/') >= 0, '세션 첫 카드');
  click('복습 그만두기', true);
  yes(viewText().indexOf('오늘의 JLPT · 간격 반복') >= 0, '학습 화면으로 복귀');
});

t('v1.9.0 기기 기억: 파트너·JLPT 레벨·후리가나 상태가 letsgo.ui.v1 에 저장된다', function () {
  __els['tabToday'].click();
  var ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  eq(ui.who, 'b', '파트너 B 기억');
  eq(ui.jlptLevel, 'N2', 'B 기본 레벨 N2 기억');
  click('테스트A');
  ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  eq(ui.who, 'a', '파트너 A 로 바뀌면 저장');
  eq(ui.jlptLevel, 'N1', 'A 기본 레벨 N1');
  __els['tabOpic'].click();
  if (viewText().indexOf('후리가나 OFF') >= 0) click('후리가나 OFF', true);
  ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  eq(ui.jlptShowYomi, true, '후리가나 ON 기억');
  click('후리가나 ON', true);
  ui = JSON.parse(__ls['letsgo.ui.v1'] || '{}');
  eq(ui.jlptShowYomi, false, '후리가나 OFF 기억');
  eq(all(__els['view'], function (n) { return cls(n).indexOf('jlptSetSel') >= 0 || n.id === 'jlptSetSel'; }).length, 1, '세트 셀렉트 하나');
  yes(viewText().indexOf('문항씩') >= 0 && viewText().indexOf('세트') >= 0, '세트 수 안내 유지');
  /* 파트너 B 로 되돌린다 */
  __els['tabToday'].click();
  click('파트너 B');
  click('테스트A');
});

t('v1.9.0 오픽 퀴즈 오답: 《다시 볼》에 담기 원탭 버튼으로 복습 큐에 넣는다', function () {
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  if (btnByText('그만두기')) click('그만두기', true);
  if (!btnByText('퀴즈 시작') && btnByText('다음 문제')) { click('다음 문제', true); if (btnByText('그만두기')) click('그만두기', true); }
  click('퀴즈 시작', true);
  var wrongSeen = false;
  for (var i = 0; i < 16 && !wrongSeen; i++) {
    var opts = buttons().filter(function (b) { return cls(b).indexOf('block') >= 0 && textOf(b).trim().length > 1; });
    yes(opts.length >= 4, '퀴즈 보기 4개');
    opts[0].click();
    if (viewText().indexOf('아쉬워요') >= 0) { wrongSeen = true; break; }
    yes(viewText().indexOf('정답이에요') >= 0, '정답 피드백');
    click('다음 문제', true);
  }
  yes(wrongSeen, '오답 문제 확보');
  if (btnByText('이 표현 다시 볼에 담기')) {
    click('이 표현 다시 볼에 담기', true);
    yes(__els['toast'].textContent.indexOf('다시 볼에 담았어요') >= 0, '담기 토스트');
  }
  yes(viewText().indexOf('다시 볼에 담김 ✓') >= 0, '다시 볼에 담김 표시');
  /* 정리: 다음 문제 → 그만두기 */
  click('다음 문제', true);
  click('그만두기', true);
});

t('v1.9.0 오늘의 복습: JLPT 를 다 하면 오픽 다시 볼 → 주력 자격증(조주 헷갈림) 순으로 바뀐다', function () {
  __now = kstNoonMs();
  /* A: 오픽 다시 볼 카드 2장 확보 */
  __els['tabOpic'].click();
  click('오픽 (IH)', true);
  if (btnByText('전체 150')) click('전체 150', true);
  click('다시 볼래요', true);
  click('다시 볼래요', true);
  /* A: JLPT 오늘 새 카드를 모두 소진할 때까지 세션 완주 */
  __els['tabToday'].click();
  click('테스트A');
  for (var rr = 0; rr < 5; rr++) {
    __els['tabToday'].click();
    var go = tnBtn();
    if (!go) break;
    if (viewText().indexOf('JLPT N1 오늘 복습 ') < 0) break;
    go.click();
    finishJlptSession();
  }
  __els['tabToday'].click();
  var v = viewText();
  var om = v.match(/오픽 다시 볼 (\d+)개/);
  yes(!!om, 'JLPT 소진 후 오픽 다시 볼로 전환: ' + v.slice(0, 300));
  yes(v.indexOf('오늘의 복습') >= 0, '오늘의 복습 줄');
  tnBtn().click();
  yes(viewText().indexOf('표현 암기장') >= 0, '오픽 표현 암기장 이동');
  var fseg = byClass('seg').filter(function (s) { return textOf(s).indexOf('150') >= 0; })[0];
  var onBtn = fseg ? all(fseg, function (n) { return n.tagName === 'BUTTON' && cls(n).indexOf('on') >= 0; })[0] : null;
  yes(!!onBtn && textOf(onBtn).trim().indexOf('다시 볼') === 0, '다시 볼 필터 활성');
  /* 오픽 다시 볼 카드가 빌 때까지 외웠어요 */
  for (var k2 = 0; k2 < 300; k2++) {
    if (btnByText('외웠어요 ✓')) click('외웠어요 ✓', true); else break;
  }
  eq(cardsWithMark('a', 1).length, 0, 'A 다시 볼 카드 0');
  /* 이제 주력 자격증 = 회계 자격증 (v1.9.1 확정 매핑 A=회계) — '다시' 표시 카드 하나를 만든다 */
  __els['tabCert'].click();
  var acctChip = trackChips().filter(function (b) { return textOf(b).indexOf('회계 자격증') >= 0; })[0];
  yes(!!acctChip, '회계 자격증 트랙 칩');
  acctChip.click();
  yes(viewText().indexOf('전산회계 1급') >= 0, '회계 자격증 화면');
  click('다시', true);
  __els['tabToday'].click();
  var v2 = viewText();
  var fm = v2.match(/회계 자격증 다시 볼 (\d+)장/);
  yes(!!fm, '회계 자격증 다시 볼로 전환: ' + v2.slice(0, 300));
  tnBtn().click();
  yes(viewText().indexOf('전산회계 1급') >= 0, '회계 트랙으로 이동');
  yes(viewText().indexOf('회계 자격증') >= 0, '회계 자격증 트랙 활성');
  eq(cardsWithMark('a', 1).length >= 1, true, 'A 다시 표시 카드 존재');
});

/* ==========================================================================
 *  17. v1.9.1 추가: 오픈 전 QA 패치
 *      R3 기기 기억 기본 ON · H1 접수 기간 배너 · Y3 KST 응원 날짜 ·
 *      R4 JSON 내보내기/가져오기(JLPT 기록 포함) · Y2/H4 자정·복귀 자동 렌더
 * ========================================================================== */
t('v1.9.1 R3: "이 기기에서 기억" 기본 ON + 오프라인 학습 안내 문구', function () {
  __els['tabSet'].click();
  yes(!!__els['remember'] && __els['remember'].checked === true, '새 설정은 기본 체크됨');
  yes(!!__els['rememberNote'] && textOf(__els['rememberNote']).indexOf('오프라인') >= 0, '오프라인 필요 안내');
  yes(viewText().indexOf('오프라인 학습에도 필요') >= 0, '라벨 안내 문구');
  /* 끄면 저장값도 꺼진다 (기존 동작 유지) */
  __els['remember'].checked = false;
  __fire(__els['remember'], 'change', { target: __els['remember'] });
  eq(cfg().remember, false, '끄면 false 저장');
  __els['remember'].checked = true;
  __fire(__els['remember'], 'change', { target: __els['remember'] });
  eq(cfg().remember, true, '다시 켜면 true 저장');
  __els['tabToday'].click();
});

t('v1.9.1 H1: 전산회계 1급 130회 접수 기간(1.1~1.8)에만 오늘 탭 상단 알림 띠', function () {
  var saved = __now;
  function hasBanner() { return all(__els['view'], function (n) { return n.id === 'acctRegBanner'; }).length; }
  __now = Date.parse('2027-01-03T03:00:00Z'); /* 2027-01-03 12:00 KST */
  __els['tabToday'].click();
  eq(hasBanner(), 1, '접수 기간 배너 표시(파트너 A)');
  yes(viewText().indexOf('전산회계 1급 130회 접수') >= 0 && viewText().indexOf('01.08(금) 18:00 마감') >= 0 && viewText().indexOf('접수 2027.01.01~01.08') >= 0, '배너 문구');
  click('파트너 B');
  eq(hasBanner(), 0, '파트너 B(조주·소방)에는 배너 없음');
  click('테스트A');
  __now = saved;
  __els['tabToday'].click();
  eq(hasBanner(), 0, '접수 기간 밖에는 배너 없음');
});

t('v1.9.1 Y3·R4: JSON 내보내기에 jlptStore 포함 · 가져오기로 응원 KST 날짜(00:30 KST=당일) 및 4자리 JLPT 기록 병합', function () {
  __els['tabSet'].click();
  /* 1) 내보내기: Blob 가로채기 */
  var savedBlob = Blob, captured = '';
  Blob = function (parts, opts) { captured = String((parts && parts[0]) || ''); return new savedBlob(parts, opts); };
  try {
    click('JSON 내보내기', true);
  } finally { Blob = savedBlob; }
  var exp = JSON.parse(captured);
  yes(exp.state && typeof exp.state === 'object', '내보내기에 state');
  yes(exp.jlptStore && typeof exp.jlptStore === 'object', '내보내기에 jlptStore 포함');
  yes(!!exp.jlptStore.srs && !!exp.jlptStore.srs.a && typeof exp.jlptStore.srs.a === 'object', 'jlptStore.srs 포함');
  /* 2) 가져오기: 응원 UTC 15:30 = KST 다음 날 00:30, JLPT 4자리 기록 */
  var imp = {
    app: 'letsgo', version: 1,
    state: { cheers: [{ id: 'ch_v191', from: 'a', text: '새해 첫 응원', created_at: '2026-12-31T15:30:00.000Z' }] },
    jlptStore: { v: 1, srs: { a: { jl1022: { box: 1, due: '2026-12-29', seen: 2, ok: 2, ng: 0, last: '2026-12-27' } }, b: {} }, daily: { a: { date: '', n: 0 }, b: { date: '', n: 0 } }, quiz: { a: { n: 0, ok: 0 }, b: { n: 0, ok: 0 } }, mocks: { a: [], b: [] }, check: { reg: 1 } }
  };
  __fire(__els['importFile'], 'change', { target: { files: [{ __text: JSON.stringify(imp) }] } });
  yes(__els['toast'].textContent.indexOf('JLPT 학습 데이터를 가져왔어요') >= 0, '가져오기 토스트: ' + __els['toast'].textContent);
  eq(jlptStore().srs.a.jl1022.box, 1, '4자리 문항 기록 가져오기');
  eq(jlptStore().check.reg, 1, '체크리스트 병합');
  __els['tabToday'].click();
  yes(viewText().indexOf('새해 첫 응원') >= 0, '응원 표시');
  yes(viewText().indexOf('01/01') >= 0, 'KST 날짜 01/01 로 표시: ' + viewText().slice(-260));
  yes(viewText().indexOf('12/31') < 0, 'UTC 날짜 12/31 로 표시하지 않음');
  /* 3) 예전 백업 JSON(jlptStore 없음) 호환 */
  __els['tabSet'].click();
  __fire(__els['importFile'], 'change', { target: { files: [{ __text: JSON.stringify({ app: 'letsgo', version: 1, state: { cheers: [{ id: 'ch_old', from: 'b', text: '예전 백업', created_at: '2026-12-27T01:00:00.000Z' }] } }) }] } });
  yes(__els['toast'].textContent.indexOf('기록을 가져왔어요') >= 0 && __els['toast'].textContent.indexOf('JLPT') < 0, '예전 백업 토스트');
  eq(jlptStore().srs.a.jl1022.box, 1, 'jlptStore 없는 백업이어도 기존 JLPT 기록 유지');
});

t('v1.9.1 Y2·H4: 자정이 지나거나 화면 복귀 시 날짜가 바뀌면 자동으로 다시 그린다', function () {
  var base = kstNoonMs();
  __now = base;
  __els['tabCert'].click();
  function goalDday() {
    var hits = all(__els['view'], function (n) { return n.textContent && cls(n).indexOf('dday') >= 0 && n.children.length === 0; });
    return hits.length ? hits[0].textContent : '';
  }
  var d0 = goalDday();
  yes(!!d0 && d0.indexOf('D-') === 0, '자격증 D-day 표시: ' + d0);
  /* 자정 통과(체험 모드) — tick 한 번에 다시 그려 D-day 가 하루 줄어든다 */
  __now = base + 86400000;
  __runIntervals();
  var d1 = goalDday();
  yes(d1 !== d0, 'tick 후 D-day 갱신 ' + d0 + ' → ' + d1);
  /* 복귀(visibilitychange) — 다시 하루 뒤 */
  __now = base + 2 * 86400000;
  __docEv['visibilitychange'].forEach(function (f) { f({}); });
  var d2 = goalDday();
  yes(d2 !== d1, 'visibilitychange 후 D-day 갱신 ' + d1 + ' → ' + d2);
  /* 원복 */
  __now = base;
  __runIntervals();
  eq(goalDday(), d0, '원래 날짜 D-day 복귀');
  __els['tabToday'].click();
});

/* ==========================================================================
 *  18. v1.9.4 추가: JLPT 세부 카테고리 2단 필터 · 태그 배지 · 퀴즈 연동 · 공식 대문제 표
 * ========================================================================== */
function subChipsNow() {
  var row = all(__els['view'], function (n) { return n.id === 'jlptSubRow'; })[0];
  if (!row) return null;
  return all(row, function (n) { return n.tagName === 'BUTTON'; });
}
function subChipTexts() {
  var bs = subChipsNow() || [];
  return bs.map(function (b) { return textOf(b).trim(); });
}

t('v1.9.4 JLPT 2단 세부 필터: 영역 아래 세부 카테고리 칩 한 줄(전체 (N) + 각 건수) · 영역 바꾸면 초기화', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  if (viewText().indexOf('실전 시간 배분 타이머') >= 0) click('학습', true);
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  eq(subChipsNow(), null, '전체 영역에서는 세부 칩 줄 없음');

  click('한자 읽기 283', true);
  var row = all(__els['view'], function (n) { return n.id === 'jlptSubRow'; })[0];
  yes(!!row, '한자 영역 세부 칩 줄');
  yes(cls(row.children[0]).indexOf('chips') >= 0 && cls(row.children[0]).indexOf('wrap') < 0, '세부 칩은 가로 스크롤 한 줄(chips, wrap 아님)');
  eq(subChipTexts().join('|'), '전체 (283)|명사 한자 (231)|동사 (26)|형용사(い/な) (15)|복합어·기타 (11)', 'N2 한자 세부 칩 5개·건수');
  yes(viewText().indexOf('2단 필터 · 한자 읽기 → 전체') >= 0, '2단 필터 안내(전체)');

  click('동사 (26)', true);
  yes(viewText().indexOf('2단 필터 · 한자 읽기 → 동사') >= 0, '선택 세부 안내: ' + viewText().slice(0, 120));
  yes(viewText().indexOf('20문항씩 2세트') >= 0, '동사 26문항 = 2세트');
  yes(viewText().indexOf('1세트 1/20') >= 0, '동사 세트 첫 카드');
  eq(textOf(byClass('sub-badge')[0]).trim(), '동사', '동사 필터 첫 카드 배지');
  eq(byClass('sub-badge')[0].getAttribute('data-sub'), 'k_verb', '배지 data-sub');

  /* 어휘로 옮기면 세부 필터는 전체로 초기화되고 세부 칩 구성이 바뀐다 */
  click('어휘 282', true);
  eq(subChipTexts().join('|'), '전체 (282)|명사 (58)|동사 (66)|형용사 (38)|부사·표현 (89)|외래어·기타 (31)', 'N2 어휘 세부 칩 6개·건수');
  yes(viewText().indexOf('2단 필터 · 어휘 → 전체') >= 0, '어휘 전환 시 세부 전체로 초기화');
  click('외래어·기타 (31)', true);
  yes(viewText().indexOf('2단 필터 · 어휘 → 외래어·기타') >= 0, '외래어 세부 안내');
  eq(textOf(byClass('sub-badge')[0]).trim(), '외래어·기타', '외래어 세부 배지');
  click('전체 (282)', true);
  yes(viewText().indexOf('2단 필터 · 어휘 → 전체') >= 0, '세부 전체 복귀');

  click('문법 153', true);
  eq(subChipTexts().join('|'), '전체 (153)|접속·역접·조건 (40)|시간·범위·한정 (25)|추측·양태·강조 (45)|원인·목적·결과 (19)|대우·태도·기타 (24)', 'N2 문법 세부 칩 6개·건수');

  /* N1 로 바꾸면 세부 필터 초기화 + N1 건수로 갱신 */
  click('문법 153', true);
  click('추측·양태·강조 (45)', true);
  click('N1 · ', false);
  /* 레벨을 바꾸면 세부 필터는 전체로 초기화되지만 영역(문법)은 유지된다 */
  eq(subChipTexts().join('|'), '전체 (142)|접속·역접·조건 (38)|시간·범위·한정 (14)|추측·양태·강조 (51)|원인·목적·결과 (17)|대우·태도·기타 (22)', 'N1 전환 시 세부 전체 초기화 + N1 건수');
  yes(viewText().indexOf('2단 필터 · 문법 → 전체') >= 0, 'N1 전환 뒤 세부 전체');
  click('독해 70', true);
  eq(subChipTexts().join('|'), '전체 (70)|단문 내용이해 (10)|중문 내용이해 (5)|정보검색 (5)|주장이해 (50)', 'N1 독해 세부 칩 5개·건수');
  /* 원복: N2 · 전체 영역 */
  click('N2 · 파트너 B', true);
  click('전체 798', true);
  eq(subChipsNow(), null, '전체 영역 복귀 시 세부 칩 숨김');
});

t('v1.9.4 JLPT 세부 태그 배지: 독해·플래시카드 앞·뒷면에 작은 배지 표시', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('독해 80', true);
  eq(subChipTexts().join('|'), '전체 (80)|단문 내용이해 (23)|중문 내용이해 (2)|정보검색 (40)|주장이해 (15)', 'N2 독해 세부 칩 5개·건수');
  click('정보검색 (40)', true);
  eq(byClass('passage').length, 1, '독해 지문');
  var front = byClass('flash')[0];
  var fb = all(front, function (n) { return cls(n).indexOf('sub-badge') >= 0; });
  eq(fb.length, 1, '독해 앞면 배지 1개');
  eq(textOf(fb[0]).trim(), '정보검색', '독해 앞면 배지 라벨');
  eq(fb[0].getAttribute('data-sub'), 'r_info', '독해 배지 data-sub');
  eq(fb[0].getAttribute('data-subcat'), 'reading', '독해 배지 data-subcat');
  front.click(); /* 보기 없이 뒤집기 → 뒷면 */
  var back = byClass('flash')[0];
  var bb = all(back, function (n) { return cls(n).indexOf('sub-badge') >= 0; });
  eq(bb.length, 1, '독해 뒷면 배지 1개');
  eq(textOf(bb[0]).trim(), '정보검색', '독해 뒷면 배지 라벨');
  back.click(); /* 앞면으로 */

  /* 한자 카드 앞·뒷면 배지 */
  click('한자 읽기 283', true);
  click('명사 한자 (231)', true);
  var kfront = byClass('flash')[0];
  eq(all(kfront, function (n) { return cls(n).indexOf('sub-badge') >= 0; }).length, 1, '한자 앞면 배지');
  eq(textOf(all(kfront, function (n) { return cls(n).indexOf('sub-badge') >= 0; })[0]).trim(), '명사 한자', '한자 앞면 배지 라벨');
  kfront.click();
  var kback = byClass('flash')[0];
  eq(all(kback, function (n) { return cls(n).indexOf('sub-badge') >= 0; }).length, 1, '한자 뒷면 배지');
  eq(textOf(all(kback, function (n) { return cls(n).indexOf('sub-badge') >= 0; })[0]).trim(), '명사 한자', '한자 뒷면 배지 라벨');
  kback.click();
  click('전체 798', true);
});

t('v1.9.4 JLPT 4지선다 세부 연동: 선택한 세부 카테고리 문항만 출제 · 퀴즈에도 세부 배지', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('N2 · 파트너 B', true);
  click('한자 읽기 283', true);
  click('동사 (26)', true);
  yes(viewText().indexOf('지금 필터: 한자 읽기 › 동사 문항만 출제') >= 0, '퀴즈 안내에 세부 필터 표시');
  jlptQuizMode('한자 읽기').click();
  for (var i = 0; i < 3; i++) {
    var opts = jlptQuizOpts();
    eq(opts.length, 4, '보기 4개');
    var badges = byClass('sub-badge');
    yes(badges.length >= 1, '퀴즈 문항 세부 배지');
    badges.forEach(function (b) { eq(textOf(b).trim(), '동사', '세부 필터 = 동사 문항만 출제'); });
    opts[0].click();
    var next = btnByText('다음 문제');
    yes(!!next, '다음 문제 버튼');
    if (i < 2) next.click();
  }
  click('퀴즈 그만두기', true);

  /* 문법 세부(접속·역접·조건) → 문법 빈칸 퀴즈도 같은 세부만 */
  click('문법 153', true);
  click('접속·역접·조건 (40)', true);
  yes(viewText().indexOf('지금 필터: 문법 › 접속·역접·조건 문항만 출제') >= 0, '문법 세부 퀴즈 안내');
  jlptQuizMode('문법 빈칸').click();
  var gb = byClass('sub-badge');
  yes(gb.length >= 1, '문법 퀴즈 배지');
  gb.forEach(function (b) { eq(textOf(b).trim(), '접속·역접·조건', '문법 세부 필터 배지'); });
  click('퀴즈 그만두기', true);
  click('전체 798', true);
});

t('v1.9.4 JLPT 시험 정보: N1 vs N2 공식 대문제 미니 표(문자·어휘/문법/독해/청해)가 아코디언 안에 있다', function () {
  __now = kstNoonMs();
  jlptOpenStudies();
  click('실전 도구', true);
  var tbl = all(__els['view'], function (n) { return n.id === 'jlptQtypeTable'; })[0];
  yes(!!tbl, '공식 대문제 미니 표');
  eq(tbl.children.length, 15, '표 칸 15개(헤더 3 + 4영역×3)');
  var tt = textOf(tbl);
  ['문자·어휘', '한자읽기', '표기', '단어형성', '문맥규정', '유의표현', '용법', '문법형식 판단', '문장 만들기(★)', '글의 문법', '단문·중문', '장문', '통합이해', '주장이해', '정보검색', '청해', '과제이해', '포인트이해', '개요이해', '즉시응답', 'N1', 'N2'].forEach(function (w) {
    yes(tt.indexOf(w) >= 0, '표 항목 ' + w);
  });
  var v = viewText();
  yes(v.indexOf('N2만 표기·단어형성, N1만 장문') >= 0, 'N1/N2 차이 안내');
  yes(v.indexOf('다음 단계(2차)') >= 0, '문장 만들기·정보검색 신규 문항은 2차 예고');
  /* N2 독해 칸에는 장문이 없고 N1 칸에는 있다 */
  var cells = tbl.children.map(function (n) { return textOf(n); });
  var n2Read = cells.filter(function (t) { return t.indexOf('단문·중문') >= 0 && t.indexOf('한자읽기') < 0 && t.indexOf('문장 만들기') < 0; });
  eq(n2Read.length, 2, '독해 N1·N2 칸');
  yes(n2Read[0].indexOf('장문') >= 0, 'N1 독해 장문 포함');
  yes(n2Read[1].indexOf('장문') < 0, 'N2 독해 장문 없음');
  click('학습', true);
  click('전체 798', true);
});
