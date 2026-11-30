"""소드리아 타이틀 시작 화면 — 실제 브라우저(Playwright)로 동작을 확인합니다.

2026-11-28 — '새 게임'·'불러오기'를 하나로 합친 **로그인** 버튼과,
그 아래 작은 **설정 · 조작 안내** 두 칸 버튼으로 바뀐 타이틀 메뉴의 회귀 테스트.
· 로그인: 로그인 전 로그인 카드 / 로그인 후 캐릭터 선택(이어하기 배지)
· 로그인 버튼이 설정·조작 안내보다 확실히 크고(주인공 버튼) 겹치지 않는지
  데스크톱 1280×800 · 1920×1080 · 아이폰 390×844(세로) · 844×390(가로)에서 확인합니다.
· 그림에 그려져 있던 정적 메뉴와 겹쳐 보이지 않는지(글자 중복 없음),
  '← 타이틀로'로 돌아오는지, 새로고침해도 세션이 살아 있으면
  바로 입장하지 않고 '로그인 = 이어하기'로 이어지는지 확인합니다.

준비물 · 실행은 test/e2e-keyboard.py와 같습니다.
  python3 test/e2e-title.py
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

deps = os.environ.get("BROWSER_DEPS_DIR", "/workspace/.local/lib/browser-deps")
if deps and os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
if "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    cache = os.path.expanduser("~/.cache/ms-playwright")
    if os.path.isdir(cache):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = int(os.environ.get("E2E_TITLE_PORT", "3413"))
BASE = "http://127.0.0.1:%d" % PORT

# 데스크톱 두 가지 + 아이폰 세로·가로 — 로그인 버튼이 겹치거나 잘리지 않아야 하는 화면
VIEWPORTS = [
    ("데스크톱 1280×800", 1280, 800),
    ("데스크톱 1920×1080", 1920, 1080),
    ("아이폰 390×844", 390, 844),
    ("아이폰 가로 844×390", 844, 390),
]


def node_bin():
    env_bin = os.environ.get("NODE_BIN")
    if env_bin and os.path.exists(env_bin):
        return env_bin
    found = shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/tools/node20/bin/node",):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-title-"), "game.json")
    env = dict(os.environ)
    env.update({"PORT": str(PORT), "DATA_FILE": data, "STORE_FLUSH_MS": "150"})
    proc = subprocess.Popen([node_bin(), "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버가 일찍 종료됐습니다 (port %d)" % PORT)
            time.sleep(0.25)
    proc.terminate()
    raise SystemExit("서버가 20초 안에 응답하지 않았습니다")


class Checker:
    def __init__(self):
        self.rows = []

    def check(self, name, cond, detail=""):
        self.rows.append({"name": name, "pass": bool(cond), "detail": detail})
        print(("  ✓ " if cond else "  ✗ ") + name + (" — " + detail if detail else ""))
        return bool(cond)

    def summary(self):
        failed = [r for r in self.rows if not r["pass"]]
        print("\n" + ("실패 %d건" % len(failed) if failed else "전체 통과") +
              " (%d개 확인)" % len(self.rows))
        return 0 if not failed else 1


def visible(page, selector):
    return page.eval_on_selector(selector, "el => !!(el.offsetWidth || el.offsetHeight)")


def boxes(page):
    return page.evaluate("""() => {
        const q = (s) => {
          const el = document.querySelector(s);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
        };
        return { hero: q('#title-login'), settings: q('#title-settings'), help: q('#title-help'),
                 note: q('#start .title-note'), menu: q('#start .title-menu') };
    }""")


def overlaps(a, b):
    if not a or not b:
        return True
    return (min(a["right"], b["right"]) - max(a["x"], b["x"]) > 0.5 and
            min(a["bottom"], b["bottom"]) - max(a["y"], b["y"]) > 0.5)


def inside(r, vw, vh):
    if not r:
        return False
    return (r["x"] >= -0.5 and r["y"] >= -0.5 and
            r["right"] <= vw + 0.5 and r["bottom"] <= vh + 0.5 and
            r["w"] > 0 and r["h"] > 0)


def label_font(page, selector):
    return page.eval_on_selector(
        selector, "el => parseFloat(getComputedStyle(el).fontSize)")


def main():
    ck = Checker()
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append("console:" + m.text)
                    if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.wait_for_timeout(1400)

            # ① 타이틀 메뉴 — 로그인 하나 + 작은 설정·조작 안내, 로그인 카드는 닫혀 있음
            labels = page.eval_on_selector_all(
                "#start .tm-btn .tm-label", "els => els.map(e => e.textContent.trim())")
            ck.check("타이틀 메뉴 — 로그인 · 설정 · 조작 안내", labels == ["로그인", "설정", "조작 안내"],
                     " · ".join(labels))
            old = page.eval_on_selector_all(
                "#title-new, #title-load", "els => els.length")
            ck.check("옛 '새 게임'·'불러오기' 버튼은 사라짐", old == 0, "남은 버튼 %d개" % old)
            ck.check("처음에는 로그인 카드가 닫혀 있음", not visible(page, "#login-id"),
                     "auth-open=%s" % page.eval_on_selector(
                         "#start", "el => el.classList.contains('auth-open')"))
            ck.check("로그인 버튼에 검 문장(마름모 금테)이 보임",
                     visible(page, "#title-login .tm-crest"),
                     page.eval_on_selector("#title-login .tm-hero-sub", "el => el.textContent.trim()"))

            # ② 화면 네 가지 — 로그인은 크고, 설정·조작 안내는 작고, 겹침·잘림 없음
            for name, vw, vh in VIEWPORTS:
                page.set_viewport_size({"width": vw, "height": vh})
                page.wait_for_timeout(320)
                b = boxes(page)
                hero, st, hp, note = b["hero"], b["settings"], b["help"], b["note"]
                if not all((hero, st, hp, note)):
                    ck.check("%s — 메뉴 요소" % name, False, "요소를 찾지 못했습니다")
                    continue
                clear = all(inside(r, vw, vh) for r in (hero, st, hp, note))
                gap_ok = (not overlaps(hero, st) and not overlaps(hero, hp) and
                          not overlaps(st, hp) and not overlaps(note, st) and
                          not overlaps(note, hp))
                ck.check("%s — 로그인·설정·조작 안내 겹침·잘림 없음" % name,
                         clear and gap_ok,
                         "로그인 %.0f×%.0f · 설정 %.0f×%.0f · 안내 %.0f×%.0f · 메모 y=%.0f" %
                         (hero["w"], hero["h"], st["w"], st["h"], hp["w"], hp["h"],
                          note["bottom"]))
                hero_big = (hero["h"] >= st["h"] * 1.7 and hero["w"] >= st["w"] * 1.6 and
                            hero["h"] >= hp["h"] * 1.7)
                ck.check("%s — 로그인이 설정·조작 안내보다 확실히 큼" % name,
                         hero_big,
                         "높이 %.0f vs %.0f/%.0f · 너비 %.0f vs %.0f/%.0f (%.1f배)" %
                         (hero["h"], st["h"], hp["h"], hero["w"], st["w"], hp["w"],
                          hero["w"] / max(st["w"], 1)))
                same_row = abs(st["y"] - hp["y"]) < 2.5 and hp["x"] >= st["right"] - 1.5
                ck.check("%s — 설정·조작 안내가 한 줄 두 칸" % name, same_row,
                         "y %.1f/%.1f · x %.0f/%.0f" % (st["y"], hp["y"], st["x"], hp["x"]))

            hero_lbl = label_font(page, "#title-login .tm-label")
            small_lbl = label_font(page, "#title-settings .tm-label")
            ck.check("로그인 글씨가 설정 글씨보다 큼", hero_lbl >= small_lbl * 1.7,
                     "%.1fpx vs %.1fpx (%.1f배)" % (hero_lbl, small_lbl, hero_lbl / small_lbl))

            # ③ 다시 데스크톱으로 — 배경 그림을 실제로 받아 왔는지(깨진 이미지 아님)
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(320)
            bg = page.evaluate(
                "() => { const s = getComputedStyle(document.querySelector('#start .title-bg'));"
                " return s.backgroundImage; }")
            ck.check("일러스트 배경이 적용됨", "title-bg" in bg, bg[:90])

            # ④ 로그인 → 로그인 카드
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=10000)
            kicker = page.eval_on_selector("#title-card-kicker", "el => el.textContent.trim()")
            ck.check("로그인 → 로그인 카드", visible(page, "#login-form") and
                     not visible(page, "#signup-id") and "로그인" in kicker,
                     "kicker=%s" % kicker)

            # ⑤ ← 타이틀로 — 카드가 닫히고 메뉴가 다시 눌리는 상태
            page.click("#title-back")
            page.wait_for_timeout(350)
            ck.check("'← 타이틀로' → 카드 닫힘", (not visible(page, "#login-id")) and
                     page.eval_on_selector("#title-login", "el => el.offsetHeight > 0"),
                     "메뉴 복귀")

            # ⑥ 로그인 카드 안 '처음이신가요? 계정 만들기' → 회원가입 카드
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=10000)
            page.click("#to-signup")
            page.wait_for_selector("#signup-id", state="visible", timeout=10000)
            kicker2 = page.eval_on_selector("#title-card-kicker", "el => el.textContent.trim()")
            ck.check("로그인 카드 → '계정 만들기'로 회원가입 전환",
                     visible(page, "#signup-form") and "계정 만들기" in kicker2,
                     "kicker=%s" % kicker2)
            page.click("#to-login")
            page.wait_for_timeout(250)
            ck.check("'이미 계정이 있습니다' → 로그인 카드로 복귀",
                     visible(page, "#login-form") and
                     "로그인" == page.eval_on_selector(
                         "#title-card-kicker", "el => el.textContent.trim()"), "")

            # ⑦ Esc — 카드 닫기
            page.keyboard.press("Escape")
            page.wait_for_timeout(350)
            ck.check("Esc → 타이틀 메뉴로", not visible(page, "#signup-id"), "")

            # ⑧ 설정 — 타이틀에서 바로 열리고 토글이 보임
            page.click("#title-settings")
            page.wait_for_timeout(450)
            ck.check("'설정' → 설정 창", visible(page, "#sheet-settings") and visible(page, "#tgl-bgm"),
                     "BGM·SFX·타격 이펙트")
            ck.check("타이틀 설정에는 캐릭터 바꾸기·로그아웃이 숨겨짐",
                     not visible(page, "#sheet-settings-actions"), "")
            page.click("#sheet-settings .sheet-close")
            page.wait_for_timeout(300)

            # ⑨ 조작 안내 — 2026-11-30: 이동은 클릭(탭) 하나 · 조이스틱·WASD 걷기 안내는 없음
            page.click("#title-help")
            page.wait_for_timeout(400)
            help_text = page.eval_on_selector("#sheet-help", "el => el.innerText")
            ok_help = (visible(page, "#sheet-help")
                       and all(k in help_text for k in ("클릭", "Esc"))
                       and "조이스틱이 생깁니다" not in help_text
                       and "키보드로 직접 걷기" not in help_text)
            ck.check("'조작 안내' → 조작 안내 창 (클릭·탭 이동)", ok_help,
                     help_text.split("\n")[1][:40] if ok_help else "")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            ck.check("Esc → 조작 안내 닫힘", not visible(page, "#sheet-help"), "")

            # ⑩ 로그인 → 계정 만들기 → 캐릭터 → 마을
            cid = "tb%d" % int(time.time() % 100000)  # 아이디는 최대 12자
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=10000)
            page.click("#to-signup")
            page.wait_for_selector("#signup-id", state="visible", timeout=10000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "titlecheck123")
            page.fill("#signup-pw2", "titlecheck123")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=10000)
            # 2026-11-28 — 성별 카드 미리보기가 남/여 검사 일러스트인지(로드 완료·비율 유지)
            page.wait_for_function(
                "() => ['preview-female', 'preview-male'].every(id => {"
                " const i = document.getElementById(id);"
                " return i && i.complete && i.naturalWidth > 0; })",
                timeout=10000)
            arts = page.eval_on_selector_all(
                "#preview-female, #preview-male",
                "els => els.map(e => ({ src: e.currentSrc.split('/').pop(), nw: e.naturalWidth,"
                " nh: e.naturalHeight, fit: getComputedStyle(e).objectFit }))")
            art_ok = (len(arts) == 2
                      and sorted(a["src"] for a in arts) == ["select-female.png", "select-male.png"]
                      and all(a["nw"] == 560 and a["nh"] == 740 for a in arts)
                      and all(a["fit"] == "contain" for a in arts))
            ck.check("캐릭터 만들기 미리보기 — 남/여 검사 일러스트", art_ok,
                     " · ".join("%s %dx%d %s" % (a["src"], a["nw"], a["nh"], a["fit"]) for a in arts))
            page.fill("#char-name", "타이틀검사")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1200)
            ck.check("새 계정 → 캐릭터 → 마을 입장", not visible(page, "#start"), "")

            # ⑪ 새로고침 — 세션이 살아 있으면 바로 입장하지 않고 타이틀 + '이어하기'
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.wait_for_timeout(1600)
            badge_visible = visible(page, "#title-login-badge")
            sub = page.eval_on_selector("#title-login-sub", "el => el.textContent.trim()")
            account = page.eval_on_selector("#title-account", "el => el.textContent")
            hud_shown = visible(page, "#hud")
            ck.check("새로고침 → 타이틀에 남고 '이어하기' 표시",
                     badge_visible and cid in account and not hud_shown,
                     "배지=%s · hud=%s · %s" % (badge_visible, hud_shown, account.strip()))
            ck.check("로그인 버튼 설명이 '이어하기'로 바뀜", "이어" in sub, sub)

            # ⑫ 이어하기 → 로그인 없이 캐릭터 선택
            page.click("#title-login")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            chars = page.eval_on_selector_all("#char-grid .cs-card, #char-grid > *", "els => els.length")
            ck.check("'이어하기' → 캐릭터 선택 화면", chars >= 1 and not visible(page, "#login-id"),
                     "캐릭터 %d개" % chars)

            ck.check("콘솔 페이지 오류 없음", not errors, "; ".join(errors[:3]))
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()

    return ck.summary()


if __name__ == "__main__":
    sys.exit(main())
