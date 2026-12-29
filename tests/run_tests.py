#!/usr/bin/env python3
"""레츠고! · 자동 검증 러너

QuickJS(Python 패키지 `quickjs`)로 브라우저·서버 없이 검사합니다.
  1) index.html 인라인 스크립트 / apps_script.gs 문법(파싱) 검사
  2) DATA + Core 단위 테스트        -> tests/core.test.js
  3) Apps Script 서버 로직 테스트    -> tests/server.test.js (Google 서비스 목킹)
  4) DOM 스모크 테스트               -> tests/dom_env.js + tests/dom.test.js
  5) 정적 검사 (실명·innerHTML·PIN URL·외부 CDN·콘텐츠 수량)

사용:  python3 tests/run_tests.py
종료 코드 0 = 모두 통과
"""
import json
import pathlib
import re
import struct
import sys
import zlib

try:
    import quickjs
except ImportError:
    print("quickjs 패키지가 필요합니다:  pip install quickjs")
    sys.exit(2)

ROOT = pathlib.Path(__file__).resolve().parents[1]


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def read_png(path: pathlib.Path):
    """의존성 없이 8비트 RGB/RGBA 비인터레이스 PNG 를 풀어 (width, height, bpp, pixels) 를 돌려준다."""
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "PNG 시그니처 아님"
    pos, idat, w, h, bd, ct, inter = 8, b"", 0, 0, 0, 0, 0
    while pos < len(data):
        ln = struct.unpack(">I", data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b"IHDR":
            w, h, bd, ct, _, _, inter = struct.unpack(">IIBBBBB", chunk)
        elif typ == b"IDAT":
            idat += chunk
        elif typ == b"IEND":
            break
    assert bd == 8 and inter == 0 and ct in (2, 6), f"지원하지 않는 PNG 형식 bd={bd} ct={ct} inter={inter}"
    bpp = 4 if ct == 6 else 3
    raw = zlib.decompress(idat)
    stride = w * bpp
    out = bytearray()
    prev = bytearray(stride)
    p = 0
    for _ in range(h):
        f = raw[p]
        p += 1
        line = bytearray(raw[p:p + stride])
        p += stride
        if f == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        out += line
        prev = line
    return w, h, bpp, out


def new_ctx():
    return quickjs.Context()


def syntax_ok(ctx, source: str, label: str) -> bool:
    js = (
        "(function(){ try { new Function(%s); return 'ok'; } "
        "catch (e) { return 'ERR: ' + e.name + ' · ' + e.message; } })()" % json.dumps(source)
    )
    res = ctx.eval(js)
    if res != "ok":
        print(f"✗ {label} 문법 오류\n    {res}")
        return False
    print(f"✓ {label} 문법 OK ({len(source):,}자)")
    return True


def run_js_file(ctx, path: pathlib.Path) -> None:
    ctx.eval(read(path))


def collect(ctx) -> list:
    raw = ctx.eval("JSON.stringify(results)")
    return json.loads(raw)


def report(results: list, label: str) -> bool:
    failed = [r for r in results if not r["ok"]]
    for r in results:
        if r["ok"]:
            print(f"  ✓ {r['name']}")
        else:
            print(f"  ✗ {r['name']}\n      {r.get('err')}")
    print(f"\n{label}: {len(results) - len(failed)}/{len(results)} 통과\n")
    return not failed


def drain(ctx, rounds: int = 2000) -> None:
    for _ in range(rounds):
        try:
            if not ctx.execute_pending_job():
                return
        except Exception:
            return


# ---------------------------------------------------------------------------
# 소스 준비
# ---------------------------------------------------------------------------
HTML = read(ROOT / "index.html")
GS = read(ROOT / "apps_script.gs")
BANK_JS = read(ROOT / "jlpt-bank.js")
OPIC_BANK_JS = read(ROOT / "opic-bank.js")
m = re.search(r"<script>(.*)</script>", HTML, re.S)
if not m:
    print("✗ index.html 에서 인라인 스크립트를 찾지 못했습니다")
    sys.exit(1)
APP_JS = m.group(1)


def block(src: str, start: str, end: str) -> str:
    i = src.find(start)
    j = src.find(end)
    if i < 0 or j < 0 or j < i:
        print(f"✗ {start} ~ {end} 블록을 찾지 못했습니다")
        sys.exit(1)
    return src[i:j + len(end)]


DATA_JS = block(APP_JS, "/* ==DATA_START== */", "/* ==DATA_END== */")
CORE_JS = block(APP_JS, "/* ==CORE_START== */", "/* ==CORE_END== */")

all_ok = True

# ---------------------------------------------------------------------------
# 1. 문법
# ---------------------------------------------------------------------------
print("== 1. 문법 검사 ==")
ctx0 = new_ctx()
all_ok &= syntax_ok(ctx0, APP_JS, "index.html 인라인 스크립트")
all_ok &= syntax_ok(ctx0, GS, "apps_script.gs")
all_ok &= syntax_ok(ctx0, OPIC_BANK_JS, "opic-bank.js")

# ---------------------------------------------------------------------------
# 2. Core + DATA
# ---------------------------------------------------------------------------
print("\n== 2. Core · DATA 테스트 ==")
ctx = new_ctx()
ctx.eval(BANK_JS)
ctx.eval(OPIC_BANK_JS)
ctx.eval(DATA_JS)
ctx.eval(CORE_JS)
run_js_file(ctx, ROOT / "tests" / "core.test.js")
all_ok &= report(collect(ctx), "Core · DATA")

# ---------------------------------------------------------------------------
# 3. 서버
# ---------------------------------------------------------------------------
print("== 3. Apps Script 서버 테스트 ==")
ctx2 = new_ctx()
ctx2.eval(GS)
run_js_file(ctx2, ROOT / "tests" / "server.test.js")
all_ok &= report(collect(ctx2), "서버")

# ---------------------------------------------------------------------------
# 4. DOM
# ---------------------------------------------------------------------------
print("== 4. DOM 스모크 테스트 ==")
ctx3 = new_ctx()
run_js_file(ctx3, ROOT / "tests" / "dom_env.js")
ctx3.eval(BANK_JS)
ctx3.eval(OPIC_BANK_JS)
ctx3.eval(APP_JS)
drain(ctx3)
run_js_file(ctx3, ROOT / "tests" / "dom.test.js")
all_ok &= report(collect(ctx3), "DOM")

# ---------------------------------------------------------------------------
# 4b. v1.9.1 재부팅·복구 회귀 (미리 심어 둔 localStorage 로 새로 부팅)
# ---------------------------------------------------------------------------
print("== 4b. 재부팅·복구 회귀 테스트(v1.9.1 · v1.9.3) ==")

_TODAY_JS = "(function(){function p2(n){return n<10?'0'+n:''+n;}var d=new Date(Date.now()+9*3600*1000);return d.getUTCFullYear()+'-'+p2(d.getUTCMonth()+1)+'-'+p2(d.getUTCDate());})()"

RELOAD_SEEDS = {
    "r1": """(function(){
  var td = %s;
  localStorage.setItem('letsgo.ui.v1', JSON.stringify({v:1, who:'b', jlptLevel:'N2', jlptShowYomi:false, langTrack:'jlpt', opFilter:'all', opTopic:'all', deckIdx:{}, lastHome:null, cockFlags:{a:{},b:{}}}));
  localStorage.setItem('letsgo.jlpt.v1', JSON.stringify({v:1,
    srs:{a:{}, b:{jl1022:{box:1,due:td,seen:2,ok:2,ng:0,last:td}, jl1500:{box:1,due:td,seen:1,ok:1,ng:0,last:td}}},
    daily:{a:{date:'',n:0}, b:{date:td,n:2}},
    quiz:{a:{n:0,ok:0}, b:{n:0,ok:0}}, mocks:{a:[], b:[]}, check:{}}));
})();""" % _TODAY_JS,
    "r2": """(function(){
  localStorage.setItem('letsgo.ui.v1', JSON.stringify({v:1, who:'b', jlptLevel:'N2', jlptShowYomi:false, langTrack:'jlpt', opFilter:'all', opTopic:'all', deckIdx:{}, lastHome:null, cockFlags:{a:{},b:{}}}));
})();""",
    "r3": "",
    "g1": """(function(){
  var td = %s;
  localStorage.setItem('letsgo.cfg.v1', JSON.stringify({url:'https://script.google.com/macros/s/FAKE123/exec', token:'', pinHash:'', salt:'s1', remember:false, theme:'auto', pinSet:true}));
  var days = {}; days[td] = {a:{o:1,c:1}};
  localStorage.setItem('letsgo.state.v1', JSON.stringify({rev:3, days:days}));
  localStorage.setItem('letsgo.pending.v1', JSON.stringify([{action:'check', payload:{who:'a', date:td, item:'c', value:true, today:td}}]));
})();""" % _TODAY_JS,
    "pending": """(function(){
  localStorage.setItem('letsgo.cfg.v1', JSON.stringify({url:'https://script.google.com/macros/s/FAKE123/exec', token:'tok1', pinHash:'abc', salt:'s1', remember:true, theme:'auto', pinSet:true}));
  localStorage.setItem('letsgo.state.v1', JSON.stringify({rev:1}));
})();""",
    # ---- v1.9.3: 영구 잠금 플래그·홈 화면 추가 안내·Screen Wake Lock ----
    "lock1": """(function(){
  localStorage.setItem('letsgo.cfg.v1', JSON.stringify({url:'https://script.google.com/macros/s/FAKE123/exec', token:'tok1', pinHash:'abc', salt:'s1', remember:true, theme:'auto', pinSet:true}));
  localStorage.setItem('letsgo.state.v1', JSON.stringify({rev:1}));
  localStorage.setItem('letsgo.locked.v1', '1');
})();""",
    "lock2": """(function(){
  localStorage.setItem('letsgo.cfg.v1', JSON.stringify({url:'https://script.google.com/macros/s/FAKE123/exec', token:'tok1', pinHash:'abc', salt:'s1', remember:true, theme:'auto', pinSet:true}));
  localStorage.setItem('letsgo.state.v1', JSON.stringify({rev:1}));
})();""",
    "lock3": """(function(){
  localStorage.setItem('letsgo.cfg.v1', JSON.stringify({url:'https://script.google.com/macros/s/FAKE123/exec', token:'tok1', pinHash:'abc', salt:'s1', remember:true, theme:'auto', pinSet:true}));
  localStorage.setItem('letsgo.state.v1', JSON.stringify({rev:1}));
})();""",
    "install1": """(function(){
  navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
})();""",
    "install2": """(function(){
  navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
})();""",
    "install3": """(function(){
  window.matchMedia = function (q) { return { matches: String(q || '').indexOf('standalone') >= 0 }; };
})();""",
    "wake1": """(function(){
  var w = { req: 0, rel: 0, type: '', sent: null };
  window.__wl = w;
  navigator.wakeLock = { request: function (t) {
    w.req++; w.type = t;
    var s = { release: function () { w.rel++; } };
    s.addEventListener = function () {};
    w.sent = s;
    return { then: function (cb) { cb(s); return { catch: function () {} }; }, catch: function () {} };
  } };
})();""",
    "wake2": "",
}

for case, seed in RELOAD_SEEDS.items():
    cr = new_ctx()
    run_js_file(cr, ROOT / "tests" / "dom_env.js")
    if seed:
        cr.eval(seed)
    cr.eval(BANK_JS)
    cr.eval(OPIC_BANK_JS)
    cr.eval(APP_JS)
    drain(cr)
    cr.eval("var __CASE = %s;" % json.dumps(case))
    run_js_file(cr, ROOT / "tests" / "reload.test.js")
    all_ok &= report(collect(cr), "재부팅 " + case)

# ---------------------------------------------------------------------------
# 5. 정적 검사
# ---------------------------------------------------------------------------
print("== 5. 정적 검사 ==")
checks = []


def check(cond, name, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})


