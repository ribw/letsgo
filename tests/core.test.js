/* 레츠고! · Core(날짜·통계·상태 규칙) + DATA 무결성 테스트
 * 실행: python3 tests/run_tests.py
 * 러너가 DATA/Core 블록을 먼저 평가한 뒤 이 파일을 실행하고, 마지막 results 를 JSON 으로 받아 갑니다.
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

var TODAY = '2026-12-18';

/* ==========================================================================
 *  1. 날짜 유틸
 * ========================================================================== */
t('isYmd: 형식·존재하지 않는 날짜', function () {
  yes(Core.isYmd('2026-12-18'));
  no(Core.isYmd('2026-2-5'));
  no(Core.isYmd('2026-13-01'));
  no(Core.isYmd('2026-02-31'));
  no(Core.isYmd(''));
  no(Core.isYmd(20261218));
});

t('isYmd: 윤년 2월 29일', function () {
  yes(Core.isYmd('2024-02-29'));
  no(Core.isYmd('2026-02-29'));
  no(Core.isYmd('2100-02-29'));
  yes(Core.isYmd('2000-02-29'));
});

t('addDays·diffDays: 월·연 경계', function () {
  eq(Core.addDays('2026-11-30', 1), '2026-12-01');
  eq(Core.addDays('2026-12-01', -1), '2026-11-30');
  eq(Core.addDays('2026-12-31', 1), '2027-01-01');
  eq(Core.diffDays('2026-12-18', '2027-03-13'), 85);
});

t('weekStart: 월요일 시작', function () {
  eq(Core.weekStart('2026-12-18'), '2026-12-14', '금요일');
  eq(Core.weekStart('2026-12-14'), '2026-12-14', '월요일');
  eq(Core.weekStart('2026-12-20'), '2026-12-14', '일요일은 같은 주');
  eq(Core.weekStart('2026-12-21'), '2026-12-21', '다음 월요일');
});

t('dday: 남은 날·당일·지난 날', function () {
  eq(Core.dday('2027-03-13', TODAY), 85);
  eq(Core.dday(TODAY, TODAY), 0);
  eq(Core.dday('2026-12-01', TODAY), -17);
  eq(Core.dday('', TODAY), null);
});

/* ==========================================================================
 *  2. 상태 정규화
 * ========================================================================== */
t('normalize: 빈 값이면 기본 상태', function () {
  var s = Core.normalize({});
  eq(s.settings.names.a, '파트너 A');
  eq(s.settings.names.b, '파트너 B');
  eq(s.settings.weekGoal.a, 3);
  eq(s.settings.focus.a[0], 'acct', 'A 기본 주력은 회계 자격증 (v1.9.1 확정 매핑)');
  eq(s.settings.focus.a.indexOf('jlpt') >= 0, true, 'A 는 JLPT N1');
  eq(s.settings.focus.b.indexOf('joju') >= 0, true, 'B 는 조주기능사');
  eq(s.settings.focus.b.indexOf('fire') >= 0, true, 'B 는 소방설비기사');
  eq(s.settings.dd.a.joju, '2027-03-13');
  eq(s.settings.dd.a.fire, '2027-04-18');
  eq(s.settings.dd.a.jlpt, '2027-07-04', 'A JLPT 는 7월');
  eq(s.settings.dd.b.jlpt, '2027-12-05', 'B JLPT 기본값은 하반기 12.5');
  eq(s.rev, 0);
});

t('normalize: 이름·앱이름 길이 제한, 빈 이름은 기본값', function () {
  var s = Core.normalize({ settings: { appName: '아주아주아주아주아주긴이름입니다', names: { a: '', b: '0123456789abcdefgh' } } });
  eq(s.settings.appName.length <= 20, true);
  eq(s.settings.names.a, '파트너 A');
  eq(s.settings.names.b.length, 12);
});

t('normalize: 주간 목표는 1~7로 보정', function () {
  eq(Core.normalize({ settings: { weekGoal: { a: 0, b: 99 } } }).settings.weekGoal.a, 1);
  eq(Core.normalize({ settings: { weekGoal: { a: 0, b: 99 } } }).settings.weekGoal.b, 7);
});

t('normalize: 알 수 없는 트랙 제거, 빈 초점은 기본값', function () {
  var s = Core.normalize({ settings: { focus: { a: ['hack', 'fire'], b: [] } } });
  eq(s.settings.focus.a.length, 1);
  eq(s.settings.focus.a[0], 'fire');
  eq(s.settings.focus.b.length, 2);
});

t('normalize: 일별 체크는 0/1, 빈 값은 삭제', function () {
  var s = Core.normalize({ days: { '2026-12-18': { a: { o: 1, c: 0, e: 2, m: '  메모  ' } }, '2026-13-01': { a: { o: 1 } }, '2026-12-17': { a: { o: 0 } } } });
  eq(s.days['2026-12-18'].a.o, 1);
  eq(s.days['2026-12-18'].a.c, 0);
  eq(s.days['2026-12-18'].a.e, 1);
  eq(s.days['2026-12-18'].a.m, '메모');
  no(s.days['2026-13-01'], '잘못된 날짜 키 제거');
  no(s.days['2026-12-17'], '아무것도 없는 날 제거');
});

t('normalize: 운동 종목 whitelist·길이 제한', function () {
  var s = Core.normalize({ workouts: [
    { who: 'a', date: '2026-12-18', type: '수영', amount: '1,000m', min: 40, memo: '좋음' },
    { who: 'a', date: '2026-12-18', type: '요가', amount: 'x' },
    { who: 'c', date: '2026-12-18', type: '수영' },
    { who: 'b', date: '2026-02-30', type: '러닝' }
  ] });
  eq(s.workouts.length, 1);
  eq(s.workouts[0].type, '수영');
  eq(s.workouts[0].min, 40);
});

t('normalize: 카드 키 형식·마크 값 제한', function () {
  var s = Core.normalize({ cards: { op1: { a: 2, b: 5 }, 'BAD KEY': { a: 1 }, ck40: { b: 1 }, f99: { a: 1 } } });
  eq(s.cards.op1.a, 2);
  eq(s.cards.op1.b, undefined);
  eq(s.cards['BAD KEY'], undefined);
  eq(s.cards.ck40.b, 1);
  eq(s.cards.f99.a, 1);
});

t('normalize: 퀴즈 정답 수는 문제 수를 넘지 않는다', function () {
  var s = Core.normalize({ quiz: { a: { n: 5, ok: 9 }, b: { n: -3, ok: 2 } } });
  eq(s.quiz.a.ok, 5);
  eq(s.quiz.b.n, 0);
  eq(s.quiz.b.ok, 0);
});

t('normalize: 모의고사는 3잔·유효 id 만', function () {
  var s = Core.normalize({ mocks: [
    { who: 'a', d: '2026-12-18', ids: ['ck1', 'ck2', 'ck3'], ok: 9, memo: 'm' },
    { who: 'a', d: '2026-12-18', ids: ['ck1', 'ck2'], ok: 1 }
  ] });
  eq(s.mocks.length, 1);
  eq(s.mocks[0].ok, 3);
  eq(s.mocks[0].ids.length, 3);
});

t('normalize: 조주 암기 목록은 ck id 만, 최대 60', function () {
  var ids = [];
  for (var i = 1; i <= 60; i++) ids.push('ck' + i);
  ids.push('bad', 'ck99');
  var s = Core.normalize({ cock: { a: { learned: ids, memo: 'x' }, b: {} } });
  eq(s.cock.a.learned.length, 60);
  eq(s.cock.a.learned.indexOf('bad'), -1);
});

t('normalize: rev 는 음수 불가', function () {
  eq(Core.normalize({ rev: -5 }).rev, 0);
  eq(Core.normalize({ rev: 12 }).rev, 12);
});

/* ==========================================================================
 *  3. 변경(apply)
 * ========================================================================== */
function fresh() { return Core.normalize({}); }

t('check: 켜고 끄기, 빈 날은 삭제', function () {
  var st = fresh();
  var r = Core.apply(st, 'check', { who: 'a', date: TODAY, item: 'o', value: true, today: TODAY });
  yes(r.ok);
  eq(r.state.days[TODAY].a.o, 1);
  var r2 = Core.apply(r.state, 'check', { who: 'a', date: TODAY, item: 'o', value: false, today: TODAY });
  eq(r2.state.days[TODAY], undefined);
});

t('check: 오늘 이후 날짜는 거부', function () {
  var r = Core.apply(fresh(), 'check', { who: 'a', date: '2026-12-19', item: 'o', value: true, today: TODAY });
  no(r.ok);
  eq(r.error, 'future_date_not_allowed');
});

t('check: 잘못된 who·item 은 거부', function () {
  eq(Core.apply(fresh(), 'check', { who: 'c', date: TODAY, item: 'o', value: true, today: TODAY }).error, 'bad_request');
  eq(Core.apply(fresh(), 'check', { who: 'a', date: TODAY, item: 'x', value: true, today: TODAY }).error, 'bad_request');
});

t('workout_add: 기록 + 그날 운동 체크', function () {
  var r = Core.apply(fresh(), 'workout_add', { who: 'b', date: TODAY, type: '러닝', amount: '5km', min: 32, memo: '한강', today: TODAY });
  yes(r.ok);
  eq(r.state.workouts.length, 1);
  eq(r.state.workouts[0].type, '러닝');
  eq(r.state.days[TODAY].b.e, 1);
});

t('workout_add: 종목이 목록에 없으면 거부', function () {
  eq(Core.apply(fresh(), 'workout_add', { who: 'a', date: TODAY, type: '클라이밍', today: TODAY }).error, 'bad_request');
});

t('workout_del: id 로 삭제', function () {
  var r = Core.apply(fresh(), 'workout_add', { who: 'a', date: TODAY, type: '수영', today: TODAY, id: 'w1' });
  var r2 = Core.apply(r.state, 'workout_del', { id: 'w1', today: TODAY });
  eq(r2.state.workouts.length, 0);
});

t('cheer_add: 빈 문구 거부, 80자 자르기, 최신이 앞', function () {
  eq(Core.apply(fresh(), 'cheer_add', { from: 'a', text: '   ', today: TODAY }).error, 'empty');
  var long = '';
  for (var i = 0; i < 100; i++) long += '가';
  var r = Core.apply(fresh(), 'cheer_add', { from: 'a', text: long, today: TODAY });
  eq(r.state.cheers[0].text.length, 80);
  var r2 = Core.apply(r.state, 'cheer_add', { from: 'b', text: '두 번째', today: TODAY });
  eq(r2.state.cheers[0].text, '두 번째');
});

t('cheer_add: 최대 80개 유지', function () {
  var st = fresh();
  for (var i = 0; i < 90; i++) st = Core.apply(st, 'cheer_add', { from: 'a', text: 'c' + i, today: TODAY }).state;
  eq(st.cheers.length, 80);
});

t('card_mark: 2 저장·0 삭제, 형식 검증', function () {
  var r = Core.apply(fresh(), 'card_mark', { who: 'a', id: 'op7', mark: 2, today: TODAY });
  eq(r.state.cards.op7.a, 2);
  var r2 = Core.apply(r.state, 'card_mark', { who: 'a', id: 'op7', mark: 0, today: TODAY });
  eq(r2.state.cards.op7, undefined);
  eq(Core.apply(fresh(), 'card_mark', { who: 'a', id: '<img>', mark: 2, today: TODAY }).error, 'bad_request');
});

t('cert_unit: 추가·삭제, 트랙 검증', function () {
  var r = Core.apply(fresh(), 'cert_unit', { who: 'a', track: 'fire', unit: '수원', done: true, today: TODAY });
  eq(r.state.cert.a.fire.length, 1);
  var r2 = Core.apply(r.state, 'cert_unit', { who: 'a', track: 'fire', unit: '수원', done: false, today: TODAY });
  eq(r2.state.cert.a.fire.length, 0);
  eq(Core.apply(fresh(), 'cert_unit', { who: 'a', track: 'nope', unit: 'x', today: TODAY }).error, 'bad_request');
});

t('cock_known: 암기 추가·삭제', function () {
  var r = Core.apply(fresh(), 'cock_known', { who: 'a', id: 'ck40', done: true, today: TODAY });
  eq(r.state.cock.a.learned.indexOf('ck40') >= 0, true);
  var r2 = Core.apply(r.state, 'cock_known', { who: 'a', id: 'ck40', done: false, today: TODAY });
  eq(r2.state.cock.a.learned.indexOf('ck40'), -1);
});

