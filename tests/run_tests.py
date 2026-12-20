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
import sys

try:
    import quickjs
except ImportError:
    print("quickjs 패키지가 필요합니다:  pip install quickjs")
    sys.exit(2)

ROOT = pathlib.Path(__file__).resolve().parents[1]


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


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

# ---------------------------------------------------------------------------
# 2. Core + DATA
# ---------------------------------------------------------------------------
print("\n== 2. Core · DATA 테스트 ==")
ctx = new_ctx()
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
ctx3.eval(APP_JS)
drain(ctx3)
run_js_file(ctx3, ROOT / "tests" / "dom.test.js")
all_ok &= report(collect(ctx3), "DOM")

# ---------------------------------------------------------------------------
# 5. 정적 검사
# ---------------------------------------------------------------------------
print("== 5. 정적 검사 ==")
checks = []


def check(cond, name, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})


# 공개 코드·문서에 실명이 없어야 한다 (검사 스크립트에 글자가 남지 않도록 유니코드 사용)
REAL_NAMES = ["\uac00\ud604", "\uad00\ud6c8", "\uae40\uad00\ud6c8"]
targets = [ROOT / "index.html", ROOT / "apps_script.gs", ROOT / "README.md", ROOT / "manifest.json", ROOT / "sw.js"]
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

# 외부 CDN·폰트 의존 없음
external = re.findall(r"<(?:script|link)[^>]+(?:src|href)=[\"']https?://", HTML, re.I)
check(not external, "외부 CDN/폰트 의존 없음", str(external))
check("@import" not in HTML, "@import 없음")

# PWA 파일
manifest = json.loads(read(ROOT / "manifest.json"))
check(manifest["name"] == "레츠고!" and manifest["display"] == "standalone", "manifest 기본값")
check(all("icon" in i["src"] for i in manifest["icons"]), "manifest 아이콘")
sw = read(ROOT / "sw.js")
check("letsgo-v1.3.1" in sw and "./index.html" in sw, "서비스워커 캐시 버전·자산")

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

check((ROOT / "icon-192.png").exists() and (ROOT / "icon-512.png").exists() and (ROOT / "icon-180.png").exists(), "PNG 아이콘 존재")

# 콘텐츠 수량·시험 정보
ctx4 = new_ctx()
ctx4.eval(DATA_JS)
counts = json.loads(ctx4.eval("JSON.stringify({opic: DATA.opic.length, fire: DATA.fireCards.length, acct: DATA.acctCards.length, jlpt: DATA.jlptCards.length, cock: DATA.cock.length, q: DATA.questions.length, exams: DATA.exams.length})"))
check(counts["opic"] >= 40, "오픽 표현 40개 이상", str(counts["opic"]))
check(counts["fire"] >= 20, "소방 필답 카드 20개 이상", str(counts["fire"]))
check(counts["acct"] >= 15, "회계 카드 15개 이상", str(counts["acct"]))
check(counts["jlpt"] >= 10, "JLPT 카드 10개 이상", str(counts["jlpt"]))
check(counts["cock"] == 40, "조주기능사 40종", str(counts["cock"]))
check(counts["q"] >= 15, "스피킹 질문 15개 이상", str(counts["q"]))

check("2027" in HTML and "4.18" in HTML and "11.14" in HTML, "2027 소방 필답 일정 반영")
check("미발표" in HTML, "JLAP 2027 미발표 표기".replace("JLAP", "JLPT"))
check("표준 레시피" in HTML and "7분" in HTML, "조주 표준 레시피·7분 기준")
check("Boulevardier" in HTML, "조주 40번 불바디에")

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