# 공개 코드·문서에 실명이 없어야 한다 (검사 스크립트에 글자가 남지 않도록 유니코드 사용)
REAL_NAMES = ["\uac00\ud604", "\uad00\ud6c8", "\uae40\uad00\ud6c8"]
targets = [ROOT / "index.html", ROOT / "apps_script.gs", ROOT / "README.md", ROOT / "manifest.json", ROOT / "sw.js", ROOT / "jlpt-bank.js", ROOT / "opic-bank.js"]
targets += sorted((ROOT / "tests").glob("*.js"))
targets.append(ROOT / "tests" / "run_tests.py")
hits = []
for f in targets:
    body = read(f)
    for n in REAL_NAMES:
        if n in body:
            hits.append(f"{f.name}({n})")
check(not hits, "공개 코드·문서·테스트에 실명이 없다", ", ".join(sorted(set(hits))))

# innerHTML 사용 금지
check(HTML.count("innerHTML") == 0, "index.html 이 innerHTML 을 쓰지 않는다", str(HTML.count("innerHTML")))
check("document.createElement" in HTML and "createTextNode" in HTML, "DOM 생성 헬퍼를 쓴다")

# 인증 정보(PIN·토큰)가 URL 쿼리로 새지 않는다 — 모든 동기화 요청은 POST 본문
check(not re.search(r"[?&]pin=|[\\\"']pin=", HTML), "index.html 이 PIN 을 URL 파라미터로 만들지 않는다")
check("token=" not in HTML and "tokenQuery" not in HTML, "index.html 이 토큰을 URL 파라미터로 싣지 않는다")
check("method: 'GET'" not in HTML, "GET fetch 를 쓰지 않는다")
check("jsonp" not in HTML.lower(), "JSONP(GET 스크립트 주입) 폴백을 쓰지 않는다")
check("action: 'auth'" in HTML, "PIN 확인을 POST(auth)로 보낸다")
check("action: 'get_state'" in HTML and "function apiPull()" in HTML and "apiPost(withAuth({ action: 'get_state' }))" in HTML, "첫 조회를 POST(get_state)로 보낸다")
check("setup_key" in HTML and "setupKeyInput" in HTML, "앱이 첫 PIN 설정에 관리자 코드를 함께 보낸다")
check("serviceWorker.register('./sw.js')" in HTML, "서비스워커를 등록한다")
dg = re.search(r"function doGet\(e\)\s*\{(.*?)\n\}", GS, re.S)
check(dg is not None and ".pin" not in dg.group(1) and ".token" not in dg.group(1), "doGet 은 pin·token 쿼리를 읽지 않는다")
check(dg is not None and "loadState_" not in dg.group(1), "doGet 은 상태를 읽지 않는다")
check("action === 'auth'" in GS and "action === 'get_state'" in GS, "서버가 POST auth/get_state 를 처리한다")
check("SETUP_KEY_KEY" in GS and "function issueSetupKey" in GS and "setup_key_not_configured" in GS, "첫 PIN 설정 관리자 코드(fail-closed)")
check("safeEqual_" in GS, "관리자 코드·PIN 비교")
check("MAX_POST_CHARS" in GS, "POST 본문 크기 제한")
check("LockService.getScriptLock" in GS, "서버가 ScriptLock 을 쓴다")
check("MAX_BYTES = 100 * 1024" in GS, "서버 100KB 안전선")
check("PIN_MAX_FAILS = 5" in GS and "PIN_LOCK_MS" in GS, "5회 실패 → 5분 잠금")
check("baseRev" in GS and "conflict" in GS, "rev 충돌 검사")
check("function resetPinLock" in GS and "function restoreStateFromBackup" in GS, "관리자 도구")
check("CHUNK_SIZE = 2500" in GS, "청크 2,500자")

# 외부 의존: Pretendard Variable 웹폰트 링크만 허용 (외부 스크립트·다른 CDN 0건 · 실패 시 시스템 폰트 폴백)
_ext = re.findall(r"<(?:script|link)[^>]+(?:src|href)=[\"'](https?://[^\"']+)", HTML, re.I)
_bad_ext = [u for u in _ext if not (u == "https://cdn.jsdelivr.net" or u.startswith("https://cdn.jsdelivr.net/"))]
check(not _bad_ext and len(_ext) <= 2 and all("cdn.jsdelivr.net" in u for u in _ext), "외부 의존은 Pretendard 폰트 링크뿐(외부 스크립트·다른 CDN 없음)", str(_ext))
check("cdn.jsdelivr.net/gh/orioncactus/pretendard@" in HTML and "\"Pretendard Variable\"" in HTML and "-apple-system" in HTML, "Pretendard Variable 로드 + 시스템 폰트 폴백")
check("@import" not in HTML, "@import 없음")

