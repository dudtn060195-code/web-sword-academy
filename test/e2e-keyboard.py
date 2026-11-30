"""실제 키보드 입력(Playwright headless Chromium)으로 로그인·입력창 버그를 검사합니다.

2026-11-27 — 'w/a/s/d를 입력창에 치면 글자가 안 써지던 버그'의 회귀 테스트.
`.fill()`이 아니라 page.keyboard.type()/press()로 진짜 키 이벤트를 보내고,
input.value가 100% 일치하는지 확인합니다.

준비물
  - Python 3 + playwright (`pip install playwright`), Chromium 설치
    (`python3 -m playwright install chromium`)
  - Chromium이 시스템 라이브러리를 못 찾는 환경이면
    BROWSER_DEPS_DIR=/workspace/.local/lib/browser-deps 처럼 LD_LIBRARY_PATH를 지정
  - node (PATH에 없으면 NODE_BIN으로 지정, 예: /workspace/tools/node20/bin/node)

실행
  python3 test/e2e-keyboard.py            # 서버를 임시 포트에 직접 띄웁니다
  npm run test:e2e                         # 같은 실행
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# ── 실행 환경 준비 ──────────────────────────────────────────────
deps = os.environ.get("BROWSER_DEPS_DIR", "/workspace/.local/lib/browser-deps")
if deps and os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
if "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    cache = os.path.expanduser("~/.cache/ms-playwright")
    if os.path.isdir(cache):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = int(os.environ.get("E2E_PORT", "3411"))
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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-e2e-"), "game.json")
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


def type_into(page, selector, text):
    """input을 비우고 포커스한 뒤 진짜 키 입력으로 타이핑합니다."""
    page.eval_on_selector(selector, "el => { el.value = ''; el.focus(); }")
    page.keyboard.type(text, delay=25)
    return page.eval_on_selector(selector, "el => el.value")


def player(page):
    return page.evaluate(
        "() => { const g = window.__game; if (!g) return null;"
        " const s = g.scene.getScene(window.__regionSceneKey);"
        " return (s && s.me) ? { x: s.me.x, y: s.me.y, locked: !!s.locked } : null; }"
    )


def main():
    ck = Checker()
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 460, "height": 900})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            # 2026-11-27 — 시작 화면이 타이틀 메뉴가 되어, 로그인 카드는 '로그인'을 눌러야 열립니다.
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            # Phaser가 키보드 캡처를 걸 시간을 충분히 준다 (버그는 이 시점에 생겼음)
            page.wait_for_timeout(2500)

            # ① 로그인 아이디 — d·w·a·s 포함
            val = type_into(page, "#login-id", "dudtn060195")
            ck.check("로그인 아이디에 dudtn060195가 그대로 써짐", val == "dudtn060195",
                     "입력값 %r" % val)

            # ② 로그인 비밀번호 — w·a·s·d·m·i·c·p·o·q·숫자
            val = type_into(page, "#login-pw", "wasdmicpoq123")
            ck.check("로그인 비밀번호에 wasdmicpoq123이 그대로 써짐", val == "wasdmicpoq123",
                     "입력값 %r" % val)

            # ③ 방향키 — 캐럿이 왼쪽으로 움직여 'wasd'가 되는지 (방향키 기본 동작 보존)
            page.eval_on_selector("#login-id", "el => { el.value = ''; el.focus(); }")
            page.keyboard.type("wad", delay=20)
            page.keyboard.press("ArrowLeft")
            page.keyboard.type("s", delay=20)
            val = page.eval_on_selector("#login-id", "el => el.value")
            ck.check("입력창 안에서 방향키로 캐럿 이동 (wad←s → wasd)", val == "wasd",
                     "입력값 %r" % val)

            # ④ 회원가입 폼 — 아이디·비밀번호·확인
            page.click("#to-signup")
            page.wait_for_timeout(300)
            for sel, text in [("#signup-id", "wasdmicpoq12"),
                              ("#signup-pw", "wasdmicpoq123"),
                              ("#signup-pw2", "wasdmicpoq123")]:
                val = type_into(page, sel, text)
                ck.check("%s에 %s가 그대로 써짐" % (sel, text), val == text, "입력값 %r" % val)

            # ⑤ 계정 만들기 → 캐릭터 이름 입력 (w·a·s·d)
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=10000)
            val = type_into(page, "#char-name", "wasd")
            ck.check("캐릭터 이름 입력창에 wasd가 그대로 써짐", val == "wasd",
                     "입력값 %r" % val)

            # ⑥ 마을 입장 → 채팅 입력창 (m·i·c·p·o·q 포함)
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1500)
            before = player(page)
            ck.check("마을 입장 — 캐릭터 위치를 읽음", before is not None, str(before))

            chat_text = "wasdemicpoq123"
            page.eval_on_selector("#chat-input", "el => { el.value = ''; el.focus(); }")
            page.keyboard.type("wasd", delay=40)
            page.wait_for_timeout(250)
            mid = player(page)
            page.keyboard.type("emicpoq123", delay=25)
            after = player(page)
            val = page.eval_on_selector("#chat-input", "el => el.value")
            ck.check("채팅 입력창에 wasdemicpoq123이 그대로 써짐", val == chat_text,
                     "입력값 %r" % val)
            if before and mid and after:
                moved = abs(mid["x"] - before["x"]) + abs(mid["y"] - before["y"])
                moved += abs(after["x"] - mid["x"]) + abs(after["y"] - mid["y"])
                ck.check("채팅에 w/a/s/d를 치는 동안 캐릭터가 움직이지 않음",
                         moved < 0.01, "이동량 %.4f 타일" % moved)
            else:
                ck.check("채팅 입력 중 캐릭터 위치 확인", False, "위치를 읽지 못함")

            # ⑦ 입력창을 벗어나도 WASD로는 걷지 않습니다 (2026-11-30 — 이동은 클릭·탭 하나뿐)
            page.evaluate("() => document.activeElement && document.activeElement.blur()")
            page.wait_for_timeout(150)
            pos1 = player(page)
            page.keyboard.down("d")
            page.wait_for_timeout(600)
            page.keyboard.up("d")
            page.wait_for_timeout(200)
            pos2 = player(page)
            if pos1 and pos2:
                walked = abs(pos2["x"] - pos1["x"]) + abs(pos2["y"] - pos1["y"])
                ck.check("입력창 밖에서도 WASD로는 걷지 않음 (클릭·탭 전용 이동)",
                         walked < 0.01, "이동량 %.3f 타일 (locked=%s)" % (walked, pos2.get("locked")))
            else:
                ck.check("입력창 밖 WASD 확인", False, "위치를 읽지 못함")

            # ⑧ 조이스틱 요소가 없고, 화면을 끌어도 조이스틱이 생기지 않습니다
            has_joy = page.evaluate("() => !!document.getElementById('joy')")
            ck.check("가상 조이스틱 DOM 없음", not has_joy, "joy=%s" % has_joy)
            canvas = page.query_selector("canvas")
            box = canvas.bounding_box() if canvas else None
            if box:
                cx, cy = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.55
                page.mouse.move(cx, cy)
                page.mouse.down()
                page.mouse.move(cx + 90, cy + 40, steps=8)
                page.wait_for_timeout(200)
                joy_shown = page.evaluate("() => { const j = document.getElementById('joy'); return !!j && getComputedStyle(j).display !== 'none'; }")
                page.mouse.up()
                ck.check("화면을 끌어도 조이스틱이 뜨지 않음", not joy_shown, "display=%s" % joy_shown)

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
