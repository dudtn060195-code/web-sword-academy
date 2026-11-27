#!/usr/bin/env python3
"""캐릭터 선택창 · 캐릭터 만들기 성별 미리보기 · 체력바 HUD 초상화 확인용 스크린샷.

test/e2e-*.py · tools/hd_shots.py 와 같은 방식(Playwright headless Chromium)으로
서버를 띄우고, 계정을 새로 만들어 남/여 캐릭터를 하나씩 만든 뒤
  · 캐릭터 선택창(카드 2장)
  · 캐릭터 만들기 화면(성별 미리보기 카드 2장)
  · 마을에 들어간 뒤 체력바 HUD 원형 초상화
를 데스크톱·아이폰(세로/가로)에서 찍습니다.

  python3 tools/hero-shots.py
"""
import os
import shutil
import subprocess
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

PORT = int(os.environ.get("HERO_SHOT_PORT", "3467"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


def node_bin():
    found = os.environ.get("NODE_BIN") or shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/tools/node20/bin/node",):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="hero-shot-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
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


def shot(page, name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".png")
    page.screenshot(path=path)
    print("  ·", os.path.relpath(path, ROOT))


def main():
    server = start_server()
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)

            # 새 계정 → 여자 캐릭터
            cid = "heroshot%d" % int(time.time() % 100000)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "heroshot1234")
            page.fill("#signup-pw2", "heroshot1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(400)

            def make(gender, name):
                page.click("#char-add")
                page.wait_for_selector("#char-create", state="visible", timeout=8000)
                page.wait_for_timeout(300)
                page.click("#gender-" + gender)
                page.wait_for_timeout(200)
                page.fill("#char-name", name)
                page.click("#char-create-btn")
                page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
                page.wait_for_timeout(2000)

            def back_to_select():
                page.reload(wait_until="domcontentloaded")
                page.wait_for_selector("#title-login", state="visible", timeout=40000)
                page.click("#title-login")
                page.wait_for_selector("#char-select", state="visible", timeout=20000)
                page.wait_for_timeout(500)

            make("female", "리아")
            shot(page, "hero-01-hud-desktop-female")
            page.evaluate("() => document.getElementById('hud-portrait')."
                          "scrollIntoView({block:'center'})")
            page.wait_for_timeout(200)

            back_to_select()
            make("male", "카이")
            shot(page, "hero-02-hud-desktop-male")

            # 아이폰 세로 · 가로에서 HUD 초상화
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(1200)
            shot(page, "hero-03-hud-iphone-portrait")
            page.set_viewport_size({"width": 844, "height": 390})
            page.wait_for_timeout(1200)
            shot(page, "hero-04-hud-iphone-landscape")
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(800)

            # 캐릭터 선택창 (카드 두 장)
            back_to_select()
            shot(page, "hero-05-char-select-desktop")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(800)
            shot(page, "hero-06-char-select-iphone")

            # 캐릭터 만들기(성별 미리보기) — 슬롯이 하나 남아 있어 바로 열립니다.
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(600)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=8000)
            page.wait_for_timeout(500)
            page.click("#gender-male")
            page.fill("#char-name", "카이")
            page.wait_for_timeout(500)
            shot(page, "hero-07-char-create-desktop")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(800)
            shot(page, "hero-08-char-create-iphone")

            # 초상화 확대 컷 (원형 프레임만)
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(600)
            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:8]:
                print("     ", e[:200])
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
