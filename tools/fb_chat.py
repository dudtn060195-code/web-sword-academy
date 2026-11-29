#!/usr/bin/env python3
"""채팅 채널 UI 확인 — 전체/지역/귓속말 화면과 전송 로그를 찍습니다."""
import json
import os
import subprocess
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "preview", "_check")
deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 3481
BASE = "http://127.0.0.1:%d" % PORT


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-chat-"), "game.json")
    env = dict(os.environ, PORT=str(PORT), GAME_DATA=data)
    proc = subprocess.Popen(["/workspace/tools/node20/bin/node", "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    os.makedirs(OUT, exist_ok=True)
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            errs = []
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(250)
            cid = "chata%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", cid + "pw12")
            page.fill("#signup-pw2", cid + "pw12")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(500)
            for _ in range(3):
                page.click("#char-add")
                try:
                    page.wait_for_selector("#char-create", state="visible", timeout=4000)
                    break
                except Exception:
                    page.wait_for_timeout(600)
            page.fill("#char-name", "나래")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2000)

            page.select_option("#chat-channel", "whisper")
            page.wait_for_timeout(300)
            page.fill("#chat-target", "친구")
            page.fill("#chat-input", "잠깐 올 수 있어?")
            page.screenshot(path=os.path.join(OUT, "chat-whisper.png"))
            page.click("#chat-form button")
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, "chat-whisper-sent.png"))

            page.select_option("#chat-channel", "all")
            page.fill("#chat-input", "다들 안녕")
            page.click("#chat-form button")
            page.wait_for_timeout(500)
            page.select_option("#chat-channel", "map")
            page.fill("#chat-input", "지역 채팅")
            page.click("#chat-form button")
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, "chat-all.png"))

            info = page.evaluate("""() => {
              const lines = Array.from(document.querySelectorAll('#log .log-line')).map(n => n.textContent);
              const f = document.getElementById('chat-form').getBoundingClientRect();
              return { lines, form: { l: Math.round(f.left), r: Math.round(f.right), w: Math.round(f.width) } };
            }""")
            print(json.dumps(info, ensure_ascii=False))
            print("errors:", errs[:4])
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