# PWA 파일
manifest = json.loads(read(ROOT / "manifest.json"))
check(manifest["name"] == "레츠고!" and manifest["display"] == "standalone", "manifest 기본값")
check(all("icon" in i["src"] for i in manifest["icons"]), "manifest 아이콘")
sw = read(ROOT / "sw.js")
check("letsgo-v1.9.4" in sw and "./index.html" in sw, "서비스워커 캐시 버전·자산")
check("./jlpt-bank.js" in sw, "서비스워커가 jlpt-bank.js 를 프리캐시한다")
check("./opic-bank.js" in sw, "서비스워커가 opic-bank.js 를 프리캐시한다")
check('<script src="./jlpt-bank.js"></script>' in HTML, "index.html 이 jlpt-bank.js 를 먼저 읽는다")
check('<script src="./opic-bank.js"></script>' in HTML, "index.html 이 opic-bank.js 를 먼저 읽는다")
check("self.skipWaiting()" in sw and "self.clients.claim()" in sw, "서비스워커 즉시 활성화(skipWaiting·clients.claim)")
check(all(("./assets/mascots/%s-lv%d.png" % (sp, lv)) in sw for sp in ("chestnut", "cat") for lv in (1, 2, 3, 4)), "서비스워커 마스코트 PNG 프리캐시")

# v1.3.1: 연결 진단·정직한 배지 · 모바일 호환 · 다크모드 강제 반전 방지
check('name="color-scheme" content="light dark"' in HTML, "color-scheme meta 명시")
check(':root[data-theme="light"]' in HTML and 'color-scheme: only light' in HTML, "라이트 테마 강제 반전 차단(only light)")
check(':root[data-theme="dark"]' in HTML and 'color-scheme: only dark' in HTML, "다크 테마 명시")
check('forced-color-adjust: none' in HTML and '.mascot-art' in HTML and '.mascot-svg' in HTML, "마스코트 SVG 강제 색상 반전 방지")
check('id="btnTheme"' in HTML and 'function toggleTheme()' in HTML, "헤더 원탭 다크모드 토글")
check("credentials: 'omit'" in HTML, "fetch credentials omit")
check("Core.checkWebAppUrl" in HTML and "id: 'connBadge'" in HTML and "id: 'connErr'" in HTML, "연결 배지·진단 UI")
check("S.lastErr" in HTML and "Core.redactDiag" in HTML, "S.lastErr 진단 상태·비밀값 마스킹")
check("연결 확인 중" in HTML and "연결 실패" in HTML, "배지 상태 문구")
check('v1.3.1' in HTML, "앱 버전 v1.3.1")

# v1.3.2: 마스코트를 진짜 래스터 PNG <img> 로 고정 (Android WebView 강제 다크모드 색 반전 차단)
check("mascot-img" in HTML and "mascot-art png-art" in HTML and "mascotArt(sp, info.stage, worn)" in HTML, "마스코트 PNG <img> 렌더")
check("toDataURL('image/png')" in HTML and "MASCOT_PNG_CACHE" in HTML and "mascotPngKey" in HTML, "캔버스 PNG 합성·캐시")
check("assets/mascots/" in HTML and "mascotBaseSrc" in HTML, "정적 마스코트 PNG 경로")
check("createRadialGradient" in HTML and "#fff7e8" in HTML and "#f4ddbe" in HTML and "#8a6f52" in HTML, "PNG 배지에 크림 배경·테두리 굽기")
check("mascotSvg(sp, stage, worn)" in HTML and ".mascot-art.png-art" in HTML, "canvas 미지원 시 SVG 폴백")
check('v1.3.2' in HTML, "앱 버전 v1.3.2")

# v1.3.3: 어학 탭(오픽·JLPT) 통합 · 자격증 3트랙 · IH 만능 스크립트·60초 타이머 · 파트너 아이콘
check('id="tabOpic" data-tab="opic"' in HTML and '<span>어학</span>' in HTML, "하단 탭 '어학'(data-tab=opic 키 유지)")
check("S.langTrack = t" in HTML and "label: '오픽 (IH)', ic: 'chat'" in HTML and "label: 'JLPT (N2·N1)', ic: 'cap'" in HTML, "어학 탭 세그먼트(오픽·JLPT · 라인 아이콘)")
check("function renderLang" in HTML and "function opicBody" in HTML and "S.langTrack === 'jlpt'" in HTML and "jlptView(today)" in HTML, "어학 탭 JLPT 이동 렌더")
check("var CERT_TRACKS = ['fire', 'acct', 'joju']" in HTML and "function certTrackDefault" in HTML and "function certTrackNow" in HTML, "자격증 탭 3트랙 + JLPT 자동 대체")
check("var TRACKS = ['fire', 'acct', 'jlpt', 'joju']" in HTML and "var TRACKS = ['fire', 'acct', 'jlpt', 'joju']" in GS, "Core·서버 TRACKS 에 jlpt 데이터 키 유지")
check("'오늘의 어학'" in HTML and "오픽 표현 또는 JLPT 공부 한 조각" in HTML, "오늘 탭 체크 라벨(오늘의 어학)")
check("checkRow('o', '오늘의 어학'" in HTML and "checkRow('c', '오늘의 자격증'" in HTML, "오늘 탭 체크 데이터 키 o·c 유지")
check("ihEpisodes: IH_EPISODES" in HTML and "ihRoleplay: IH_ROLEPLAY" in HTML and "function ihScriptCard" in HTML, "IH 만능 스크립트·롤플레이 데이터·카드")
check("만능 에피소드 틀 ' + epN + '종" in HTML and "롤플레이(11~13번) 핵심 패턴 ' + rpN + '종" in HTML and "epN + '틀 · ' + rpN + '패턴" in HTML and "[내 장소/활동]" in HTML, "IH 8틀·6패턴 빈칸 템플릿(동적 라벨)")
check("function opTimerCard" in HTML and "function toggleOpTimer" in HTML and "fmtSec60" in HTML and "IH 권장 분량 도달!" in HTML, "60초 스피킹 타이머")
check("S.opTimer.running" in HTML and "S.opTimer.hit" in HTML, "60초 타이머가 전역 tick 하나로 동작(별도 setInterval 없음)")
check("icons: { a: '🔥', b: '✨' }" in HTML and "icons: { a: '🔥', b: '✨' }" in GS and "function cleanIcon" in HTML and "function cleanIcon_" in GS, "파트너 아이콘 기본값·검증(앱·서버)")
check("ICON_CHOICES" in HTML and "function iconField" in HTML and "id: 'icon' + (w === 'a' ? 'A' : 'B')" in HTML, "설정 프로필 아이콘 추천 칩·직접 입력")
check("function whoIcon(w) { return (S.state.settings.icons && S.state.settings.icons[w])" in HTML, "whoIcon 이 settings.icons 를 따른다")
check('v1.3.3' in HTML, "앱 이력 v1.3.3 유지")

# v1.4.0: 벤치마킹·다이어트·시인성 개편
check('v1.5.0' in HTML, "앱 이력 v1.5.0 유지")
check('--muted: #5B6675' in HTML and '--muted: #94A3B8' in HTML, "본문·보조 대비 WCAG AA 토큰(라이트·다크)")
check('--emBtn: #047857' in HTML and '--emBtn: #34D399' in HTML, "주요 버튼 대비 토큰(라이트·다크)")
check(':focus-visible' in HTML and 'prefers-reduced-motion' in HTML, "키보드 포커스 링·모션 최소화 배려")
check('min-height: 44px' in HTML and '.hm-step button { width: 44px; height: 44px;' in HTML and '.hm-check {' in HTML, "터치 타겟 44px 기준")
check("cls: 'ring'" in HTML and "cls: 'ring-in'" in HTML, "오늘 탭 진행 링(hero) 구조")
check("cls: 'icon-grid'" in HTML and 'grid-template-columns: repeat(4, 1fr)' in HTML, "프로필 아이콘 4×2 그리드(가로 넘침 차단)")
check("id: 'homeRoutineSel'" in HTML and "cls: 'goal-strip'" in HTML, "홈트 루틴 셀렉트·D-day 목표 띠")
check("el('div', { cls: 'flash-foot' }" in HTML and 'id="demoConnect"' in HTML, "플래시카드 발음 버튼 위치·체험 배너 한탭 연결")
check(HTML.count('innerHTML') == 0 and 'cls: \'hide\', id: \'importFile\'' in HTML, "가져오기 파일 입력은 숨김 처리(네이티브 파일칸 노출 제거)")
check('v1.5.0' in read(ROOT / "README.md"), "README v1.5.0 안내")

