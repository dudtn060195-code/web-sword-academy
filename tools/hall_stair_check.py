#!/usr/bin/env python3
"""홀 계단·층 위에 캐릭터를 세워 그림과 발이 맞는지 확인합니다.

  PLAYER=26,41 CAMERA=26,41 ZOOM=1.6 python3 tools/hall_stair_check.py 이름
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

PORT = int(os.environ.get("SHOT_PORT", "3481"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")
NODE = os.environ.get("NODE_BIN") or "/workspace/tools/node20/bin/node"


def pair(text, default):
    v = os.environ.get(text)
    if not v:
        return default
    a, b = v.split(",")
    return (float(a), float(b))


def main():
    name = os.environ.get("SHOT_NAME", "hall-stair-check")
    player = pair("PLAYER", (41.5, 41.5))
    cam = pair("CAMERA", player)
    zoom = float(os.environ.get("ZOOM", "1.4"))
    data = os.path.join(tempfile.mkdtemp(prefix="sword-stair-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen([NODE, "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            break
        except Exception:
            time.sleep(0.25)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = b.new_page(viewport={"width": 1200, "height": 800})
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
            cid = "stair%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "stair12345")
            page.fill("#signup-pw2", "stair12345")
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
            page.fill("#char-name", "계단")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1200)
            # 포탈을 거치지 않고 서버에 홀 입장을 요청합니다 (지역 전환·welcome이 정상으로 옵니다)
            page.evaluate("() => { if (typeof net !== 'undefined' && net.socket) net.socket.emit('map:enter', { to: 'academy_hall' }); }")
            try:
                page.wait_for_function("() => window.__regionSceneKey === 'region-academy-hall'", timeout=30000)
            except Exception:
                page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall')")
            page.wait_for_timeout(2400)
            page.evaluate(
                "([pl, cam, z]) => { const g = window.__game;"
                " const sc = g.scene.getScene('region-academy-hall');"
                " if (sc && !sc.me && sc.createPlayerVisual) {"
                "   sc.me = sc.createPlayerVisual({ id: 'chk', nickname: '계단', gender: 'male',"
                "     element: null, x: pl[0], y: pl[1], facing: 1 });"
                "   sc.me.x = pl[0]; sc.me.y = pl[1]; }"
                " const s = g.scene.getScene('region-academy-hall');"
                " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
                " if (s.me && s.me.sp) { const q = s.view.center(pl[0], pl[1]);"
                "   s.me.sp.setPosition(q.x, q.y); s.me.x = pl[0]; s.me.y = pl[1]; }"
                " const p = s.view.center(cam[0], cam[1]); c.centerOn(p.x, p.y); }",
                [list(player), list(cam), zoom])
            page.wait_for_timeout(900)
            info = page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy-hall');
              if (!s) return 'no-scene';
              const m = s.me;
              return JSON.stringify({ me: !!m, x: m && m.x, y: m && m.y,
                sp: !!(m && m.sp), vis: m && m.sp && m.sp.visible,
                tex: m && m.sp && m.sp.texture && m.sp.texture.key,
                sx: m && m.sp && m.sp.x, sy: m && m.sp && m.sp.y, depth: m && m.sp && m.sp.depth,
                zoom: s.cameras.main.zoom, scroll: [s.cameras.main.scrollX, s.cameras.main.scrollY] }); }""")
            print("  · 상태:", info)
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path)
            print("  ·", os.path.relpath(path, ROOT))
            errs = [l for l in logs if "error" in l.lower()]
            print("  · 콘솔 오류", len(errs), errs[:3])
            b.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