t('mock_add: 3잔 아니면 거부, 성공 수 기록', function () {
  eq(Core.apply(fresh(), 'mock_add', { who: 'a', ids: ['ck1', 'ck2'], ok: 1, today: TODAY }).error, 'bad_request');
  var r = Core.apply(fresh(), 'mock_add', { who: 'a', ids: ['ck1', 'ck2', 'ck3'], ok: 2, memo: '스트레이너', today: TODAY });
  yes(r.ok);
  eq(r.state.mocks[0].ok, 2);
  eq(r.state.mocks[0].d, TODAY);
});

t('quiz_result: 문제 수·정답 수 누적', function () {
  var r = Core.apply(fresh(), 'quiz_result', { who: 'a', ok: true, today: TODAY });
  var r2 = Core.apply(r.state, 'quiz_result', { who: 'a', ok: false, today: TODAY });
  eq(r2.state.quiz.a.n, 2);
  eq(r2.state.quiz.a.ok, 1);
});

t('settings: 이름·목표·D-day 변경', function () {
  var r = Core.apply(fresh(), 'settings', {
    names: { a: '가온', b: '하늘' }, weekGoal: { a: 4 }, dd: { a: { joju: '2027-03-31', fire: 'bad' } }, today: TODAY
  });
  eq(r.state.settings.names.a, '가온');
  eq(r.state.settings.weekGoal.a, 4);
  eq(r.state.settings.dd.a.joju, '2027-03-31');
  eq(r.state.settings.dd.a.fire, '2027-04-18', '잘못된 날짜는 기존값 유지');
});

t('import_state: 미래 날짜가 있으면 거부', function () {
  var bad = { days: { '2027-01-01': { a: { o: 1 } } } };
  eq(Core.apply(fresh(), 'import_state', { state: bad, today: TODAY }).error, 'future_date_not_allowed');
  var ok = { days: { '2026-12-01': { a: { o: 1 } } } };
  yes(Core.apply(fresh(), 'import_state', { state: ok, today: TODAY }).ok);
});

t('unknown action 거부', function () {
  eq(Core.apply(fresh(), 'drop_table', { today: TODAY }).error, 'unknown_action');
});

/* ==========================================================================
 *  4. 통계
 * ========================================================================== */
function stateWith(days, works) {
  return Core.normalize({ days: days, workouts: works || [] });
}

t('dayScore: 체크 개수 0~3', function () {
  var st = stateWith({ '2026-12-18': { a: { o: 1, c: 1, e: 1 } } });
  eq(Core.dayScore(st, 'a', TODAY), 3);
  eq(Core.dayScore(st, 'b', TODAY), 0);
});

t('streak: 연속 3일, 오늘 안 했으면 어제까지', function () {
  var st = stateWith({
    '2026-12-16': { a: { o: 1 } },
    '2026-12-17': { a: { c: 1 } },
    '2026-12-18': { a: { e: 1 } }
  });
  var r = Core.streak(st, 'a', TODAY);
  eq(r.days, 3);
  eq(r.todayDone, true);

  var st2 = stateWith({ '2026-12-16': { a: { o: 1 } }, '2026-12-17': { a: { c: 1 } } });
  eq(Core.streak(st2, 'a', TODAY).days, 2);
  eq(Core.streak(st2, 'a', TODAY).todayDone, false);
});

t('streak: 중간에 빈 날이 있으면 끊긴다', function () {
  var st = stateWith({ '2026-12-14': { a: { o: 1 } }, '2026-12-16': { a: { o: 1 } }, '2026-12-17': { a: { o: 1 } } });
  eq(Core.streak(st, 'a', '2026-12-17').days, 2);
});

t('weekCount: 이번 주(월~오늘) 운동 횟수', function () {
  var st = stateWith({
    '2026-12-13': { a: { e: 1 } }, /* 지난주 일요일 */
    '2026-12-14': { a: { e: 1 } },
    '2026-12-16': { a: { e: 1 } },
    '2026-12-18': { a: { e: 1 } }
  });
  var r = Core.weekCount(st, 'a', TODAY);
  eq(r.count, 3);
  eq(r.start, '2026-12-14');
  eq(r.end, '2026-12-20');
});

t('perfectDays: 기간 내 3개 모두 한 날', function () {
  var st = stateWith({
    '2026-12-01': { a: { o: 1, c: 1, e: 1 } },
    '2026-12-05': { a: { o: 1, c: 1, e: 1 } },
    '2026-12-06': { a: { o: 1 } }
  });
  eq(Core.perfectDays(st, 'a', '2026-12-01', TODAY), 2);
});

t('heat: 10주 70칸, 오늘 칸과 미래 칸', function () {
  var st = stateWith({ '2026-12-18': { a: { o: 1 } } });
  var cells = Core.heat(st, 'a', TODAY, 10);
  eq(cells.length, 70);
  eq(cells[0].date, '2026-10-12', '월요일 시작');
  var mine = cells.filter(function (c) { return c.date === TODAY; })[0];
  eq(mine.score, 1, '오늘 칸');
  eq(cells[69].date, '2026-12-20', '이번 주 일요일까지');
  eq(cells[69].score, -1, '오늘 이후는 -1');
  var c2 = Core.heat(stateWith({}), 'a', '2026-12-20', 10);
  eq(c2[69].score, 0, '일요일 당일은 0');
});

/* ==========================================================================
 *  5. 용량·PIN·랜덤
 * ========================================================================== */
t('usage: 100KB 안전선 퍼센트', function () {
  var u = Core.usage({ a: 'x' });
  yes(u.percent >= 0 && u.percent < 1);
  var big = {};
  for (var i = 0; i < 400; i++) big['k' + i] = '가나다라마바사아자차카타파하';
  yes(Core.usage(big).percent > 1);
});

t('hashPin: salt 가 다르면 다른 해시, 같은 입력은 같음', function () {
  eq(Core.hashPin('1234', 's1'), Core.hashPin('1234', 's1'));
  no(Core.hashPin('1234', 's1') === Core.hashPin('1234', 's2'));
  eq(Core.hashPin('1234', 's1').length, 16);
});

t('shouldRelock: 3분 이상 백그라운드', function () {
  no(Core.shouldRelock(0, 1000));
  no(Core.shouldRelock(1000, 1000 + 60000));
  yes(Core.shouldRelock(1000, 1000 + 3 * 60000));
});

t('pickRandom: 중복 없이 n개', function () {
  var arr = [];
  for (var i = 0; i < 10; i++) arr.push(i);
  var picked = Core.pickRandom(arr, 3);
  eq(picked.length, 3);
  eq(picked[0] === picked[1], false);
  eq(picked[1] === picked[2], false);
  eq(arr.length, 10, '원본은 그대로');
});

t('quizQuestion: 보기 4개, 정답 1개', function () {
  var q = Core.quizQuestion(DATA.opic, function (c) { return c.ko; });
  eq(q.options.length, 4);
  var hits = q.options.filter(function (o) { return o.id === q.answerId; }).length;
  eq(hits, 1);
  eq(q.card.id, q.answerId);
});

/* ==========================================================================
 *  6. DATA 무결성 (2026-12-18 기준 콘텐츠)
 * ========================================================================== */
t('오픽: 40개 이상, 필수 필드·고유 id', function () {
  yes(DATA.opic.length >= 40, '실제 ' + DATA.opic.length);
  var seen = {};
  DATA.opic.forEach(function (c) {
    yes(c.id && !seen[c.id], '중복 id ' + c.id);
    seen[c.id] = 1;
    yes(c.en && c.ko && c.ex && c.tip, c.id + ' 필드 누락');
    yes(DATA.opicTopics.some(function (t) { return t.id === c.topic; }), c.id + ' 주제');
  });
});

t('오픽: 필러·롤플레이 콘텐츠 존재', function () {
  yes(DATA.opic.filter(function (c) { return c.topic === 'filler'; }).length >= 8);
  yes(DATA.questions.filter(function (q) { return q.type === 'rp'; }).length >= 4);
  yes(DATA.survey.length >= 6);
});

t('소방: 필답 카드 20개 이상, 고유 id', function () {
  yes(DATA.fireCards.length >= 20, '실제 ' + DATA.fireCards.length);
  var seen = {};
  DATA.fireCards.forEach(function (c) { yes(!seen[c.id]); seen[c.id] = 1; yes(c.q && c.a); });
  yes(DATA.fireUnits.length >= 6);
});

t('회계: 카드 15개 이상, 3개 시험 정보', function () {
  yes(DATA.acctCards.length >= 15, '실제 ' + DATA.acctCards.length);
  ['acct1', 'tax2', 'cam'].forEach(function (k) {
    yes(DATA.acctExams[k].name && DATA.acctExams[k].pass && DATA.acctExams[k].sched, k);
    yes(DATA.acctUnits[k].length >= 6, k + ' 단원');
  });
});

t('JLPT: N2/N1 카드와 파트 진도', function () {
  yes(DATA.jlptCards.length >= 12);
  eq(DATA.jlptCards.filter(function (c) { return c.level === 'N2'; }).length >= 6, true);
  eq(DATA.jlptCards.filter(function (c) { return c.level === 'N1'; }).length >= 6, true);
  eq(DATA.jlptUnits.N2.length, 4);
  eq(DATA.jlptUnits.N1.length, 4);
});

t('조주: 40종, 번호 1~40 중복 없음, 필수 필드', function () {
  eq(DATA.cock.length, 40);
  var seen = {};
  DATA.cock.forEach(function (c) {
    yes(c.no >= 1 && c.no <= 40 && !seen[c.no], '번호 ' + c.no);
    seen[c.no] = 1;
    yes(c.en && c.ko && c.tech && c.glass && c.garnish, c.no + ' 필드');
    yes(c.ing.length >= 2, c.no + ' 재료');
    yes(c.ing.every(function (x) { return x.name; }), c.no + ' 재료명');
    yes(DATA.techs.indexOf(c.tech) >= 0, c.no + ' 기법 ' + c.tech);
    yes(DATA.glassGroups.indexOf(c.glassGroup) >= 0, c.no + ' 글라스');
    yes(c.tip && c.tip.length > 5, c.no + ' 팁');
  });
});

t('조주: 기법 분포와 대표 레시피 값', function () {
  eq(DATA.cock.filter(function (c) { return c.tech === 'Stir'; }).length, 4);
  eq(DATA.cock.filter(function (c) { return c.tech === 'Float'; }).length, 2);
  var g = DATA.cock.filter(function (c) { return c.no === 36; })[0];
  eq(g.en, 'Gochang');
  eq(g.tech, 'Stir');
  eq(g.glass, 'Flute Champagne Glass');
  var m = DATA.cock.filter(function (c) { return c.no === 2; })[0];
  eq(m.ing[0].name, 'Bourbon Whiskey');
  eq(m.ing[0].qty, '1 1/2 oz');
  var b = DATA.cock.filter(function (c) { return c.no === 40; })[0];
  eq(b.garnish, 'Twist of Orange peel');
  eq(b.ing.length, 3);
});

t('시험 일정: 2027 값과 JLPT 미발표 표기', function () {
  var text = JSON.stringify(DATA.exams);
  yes(text.indexOf('4.18') >= 0 && text.indexOf('7.10') >= 0 && text.indexOf('11.14') >= 0, '소방 필답');
  yes(text.indexOf('1.30') >= 0 && text.indexOf('12.4') >= 0, '세무사회');
  yes(text.indexOf('미발표') >= 0, 'JLPT 미발표');
  yes(text.indexOf('3.13') >= 0, '조주 1회 실기');
});

t('workout_add: 같은 id 재적용은 중복 생성 없음', function () {
  var r = Core.apply(fresh(), 'workout_add', { who: 'a', date: TODAY, type: '수영', id: 'w99', today: TODAY });
  var r2 = Core.apply(r.state, 'workout_add', { who: 'a', date: TODAY, type: '수영', id: 'w99', today: TODAY });
  eq(r2.state.workouts.length, 1);
  eq(r2.state.days[TODAY].a.e, 1);
});