# v1.5.1: JLPT 이름 동적 반영 · 후리가나(읽기)·예문 · ja-JP TTS · 겨울철 실내 운동 팁
check('v1.5.1' in HTML, "앱 이력 v1.5.1 유지")
check('v1.8.0' in HTML, "앱 이력 v1.8.0 유지")
check('v1.9.0' in HTML and 'letsgo-v1.9.3' in sw, "앱 이력 v1.9.0 유지 · 캐시 버전 v1.9.3")
# v1.9.0: 오늘의 복습 원탭 · 파트너·레벨 기기 기억 · 퀴즈 오답 다시 볼 담기 · JLPT 헤더 컴팩트 + 세트 셀렉트 · 죽은 코드/CSS 정리
check("function todayReviewNext" in HTML and "cls: 'tn-row'" in HTML and "text: '오늘의 복습'" in HTML and "btn('바로가기', 'soft sm tn-go'" in HTML, "v1.9.0 오늘의 복습 원탭 줄(다음 복습 하나)")
check("Core.inList('jlpt', focus) || Object.keys(srs).length > 0" in HTML and "S.opFilter = 'review'" in HTML and "S.cockFlagOnly = true" in HTML, "v1.9.0 오늘의 복습 항목별 이동(JLPT SRS 세션·오픽 다시 볼·조주 헷갈림·소방/회계 다시 볼 카드)")
check("who: S.who, jlptLevel: S.jlptLevel, jlptShowYomi: !!S.jlptShowYomi" in HTML and "if (o.who === 'a' || o.who === 'b') S.who = o.who" in HTML and "S.jlptLevel = lv0; S.jlptMockLevel = lv0" in HTML, "v1.9.0 파트너·JLPT 레벨·후리가나 기기 기억(letsgo.ui.v1)")
check("이 표현 다시 볼에 담기" in HTML and "다시 볼에 담김" in HTML and "markOf(who, q.card.id) === 1" in HTML, "v1.9.0 오픽 퀴즈 오답 → 다시 볼에 담기 원탭")
check("function jlptExamAcc" in HTML and "wrap.appendChild(jlptExamAcc())" in HTML and "id: 'jlptSetSel'" in HTML and "'문항 세트'" in HTML, "v1.9.0 JLPT 헤더 컴팩트 목표 띠 + 시험 정보 실전 도구로 이동 + 세트 셀렉트")
check("setChips" not in HTML and "bar-wrap" not in HTML and ".who-card" not in HTML and ".kv {" not in HTML and "opSessReset" not in HTML and ".badge {" not in HTML, "v1.9.0 죽은 CSS·JS·세트 칩 정리")
check("'aria-pressed': o.v === current ? 'true' : 'false'" in HTML and "'aria-pressed': on ? 'true' : 'false'" in HTML, "v1.9.0 세그먼트·칩 aria-pressed")
check("controllerchange" in HTML and "새 버전이 준비됐어요" in HTML, "v1.9.0 새 서비스워커 준비 안내")
# v1.9.1: 오픈 전 QA 패치 (R1~R4·G1·M1·S1·S2·H1 + 🟡 보강)
check('v1.9.1' in HTML and 'v1.9.2' in HTML and 'v1.9.3' in HTML and 'v1.9.4' in HTML and "v1.9.4 · 2026-12-29" in HTML, "앱 버전 v1.9.4 (v1.9.1·v1.9.2·v1.9.3 이력 유지)")
check("CORE_ASSETS = ['./', './index.html', './jlpt-bank.js', './opic-bank.js', './manifest.json']" in sw and "k.indexOf('letsgo-') === 0" in sw and "if (core) throw err" in sw, "SW v1.9.1: 핵심 자산 프리캐시 실패 시 install 거부 · letsgo- 캐시만 정리")
check("function normalizeJlptStore(raw)" in HTML and "/^jl\\d{1,4}$/.test(id)" in HTML and "Core.normalizeJlptStore(safeJson(localStorage.getItem(LS_JLPT)" in HTML, "R1: JLPT 로컬 저장이 4자리 문항 id(jl1000~jl1500) 보존")
check("function jlptDdayYmd()" in HTML and "ddayText(jlptDdayYmd())" in HTML and "jlpt: '2027-12-05'" in HTML and "jlpt: '2027-12-05'" in GS, "R2: JLPT D-day 설정값 연동 · B 기본 2027-12-05")
check("var DEF_FOCUS = { a: ['acct', 'jlpt'], b: ['joju', 'fire'] };" in HTML and "var DEF_FOCUS = { a: ['acct', 'jlpt'], b: ['joju', 'fire'] };" in GS, "Y1: DEF_FOCUS 확정 매핑(앱·서버)")
check("remember: true, theme: 'auto'" in HTML and "오프라인 학습에도 필요" in HTML and "rememberNote" in HTML, "R3: '이 기기에서 기억' 기본 ON + 오프라인 안내")
check("function mergeJlptStore(baseRaw, incRaw)" in HTML and "jlptStore: jlptStoreNow()" in HTML and "Core.mergeJlptStore(jlptStoreNow(), data.jlptStore)" in HTML, "R4: JSON 내보내기·가져오기에 letsgo.jlpt.v1 포함(안전 병합)")
check("if (S.pending.length) {\n        rebase(res.state);" in HTML, "G1: absorb(res)가 오프라인 대기 큐를 서버 상태로 덮지 않는다")
check("function shuffleReading(opts, ans, seedStr)" in BANK_JS and "shuffleReading(r[4] || [], r[5]" in BANK_JS and "data-opt" in HTML and "보기를 고르면 정답·해설이 열려요" in HTML and "read-verdict" in HTML, "M1: 독해 보기 순서 섞기 + 앞면 보기 선택 → 정답·해설")
check("host !== 'script.google.com' && host !== 'script.googleusercontent.com'" in HTML and "error: 'bad_host'" in HTML and "Google Apps Script 주소(script.google.com)만" in HTML, "S1: 웹앱 주소 허용 호스트 제한")
check("e.parameter && e.parameter.data" not in GS and "error: 'bad_json'" in GS and "POST 본문(JSON)이 필요합니다" in GS, "S2: 서버 doPost 본문 전용(파라미터 폴백 제거)")
check("전산회계 1급 130회 접수 · 01.08(금) 18:00 마감" in HTML and "function acctRegBanner(today)" in HTML and "'원서접수'" in HTML and "ACCT130_REG_FROM = '2027-01-01'" in HTML, "H1: 전산회계 1급 130회 접수 1.1~1.8 18:00 안내 + 오늘 탭 배너 + 원서접수 항목")
check("function rerenderIfDayChanged()" in HTML and "rerenderIfDayChanged();" in HTML and "S.renderedDay" in HTML, "Y2·H4: 자정 통과·복귀 시 날짜 변경 감지해 자동 render")
check("Core.kstYmd(c.created_at)" in HTML and "function kstYmd(iso)" in HTML, "Y3: 응원 created_at 을 KST 날짜로 변환")
check("function storageFail(key, e)" in HTML and "storageFail(LS_JLPT, e)" in HTML and "storageFail(LS_PENDING, e)" in HTML and "navigator.storage.persist" in HTML, "H5·H6: 저장 실패 경고 + storage.persist 요청")
check("pendingNote = (S.pending && S.pending.length) ? ' · 대기 ' + S.pending.length + '건' : ''" in HTML, "인스: 오프라인 대기 건수 상태줄 표시")
check("작동점검(연 1회 이상)" in HTML and "특급 소방안전관리대상물은 반기 1회 이상" in HTML and "특별점검(매월)" not in HTML and "특별점검(화재" not in HTML, "f26: 소방시설 자체점검 구분·주기 정정")
check("근로소득 지급명세서는 다음 해 3월 10일까지 제출" in HTML, "ac13: 연말정산(2월)과 지급명세서 제출(3월 10일) 구분")
check('그 가게는 밤 8시까지 영업한다' in BANK_JS and '밤 9시까지 영업한다' not in BANK_JS, "jl1006: 예문 번역 시각 통일(밤 8시)")
check("https://www.bsjlpt.or.kr/" in HTML and "bsjlpt.or.kr(영남권)" in HTML and "접수 첫날 오전 신청 권장" in HTML, "H7: 영남권 bsjlpt.or.kr 안내 + 접수 첫날 오전 권장")
check("수험표 배정일로 변경 권장" in HTML and "1회 실기 접수 2.2~2.5" in HTML and "jojuDdayNote" in HTML, "H8: 조주기능사 시행기간 첫날 안내")
check("공식 점검 중" in HTML and "(점검 중 안내 확인)" not in HTML and "확인 시점 정상 다운로드" in HTML, "지피: 청해 링크 점검 표시(jlpt.jp 예제만) · PDF 정상")
check("Core.pad(Math.floor(s / 60)) + ':' + Core.pad(s % 60)" in HTML and "00:60" not in HTML, "마누스: 60초 타이머 01:00 표시")
check("min-height: 100dvh" in HTML and "min-height: 100vh" in HTML and ".input, .select, .area, .select.compact { font-size: 16px; }" in HTML, "모바일: 100dvh 폴백 · 입력 글꼴 16px")
check("분 루틴 · Lv.' + lv" in HTML and "초보용 기본 동작" in HTML and "'/' + cnt.total + ' 동작 · '" in HTML, "지피: 홈트 레벨 표기·'0/5 동작' 띄어쓰기")
check("id: 'jlptLevelNote'" in HTML and "보는 레벨만 바꿔요" in HTML, "지피: JLPT 레벨 칩 안내")
check("1,484문항(jl17~jl1500)" in HTML and "1,484문항**을 담습니다" in BANK_JS, "부이: 문항 수 주석 1,484 + 16 = 1,500")
check("bad_host" in HTML and "checkWebAppUrl('https://evil.example.com/macros/s/ABC/exec').ok, false" in read(ROOT / "tests" / "core.test.js"), "S1 테스트: 임의 호스트 거부")
check("'000-0000'" in read(ROOT / "tests" / "core.test.js") and "sampleuser" in read(ROOT / "tests" / "core.test.js") and ("kimg" + "wanhun") not in read(ROOT / "tests" / "core.test.js") and ("95" + "98") not in read(ROOT / "tests" / "run_tests.py"), "Y4: 테스트 금지어 배열 개인 식별 문자열 제거")
check('v1.9.1' in read(ROOT / "README.md"), "README v1.9.1 안내")
# v1.9.2: 오픽 IH 실전 질문 +50개 (총 73개 · 기존 q1~q23 보존 · 파트너 공용 개인정보 0건)
check("v1.9.2: 오픽 IH 기출 빈출 실전 질문 +50개(q24~q73)" in HTML, "v1.9.2 오픽 질문 50개 추가 주석 유지")
check("label: '콤보 ' + qCount('combo')" in HTML and "text: '질문 ' + qAll.length + ' · TTS · 타이머 · 녹음'" in HTML and "text: '질문 ' + qAll.length + '개 중에서 뽑아요." in HTML, "v1.9.2 스피킹 유형 칩 개수·카드 머리 질문 수(DATA.questions.length)")
check('v1.9.2' in read(ROOT / "README.md"), "README v1.9.2 안내")
# v1.9.3: 최종 마무리 패치 — 영구 잠금 플래그 · SW SWR · 마스커블 아이콘 · 홈 화면 추가 안내 · Screen Wake Lock
check("var LS_LOCK = 'letsgo.locked.v1'" in HTML and "function isLockFlagged()" in HTML and "function setLockFlag()" in HTML and "function clearLockFlag()" in HTML and "if (S.pinSet && isLockFlagged()) S.unlocked = false;" in HTML and "setLockFlag(); /* v1.9.3: 껐다 켜도 잠금 화면을 먼저 보여 준다 */" in HTML, "v1.9.3 L: '지금 잠그기' 영구 잠금 플래그(letsgo.locked.v1) — boot 우선 적용 · 정상 해제 시 삭제")
check("clearLockFlag(); /* v1.9.3: 정상 PIN 해제 때만 영구 잠금을 푼다 */" in HTML and "clearLockFlag(); /* 오프라인 정상 PIN 해제 */" in HTML, "v1.9.3 L: 서버·오프라인 PIN 정상 해제 경로에서만 플래그 삭제")
check("var CACHE = 'letsgo-v1.9.4'" in sw and "SWR_FILES = ['./jlpt-bank.js', './opic-bank.js']" in sw and "function isSwrFile(url)" in sw and "e.waitUntil(netNav.catch(function () {}))" in sw and "e.waitUntil(netBank.catch(function () {}))" in sw and "caches.match('./index.html').then" in sw, "v1.9.4 SW: 내비게이션·은행 파일 SWR 유지 · CACHE letsgo-v1.9.4")
check(any(i.get("src") == "icon-512-maskable.png" and i.get("sizes") == "512x512" and i.get("purpose") == "maskable" for i in manifest["icons"]) and any(i.get("purpose") == "any" for i in manifest["icons"]), "v1.9.3 manifest: purpose any 유지 + maskable 512px 항목")
check("./icon-512-maskable.png" in sw and (ROOT / "icon-512-maskable.png").exists(), "v1.9.3 마스커블 512px PNG 존재·프리캐시")
_mw, _mh, _mbpp, _mpx = read_png(ROOT / "icon-512-maskable.png")
def _mp(x, y):
    i = (y * _mw + x) * _mbpp
    return _mpx[i], _mpx[i + 1], _mpx[i + 2], (_mpx[i + 3] if _mbpp == 4 else 255)
