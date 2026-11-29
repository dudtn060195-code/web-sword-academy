#!/usr/bin/env python3
"""카메라 흔들림 측정 — 인물의 숨쉬기/걷기 때문에 화면이 위아래로 흔들리는지."""
import json
import os
import subprocess
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 3479
BASE = "http://127.0.0.1:%d" % PORT


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-cam-"), "game.json")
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
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "cam%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "camtest1234")
            page.fill("#signup-pw2", "camtest1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(500)
            for _ in range(3):
                page.click("#char-add")
                try:
                    page.wait_for_selector("#char-create", state="visible", timeout=4000)
                    break
                except Exception:
                    page.wait_for_timeout(700)
            page.fill("#char-name", "영무")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2000)

            idle = page.evaluate("""async () => {
              const s = window.__game.scene.getScene(window.__regionSceneKey);
              const out = [];
              for (let i = 0; i < 20; i++) {
                out.push(Math.round(s.cameras.main.scrollY * 10) / 10);
                await new Promise(r => setTimeout(r, 90));
              }
              return out;
            }""")
            print("idle scrollY:", idle, "range", max(idle) - min(idle))

            walk = page.evaluate("""async () => {
              const s = window.__game.scene.getScene(window.__regionSceneKey);
              const out = [];
              for (const k of ['s', 'd', 'w', 'a']) {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase() }));
              }
              return null;
            }""")
            page.keyboard.down("s")
            walking = page.evaluate("""async () => {
              const s = window.__game.scene.getScene(window.__regionSceneKey);
              const out = [];
              for (let i = 0; i < 24; i++) {
                out.push([Math.round(s.cameras.main.scrollY * 10) / 10, Math.round(s.me.sp.y * 10) / 10]);
                await new Promise(r => setTimeout(r, 60));
              }
              return out;
            }""")
            page.keyboard.up("s")
            ys = [v[0] for v in walking]
            print("walking scrollY sample:", ys[:12])
            print("walking scrollY range:", round(max(ys) - min(ys), 1))
            print("sprite y range:", round(max(v[1] for v in walking) - min(v[1] for v in walking), 1))
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