t('cheer_add: 같은 id 재적용은 한 번만', function () {
  var r = Core.apply(fresh(), 'cheer_add', { from: 'a', text: '화이팅', id: 'c99', today: TODAY });
  var r2 = Core.apply(r.state, 'cheer_add', { from: 'a', text: '화이팅', id: 'c99', today: TODAY });
  eq(r2.state.cheers.length, 1);
});

t('mock_add: 같은 id 재적용은 한 번만', function () {
  var p = { who: 'a', ids: ['ck1', 'ck2', 'ck3'], ok: 2, id: 'm99', today: TODAY };
  var r = Core.apply(fresh(), 'mock_add', p);
  var r2 = Core.apply(r.state, 'mock_add', p);
  eq(r2.state.mocks.length, 1);
});

t('quiz_result: 절대값(n·totalOk)으로 기록', function () {
  var r = Core.apply(fresh(), 'quiz_result', { who: 'a', n: 7, totalOk: 5, today: TODAY });
  eq(r.state.quiz.a.n, 7);
  eq(r.state.quiz.a.ok, 5);
  var r2 = Core.apply(r.state, 'quiz_result', { who: 'a', n: 7, totalOk: 5, today: TODAY });
  eq(r2.state.quiz.a.n, 7, '재적용해도 늘지 않음');
});

t('settings 재적용은 같은 결과', function () {
  var p = { names: { a: '가온' }, today: TODAY };
  var r = Core.apply(fresh(), 'settings', p);
  var r2 = Core.apply(r.state, 'settings', p);
  eq(JSON.stringify(r2.state.settings), JSON.stringify(r.state.settings));
});

t('import_state: 서버 rev 를 되돌리지 않는다', function () {
  var cur = Core.normalize({ rev: 12 });
  var r = Core.apply(cur, 'import_state', { state: { rev: 0, days: { '2026-12-01': { a: { o: 1 } } } }, today: TODAY });
  yes(r.ok);
  eq(r.state.rev, 12);
});

/* ==========================================================================
 *  9. 커플 진도 비교 · 홈트 루틴 · 코인 상점 · 마스코트
 * ========================================================================== */
t('learnedIn: 그 사람이 "외웠어요" 한 카드만 센다', function () {
  var st = fresh();
  st.cards = { o1: { a: 2 }, o2: { a: 1, b: 2 }, o3: { b: 2 } };
  eq(Core.learnedIn(st, 'a', ['o1', 'o2', 'o3']), 1);
  eq(Core.learnedIn(st, 'b', ['o1', 'o2', 'o3']), 2);
  eq(Core.learnedIn(st, 'a', []), 0);
});

t('trackProgress: 단원 + 카드 합산, 조주는 암기 40종', function () {
  var st = fresh();
  st.cert.a.fire = ['옥내소화전설비 (수원·가압송수장치)'];
  st.cards = { f1: { a: 2 }, f2: { a: 2 }, f3: { a: 1 } };
  var p = Core.trackProgress(st, 'a', 'fire', { units: ['u1', '옥내소화전설비 (수원·가압송수장치)', 'u3', 'u4'], cards: ['f1', 'f2', 'f3', 'f4'] });
  eq(p.units, 1);
  eq(p.unitsTotal, 4);
  eq(p.cards, 2);
  eq(p.cardsTotal, 4);
  eq(p.pct, 38, '(1+2)/(4+4)');
  yes(p.detail.indexOf('단원 1/4') >= 0 && p.detail.indexOf('카드 2/4') >= 0, p.detail);

  st.cock.a.learned = ['ck1', 'ck2', 'ck3'];
  var j = Core.trackProgress(st, 'a', 'joju', { total: 40 });
  eq(j.units, 3);
  eq(j.unitsTotal, 40);
  eq(j.pct, 8);
  yes(j.detail.indexOf('암기 3/40') >= 0, j.detail);
});

t('whoBoard: 오늘·스트릭·오픽·주력 트랙·이번 주 운동을 한 번에', function () {
  var st = fresh();
  st.settings.weekGoal.a = 4;
  st.settings.focus.a = ['fire', 'joju'];
  st.days[TODAY] = { a: { o: 1, c: 1 } };
  st.days['2026-12-17'] = { a: { o: 1 } };
  st.days['2026-12-16'] = { a: { e: 1 } };
  st.workouts = [{ id: 'w1', who: 'a', date: TODAY, type: '홈트', amount: '전신 가벼운 근력 Lv.1', min: 10, memo: '', created_at: '' }];
  st.cert.a.fire = ['옥내소화전설비 (수원·가압송수장치)'];
  var b = Core.whoBoard(st, 'a', TODAY, { opicIds: ['o1', 'o2', 'o3'], track: 'fire', units: ['옥내소화전설비 (수원·가압송수장치)', 'u2'], cards: ['f1'] });
  eq(b.score, 2, '오늘 완료 2/3');
  eq(b.streak, 3, '사흘 연속');
  eq(b.opic.total, 3);
  eq(b.main.track, 'fire');
  eq(b.main.pct, 33, '(단원 1 + 카드 0) / 3');
  eq(b.week.count, 1, '이번 주 운동 1회');
  eq(b.week.goal, 4);
  eq(b.week.pct, 25);
});

t('코인: 체크 1개 +10, 3개 모두 +20 (풀면 줄어든다)', function () {
  var st = fresh();
  st.days[TODAY] = { a: { o: 1, c: 1 } };
  eq(Core.coins(st, 'a'), 20);
  st.days[TODAY].a.e = 1;
  eq(Core.coins(st, 'a'), 50, '3개 완료 = 30 + 보너스 20');
  st.days['2026-12-17'] = { a: { o: 1 } };
  eq(Core.coins(st, 'a'), 60);
  eq(Core.coins(st, 'b'), 0, '사람별로 따로');
  st.days[TODAY].a.e = 0;
  eq(Core.coins(st, 'a'), 30, '체크를 풀면 정직하게 차감');
});

t('상점: 해금·착용(슬롯 교체)·해제, 코인 부족은 거부', function () {
  var prices = { ribbon: 20, cap: 40, crown: 100 };
  var slots = { ribbon: 'head', cap: 'head', crown: 'head' };
  var st = fresh();
  st.days[TODAY] = { a: { o: 1, c: 1 } }; /* 20코인 */
  var r = Core.apply(st, 'shop_buy', { who: 'a', id: 'ribbon', prices: prices, today: TODAY });
  yes(r.ok);
  eq(r.state.shop.a.length, 1);
  eq(Core.coinBalance(r.state, 'a', prices), 0);
  var poor = Core.apply(r.state, 'shop_buy', { who: 'a', id: 'cap', prices: prices, today: TODAY });
  no(poor.ok);
  eq(poor.error, 'not_enough_coins');

  var w = Core.apply(r.state, 'shop_wear', { who: 'a', id: 'ribbon', on: true, slot: 'head', slots: slots, today: TODAY });
  yes(w.ok);
  eq(Core.wornOf(w.state, 'a')[0], 'ribbon');
  var off = Core.apply(w.state, 'shop_wear', { who: 'a', id: 'ribbon', on: false, slots: slots, today: TODAY });
  eq(Core.wornOf(off.state, 'a').length, 0);

  var notOwned = Core.apply(st, 'shop_wear', { who: 'a', id: 'cap', on: true, slots: slots, today: TODAY });
  no(notOwned.ok);
  eq(notOwned.error, 'not_owned');

  var unknown = Core.apply(st, 'shop_buy', { who: 'a', id: 'ghost', prices: prices, today: TODAY });
  no(unknown.ok);
  eq(unknown.error, 'unknown_item');
});

t('상점: 같은 슬롯은 하나만 착용된다', function () {
  var prices = { ribbon: 20, cap: 40 };
  var slots = { ribbon: 'head', cap: 'head' };
  var st = fresh();
  st.days[TODAY] = { a: { o: 1, c: 1, e: 1 } }; /* 50코인 */
  st.days['2026-12-17'] = { a: { o: 1, c: 1 } }; /* +20 = 70코인 */
  st = Core.apply(st, 'shop_buy', { who: 'a', id: 'ribbon', prices: prices, today: TODAY }).state;
  st = Core.apply(st, 'shop_buy', { who: 'a', id: 'cap', prices: prices, today: TODAY }).state;
  st = Core.apply(st, 'shop_wear', { who: 'a', id: 'ribbon', on: true, slot: 'head', slots: slots, today: TODAY }).state;
  st = Core.apply(st, 'shop_wear', { who: 'a', id: 'cap', on: true, slot: 'head', slots: slots, today: TODAY }).state;
  eq(Core.wornOf(st, 'a').join(','), 'cap', '머리 슬롯은 마지막 하나만');
});

t('normalize: 상점·착용·종족 기본값과 보정', function () {
  var st = Core.normalize({ settings: { species: { a: 'dragon', b: 'chestnut' }, homeLevel: { a: 9 } }, shop: { a: ['ribbon', 'BAD ID'] }, wear: { a: ['ribbon', 'ghost'] } });
  eq(st.settings.species.a, 'chestnut');
  eq(st.settings.species.b, 'chestnut');
  eq(st.settings.homeLevel.a, 3, '1~3 보정');
  eq(st.settings.homeLevel.b, 1);
  eq(st.shop.a.join(','), 'ribbon');
  eq(st.wear.a.join(','), 'ribbon', '보유하지 않은 아이템은 착용 해제');
  eq(Core.normalize({}).settings.species.b, 'cat', 'B 기본은 고양이');
});

t('마스코트: 누적 활동 점수와 4단계', function () {
  var st = fresh();
  eq(Core.mascotScore(st, 'a'), 0);
  eq(Core.mascotStage(0), 1);
  eq(Core.mascotStage(19), 1);
  eq(Core.mascotStage(20), 2);
  eq(Core.mascotStage(60), 3);
  eq(Core.mascotStage(120), 4);
  st.days[TODAY] = { a: { o: 1 } };
  st.cards = { o1: { a: 2 }, o2: { a: 1 } };
  st.cert.a.fire = ['u1', 'u2'];
  st.cock.a.learned = ['ck1'];
  st.workouts = [{ id: 'w', who: 'a', date: TODAY, type: '홈트', amount: '', min: 10, memo: '', created_at: '' }];
  eq(Core.mascotScore(st, 'a'), 6, '1일 + 카드1 + 단원2 + 암기1 + 운동1');
  var n = Core.mascotNext(12);
  eq(n.stage, 1);
  eq(n.left, 8);
  eq(n.pct, 60);
  eq(Core.mascotNext(200).left, 0);
});

t('홈트: 요일 추천 루틴과 레벨별 동작', function () {
  var list = DATA.homeRoutines;
  eq(list.length, 5, '루틴 5종');
  list.forEach(function (r) {
    yes(r.moves.length >= 4, r.name + ' 동작 수');
    r.moves.forEach(function (mv) {
      eq(mv.lv.length, 3, r.name + ' 레벨 3단계');
      mv.lv.forEach(function (st) { yes(st.name && st.form && st.form.length > 8, r.name + ' 자세 설명'); });
    });
    eq(r.minutes.length, 3, r.name + ' 레벨별 시간');
  });
  /* 2026-12-21 = 월요일 */
  eq(list[Core.homeIndexFor(list, '2026-12-21')].id, 'full', '월요일은 전신 근력');
  eq(list[Core.homeIndexFor(list, '2026-12-22')].id, 'lower', '화요일은 하체·코어');
  eq(list[Core.homeIndexFor(list, '2026-12-23')].id, 'neck', '수요일은 거북목');
  eq(list[Core.homeIndexFor(list, '2026-12-24')].id, 'cardio', '목요일은 유산소');
  eq(list[Core.homeIndexFor(list, '2026-12-25')].id, 'stretch', '금요일은 회복');

  var push = null;
  list.forEach(function (r) { r.moves.forEach(function (mv, i) { if (mv.lv[0].name === '벽 푸시업' && !push) push = { r: r, i: i }; }); });
  var m1 = Core.homeMove(push.r, push.i, 1);
  var m2 = Core.homeMove(push.r, push.i, 2);
  var m3 = Core.homeMove(push.r, push.i, 3);
  yes(m1.reps < m2.reps, 'Lv.2 가 더 많다: ' + m1.reps + ' / ' + m2.reps);
  no(m1.name === m2.name, '레벨별 동작 이름이 달라진다');
  yes(m3.name.length > 2, 'Lv.3 동작');
});