_mask_ok = (_mw, _mh) == (512, 512) and _mp(0, 0)[3] == 255 and _mp(511, 511)[3] == 255 and _mp(256, 256)[:3] == (255, 255, 255) and _mp(353, 180)[:3] == (255, 122, 92)
_mask_bg_ok = all(_mp(x, y)[0] < 120 and _mp(x, y)[3] == 255 for (x, y) in [(256, 10), (10, 256), (501, 256), (256, 501), (30, 30), (481, 481)])
check(_mask_ok and _mask_bg_ok, "v1.9.3 마스커블 아이콘: 512×512 불투명 풀블리드 배경 · 로고 중앙 80% 안전 벼 역 안", f"{_mw}x{_mh} bpp{_mbpp}")
check('id="installBanner"' in HTML and 'id="installBannerText"' in HTML and 'id="installBannerGo"' in HTML and 'id="installBannerClose"' in HTML and ".link-btn[hidden] { display: none; }" in HTML, "v1.9.3 홈 화면 추가 한 줄 배너 마크업(+추가 버튼 hidden 표시 차단)")
check("beforeinstallprompt" in HTML and "appinstalled" in HTML and "function paintInstallUI()" in HTML and "function promptInstall()" in HTML and "공유 → 홈 화면에 추가" in HTML and "Chrome ⋮ → 홈 화면에 추가" in HTML and "cardEl('홈 화면에 추가'" in HTML, "v1.9.3 홈 화면 추가 안내: Android beforeinstallprompt · iOS 공유→홈 화면에 추가 · 설정 카드")
check("navigator.wakeLock.request('screen')" in HTML and "function syncWakeLock()" in HTML and "function releaseWakeLock()" in HTML and "function wakeNeeded()" in HTML and "S.jlptTimer && S.jlptTimer.running" in HTML, "v1.9.3 Screen Wake Lock: 홈트·실전·모의고사·스피킹 타이머 중 화면 꺼짐 방지")
check("if (document.hidden) { S.hiddenAt = Date.now(); releaseWakeLock(); return; }" in HTML and "syncWakeLock(); /* v1.9.3: 복귀 시 아직 도는 타이머가 있으면 화면 잠금을 다시 막는다 */" in HTML and "syncWakeLock(); /* v1.9.3: 타이머 작동 중에만 화면 꺼짐 방지 */" in HTML, "v1.9.3 Wake Lock 해제·복귀 재요청(visibilitychange) · render 훅")
check("var LS_INSTALL = 'letsgo.install.v1'" in HTML and "function dismissInstallBanner()" in HTML and "isStandaloneMode()" in HTML, "v1.9.3 홈 화면 추가 배너 닫기 기억(letsgo.install.v1) · standalone 숨김")
check('v1.9.3' in read(ROOT / "README.md"), "README v1.9.3 안내")
check('v1.9.4' in read(ROOT / "README.md"), "README v1.9.4 안내")
check('v1.9.0' in read(ROOT / "README.md"), "README v1.9.0 안내")
check('v1.7.0' in read(ROOT / "README.md"), "README v1.7.0 안내 유지")
check('v1.6.0' in HTML, "v1.6.0 이력 유지")
check('v1.5.1' in read(ROOT / "README.md"), "README v1.5.1 안내 유지")
check('v1.7.0' in read(ROOT / "README.md"), "README v1.7.0 안내")
check('v1.8.0' in read(ROOT / "README.md"), "README v1.8.0 안내")
check("function jlptProgressCard" in HTML and "function jlptProgressFor" in HTML and "function jlptOpenCat" in HTML and "function jlptKnown" in HTML, "v1.8.0 JLPT SRS 자동 진행바(단원별 진도) 렌더·딥링크")
check("외부 학습·실전 목표 체크" in HTML and "SRS 자동" in HTML, "v1.8.0 수동 단원 체크 보존(접힘 보조줄)")
check("spec.srsKnown" in HTML and "알겠음 이상" in HTML, "v1.8.0 오늘 탭 현황판 JLPT SRS 진행률 연동")
check("label: 'N1 · ' + nameOf('a')" in HTML and "label: 'N2 · ' + nameOf('b')" in HTML, "JLPT N1·N2 토글이 설정 프로필 이름을 따른다(A=N1·B=N2)")
check("function jlptDefaultLevel(who) { return who === 'a' ? 'N1' : 'N2'; }" in HTML and "S.jlptLevel = jlptDefaultLevel(v)" in HTML, "파트너 전환 시 기본 레벨 A=N1·B=N2")
check("function jlptHasKanji(c)" in HTML and "showYomi = jlptHasKanji(card)" in HTML and "if (jlptHasKanji(card)) kids.push(el('div', { cls: 'jlpt-yomi'" in HTML, "한자 있는 카드에만 읽기 힌트·읽기 배지 표시")
check("'N2 · 파트너 A'" not in HTML and "'N1 · 파트너 B'" not in HTML, "JLPT 토글에 하드코딩 파트너 A/B 없음")
check("yomi: 'よゆう'" in HTML and "yomi: 'がち'" in HTML and "yomi: 'っぽい'" in HTML and "exYomi:" in HTML, "JLPT 카드 yomi·예문 읽기 데이터")
check("function jlptDeckCard" in HTML and "jlptSpeakBtn(card.yomi, '일본어 발음 듣기')" in HTML and "jlptSpeakBtn(card.jp, '일본어 예문 듣기')" in HTML, "JLPT 카드 ja-JP 발음 버튼")
check("speak(text, 'ja-JP')" in HTML and "u.rate = u.lang === 'ja-JP' ? 0.9 : 0.95" in HTML, "ja-JP TTS 말하기 헬퍼")
check("'data-tts-lang': 'ja-JP'" in HTML, "ja-JP TTS 버튼 표시")
check("S.jlptShowYomi" in HTML and "읽기 힌트" in HTML and "읽기 숨기기" in HTML, "JLPT 앞면 읽기 힌트 토글")
check("겨울철 실내 운동 팁" in HTML and "겨울 루틴 팁" not in HTML and "홈트 A" not in HTML and "홈트 B" not in HTML, "겨울철 실내 운동 팁 아코디언(홈트 A/B 제거)")
check("trow('하체·코어'" in HTML and "trow('유산소'" in HTML and "trow('가볍게'" in HTML and "3~5분" in HTML and "체온" in HTML, "직관적 대체 루틴 이름과 실제 겨울 팁")
check("'파트너 A는 밤톨이" not in HTML, "설정 마스코트 문구의 하드코딩 파트너 A/B 제거")

