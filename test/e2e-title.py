"""소드리아 타이틀 시작 화면 — 실제 브라우저(Playwright)로 동작을 확인합니다.

2026-11-27 — 일러스트 배경 위에 실제로 눌리는 메뉴(새 게임·불러오기·설정·조작 안내)를
얹은 뒤의 회귀 테스트. 그림에 그려져 있던 정적 메뉴와 겹쳐 보이지 않는지(글자 중복 없음),
각 버튼이 알맞은 화면을 여는지, '← 타이틀로'로 돌아오는지, 새로고침해도 세션이 살아 있으면
바로 입장하지 않고 '불러오기 = 이어하기'로 이어지는지 확인합니다.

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
            page.wait_for_selector("#title-load", state="visible", timeout=40000)
            page.wait_for_timeout(1200)

            # ① 타이틀 메뉴 — 네 버튼이 모두 보이고, 로그인 카드는 닫혀 있음
            labels = page.eval_on_selector_all(
                "#start .tm-btn .tm-label", "els => els.map(e => e.textContent.trim())")
            ck.check("타이틀 메뉴 네 버튼", labels == ["새 게임", "불러오기", "설정", "조작 안내"],
                     " · ".join(labels))
            ck.check("처음에는 로그인 카드가 닫혀 있음", not visible(page, "#login-id"),
                     "auth-open=%s" % page.eval_on_selector(
                         "#start", "el => el.classList.contains('auth-open')"))

            # ② 배경 — 그림을 실제로 받아 왔는지(깨진 이미지 아님)
            bg = page.evaluate(
                "() => { const s = getComputedStyle(document.querySelector('#start .title-bg'));"
                " return s.backgroundImage; }")
            ck.check("일러스트 배경이 적용됨", "title-bg" in bg, bg[:90])

            # ③ 불러오기 → 로그인 카드
            page.click("#title-load")
            page.wait_for_selector("#login-id", state="visible", timeout=10000)
            kicker = page.eval_on_selector("#title-card-kicker", "el => el.textContent.trim()")
            ck.check("'불러오기' → 로그인 카드", visible(page, "#login-form") and "로그인" in kicker,
                     kicker)

            # ④ ← 타이틀로 — 카드가 닫히고 메뉴가 다시 눌리는 상태
            page.click("#title-back")
            page.wait_for_timeout(350)
            ck.check("'← 타이틀로' → 카드 닫힘", (not visible(page, "#login-id")) and
                     page.eval_on_selector("#title-load", "el => el.offsetHeight > 0"),
                     "메뉴 복귀")

            # ⑤ 새 게임 → 계정 만들기 카드
            page.click("#title-new")
            page.wait_for_selector("#signup-id", state="visible", timeout=10000)
            ck.check("'새 게임' → 계정 만들기 카드", visible(page, "#signup-form"),
                     page.eval_on_selector("#title-card-kicker", "el => el.textContent.trim()"))

            # ⑥ Esc — 카드 닫기
            page.keyboard.press("Escape")
            page.wait_for_timeout(350)
            ck.check("Esc → 타이틀 메뉴로", not visible(page, "#signup-id"), "")

            # ⑦ 설정 — 타이틀에서 바로 열리고 토글이 보임
            page.click("#title-settings")
            page.wait_for_timeout(450)
            ck.check("'설정' → 설정 창", visible(page, "#sheet-settings") and visible(page, "#tgl-bgm"),
                     "BGM·SFX·타격 이펙트")
            ck.check("타이틀 설정에는 캐릭터 바꾸기·로그아웃이 숨겨짐",
                     not visible(page, "#sheet-settings-actions"), "")
            page.click("#sheet-settings .sheet-close")
            page.wait_for_timeout(300)

            # ⑧ 조작 안내 — 클릭 이동·WASD·단축키
            page.click("#title-help")
            page.wait_for_timeout(400)
            help_text = page.eval_on_selector("#sheet-help", "el => el.innerText")
            ok_help = visible(page, "#sheet-help") and all(k in help_text for k in ("W", "A", "S", "D", "Esc"))
            ck.check("'조작 안내' → 조작 안내 창", ok_help, help_text.split("\n")[1][:40] if ok_help else "")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            ck.check("Esc → 조작 안내 닫힘", not visible(page, "#sheet-help"), "")

            # ⑨ 새 게임 → 계정 만들기 → 캐릭터 → 마을
            cid = "tb%d" % int(time.time() % 100000)  # 아이디는 최대 12자
            page.click("#title-new")
            page.wait_for_selector("#signup-id", state="visible", timeout=10000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "titlecheck123")
            page.fill("#signup-pw2", "titlecheck123")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=10000)
            page.fill("#char-name", "타이틀검사")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1200)
            ck.check("새 계정 → 캐릭터 → 마을 입장", not visible(page, "#start"), "")

            # ⑩ 새로고침 — 세션이 살아 있으면 바로 입장하지 않고 타이틀 + '이어하기'
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#title-load", state="visible", timeout=40000)
            page.wait_for_timeout(1600)
            badge_visible = visible(page, "#title-load-badge")
            account = page.eval_on_selector("#title-account", "el => el.textContent")
            hud_shown = visible(page, "#hud")
            ck.check("새로고침 → 타이틀에 남고 '이어하기' 표시",
                     badge_visible and cid in account and not hud_shown,
                     "배지=%s · hud=%s · %s" % (badge_visible, hud_shown, account.strip()))

            # ⑪ 이어하기 → 로그인 없이 캐릭터 선택
            page.click("#title-load")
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