t('홈트: 기본값·요약 문구·영상 링크·레벨 제안', function () {
  var r = DATA.homeRoutines[0];
  var d = Core.homeDraft(r, TODAY, 2);
  eq(d.date, TODAY);
  eq(d.level, 2);
  eq(d.moves.length, r.moves.length);
  eq(d.moves[0].done, 0);
  eq(d.moves[0].reps, Core.homeMove(r, 0, 2).reps);

  d.moves[0].done = 1;
  d.moves[1].done = 1;
  var c = Core.homeCounts(d);
  eq(c.done, 2);
  eq(c.total, r.moves.length);
  var memo = Core.homeMemo(r, d);
  yes(memo.indexOf(r.name) >= 0 && memo.indexOf('Lv.2') >= 0, memo);
  yes(memo.indexOf('×') >= 0, '횟수×세트 표기');
  yes(memo.length <= 120, '메모 120자 이내');

  var url = Core.homeVideoUrl('벽 푸시업');
  eq(url.indexOf('https://www.youtube.com/results?search_query='), 0);
  yes(url.indexOf(encodeURIComponent('벽 푸시업')) >= 0, '동작 이름이 인코딩되어 들어감');

  eq(Core.homeLevelHint(9, 1).level, 0);
  eq(Core.homeLevelHint(10, 1).level, 2, '10회면 Lv.2 제안');
  eq(Core.homeLevelHint(24, 2).level, 0);
  eq(Core.homeLevelHint(25, 2).level, 3, '25회면 Lv.3 제안');
  eq(Core.homeLevelHint(999, 3).level, 0, '최고 레벨은 제안 없음');
  eq(Core.homeMinutes(r, 1), r.minutes[0]);
  eq(Core.homeMinutes(r, 3), r.minutes[2]);
});

t('상점 아이템: 8~10종, 가격 20~100, 슬롯 값', function () {
  var items = DATA.shopItems;
  yes(items.length >= 8 && items.length <= 10, '아이템 수 ' + items.length);
  var ids = {};
  items.forEach(function (it) {
    yes(/^[a-z]{1,12}$/.test(it.id), it.id);
    yes(!ids[it.id], 'id 중복 ' + it.id);
    ids[it.id] = 1;
    yes(it.cost >= 20 && it.cost <= 100, it.name + ' 가격');
    yes(['head', 'face', 'neck', 'hand', 'back'].indexOf(it.slot) >= 0, it.name + ' 슬롯');
    yes(it.name && it.hint, it.id + ' 이름·설명');
  });
});

/* ==========================================================================
 *  10. v1.3.0 추가: KST 날짜 경계 · 재적용 안전성 · 중복 정리
 * ========================================================================== */
t('todayYmd: 기기 시간대와 무관하게 Asia/Seoul(UTC+9) 기준', function () {
  eq(Core.todayYmd(new Date('2026-12-18T14:59:59Z')), '2026-12-18', 'KST 23:59:59');
  eq(Core.todayYmd(new Date('2026-12-18T15:00:00Z')), '2026-12-19', 'KST 00:00:00');
  eq(Core.todayYmd(new Date('2026-12-18T15:30:00Z')), '2026-12-19', '해외 기기에서도 같은 날짜');
  eq(Core.todayYmd(new Date('2026-12-31T15:00:00Z')), '2027-01-01', '연도 경계');
});

t('quiz_result: 앞선 기록(더 큰 n)을 되돌리지 않는다', function () {
  var st = Core.normalize({ quiz: { a: { n: 10, ok: 8 } } });
  var r = Core.apply(st, 'quiz_result', { who: 'a', n: 6, totalOk: 5, today: TODAY });
  eq(r.state.quiz.a.n, 10);
  eq(r.state.quiz.a.ok, 8);
  var r2 = Core.apply(r.state, 'quiz_result', { who: 'a', n: 12, totalOk: 9, today: TODAY });
  eq(r2.state.quiz.a.n, 12);
  eq(r2.state.quiz.a.ok, 9);
});

t('import_state: 미래 모의고사 날짜도 거부', function () {
  var bad = { mocks: [{ who: 'a', d: '2027-01-01', ids: ['ck1', 'ck2', 'ck3'], ok: 1 }] };
  eq(Core.apply(fresh(), 'import_state', { state: bad, today: TODAY }).error, 'future_date_not_allowed');
});

t('normalize: 같은 id 운동·응원·모의고사는 한 번만 남긴다', function () {
  var s = Core.normalize({
    workouts: [
      { id: 'w1', who: 'a', date: TODAY, type: '수영' },
      { id: 'w1', who: 'a', date: TODAY, type: '수영' }
    ],
    cheers: [{ id: 'c1', from: 'a', text: 'hi' }, { id: 'c1', from: 'a', text: 'hi' }],
    mocks: [
      { id: 'm1', who: 'a', d: TODAY, ids: ['ck1', 'ck2', 'ck3'], ok: 1 },
      { id: 'm1', who: 'a', d: TODAY, ids: ['ck1', 'ck2', 'ck3'], ok: 1 }
    ]
  });
  eq(s.workouts.length, 1);
  eq(s.cheers.length, 1);
  eq(s.mocks.length, 1);
});

/* ==========================================================================
 *  11. v1.3.1 추가: 웹앱 주소 정리·검증, 연결 오류 진단(비밀값 마스킹)
 * ========================================================================== */
t('checkWebAppUrl: 공백·줄바꿈·보이지 않는 문자를 지우고 /exec 를 확인', function () {
  var r = Core.checkWebAppUrl('  https://script.google.com/macros/s/AKfyTEST_123-abc/exec \n');
  eq(r.ok, true);
  eq(r.url, 'https://script.google.com/macros/s/AKfyTEST_123-abc/exec');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/AKfyTEST/exec/').url, 'https://script.google.com/macros/s/AKfyTEST/exec', '끝 슬래시 정리');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/AKfyTEST/exec/').ok, true);
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/\u200BABC/exec').url, 'https://script.google.com/macros/s/ABC/exec', '제로폭 문자 제거');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/A\nB\tC/exec').url, 'https://script.google.com/macros/s/ABC/exec', '줄바꿈·탭 제거');
});

t('checkWebAppUrl: /dev·/exce 오타·http·빈 주소를 정확히 거른다', function () {
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/ABC/dev').error, 'dev');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/ABC/exce').error, 'typo_exec');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/ABC/exe').error, 'typo_exec');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/ABC').error, 'not_exec');
  eq(Core.checkWebAppUrl('http://script.google.com/macros/s/ABC/exec').error, 'not_https');
  eq(Core.checkWebAppUrl('   \n ').error, 'empty');
  eq(Core.checkWebAppUrl('').ok, false);
  eq(Core.checkWebAppUrl(null).ok, false);
});

t('redactDiag: 핀·토큰·관리자 코드와 긴 토큰 모양 문자열을 지운다', function () {
  var s = Core.redactDiag('TypeError: Failed pin=1234 token=SECRETTOKEN123 setup_key=ADMINKEY99 {"new_pin":"5678"}', ['1234', 'SECRETTOKEN123', 'ADMINKEY99', '5678']);
  yes(s.indexOf('1234') < 0, s);
  yes(s.indexOf('SECRETTOKEN123') < 0, s);
  yes(s.indexOf('ADMINKEY99') < 0, s);
  yes(s.indexOf('5678') < 0, s);
  yes(s.indexOf('TypeError: Failed') === 0, '원인 요약은 남는다: ' + s);
  var big = Core.redactDiag('GET https://x.example/macros/s/' + new Array(60).join('A') + '/exec 실패', []);
  yes(big.indexOf('AAAAAA') < 0, '40자 이상 토큰 모양 문자열 마스킹: ' + big);
  eq(Core.redactDiag('TypeError: Failed to fetch', ['1234']), 'TypeError: Failed to fetch', '평범한 문구는 그대로');
});

t('diagSummary: e.name + e.message 를 180자 안으로 요약', function () {
  eq(Core.diagSummary(new TypeError('Failed to fetch'), []), 'TypeError: Failed to fetch');
  var long = Core.diagSummary(new Error(new Array(400).join('가')), []);
  yes(long.length <= 180, '길이 ' + long.length);
  eq(Core.diagSummary(new Error('HTTP 404 pin=9999'), ['9999']).indexOf('9999'), -1);
  eq(Core.diagSummary(null, []), '알 수 없는 오류');
});

/* ==========================================================================
 *  12. v1.3.3 추가: 어학 탭 통합(JLPT 데이터 보존) · 파트너 아이콘 · IH 만능 스크립트
 * ========================================================================== */
t('어학 통합: JLPT 데이터 키(cert·notes·dd·focus)는 정규화·변경 뒤에도 그대로 보존된다', function () {
  var st = Core.normalize({
    settings: { focus: { a: ['joju', 'fire'], b: ['acct', 'jlpt'] }, dd: { a: { jlpt: '2027-12-05' }, b: {} } },
    cert: { a: { jlpt: ['어휘·한자', '청해'] }, b: {} },
    notes: { a: { jlpt: 'JLPT 오답 메모' }, b: {} },
    cards: { jl1: { a: 2 } }
  });
  eq(st.cert.a.jlpt.length, 2);
  eq(st.notes.a.jlpt, 'JLPT 오답 메모');
  eq(st.settings.dd.a.jlpt, '2027-12-05');
  eq(st.settings.focus.b.indexOf('jlpt') >= 0, true);
  eq(Core.TRACKS.indexOf('jlpt') >= 0, true, 'Core.TRACKS 에 jlpt 유지');
  var r = Core.apply(st, 'cert_unit', { who: 'a', track: 'jlpt', unit: '문법', done: true, today: TODAY });
  eq(r.ok, true);
  eq(r.state.cert.a.jlpt.indexOf('문법') >= 0, true);
  var r2 = Core.apply(r.state, 'settings', { focus: { a: ['joju'] }, today: TODAY });
  eq(r2.state.cert.a.jlpt.length, 3, '트랙 포커스 변경은 jlpt 진도를 지우지 않는다');
  eq(r2.state.settings.dd.a.jlpt, '2027-12-05');
});

t('설정 아이콘: icons 가 없는 기존 데이터도 기본값(🔥/✨)으로 호환된다', function () {
  var st = Core.normalize({ settings: { names: { a: 'A', b: 'B' } } });
  eq(st.settings.icons.a, '🔥');
  eq(st.settings.icons.b, '✨');
  eq(Core.emptyState().settings.icons.a, '🔥');
  eq(Core.emptyState().settings.icons.b, '✨');
});

t('설정 아이콘: 1~2글자만 남기고 빈 값은 기존 값 유지', function () {
  var st = Core.normalize({ settings: { icons: { a: '🐻', b: '🐰🐻🐱' } } });
  eq(st.settings.icons.a, '🐻');
  eq(st.settings.icons.b, '🐰🐻', '2글자 제한');
  var r = Core.apply(st, 'settings', { icons: { a: '🍀', b: '   ' }, today: TODAY });
  eq(r.state.settings.icons.a, '🍀');
  eq(r.state.settings.icons.b, '🐰🐻', '빈 값은 유지');
  var r2 = Core.apply(r.state, 'settings', { icons: { a: '💪✨🔥' }, today: TODAY });
  eq(r2.state.settings.icons.a, '💪✨');
});

t('IH 만능 스크립트: 에피소드 틀 8종 · 롤플레이 패턴 6종 · 빈칸 템플릿', function () {
  eq(DATA.ihEpisodes.length, 8);
  eq(DATA.ihRoleplay.length, 6);
  var ids = {};
  DATA.ihEpisodes.concat(DATA.ihRoleplay).forEach(function (it) {
    eq(it.steps.length, 4, it.id + ' 4단계');
    yes(it.title && it.flow && it.demo && it.demo.length > 80, it.id + ' 제목·흐름·TTS 예시');
    yes(it.steps.some(function (r) { return r[1].indexOf('[') >= 0; }), it.id + ' 빈칸 [ ] 형식');
    yes(!ids[it.id], 'id 중복 ' + it.id); ids[it.id] = 1;
  });
  yes(DATA.ihEpisodes[0].steps[0][1].indexOf('[내 장소/활동]') >= 0, '일상·취미 빈칸');
  yes(DATA.ihEpisodes[1].steps[0][1].indexOf('[장소]') >= 0, '여행 빈칸');
  yes(DATA.ihRoleplay[0].title.indexOf('11번') >= 0 && DATA.ihRoleplay[1].title.indexOf('12번') >= 0, '11·12번 패턴');
  yes(DATA.ihRoleplay[2].title.indexOf('13번') >= 0 && DATA.ihRoleplay[5].title.indexOf('13번') >= 0, '13번 확장 패턴');
  ['④ 직장·학업', '⑤ 기술·SNS', '⑥ 건강·운동', '⑦ 음식·카페', '⑧ 날씨·돌발 상황'].forEach(function (t) {
    yes(DATA.ihEpisodes.some(function (it) { return it.title.indexOf(t) >= 0; }), '에피소드 ' + t);
  });
  ['예약 확인·변경', '친구와 약속 조율', '제품 고장·환불 요청', '과거와 현재 비교'].forEach(function (t) {
    yes(DATA.ihRoleplay.some(function (it) { return it.title.indexOf(t) >= 0; }), '롤플레이 ' + t);
  });
});