# v1.5.0: 출시급 디자인 리뉴얼 + 매일 쓰는 사용성 개선
check('--bg: #F6F7F5' in HTML and '--card: #FFFFFF' in HTML and '--bg: #0B0F14' in HTML and '--card: #131A22' in HTML, "v1.5.0 컬러 토큰(포슬린 라이트·옵시디언 다크)")
check('--em: #10B981' in HTML and '--coral: #F06449' in HTML and '--goldInk: #8A5A00' in HTML, "v1.5.0 포인트 컬러(에메랄드·코랄·앰버)")
check('0 1px 2px rgba(15, 23, 42, .04), 0 10px 28px -12px rgba(15, 23, 42, .08)' in HTML and 'inset 0 1px 0 rgba(255, 255, 255, .06)' in HTML, "v1.5.0 다층 소프트 섀도우·다크 하이라이트")
check('font-variant-numeric: tabular-nums' in HTML and 'letter-spacing: -.025em' in HTML, "v1.5.0 타이포그래피(자간·tabular-nums)")
check('backdrop-filter: blur(20px)' in HTML and '-webkit-backdrop-filter: blur(20px)' in HTML, "v1.5.0 프로스티드 글라스 헤더·탭바")
check('stroke-dashoffset' in HTML and "stroke-linecap': 'round'" in HTML and 'function ringSvg(' in HTML, "v1.5.0 둥근 끝 그라데이션 진행 링")
check('var ICONS = {' in HTML and 'function icon(name, size)' in HTML and "class: 'ic-svg'" in HTML, "v1.5.0 인라인 SVG 라인 아이콘 시스템")
check('data-icon="moon"' in HTML and 'id="tabToday" data-tab="today"' in HTML and '<span>오늘</span>' in HTML and '<span>어학</span>' in HTML, "v1.5.0 헤더·탭바 라인 아이콘")
check('[data-theme="dark"] .btn.primary' in HTML and '--onEm' in HTML, "v1.5.0 다크 모드 버튼 글자 대비(--onEm)")
check("cls: 'check-go'" in HTML and "goTab" in HTML and "체크박스·텍스트 탭 = 즉시 체크" in HTML, "v1.5.0 오늘 체크 → 해당 탭 원탭 바로 가기")
check("function attachSwipe(" in HTML and "touchstart" in HTML and "sw-right" in HTML and "sw-left" in HTML and "rotate(" in HTML, "v1.5.0 어학 카드 좌우 스와이프·틸트")
check("function opSessFor(" in HTML and "세션 완료!" in HTML and "이번 세션" in HTML and "op-progress" in HTML, "v1.5.0 어학 세션 진행도·완료 축하")
check("addEventListener('keydown'" in HTML and "opicKeyAct(" in HTML and "certDeckAct(" in HTML, "v1.5.0 키보드 ←/→·Space 카드 조작")
check("var LS_UI = 'letsgo.ui.v1'" in HTML and "function loadUi()" in HTML and "function saveUi()" in HTML, "v1.5.0 기기 로컬 편의 상태(서버 스키마 무변경)")
check("function cockFlags(" in HTML and "헷갈림만" in HTML and "랜덤 섞기" in HTML and "pager-pos" in HTML and "function mockCockCard(" in HTML, "v1.5.0 조주 헷갈림만·랜덤 섞기·이전/다음")
check("지난번 세트·횟수 불러오기" in HTML and "모든 동작 완료 체크" in HTML and "그대로 저장" in HTML and "function recallHomeDraft(" in HTML, "v1.5.0 운동 기록 원탭 불러오기·빠른 완료")
check("navigator.vibrate([140, 70, 140])" in HTML, "v1.5.0 홈트 타이머 완료 진동")


# IH 만능 스크립트는 공개 저장소용 공용 템플릿 — 빈칸 표시는 남고 개인정보는 0건
IH_BLOCK = block(HTML, "var IH_EPISODES = [", "var EXAMS = [")
_ih_banned = ["지역명", "대학교", "회사명", "000-0000", "010-", "sampleuser", "example.ac.kr", "@"]
_ih_hits = [w for w in _ih_banned if w in IH_BLOCK]
check(not _ih_hits, "IH 만능 스크립트·롤플레이에 개인정보 0건(공용 템플릿)", ", ".join(_ih_hits))
_opic_text = read(ROOT / "opic-bank.js")
_opic_hits = [w for w in _ih_banned if w in _opic_text]
check(not _opic_hits, "opic-bank.js 오픽 표현에 개인정보 0건(공용 학습 데이터)", ", ".join(_opic_hits))
check("❌" not in IH_BLOCK and "[내 장소/활동]" in IH_BLOCK and IH_BLOCK.count("demo:") == 14, "IH 템플릿 14종(에피소드 8·롤플레이 6) + 빈칸")
check(IH_BLOCK.count("steps:") == 14 and IH_BLOCK.count("title:") == 14, "IH 템플릿마다 제목·4단계")

# 마스코트 정적 PNG 8장: 원본 SVG 기준으로 생성해 assets/mascots 에 둔다
mascot_problems = []
for _sp in ("chestnut", "cat"):
    for _lv in (1, 2, 3, 4):
        _p = ROOT / "assets" / "mascots" / f"{_sp}-lv{_lv}.png"
        if not _p.exists():
            mascot_problems.append(f"{_p.name} 없음")
            continue
        _w, _h, _bpp, _px = read_png(_p)

        def _at(x, y):
            i = (y * _w + x) * _bpp
            return _px[i], _px[i + 1], _px[i + 2], (_px[i + 3] if _bpp == 4 else 255)

        _bad = []
        if (_w, _h) != (240, 240):
            _bad.append(f"크기 {_w}x{_h}")
        if _bpp == 4 and _at(0, 0)[3] != 0:
            _bad.append("모서리 불투명")
        _r, _g, _b, _a = _at(120, 20)
        if not (_r >= 230 and _g >= 205 and _b >= 165 and _a == 255):
            _bad.append(f"크림 배지색 {_r},{_g},{_b},{_a}")
        _r, _g, _b, _a = _at(120, 6)
        if not (110 <= _r <= 180 and 85 <= _g <= 150 and 55 <= _b <= 120):
            _bad.append(f"테두리색 {_r},{_g},{_b}")
        _dark = 0
        for _y in range(60, 200, 2):
            for _x in range(40, 200, 2):
                _r, _g, _b, _a = _at(_x, _y)
                if _a == 255 and _r < 80 and _g < 80 and _b < 80:
                    _dark += 1
        if _dark < 12:
            _bad.append(f"짙은 눈 픽셀 {_dark}")
        if _bad:
            mascot_problems.append(f"{_p.name}: {', '.join(_bad)}")
