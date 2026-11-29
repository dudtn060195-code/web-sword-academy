#!/usr/bin/env python3
"""본관 홀 그림(bakeHallScene)만 1:1로 꺼내 확인하는 도구.

  python3 tools/hall_texture.py [출력이름]
"""
import os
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

PORT = int(os.environ.get("SHOT_PORT", "3498"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


def node_bin():
    return os.environ.get("NODE_BIN") or "/workspace/tools/node20/bin/node"


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-tex-"), "game.json")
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
                raise SystemExit("서버 종료")
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    name = os.environ.get("SHOT_NAME", "hall-00-bake")
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = browser.new_page(viewport={"width": 1500, "height": 1800})
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "halltex%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "halltex1234")
            page.fill("#signup-pw2", "halltex1234")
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
            page.fill("#char-name", "영무")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2000)
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall')")
            page.wait_for_timeout(2600)
            ok = page.evaluate("""() => {
              const g = window.__game;
              const s = g.scene.getScene('region-academy-hall');
              if (!s || !s.textures.exists('hall-academy_hall')) return 'no-texture';
              const src = s.textures.get('hall-academy_hall').getSourceImage();
              const c = document.createElement('canvas');
              c.width = src.width; c.height = src.height;
              c.getContext('2d').drawImage(src, 0, 0);
              document.body.innerHTML = '';
              document.body.style.margin = '0';
              document.body.style.background = '#101010';
              c.style.display = 'block';
              document.body.appendChild(c);
              return c.width + 'x' + c.height;
            }""")
            print("  · 그림:", ok)
            page.wait_for_timeout(400)
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path, full_page=True)
            print("  ·", os.path.relpath(path, ROOT))
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