t('JLPT 카드 v1.5.1: 16장 순서·id 유지 + 모든 카드에 히라가나 읽기(yomi)와 예문 읽기·뜻', function () {
  eq(DATA.jlptCards.length, 16, '기존 16장 유지');
  var hira = /^[ぁ-ゖー]+$/;
  var exHira = /^[ぁ-ゖー\s、]+$/;
  DATA.jlptCards.forEach(function (c, i) {
    eq(c.id, 'jl' + (i + 1), 'id·순서 유지');
    yes(c.level === 'N2' || c.level === 'N1', c.id + ' 레벨');
    yes(typeof c.yomi === 'string' && hira.test(c.yomi), c.id + ' yomi 히라가나: ' + c.yomi);
    yes(typeof c.jp === 'string' && c.jp.length > 0, c.id + ' 일본어 예문');
    yes(exHira.test(c.exYomi), c.id + ' 예문 읽기 히라가나: ' + c.exYomi);
    yes(/[가-힣]/.test(c.ko), c.id + ' 예문 한국어 뜻');
    eq(c.ex, c.jp + ' = ' + c.ko, c.id + ' 기존 ex = jp = ko');
    yes(c.q.length > 0 && c.a.length > 0, c.id + ' 기존 q·a 유지');
  });
  eq(DATA.jlptCards.filter(function (c) { return c.level === 'N2'; }).length, 8, 'N2 8장');
  eq(DATA.jlptCards.filter(function (c) { return c.level === 'N1'; }).length, 8, 'N1 8장');
  /* 읽기가 빠져 있던 표현 카드 확인 */
  eq(DATA.jlptCards[2].q, '〜がち'); eq(DATA.jlptCards[2].yomi, 'がち');
  eq(DATA.jlptCards[3].q, '〜っぽい'); eq(DATA.jlptCards[3].yomi, 'っぽい');
  eq(DATA.jlptCards[15].q, '〜が早いか'); eq(DATA.jlptCards[15].yomi, 'がはやいか');
});

/* ==========================================================================
 *  15. v1.6.0 추가: JLPT 실전 합격 트레이너 — 446문항 은행 · SRS · 오늘 큐 · 모의 판정 · 4지선다
 * ========================================================================== */
t('JLPT 문항 은행: 1,500문항 · 레벨 분포 · 기존 jl1~jl1000 보존 · 모든 yomi/예문 읽기 검증', function () {
  var bank = DATA.jlptBank;
  yes(Array.isArray(bank), 'jlptBank 배열');
  yes(bank.length >= 400, '400문항 이상: ' + bank.length);
  eq(bank.length, 1500, '전체 1,500문항(기존 16 + jl17~jl1500 1,484)');
  var n2 = bank.filter(function (c) { return c.level === 'N2'; }).length;
  var n1 = bank.filter(function (c) { return c.level === 'N1'; }).length;
  eq(n2, 798, 'N2 798문항');
  eq(n1, 702, 'N1 702문항');
  eq(n2 + n1, bank.length);
  /* 기존 16장(jl1~jl16)이 순서·내용 그대로 앞에 남아 있다 */
  for (var i = 0; i < 16; i++) {
    var b = bank[i], l = DATA.jlptCards[i];
    eq(b.id, 'jl' + (i + 1), '기존 id·순서 유지');
    eq(b.level, l.level); eq(b.q, l.q); eq(b.yomi, l.yomi); eq(b.a, l.a);
    eq(b.jp, l.jp); eq(b.exYomi, l.exYomi); eq(b.ko, l.ko); eq(b.ex, l.ex);
    yes(b.cat === 'kanji' || b.cat === 'vocab' || b.cat === 'grammar', b.id + ' 영역');
  }
  var seenId = {}, seenQ = {}, forms = { N2: {}, N1: {} };
  var hira = /^[ぁ-ゖー]+$/, exHira = /^[ぁ-ゖー\s、]+$/;
  var catCount = { N2: { kanji: 0, vocab: 0, grammar: 0, reading: 0 }, N1: { kanji: 0, vocab: 0, grammar: 0, reading: 0 } };
  bank.forEach(function (c, idx) {
    yes(!seenId[c.id], 'id 중복: ' + c.id); seenId[c.id] = 1;
    yes(/^jl\d{1,4}$/.test(c.id), 'id 형식: ' + c.id);
    if (idx >= 16) eq(c.id, 'jl' + (idx + 1), 'jl17~ 연속 번호: ' + c.id);
    yes(c.level === 'N2' || c.level === 'N1', c.id + ' 레벨');
    yes(catCount[c.level][c.cat] !== undefined, c.id + ' 영역 ' + c.cat);
    catCount[c.level][c.cat]++;
    if (c.cat === 'reading') {
      yes(typeof c.passage === 'string' && c.passage.length >= 20, c.id + ' 지문');
      yes(typeof c.q === 'string' && c.q.length > 0, c.id + ' 질문');
      yes(/[가-힣]/.test(c.qKo || ''), c.id + ' 질문 한국어');
      yes(Array.isArray(c.opts) && c.opts.length === 4, c.id + ' 보기 4개');
      var uniq = {}; c.opts.forEach(function (o) { yes(!!o && !uniq[o], c.id + ' 보기 중복'); uniq[o] = 1; });
      yes(c.ans >= 0 && c.ans <= 3, c.id + ' 정답 index');
      eq(c.a, c.opts[c.ans], c.id + ' a = 정답 보기');
      yes(/[가-힣]/.test(c.ko || ''), c.id + ' 지문 해석');
      yes(typeof c.tip === 'string' && c.tip.length > 0, c.id + ' 해설');
      return;
    }
    eq(c.cat === 'kanji' || c.cat === 'vocab' || c.cat === 'grammar', true);
    yes(hira.test(c.yomi || ''), c.id + ' yomi 히라가나: ' + c.yomi);
    if (idx >= 16) yes(c.q && c.q.indexOf('(') < 0 && c.q.indexOf('（') < 0, c.id + ' q 에 괄호 읽기 없음');
    yes(c.a && /[가-힣]/.test(c.a), c.id + ' 뜻');
    yes(c.jp && c.jp.length > 0, c.id + ' 예문');
    yes(exHira.test(c.exYomi || ''), c.id + ' exYomi: ' + c.exYomi);
    yes(/[가-힣]/.test(c.ko || ''), c.id + ' 예문 뜻');
    var qk = c.level + '|' + c.cat + '|' + c.q;
    yes(!seenQ[qk], '같은 레벨·영역 문제 중복: ' + qk); seenQ[qk] = 1;
    if (c.cat === 'grammar' && idx >= 16) {
      yes(c.blank.indexOf('（　）') >= 0, c.id + ' 빈칸 표시');
      yes(c.form.length > 0, c.id + ' form');
      yes(!forms[c.level][c.form], c.id + ' 문법 form 중복: ' + c.form); forms[c.level][c.form] = 1;
      eq(c.blank.replace('（　）', c.form), c.jp, c.id + ' 빈칸+form = 예문');
    }
  });
  ['N2', 'N1'].forEach(function (lv) {
    ['kanji', 'vocab', 'grammar', 'reading'].forEach(function (k) {
      yes(catCount[lv][k] >= 20, lv + ' ' + k + ' 최소 20개: ' + catCount[lv][k]);
    });
  });
  eq(catCount.N2.reading, 80, 'N2 독해 80개');
  eq(catCount.N1.reading, 70, 'N1 독해 70개');
  eq(bank.length - 16, 1484, 'jl17~jl1500 1,484문항');
  eq(bank[bank.length - 1].id, 'jl1500', '마지막 id');
  /* v1.8.0: jl1001~jl1500 500문항 · 레벨·영역 분포 · 기존 jl17~jl1000 보존 */
  var v18 = { N2: { kanji: 0, vocab: 0, grammar: 0, reading: 0 }, N1: { kanji: 0, vocab: 0, grammar: 0, reading: 0 } };
  var old1000 = 0;
  bank.forEach(function (c) {
    var num = Number(c.id.slice(2));
    if (num >= 1001 && num <= 1500) v18[c.level][c.cat]++;
    if (num >= 17 && num <= 1000) old1000++;
  });
  eq(old1000, 984, '기존 jl17~jl1000 984문항 보존');
  eq(v18.N2.kanji, 90); eq(v18.N2.vocab, 90); eq(v18.N2.grammar, 45); eq(v18.N2.reading, 25);
  eq(v18.N1.kanji, 90); eq(v18.N1.vocab, 90); eq(v18.N1.grammar, 45); eq(v18.N1.reading, 25);
  eq(catCount.N2.kanji, 283); eq(catCount.N2.vocab, 282); eq(catCount.N2.grammar, 153);
  eq(catCount.N1.kanji, 250); eq(catCount.N1.vocab, 240); eq(catCount.N1.grammar, 142);
});

t('v1.8.0 trackProgress: JLPT 는 SRS 알겠음 이상(srsKnown/srsTotal)으로 자동 집계', function () {
  var st = fresh();
  var plain = Core.trackProgress(st, 'a', 'jlpt', { units: ['어휘·한자', '문법', '독해', '청해'], cards: ['jl1', 'jl2'], sub: 'N1' });
  yes(plain.detail.indexOf('단원 ') >= 0, 'srsKnown 없으면 기존 단원+카드 집계 유지: ' + plain.detail);
  var auto = Core.trackProgress(st, 'a', 'jlpt', { units: ['어휘·한자', '문법', '독해', '청해'], cards: ['jl1', 'jl2'], sub: 'N1', srsKnown: 42, srsTotal: 798 });
  eq(auto.pct, 5, '42/798 = 5%');
  eq(auto.detail, '알겠음 42/798', auto.detail);
  eq(auto.units, 42); eq(auto.unitsTotal, 798);
  var cap = Core.trackProgress(st, 'a', 'jlpt', { srsKnown: 9999, srsTotal: 798 });
  eq(cap.pct, 100, '상한 100%');
  var none = Core.trackProgress(st, 'a', 'jlpt', { srsKnown: 0, srsTotal: 702 });
  eq(none.pct, 0); eq(none.detail, '알겠음 0/702');
});