check(not mascot_problems, "마스코트 정적 PNG 8장(240×240·크림 배지·테두리·짙은 눈)", "; ".join(mascot_problems))

check((ROOT / "icon-192.png").exists() and (ROOT / "icon-512.png").exists() and (ROOT / "icon-180.png").exists(), "PNG 아이콘 존재")

# 콘텐츠 수량·시험 정보
ctx4 = new_ctx()
ctx4.eval(BANK_JS)
ctx4.eval(OPIC_BANK_JS)
ctx4.eval(DATA_JS)
counts = json.loads(ctx4.eval("JSON.stringify({opic: DATA.opic.length, opicTopics: DATA.opicTopics.length, opicIds: DATA.opic.map(function(c){return c.id;}), opicBank: (typeof OPIC_BANK !== 'undefined' ? OPIC_BANK.items.length : 0), ihEp: DATA.ihEpisodes.length, ihRp: DATA.ihRoleplay.length, fire: DATA.fireCards.length, acct: DATA.acctCards.length, jlpt: DATA.jlptCards.length, jlptBank: DATA.jlptBank.length, jlptN2: DATA.jlptBank.filter(function(c){return c.level==='N2';}).length, jlptN1: DATA.jlptBank.filter(function(c){return c.level==='N1';}).length, n2cat: ['kanji','vocab','grammar','reading'].map(function(k){return DATA.jlptBank.filter(function(c){return c.level==='N2'&&c.cat===k;}).length;}), n1cat: ['kanji','vocab','grammar','reading'].map(function(k){return DATA.jlptBank.filter(function(c){return c.level==='N1'&&c.cat===k;}).length;}), cock: DATA.cock.length, q: DATA.questions.length, exams: DATA.exams.length, listening: DATA.jlptListening.length, checklist: DATA.jlptChecklist.length})"))
check(counts["opic"] == 150 and counts["opicBank"] == 100, "오픽 표현 150개(기존 50 + opic-bank.js 100)", str(counts["opic"]))
check(counts["opicIds"][:50] == ["op%d" % i for i in range(1, 51)] and counts["opicIds"][50] == "op51" and counts["opicIds"][-1] == "op150", "오픽 기존 op1~op50 순서 보존 + op51~op150 추가")
check(counts["opicTopics"] == 8 and counts["ihEp"] == 8 and counts["ihRp"] == 6, "오픽 주제 8개 · IH 에피소드 8틀 · 롤플레이 6패턴", f"topics {counts['opicTopics']} · {counts['ihEp']} · {counts['ihRp']}")
check(counts["fire"] >= 20, "소방 필답 카드 20개 이상", str(counts["fire"]))
check(counts["acct"] >= 15, "회계 카드 15개 이상", str(counts["acct"]))
check(counts["jlpt"] >= 10, "JLPT 카드 10개 이상", str(counts["jlpt"]))
check(counts["jlpt"] == 16, "기존 JLPT 카드 16장 보존", str(counts["jlpt"]))
check(counts["jlptBank"] == 1500, "JLPT 문항 은행 1,500문항(기존 16장 포함)", str(counts["jlptBank"]))
check(counts["jlptN2"] == 798 and counts["jlptN1"] == 702, "JLPT 레벨 분포(N2 798 · N1 702)", f"N2 {counts['jlptN2']} · N1 {counts['jlptN1']}")
check(counts["n2cat"] == [283, 282, 153, 80] and counts["n1cat"] == [250, 240, 142, 70], "JLPT 영역 분포(N2 283/282/153/80 · N1 250/240/142/70)", f"{counts['n2cat']} / {counts['n1cat']}")
check(counts["listening"] >= 8 and counts["checklist"] >= 6, "청해 리소스·체크리스트 데이터", f"{counts['listening']} · {counts['checklist']}")
_bank_ctx = new_ctx()
_bank_ctx.eval(BANK_JS)
_bank_info = json.loads(_bank_ctx.eval("""JSON.stringify({
  n: JLPT_BANK.items.length,
  ids: JLPT_BANK.items.map(function(c){return c.id;}),
  first: JLPT_BANK.items[0].id,
  last: JLPT_BANK.items[JLPT_BANK.items.length-1].id,
  legacy: JLPT_BANK.items.filter(function(c){return /^jl([1-9]|1[0-6])$/.test(c.id);}).length,
  newCount: JLPT_BANK.items.filter(function(c){return Number(c.id.slice(2)) >= 447;}).length,
  v18Count: JLPT_BANK.items.filter(function(c){var n=Number(c.id.slice(2));return n>=1001&&n<=1500;}).length,
  v18N2: ['kanji','vocab','grammar','reading'].map(function(k){return JLPT_BANK.items.filter(function(c){var n=Number(c.id.slice(2));return n>=1001&&n<=1250&&c.level==='N2'&&c.cat===k;}).length;}),
  v18N1: ['kanji','vocab','grammar','reading'].map(function(k){return JLPT_BANK.items.filter(function(c){var n=Number(c.id.slice(2));return n>=1251&&n<=1500&&c.level==='N1'&&c.cat===k;}).length;}),
  old1000: JLPT_BANK.items.filter(function(c){var n=Number(c.id.slice(2));return n>=17&&n<=1000;}).length,
  version: JLPT_BANK.version,
  emptyYomi: JLPT_BANK.items.filter(function(c){return c.cat!=='reading' && !c.yomi;}).length,
  badYomi: JLPT_BANK.items.filter(function(c){return c.cat!=='reading' && !/^[\u3041-\u3096\u30fc]+$/.test(c.yomi||'');}).length,
  badEx: JLPT_BANK.items.filter(function(c){return c.cat!=='reading' && !/^[\u3041-\u3096\u30fc\s、]+$/.test(c.exYomi||'');}).length,
  qDup: (function(){var s={},d=0;JLPT_BANK.items.forEach(function(c){if(c.cat==='reading')return;var k=c.level+'|'+c.cat+'|'+c.q;if(s[k])d++;s[k]=1;});return d;})(),
  qGlobalDup: (function(){var s={},d=0;JLPT_BANK.items.forEach(function(c){if(c.cat==='reading')return;var k=c.q;if(s[k])d++;s[k]=1;});return d;})(),
  formDup: (function(){var s={},d=0;JLPT_BANK.items.forEach(function(c){if(c.cat!=='grammar')return;var k=c.level+'|'+c.form;if(s[k])d++;s[k]=1;});return d;})(),
  badBlank: JLPT_BANK.items.filter(function(c){return c.cat==='grammar' && (c.blank.indexOf('（　）')<0 || c.blank.replace('（　）', c.form)!==c.jp);}).length,
  badReading: JLPT_BANK.items.filter(function(c){return c.cat==='reading' && (c.opts.length!==4 || new Set(c.opts).size!==4 || c.ans<0 || c.ans>3 || c.a!==c.opts[c.ans]);}).length,
  svcSeq: JLPT_BANK.items.every(function(c,i){var n=Number(c.id.slice(2));return n===i+17;}),
  oldRange: JLPT_BANK.items.filter(function(c){var n=Number(c.id.slice(2));return n>=17 && n<=446;}).length
})"""))
check(_bank_info["n"] == 1484 and _bank_info["first"] == "jl17" and _bank_info["last"] == "jl1500" and _bank_info["legacy"] == 0, "jlpt-bank.js 1,484문항 · jl17~jl1500 · jl1~16 미중복", f"{_bank_info['n']} ({_bank_info['first']}~{_bank_info['last']})")
check(_bank_info["newCount"] == 1054 and _bank_info["oldRange"] == 430 and _bank_info["svcSeq"] and _bank_info["version"] == "v1.8.0", "v1.8.0 새 문항 1,054개(누적) · 기존 jl17~jl446 보존 · 번호 연속", f"new {_bank_info['newCount']} · old {_bank_info['oldRange']}")
check(_bank_info["v18Count"] == 500 and _bank_info["old1000"] == 984, "v1.8.0 jl1001~jl1500 500문항 추가 · 기존 jl17~jl1000 984문항 보존", f"new {_bank_info['v18Count']} · old {_bank_info['old1000']}")
check(_bank_info["v18N2"] == [90, 90, 45, 25] and _bank_info["v18N1"] == [90, 90, 45, 25], "v1.8.0 영역 분포(N2·N1 각 한자 90·어휘 90·문법 45·독해 25)", f"{_bank_info['v18N2']} / {_bank_info['v18N1']}")
check(len(set(_bank_info["ids"])) == len(_bank_info["ids"]), "jlpt-bank.js id 중복 없음")
check(_bank_info["qDup"] == 0 and _bank_info["qGlobalDup"] == 0, "jlpt-bank.js 문제 중복 0(레벨·영역별·전체 단어)", f"{_bank_info['qDup']} / {_bank_info['qGlobalDup']}")
check(_bank_info["formDup"] == 0 and _bank_info["badBlank"] == 0, "jlpt-bank.js 문법 form 중복 0 · 빈칸 복원 일치", f"{_bank_info['formDup']} / {_bank_info['badBlank']}")
check(_bank_info["badReading"] == 0, "jlpt-bank.js 독해 보기 4개 고유 · 정답 index·a 일치", str(_bank_info["badReading"]))
check(_bank_info["emptyYomi"] == 0 and _bank_info["badYomi"] == 0, "jlpt-bank.js 모든 한자·어휘·문법에 히라가나 yomi", str(_bank_info["badYomi"]))
check(_bank_info["badEx"] == 0, "jlpt-bank.js 모든 예문 읽기(exYomi)가 히라가나+공백+、", str(_bank_info["badEx"]))
check(counts["cock"] == 40, "조주기능사 40종", str(counts["cock"]))
check(counts["q"] == 73, "스피킹 질문 73개(q1~q23 + v1.9.2 50개)", str(counts["q"]))
_q_info = json.loads(ctx4.eval("""JSON.stringify({
  ids: DATA.questions.map(function(q){return q.id;}),
  combo: DATA.questions.filter(function(q){return q.type==='combo';}).length,
  surprise: DATA.questions.filter(function(q){return q.type==='surprise';}).length,
  rp: DATA.questions.filter(function(q){return q.type==='rp';}).length,
  dup: (function(){var s={},d=0;DATA.questions.forEach(function(q){if(s[q.en])d++;s[q.en]=1;});return d;})(),
  bad: DATA.questions.filter(function(q){return !q.en || !q.ko || !q.tip || !/^q\\d+$/.test(q.id);}).length
})"""))
check(_q_info["combo"] == 36 and _q_info["surprise"] == 20 and _q_info["rp"] == 17 and _q_info["dup"] == 0 and _q_info["bad"] == 0, "v1.9.2 오픽 질문 유형 분포(콤보 36 · 돌발 20 · 롤플레이 17) · 문장 중복 0", f"{_q_info['combo']}/{_q_info['surprise']}/{_q_info['rp']} · dup {_q_info['dup']}")
check(_q_info["ids"] == ["q%d" % i for i in range(1, 74)], "v1.9.2 오픽 질문 id q1~q73 순서")
_QB = block(HTML, "var QUESTIONS = [", "].map(function (r, i) { return { id: 'q' + (i + 1), type: r[0], en: r[1], ko: r[2], tip: r[3] }; });")
_q_banned = _ih_banned + ["Pohang", "\ud3ec\ud5a5", "Seoul", "\uc11c\uc6b8", "Busan", "\ubd80\uc0b0", "Daegu", "\ub300\uad6c", "Incheon", "\uc778\ucc9c", "Jeju", "\uc81c\uc8fc"]
_q_hits = [w for w in _q_banned if w in _QB]
check(not _q_hits, "v1.9.2 오픽 실전 질문 73개 개인정보 0건(이름·도시·연락처 없음)", ", ".join(_q_hits))

