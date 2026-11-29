#!/usr/bin/env python3
"""실내 벽 그림(셸 텍스처)만 따로 뽑아 보는 점검 도구 (2026-11-29).

  python3 tools/wall_debug.py            # 민가 한 곳, 3배 확대 → /workspace/tmp-shell.png
  REG=academy_inn ... 로 지역 바꾸기
"""
import base64
import os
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

PORT = int(os.environ.get("SHOT_PORT", "3498"))
BASE = "http://127.0.0.1:%d" % PORT
SCENE = {"village_house": "region-village-house", "village_inn": "region-village-inn",
         "academy_library": "region-academy-library", "academy_shop": "region-academy-shop"}
REG = os.environ.get("REG", "village_house")
OUT = os.environ.get("OUT", "/workspace/tmp-shell.png")
SCALE = int(os.environ.get("SCALE", "3"))


def node_bin():
    b = os.environ.get("NODE_BIN")
    if b and os.path.exists(b):
        return b
    for c in ("/workspace/tools/node20/bin/node",):
        if os.path.exists(c):
            return c
    raise SystemExit("node 없음")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-wall-"), "game.json")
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
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "walls%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "wall12345")
            page.fill("#signup-pw2", "wall12345")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(600)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=8000)
            page.fill("#char-name", "벽지")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2500)
            # 문 앞으로 걸어가 포탈로 들어갑니다 (shadow_indoor_shots.py와 같은 방식)
            sys.path.insert(0, HERE)
            import shadow_indoor_shots as S
            row = [r for r in S.ROOMS if r[1] == REG][0]
            door = row[3]
            S.BASE = BASE
            S.hop_to(page, door[0], door[1] + 1.2)
            page.wait_for_timeout(900)
            S.goto(page, REG, door[0], door[1])
            page.wait_for_timeout(2000)
            data = page.evaluate("""([scale]) => {
                const g = window.__game;
                const key = 'in-shell-' + (window.__game.scene.getScene(window.__regionSceneKey).region.key);
                const src = g.textures.get(key).getSourceImage();
                const c = document.createElement('canvas');
                c.width = src.width * scale; c.height = src.height * scale;
                const x = c.getContext('2d');
                x.imageSmoothingEnabled = false;
                x.fillStyle = '#101418'; x.fillRect(0, 0, c.width, c.height);
                x.drawImage(src, 0, 0, src.width * scale, src.height * scale);
                return c.toDataURL('image/png');
            }""", [SCALE])
            raw = base64.b64decode(data.split(",", 1)[1])
            with open(OUT, "wb") as fp:
                fp.write(raw)
            print("shell →", OUT, "errors:", len(errs))
            for e in errs[:6]:
                print("  ", e[:200])
            browser.close()
    finally:
        server.terminate()


if __name__ == "__main__":
    main()