t('v1.6.0 JLPT 청해 허브·체크리스트 데이터: 확인된 공식·무료 링크 + 필수 준비물', function () {
  var links = DATA.jlptListening;
  yes(Array.isArray(links) && links.length >= 8, '링크 8곳 이상');
  var hosts = {};
  links.forEach(function (it) {
    yes(/^https:\/\//.test(it.url), 'https: ' + it.url);
    var h = it.url.split('/')[2];
    hosts[h] = 1;
    yes(it.title && it.note, '제목·설명');
  });
  ['www.jlpt.jp', 'www3.nhk.or.jp', 'www.jlpt.or.kr', 'www.youtube.com'].forEach(function (h) { yes(!!hosts[h], h + ' 링크'); });
  var list = DATA.jlptChecklist;
  yes(Array.isArray(list) && list.length >= 6, '체크리스트 6개');
  var text = JSON.stringify(list);
  ['시험 접수', '4월 초', '9월 초', 'HB·2B 연필', '지우개', '아날로그 손목시계', '디지털·스마트워치 불가', '신분증', '수험표'].forEach(function (w) { yes(text.indexOf(w) >= 0, w); });
  eq(DATA.jlptRule.N2.pass, 90); eq(DATA.jlptRule.N1.pass, 100);
  eq(DATA.jlptRule.N2.lang, 105); eq(DATA.jlptRule.N2.listen, 50);
  eq(DATA.jlptRule.N1.lang, 110); eq(DATA.jlptRule.N1.listen, 55);
});

t('v1.6.0 SRS: 다시=오늘 · 어려움=1일 · 알겠음=3→7→14→30일 · due 판정', function () {
  var a = Core.srsNext(null, 'again', TODAY);
  eq(a.box, 0); eq(a.due, TODAY); eq(a.interval, 0);
  var h = Core.srsNext(null, 'hard', TODAY);
  eq(h.box, 1); eq(h.due, '2026-12-19'); eq(h.interval, 1);
  var g1 = Core.srsNext(null, 'good', TODAY);
  eq(g1.box, 1); eq(g1.due, '2026-12-21'); eq(g1.interval, 3);
  var g2 = Core.srsNext({ box: 1 }, 'good', TODAY);
  eq(g2.box, 2); eq(g2.due, '2026-12-25'); eq(g2.interval, 7);
  var g3 = Core.srsNext({ box: 2 }, 'good', TODAY);
  eq(g3.box, 3); eq(g3.due, '2027-01-01'); eq(g3.interval, 14);
  var g4 = Core.srsNext({ box: 3 }, 'good', TODAY);
  eq(g4.box, 4); eq(g4.due, '2027-01-17'); eq(g4.interval, 30);
  var g5 = Core.srsNext({ box: 4 }, 'good', TODAY);
  eq(g5.box, 4); eq(g5.due, '2027-01-17'); eq(g5.interval, 30);
  var due = Core.srsDueIds({ jl17: { due: TODAY }, jl18: { due: '2026-12-19' }, jl19: { due: '2026-12-17' }, jl20: {} }, TODAY);
  eq(due.sort().join(','), 'jl17,jl19', '기한 된 복습만');
});

t('v1.6.0 오늘 큐: 기한 복습 + 하루 새 카드 20개 한도 · 레벨/영역 필터', function () {
  var bank = DATA.jlptBank;
  var empty = { srs: { a: {}, b: {} }, daily: { a: { date: '', n: 0 }, b: { date: '', n: 0 } } };
  var q = Core.jlptQueue(empty, 'a', bank, 'N2', 'all', TODAY, 20);
  eq(q.due.length, 0); eq(q.fresh.length, 20); eq(q.quota, 20); eq(q.total, 20);
  eq(q.freshTotal, 798, 'N2 전체 798개');
  eq(q.fresh[0], 'jl1', '기존 jl1 부터');
  var half = { srs: { a: {}, b: {} }, daily: { a: { date: TODAY, n: 15 }, b: { date: '', n: 0 } } };
  var q2 = Core.jlptQueue(half, 'a', bank, 'N2', 'all', TODAY, 20);
  eq(q2.quota, 5); eq(q2.fresh.length, 5); eq(q2.total, 5); eq(q2.doneNew, 15);
  var full = { srs: { a: {}, b: {} }, daily: { a: { date: TODAY, n: 20 }, b: { date: '', n: 0 } } };
  var q3 = Core.jlptQueue(full, 'a', bank, 'N2', 'all', TODAY, 20);
  eq(q3.quota, 0); eq(q3.fresh.length, 0); eq(q3.total, 0);
  var yday = { srs: { a: {}, b: {} }, daily: { a: { date: '2026-12-17', n: 20 }, b: { date: '', n: 0 } } };
  var q4 = Core.jlptQueue(yday, 'a', bank, 'N2', 'all', TODAY, 20);
  eq(q4.quota, 20); eq(q4.fresh.length, 20);
  var withDue = { srs: { a: { jl17: { box: 1, due: TODAY }, jl18: { box: 1, due: '2026-12-19' } }, b: {} }, daily: { a: { date: '', n: 0 }, b: { date: '', n: 0 } } };
  var q5 = Core.jlptQueue(withDue, 'a', bank, 'N2', 'all', TODAY, 20);
  eq(q5.due.join(','), 'jl17', '기한 복습 due');
  yes(q5.fresh.indexOf('jl17') < 0, '이미 본 카드는 새 카드에 없음');
  eq(q5.fresh.length, 20, '새 카드는 하루 목표만큼');
  eq(q5.total, 21, '복습 1 + 새 카드 20');
  var q6 = Core.jlptQueue(empty, 'a', bank, 'N2', 'reading', TODAY, 20);
  eq(q6.freshTotal, 80, 'N2 독해 80개');
  eq(q6.fresh.length, 20, '독해도 하루 20개 한도');
  q6.fresh.forEach(function (id) {
    var c = bank.filter(function (x) { return x.id === id; })[0];
    eq(c.cat, 'reading'); eq(c.level, 'N2');
  });
  var q7 = Core.jlptQueue(empty, 'a', bank, 'N1', 'all', TODAY, 20);
  eq(q7.freshTotal, 702, 'N1 전체 702개');
});

t('v1.6.0 모의고사 판정: 19점 미만 과락 · 합격선 N2 90 / N1 100', function () {
  var r = Core.jlptMockResult('N2', 30, 30, 30);
  eq(r.total, 90); eq(r.passLine, 90); eq(r.pass, true); eq(r.fail19.length, 0);
  var r2 = Core.jlptMockResult('N2', 29, 30, 30);
  eq(r2.total, 89); eq(r2.pass, false);
  var r3 = Core.jlptMockResult('N2', 60, 60, 18);
  eq(r3.total, 138); eq(r3.pass, false); eq(r3.fail19.join(','), '청해');
  var r4 = Core.jlptMockResult('N2', 60, 60, 19);
  eq(r4.pass, true); eq(r4.fail19.length, 0, '19점은 과락 아님');
  var r5 = Core.jlptMockResult('N2', 18, 19, 60);
  eq(r5.fail19.join(','), '언어지식'); eq(r5.pass, false);
  var n1a = Core.jlptMockResult('N1', 33, 33, 34);
  eq(n1a.total, 100); eq(n1a.passLine, 100); eq(n1a.pass, true);
  var n1b = Core.jlptMockResult('N1', 33, 33, 33);
  eq(n1b.total, 99); eq(n1b.pass, false);
  var n1c = Core.jlptMockResult('N1', 60, 60, 18);
  eq(n1c.total, 138); eq(n1c.pass, false); eq(n1c.fail19.join(','), '청해');
  eq(Core.jlptMockResult('N2', 70, -5, 30).total, 90, '범위 clamp');
  eq(Core.jlptMockResult('N2', 70, -5, 30).sections[0].score, 60);
});

t('v1.6.0 4지선다: 한자 읽기 · 어휘 뜻 · 문법 빈칸 · 미니 청해(TTS) — 보기 4개 고유·정답 포함', function () {
  function seeded(seed) {
    var s = seed;
    return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  }
  ['N2', 'N1'].forEach(function (lv) {
    ['kanji', 'vocab', 'grammar', 'listen'].forEach(function (kind) {
      for (var i = 0; i < 12; i++) {
        var q = Core.jlptQuizQuestion(DATA.jlptBank, kind, lv, seeded(i * 97 + 13));
        yes(!!q, lv + ' ' + kind + ' 문제');
        eq(q.kind, kind); eq(q.level, lv);
        eq(q.options.length, 4, lv + ' ' + kind + ' 보기 4개');
        var labels = {}, hit = 0;
        q.options.forEach(function (o) {
          yes(!!o.label && !labels[o.label], lv + ' ' + kind + ' 보기 고유: ' + o.label);
          labels[o.label] = 1;
          if (o.id === q.answerId) { hit++; eq(o.label, q.answerLabel); }
        });
        eq(hit, 1, '정답 보기 정확히 1개');
        yes(q.card.id.indexOf('jl') === 0, '문항 id');
        no(/^jl([1-9]|1[0-6])$/.test(q.card.id), lv + ' ' + kind + ' 퀴즈에는 기존 괄호 카드 미출제');
        if (kind === 'kanji') {
          eq(q.card.cat, 'kanji');
          eq(q.prompt, q.card.q);
          eq(q.answerLabel, q.card.yomi);
          yes(q.prompt !== q.answerLabel, '한자 문제 ≠ 읽기');
          yes(/[\u4e00-\u9fff]/.test(q.prompt), '한자 문제에 한자 포함');
        } else if (kind === 'vocab') {
          eq(q.card.cat, 'vocab'); eq(q.prompt, q.card.q); eq(q.answerLabel, q.card.a);
        } else if (kind === 'grammar') {
          eq(q.card.cat, 'grammar');
          yes(q.prompt.indexOf('（　）') >= 0, '문법 빈칸');
          eq(q.prompt.replace('（　）', q.answerLabel), q.card.jp, '빈칸 + 정답 form = 예문');
        } else {
          yes(q.card.cat === 'kanji' || q.card.cat === 'vocab');
          eq(q.prompt, q.card.q);
          eq(q.answerLabel, q.card.cat === 'kanji' ? q.card.yomi : q.card.a);
          var allKana = q.options.every(function (o) { return /^[ぁ-ゖー]+$/.test(o.label); });
          var allKo = q.options.every(function (o) { return /[가-힣]/.test(o.label); });
          if (q.card.cat === 'kanji') eq(allKana, true, '청해(한자) 보기 4개는 읽기');
          else eq(allKo, true, '청해(어휘) 보기 4개는 한국어 뜻');
        }
      }
    });
  });
  eq(Core.jlptQuizQuestion([], 'kanji', 'N2'), null, '문항 없으면 null');
});

t('v1.6.0 JLPT 로컬 상태는 서버 스키마를 바꾸지 않는다', function () {
  var st = Core.emptyState();
  no(Object.prototype.hasOwnProperty.call(st, 'jlpt'), 'emptyState 에 jlpt 키 없음');
  no(Object.prototype.hasOwnProperty.call(st, 'srs'), 'emptyState 에 srs 키 없음');
  var n = Core.normalize({ jlpt: { x: 1 }, srs: {} });
  no(Object.prototype.hasOwnProperty.call(n, 'jlpt'));
  no(Object.prototype.hasOwnProperty.call(n, 'srs'));
  eq(DATA.jlptListening.every(function (x) { return x.url.indexOf('https://') === 0; }), true);
});

/* ==========================================================================
 *  16. v1.7.0 추가: JLPT 1,000문항 무결성 + 오픽 IH 풀패키지(150표현 · 8틀 · 6패턴)
 * ========================================================================== */
t('v1.8.0 JLPT 1,500문항 무결성: N2 798·N1 702 · 영역 분포 · jl447~jl1000 보존 · jl1001~jl1500 추가 · 중복 0 · 히라가나 전용 yomi', function () {
  var bank = DATA.jlptBank;
  eq(bank.length, 1500, '전체 1,500문항');
  /* 기존 jl1~jl1000 은 순서 그대로 앞에 남아 있고 새 문항은 jl1001~jl1500 */
  for (var i = 0; i < 1500; i++) eq(bank[i].id, 'jl' + (i + 1), 'id 연속 순서');
  eq(bank[445].id, 'jl446', '기존 마지막 id 보존');
  eq(bank[446].id, 'jl447', '새 문항 첫 id');
  eq(bank[999].id, 'jl1000', 'v1.7.0 마지막 id 보존');
  eq(bank[1000].id, 'jl1001', 'v1.8.0 새 문항 첫 id');
  eq(bank[1499].id, 'jl1500', 'v1.8.0 마지막 id');
  eq(bank[983].q, '会議について、筆者が勧めていることは何か。', '기존 jl984 내용 보존');
  eq(bank[999].q, '筆者が大事だと考えていることは何か。', '기존 jl1000 내용 보존');
  eq(bank[445].q, '筆者が最も言いたいことは何か。', '기존 jl446 내용 보존');
  eq(bank[420].q, '〜んがため', '기존 jl421(마지막 N1 문법) 내용 보존');
  eq(bank[16].q, '膨らむ', '기존 jl17 내용 보존');
  var added = bank.filter(function (c) { return Number(c.id.slice(2)) >= 447; });
  eq(added.length, 1054, 'jl447 이후 추가 문항 1,054개');
  var v18 = bank.filter(function (c) { var n = Number(c.id.slice(2)); return n >= 1001 && n <= 1500; });
  eq(v18.length, 500, 'v1.8.0 추가 문항 500개');

  var cc = { N2: { kanji: 0, vocab: 0, grammar: 0, reading: 0 }, N1: { kanji: 0, vocab: 0, grammar: 0, reading: 0 } };
  var seenId = {}, seenQ = {}, seenWords = {}, forms = { N2: {}, N1: {} };
  var hira = /^[ぁ-ゖー]+$/, exHira = /^[ぁ-ゖー\s、]+$/;
  bank.forEach(function (c, idx) {
    yes(!seenId[c.id], 'id 중복 ' + c.id); seenId[c.id] = 1;
    eq(!!cc[c.level] && cc[c.level][c.cat] !== undefined, true, c.id + ' 레벨·영역');
    cc[c.level][c.cat]++;
    if (c.cat === 'reading') {
      yes(c.passage.length >= 20, c.id + ' 지문 길이');
      yes(!!c.q && /[가-힣]/.test(c.qKo) && /[가-힣]/.test(c.ko), c.id + ' 질문·해석');
      eq(c.opts.length, 4, c.id + ' 보기 4개');
      eq(new Set(c.opts).size, 4, c.id + ' 보기 고유');
      yes(c.ans >= 0 && c.ans <= 3, c.id + ' 정답 index');
      eq(c.a, c.opts[c.ans], c.id + ' a = 정답 보기');
      yes(c.tip.length > 0, c.id + ' 해설');
      return;
    }
    yes(hira.test(c.yomi), c.id + ' yomi 히라가나 전용: ' + c.yomi);
    yes(exHira.test(c.exYomi), c.id + ' exYomi 히라가나 전용: ' + c.exYomi);
    yes(c.jp.length > 0 && /[가-힣]/.test(c.ko), c.id + ' 예문·뜻');
    yes(idx < 16 || (typeof c.tip === 'string' && c.tip.length > 0), c.id + ' 팁');
    yes(/[가-힣]/.test(c.a), c.id + ' 한국어 뜻');
    var qk = c.level + '|' + c.cat + '|' + c.q;
    yes(!seenQ[qk], '레벨·영역 문제 중복: ' + qk); seenQ[qk] = 1;
    if (c.cat !== 'grammar') {
      yes(!seenWords[c.q], '단어 중복: ' + c.q); seenWords[c.q] = 1;
    }
    if (c.cat === 'grammar' && idx >= 16) {
      yes(c.blank.indexOf('（　）') >= 0, c.id + ' 빈칸 표시');
      eq(c.blank.replace('（　）', c.form), c.jp, c.id + ' 빈칸 복원 = 예문');
      yes(c.form.length > 0 && !forms[c.level][c.form], c.id + ' 문법 form 중복: ' + c.form);
      forms[c.level][c.form] = 1;
    }
  });
  eq(cc.N2.kanji, 283, 'N2 한자 283');
  eq(cc.N2.vocab, 282, 'N2 어휘 282');
  eq(cc.N2.grammar, 153, 'N2 문법 153');
  eq(cc.N2.reading, 80, 'N2 독해 80');
  eq(cc.N1.kanji, 250, 'N1 한자 250');
  eq(cc.N1.vocab, 240, 'N1 어휘 240');
  eq(cc.N1.grammar, 142, 'N1 문법 142');
  eq(cc.N1.reading, 70, 'N1 독해 70');
  /* 누적 추가(jl447~jl1500) 1,054문항: N2 550 · N1 504 */
  var add = { N2: { kanji: 0, vocab: 0, grammar: 0, reading: 0 }, N1: { kanji: 0, vocab: 0, grammar: 0, reading: 0 } };
  added.forEach(function (c) { add[c.level][c.cat]++; });
  eq(add.N2.kanji, 200); eq(add.N2.vocab, 200); eq(add.N2.grammar, 100); eq(add.N2.reading, 50);
  eq(add.N1.kanji, 185); eq(add.N1.vocab, 180); eq(add.N1.grammar, 94); eq(add.N1.reading, 45);
  /* v1.8.0 새 500문항 분포: N2·N1 각 한자 90·어휘 90·문법 45·독해 25 */
  var vv = { N2: { kanji: 0, vocab: 0, grammar: 0, reading: 0 }, N1: { kanji: 0, vocab: 0, grammar: 0, reading: 0 } };
  v18.forEach(function (c) { vv[c.level][c.cat]++; });
  eq(vv.N2.kanji, 90); eq(vv.N2.vocab, 90); eq(vv.N2.grammar, 45); eq(vv.N2.reading, 25);
  eq(vv.N1.kanji, 90); eq(vv.N1.vocab, 90); eq(vv.N1.grammar, 45); eq(vv.N1.reading, 25);
});

t('v1.7.0 오픽 IH 풀패키지: 150표현 · 기존 op1~op50 보존 · 주제 8개 · 중복 0', function () {
  eq(DATA.opic.length, 150, '총 150표현');
  eq(DATA.opicTopics.length, 8, '주제 8개');
  var topicIds = {};
  DATA.opicTopics.forEach(function (t) { topicIds[t.id] = t.name; yes(!!t.id && !!t.name, '주제 ' + t.id); });
  ['daily', 'home', 'travel', 'surprise', 'filler', 'work', 'tech', 'health'].forEach(function (tid) {
    yes(!!topicIds[tid], '주제 유지/추가: ' + tid);
  });
  var ids = {}, ens = {};
  DATA.opic.forEach(function (c, i) {
    eq(c.id, 'op' + (i + 1), 'id·인덱스 순서 보존');
    yes(!!topicIds[c.topic], c.id + ' 주제 유효: ' + c.topic);
    yes(c.en.length > 0 && c.ko.length > 0 && c.ex.length > 0 && c.tip.length > 0, c.id + ' 필드');
    yes(!ids[c.id], 'id 중복 ' + c.id); ids[c.id] = 1;
    yes(!ens[c.en], '표현 중복 ' + c.en); ens[c.en] = 1;
  });
  eq(DATA.opic[0].id, 'op1'); eq(DATA.opic[0].en, 'I am a big fan of ~');
  eq(DATA.opic[49].id, 'op50'); eq(DATA.opic[50].id, 'op51'); eq(DATA.opic[149].id, 'op150');
  eq(DATA.opic.filter(function (c) { return c.topic === 'daily'; }).length, 27, '일상 27');
  eq(DATA.opic.filter(function (c) { return c.topic === 'work'; }).length, 15, '직장·학업 15');
  eq(DATA.opic.filter(function (c) { return c.topic === 'tech'; }).length, 13, '기술·SNS 13');
  eq(DATA.opic.filter(function (c) { return c.topic === 'health'; }).length, 10, '건강·운동 10');
  /* 새 표현 100개(op51~op150)는 모두 유효한 주제·비어 있지 않은 예문 */
  var added = DATA.opic.slice(50);
  eq(added.length, 100);
  added.forEach(function (c) {
    yes(c.ex.length >= 20, c.id + ' 예문 길이');
    yes(c.tip.length >= 5, c.id + ' 팁');
  });
});

t('v1.7.0 IH 만능 에피소드 8틀 · 롤플레이 6패턴: 공용 템플릿 · TTS 데모 · 개인정보 0건', function () {
  eq(DATA.ihEpisodes.length, 8, '에피소드 틀 8종');
  eq(DATA.ihRoleplay.length, 6, '롤플레이 패턴 6종');
  eq(DATA.ihEpisodes.map(function (x) { return x.id; }).join(','), 'daily,travel,home,work,tech,health,food,weather');
  eq(DATA.ihRoleplay.map(function (x) { return x.id; }).join(','), 'rp11,rp12,rp13,rp13b,rp13c,rp13d');
  DATA.ihEpisodes.concat(DATA.ihRoleplay).forEach(function (it) {
    eq(it.steps.length, 4, it.id + ' 4단계');
    yes(it.title.length > 3 && it.flow.length > 3, it.id + ' 제목·흐름');
    yes(it.demo.length > 120, it.id + ' TTS 데모 길이');
    yes(it.steps.every(function (r) { return r[0].length > 0 && r[1].length > 0; }), it.id + ' 단계 내용');
    yes(it.steps.some(function (r) { return r[1].indexOf('[') >= 0; }), it.id + ' 빈칸 [ ]');
  });
  /* 공개 저장소용 공용 템플릿 — 실명·개인정보 없음 */
  var text = JSON.stringify(DATA.ihEpisodes.concat(DATA.ihRoleplay));
  ['@', 'http', '010-', '000-0000', 'sampleuser'].forEach(function (w) { eq(text.indexOf(w), -1, '개인정보 없음: ' + w); });
});

t('v1.9.1 checkWebAppUrl: 공식 Google Apps Script 호스트(/macros/s/.../exec)만 허용', function () {
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/AKfyTEST_123/exec').ok, true);
  eq(Core.checkWebAppUrl('https://script.googleusercontent.com/macros/echo/exec').ok, true, 'googleusercontent 허용');
  eq(Core.checkWebAppUrl('https://evil.example.com/macros/s/ABC/exec').ok, false, '임의 호스트 거부');
  eq(Core.checkWebAppUrl('https://script.google.com.evil.com/macros/s/ABC/exec').ok, false, '접두사 유사 호스트 거부');
  eq(Core.checkWebAppUrl('https://evil.example.com/macros/s/ABC/exec').error, 'bad_host');
  eq(Core.checkWebAppUrl('https://script.google.com.evil.com/macros/s/ABC/exec').error, 'bad_host');
  eq(Core.checkWebAppUrl('https://script.google.com/other/exec').error, 'not_exec', '/macros/s/.../exec 경로만');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/d/ABC/exec').error, 'not_exec', '배포 id 경로 형식');
  eq(Core.checkWebAppUrl('https://script.google.com/macros/s/ABC/dev').error, 'dev');
});

t('v1.9.1 kstYmd: UTC ISO 응원 시각을 KST 날짜로 (00:00~08:59 KST 가 전날로 보이지 않는다)', function () {
  eq(Core.kstYmd('2027-01-01T00:30:00.000Z'), '2027-01-01', '09:30 KST');
  eq(Core.kstYmd('2026-12-31T15:30:00.000Z'), '2027-01-01', '00:30 KST → 새해 첫날');
  eq(Core.kstYmd('2026-12-31T14:59:00.000Z'), '2026-12-31', '23:59 KST');
  eq(Core.kstYmd('2027-01-01T08:59:00.000Z'), '2027-01-01', '17:59 KST');
  eq(Core.kstYmd(''), '');
  eq(Core.kstYmd(null), '');
});

t('v1.9.1 normalizeJlptStore: 4자리 문항 id(jl1000~jl1500) SRS 기록 보존 + 잘못된 값 정리', function () {
  var raw = {
    v: 1,
    srs: { a: { jl746: { box: 2, due: '2026-12-30', seen: 3, ok: 3, ng: 0, last: '2026-12-27' }, jl1022: { box: 1, due: '2026-12-28', seen: 1, ok: 1, ng: 0, last: '2026-12-27' }, jl1500: { box: 3, due: '2027-01-20', seen: 5, ok: 4, ng: 1, last: '2026-12-27' }, jl99999: { box: 1 }, bad: { box: 1 } }, b: {} },
    check: { reg: 1, 'BAD KEY': 1 },
    mocks: { a: [{ id: 'm1', d: '2026-12-27', level: 'N2', lang: 40, read: 30, listen: 35 }], b: [] }
  };
  var st = Core.normalizeJlptStore(raw);
  eq(Object.keys(st.srs.a).length, 3, 'jl746·jl1022·jl1500 만 보존');
  eq(st.srs.a.jl1022.box, 1);
  eq(st.srs.a.jl1500.seen, 5);
  eq(st.srs.a.jl99999, undefined, '5자리 거부');
  eq(st.srs.a.bad, undefined, '형식 밖 id 거부');
  eq(st.check['BAD KEY'], undefined, '소문자 id 만 체크 키');
  eq(st.check.reg, 1);
  eq(st.mocks.a.length, 1);
  var empty = Core.normalizeJlptStore(null);
  eq(empty.v, 1); eq(Object.keys(empty.srs.a).length, 0); eq(empty.daily.a.n, 0);
  eq(Core.normalizeJlptStore('garbage').srs.b !== undefined, true);
});

t('v1.9.1 mergeJlptStore: JSON 가져오기 병합 — 4자리 문항 포함, 더 많이 본 쪽 유지', function () {
  var base = { srs: { a: { jl1022: { box: 1, due: '2026-12-28', seen: 1, ok: 1, ng: 0, last: '2026-12-26' } } }, quiz: { a: { n: 4, ok: 3 } }, mocks: { a: [{ id: 'm1', d: '2026-12-26', level: 'N1', lang: 50, read: 40, listen: 45 }] }, check: { reg: 1 } };
  var inc = { srs: { a: { jl1022: { box: 3, due: '2027-01-20', seen: 4, ok: 4, ng: 0, last: '2026-12-27' }, jl1488: { box: 1, due: '2026-12-28', seen: 1, ok: 1, ng: 0, last: '2026-12-27' } } }, quiz: { a: { n: 2, ok: 2 } }, mocks: { a: [{ id: 'm2', d: '2026-12-27', level: 'N2', lang: 30, read: 20, listen: 25 }] }, check: { watch: 1 } };
  var m = Core.mergeJlptStore(base, inc);
  eq(m.srs.a.jl1022.seen, 4, '더 많이 본 쪽 유지');
  eq(m.srs.a.jl1488.box, 1, '4자리 신규 기록도 합쳐짐');
  eq(m.quiz.a.n, 4, '퀴즈 n 최대'); eq(m.quiz.a.ok, 3, 'ok 최대');
  eq(m.mocks.a.length, 2, '모의고사 합집합'); eq(m.mocks.a[0].id, 'm2', '최신 날짜 먼저');
  eq(m.check.reg, 1); eq(m.check.watch, 1);
  var m2 = Core.mergeJlptStore(base, undefined);
  eq(m2.srs.a.jl1022.box, 1, '빈 백업이면 현재 기록 유지');
  var m3 = Core.mergeJlptStore(base, {});
  eq(m3.srs.a.jl1022.box, 1, '예전 백업(jlptStore 없음)도 안전');
});

t('v1.9.1 M1: JLPT 독해 150문항 보기 순서가 섞여 정답이 늘 1번이 아니다', function () {
  var rd = DATA.jlptBank.filter(function (c) { return c.cat === 'reading'; });
  eq(rd.length, 150);
  var dist = [0, 0, 0, 0];
  rd.forEach(function (c) {
    yes(c.ans >= 0 && c.ans <= 3, c.id + ' ans');
    eq(c.a, c.opts[c.ans], c.id + ' a 일치');
    eq(new Set(c.opts).size, 4, c.id + ' 보기 4개 고유');
    dist[c.ans]++;
  });
  yes(dist[0] < 100, '정답 0번이 전부가 아님: ' + dist.join(','));
  [1, 2, 3].forEach(function (i) { yes(dist[i] > 20, i + '번 정답 고르게 존재: ' + dist.join(',')); });
});

t('v1.9.2 오픽 실전 질문 73개: 기존 q1~q23 보존 + 콤보 36 · 돌발 20 · 롤플레이 17 · 개인정보 0건', function () {
  eq(DATA.questions.length, 73, '총 73개');
  DATA.questions.forEach(function (q, i) {
    eq(q.id, 'q' + (i + 1), 'id 순서');
    yes(q.en && q.ko && q.tip, q.id + ' 필수 필드');
    yes(q.type === 'combo' || q.type === 'surprise' || q.type === 'rp', q.id + ' 유형');
  });
  eq(DATA.questions.filter(function (q) { return q.type === 'combo'; }).length, 36, '콤보 36');
  eq(DATA.questions.filter(function (q) { return q.type === 'surprise'; }).length, 20, '돌발 20');
  eq(DATA.questions.filter(function (q) { return q.type === 'rp'; }).length, 17, '롤플레이 17');
  /* 기존 q1~q23: 유형 순서·문구 그대로 보존 */
  eq(DATA.questions.slice(0, 12).every(function (q) { return q.type === 'combo'; }), true, 'q1~q12 콤보');
  eq(DATA.questions.slice(12, 17).every(function (q) { return q.type === 'surprise'; }), true, 'q13~q17 돌발');
  eq(DATA.questions.slice(17, 23).every(function (q) { return q.type === 'rp'; }), true, 'q18~q23 롤플레이');
  eq(DATA.questions[0].en, 'Describe the place where you usually spend your free time.');
  eq(DATA.questions[11].en, 'Tell me about a day your exercise did not go as planned.');
  eq(DATA.questions[12].en, 'Describe the weather in your city. How does it affect you?');
  eq(DATA.questions[17].en, 'Call a hotel and ask three or four questions about your reservation.');
  eq(DATA.questions[22].en, 'Describe a time you lost something important while traveling.');
  eq(DATA.questions[23].id, 'q24', 'q24부터 새 질문');
  /* 새 질문 문장 중복 0 */
  var seen = {};
  DATA.questions.forEach(function (q) { yes(!seen[q.en], '중복 문장 ' + q.id); seen[q.en] = 1; });
  /* 파트너 공용 — 개인정보·도시명·연락처 0건 */
  var blob = DATA.questions.map(function (q) { return q.en + ' ' + q.ko + ' ' + q.tip; }).join(' ');
  ['\uac00\ud604', '\uad00\ud6c8', 'Pohang', '\ud3ec\ud5a5', 'Seoul', '\uc11c\uc6b8', 'Busan', '\ubd80\uc0b0', '010-', '000-0000', '@'].forEach(function (w) {
    yes(blob.indexOf(w) < 0, '개인정보 금지어: ' + w);
  });
});

/* ==========================================================================
 *  17. v1.9.4 추가: JLPT 세부 카테고리 1차 세분화 (1,500문항 전부에 sub 태그)
 * ========================================================================== */
t('v1.9.4 JLPT 세부 카테고리: 1,500문항 전부 sub 보유 · ID·순서 불변 · 18종 코드가 영역과 일치 · 건수 합계 일치', function () {
  var bank = DATA.jlptBank;
  eq(bank.length, 1500, '전체 1,500문항');
  var labels = {};
  ['kanji', 'vocab', 'grammar', 'reading'].forEach(function (cat) {
    yes(Array.isArray(DATA.jlptSubcats[cat]), cat + ' 세부 목록');
    DATA.jlptSubcats[cat].forEach(function (s) { labels[s.v] = { cat: cat, label: s.label }; });
  });
  eq(Object.keys(labels).length, 18, '세부 카테고리 18종(한자 4·어휘 5·문법 5·독해 4)');
  eq(DATA.jlptSubcats.kanji.map(function (s) { return s.label; }).join(','), '명사 한자,동사,형용사(い/な),복합어·기타');
  eq(DATA.jlptSubcats.vocab.map(function (s) { return s.label; }).join(','), '명사,동사,형용사,부사·표현,외래어·기타');
  eq(DATA.jlptSubcats.grammar.map(function (s) { return s.label; }).join(','), '접속·역접·조건,시간·범위·한정,추측·양태·강조,원인·목적·결과,대우·태도·기타');
  eq(DATA.jlptSubcats.reading.map(function (s) { return s.label; }).join(','), '단문 내용이해,중문 내용이해,정보검색,주장이해');
  var counts = {};
  bank.forEach(function (c, i) {
    eq(c.id, 'jl' + (i + 1), 'ID 순서 보존');
    yes(!!c.sub, c.id + ' sub 보유');
    yes(!!labels[c.sub], c.id + ' sub 코드 유효: ' + c.sub);
    eq(labels[c.sub].cat, c.cat, c.id + ' sub 가 영역과 일치');
    counts[c.sub] = (counts[c.sub] || 0) + 1;
  });
  /* 영역별 세부 합계 = 영역 건수 */
  eq(counts.k_noun + counts.k_verb + counts.k_adj + counts.k_comp, 533, '한자 합계 533');
  eq(counts.v_noun + counts.v_verb + counts.v_adj + counts.v_adv + counts.v_loan, 522, '어휘 합계 522');
  eq(counts.g_conn + counts.g_time + counts.g_mod + counts.g_cause + counts.g_attr, 295, '문법 합계 295');
  eq(counts.r_short + counts.r_mid + counts.r_info + counts.r_claim, 150, '독해 합계 150');
  /* v1.9.4 분포(회귀 기준) */
  eq(counts.k_noun, 401); eq(counts.k_verb, 60); eq(counts.k_adj, 59); eq(counts.k_comp, 13);
  eq(counts.v_noun, 121); eq(counts.v_verb, 103); eq(counts.v_adj, 81); eq(counts.v_adv, 186); eq(counts.v_loan, 31);
  eq(counts.g_conn, 78); eq(counts.g_time, 39); eq(counts.g_mod, 96); eq(counts.g_cause, 36); eq(counts.g_attr, 46);
  eq(counts.r_short, 33); eq(counts.r_mid, 7); eq(counts.r_info, 45); eq(counts.r_claim, 65);
  /* 세부 카테고리마다 최소 1개 이상 — 빈 분류 없음 */
  Object.keys(labels).forEach(function (code) { yes((counts[code] || 0) > 0, code + ' 문항 있음'); });
});

t('v1.9.4 __JLPT_SUBCAT 매핑표: 1,500 id 누락·중복 0 · 대표 문항 원본·독해 보기 셔플 불변', function () {
  var mapIds = [];
  Object.keys(__JLPT_SUBCAT).forEach(function (code) {
    (typeof __JLPT_SUBCAT[code] === 'object' && __JLPT_SUBCAT[code] || []).forEach(function (id) { mapIds.push(id); });
  });
  eq(mapIds.length, 1500, '매핑 id 1,500개');
  eq(new Set(mapIds).size, 1500, '매핑 id 중복 없음');
  var bank = DATA.jlptBank, byId = {};
  bank.forEach(function (c) { byId[c.id] = c; });
  mapIds.forEach(function (id) { yes(!!byId[id], '매핑 id 존재 ' + id); });
  eq(Object.keys(__JLPT_SUBCAT).length, 18, '매핑 코드 18종');
  /* 대표 문항 원본·세부 코드 보존 (ID·순서·정답·해설은 v1.8.0 그대로) */
  eq(byId.jl1.q, '余裕 (よゆう)'); eq(byId.jl1.cat, 'kanji'); eq(byId.jl1.sub, 'k_noun');
  eq(byId.jl2.q, '断る (ことわる)'); eq(byId.jl2.cat, 'vocab'); eq(byId.jl2.sub, 'v_verb');
  eq(byId.jl3.q, '〜がち'); eq(byId.jl3.cat, 'grammar'); eq(byId.jl3.sub, 'g_mod');
  eq(byId.jl16.q, '〜が早いか'); eq(byId.jl16.sub, 'g_time');
  eq(byId.jl41.q, '繰り返す'); eq(byId.jl41.sub, 'k_comp');
  eq(byId.jl58.q, '煙草'); eq(byId.jl58.sub, 'k_comp');
  eq(byId.jl161.q, 'アンケート'); eq(byId.jl161.sub, 'v_loan');
  eq(byId.jl676.q, '〜さえ〜ば'); eq(byId.jl676.sub, 'g_conn');
  eq(byId.jl228.q, 'このメモで一番伝えたいことは何か。'); eq(byId.jl228.sub, 'r_info');
  eq(byId.jl1000.q, '筆者が大事だと考えていることは何か。'); eq(byId.jl1000.sub, 'r_claim');
  eq(byId.jl1500.q, 'この文章で指摘されている問題は何か。'); eq(byId.jl1500.sub, 'r_claim');
  /* 독해 보기 셔플 유지: 150문항 모두 보기 4개 고유·ans·a 일치, 정답 번호가 한쪽에 쏠리지 않음 */
  var rd = bank.filter(function (c) { return c.cat === 'reading'; });
  eq(rd.length, 150);
  var dist = [0, 0, 0, 0];
  rd.forEach(function (c) {
    yes(!!c.sub && c.sub.indexOf('r_') === 0, c.id + ' 독해 세부 코드');
    eq(c.opts.length, 4, c.id + ' 보기 4개'); eq(new Set(c.opts).size, 4, c.id + ' 보기 고유');
    eq(c.a, c.opts[c.ans], c.id + ' a = 정답 보기');
    dist[c.ans]++;
  });
  yes(dist[0] < 100, '정답 0번 쏠림 없음: ' + dist.join(','));
  [1, 2, 3].forEach(function (i) { yes(dist[i] > 20, '정답 고르게 분포: ' + dist.join(',')); });
});