check("2027" in HTML and "4.18" in HTML and "11.14" in HTML, "2027 소방 필답 일정 반영")
check("미발표" in HTML, "JLAP 2027 미발표 표기".replace("JLAP", "JLPT"))
check("표준 레시피" in HTML and "7분" in HTML, "조주 표준 레시피·7분 기준")
check("Boulevardier" in HTML, "조주 40번 불바디에")

# v1.9.4: JLPT 세부 카테고리 1차 세분화 (1,500문항 전부 sub · 2단 필터 칩 · 배지 · 퀴즈 연동 · 공식 대문제 표)
check("v1.9.4 · 2026-12-29" in HTML and "var CACHE = 'letsgo-v1.9.4'" in sw and "CACHE letsgo-v1.9.4" in sw, "v1.9.4 버전 표기·서비스워커 캐시 letsgo-v1.9.4")
check("var __JLPT_SUBCAT = {" in BANK_JS and "k_noun: [" in BANK_JS and "v_adv: [" in BANK_JS and "g_mod: [" in BANK_JS and "r_claim: [" in BANK_JS and "'jl1500'" in BANK_JS, "jlpt-bank.js 끝 __JLPT_SUBCAT 매핑표(18종 세부 코드)")
check("var JLPT_SUBCATS = {" in HTML and "jlptSubcats: JLPT_SUBCATS" in HTML and "__JLPT_SUBCAT[code]" in HTML and "JLPT_BANK_ITEMS[i].sub = byId" in HTML, "DATA 가 __JLPT_SUBCAT 를 읽어 1,500문항 sub 부여 · jlptSubcats 노출")
check("function jlptSubList(cat)" in HTML and "function jlptSubOf(c)" in HTML and "function jlptSubLabel(cat, sub)" in HTML and "function jlptSubCounts(level, cat)" in HTML and "function jlptSubValid(cat, sub)" in HTML, "JLPT 세부 카테고리 헬퍼(목록·라벨·건수·검증)")
check("id: 'jlptSubRow'" in HTML and "label: '전체 (' + scInfo.total + ')'" in HTML and "chipRow(subItems, S.jlptSubcat" in HTML and "id: 'jlptSubNote'" in HTML and "2단 필터 · " in HTML, "v1.9.4 2단 세부 필터 칩(전체 (N) + 각 건수, 가로 스크롤 chipRow)")
check("function jlptSubBadge(card)" in HTML and "function jlptSubLine(card, sub)" in HTML and "jlptSubLine(card, sub)" in HTML and ".sub-badge {" in HTML and "'data-sub': sub" in HTML, "v1.9.4 카드 앞·뒷면 세부 태그 배지(.sub-badge·data-sub)")
check("function jlptQuizPool(kind)" in HTML and "Core.jlptQuizQuestion(jlptQuizPool(kind), kind, S.jlptLevel)" in HTML and "function jlptQuizSubNote()" in HTML and "지금 필터: " in HTML, "v1.9.4 4지선다 퀴즈 세부 카테고리 연동(퀴즈 풀 = 영역·세부 필터)")
check("function jlptQtypeTable()" in HTML and "id: 'jlptQtypeTable'" in HTML and "문장 만들기(★)" in HTML and "N2만 표기·단어형성, N1만 장문" in HTML and "다음 단계(2차)" in HTML and ".qtype-table {" in HTML, "v1.9.4 N1 vs N2 공식 대문제 미니 표(시험 정보 아코디언 안)")
check("S.jlptSubcat = 'all'" in HTML and "S.jlptCat === 'all' ? 'all' : jlptSubValid(S.jlptCat, S.jlptSubcat)" in HTML, "v1.9.4 영역·레벨 전환 시 세부 필터 초기화")
check("JLPT 세부 카테고리: 1,500문항 전부 sub 보유" in read(ROOT / "tests" / "core.test.js") and "__JLPT_SUBCAT 매핑표: 1,500 id 누락·중복 0" in read(ROOT / "tests" / "core.test.js"), "v1.9.4 세부 분류 정합성 테스트 추가")
check("JLPT 2단 세부 필터" in read(ROOT / "tests" / "dom.test.js") and "JLPT 세부 태그 배지" in read(ROOT / "tests" / "dom.test.js") and "JLPT 4지선다 세부 연동" in read(ROOT / "tests" / "dom.test.js") and "N1 vs N2 공식 대문제 미니 표" in read(ROOT / "tests" / "dom.test.js"), "v1.9.4 DOM 테스트 추가(2단 필터·배지·퀴즈·대문제 표)")
# README 품질
rm = read(ROOT / "README.md")
for key in ["Apps Script", "PIN", "100KB", "테스트", "Q-net", "한국세무사회", "삼일회계법인", "조주기능사"]:
    check(key in rm, f"README 에 '{key}' 안내")

for c in checks:
    print(("  ✓ " if c["ok"] else "  ✗ ") + c["name"] + (("  → " + c["detail"]) if (not c["ok"] and c["detail"]) else ""))
failed_checks = [c for c in checks if not c["ok"]]
print(f"\n정적 검사: {len(checks) - len(failed_checks)}/{len(checks)} 통과\n")
all_ok &= not failed_checks

print("=" * 60)
print("전체 통과 ✓" if all_ok else "실패한 검사가 있습니다 ✗")
sys.exit(0 if all_ok else 1)
