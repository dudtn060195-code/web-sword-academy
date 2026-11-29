#!/usr/bin/env python3
"""본관 홀 그림을 여러 조건으로 구워 보는 확인 도구.

  HALL_OFF=hall_door_arch,hall_banner_h  python3 tools/hall_probe.py 이름
  HALL_SHOT_VIEW=canvas                   (기본) — 구운 그림 한 장만 캡처
  HALL_SHOT_VIEW=scene                    — 홀 안 실제 화면
"""
import json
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

PORT = int(os.environ.get("SHOT_PORT", "3479"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")
NODE = os.environ.get("NODE_BIN") or "/workspace/tools/node20/bin/node"


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-probe-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen([NODE, "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버가 일찍 끝났습니다")
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    name = os.environ.get("SHOT_NAME", "hall-probe")
    off = [x for x in os.environ.get("HALL_OFF", "").split(",") if x]
    view = os.environ.get("HALL_SHOT_VIEW", "canvas")
    server = start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = b.new_page(viewport={"width": 1500, "height": 1800})
            logs = []
            page.on("console", lambda m: logs.append("%s: %s" % (m.type, m.text)))
            page.on("pageerror", lambda e: logs.append("pageerror: %s" % e))
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(600)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "probe%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "probe12345")
            page.fill("#signup-pw2", "probe12345")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(400)
            for _ in range(3):
                page.click("#char-add")
                try:
                    page.wait_for_selector("#char-create", state="visible", timeout=4000)
                    break
                except Exception:
                    page.wait_for_timeout(500)
            page.fill("#char-name", "탐색")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1200)
            page.evaluate("(off) => { window.__HALL_OFF = off; }", off)
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall')")
            page.wait_for_timeout(2600)
            if view == "canvas":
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
            page.wait_for_timeout(500)
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path, full_page=True)
            print("  ·", os.path.relpath(path, ROOT))
            errs = [l for l in logs if "error" in l.lower()]
            print("  · 콘솔 오류", len(errs), errs[:4])
            b.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
