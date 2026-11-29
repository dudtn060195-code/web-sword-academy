#!/usr/bin/env python3
"""제국 아카데미 성곽 도시 · 본관 4층 홀 확인용 스크린샷.

  python3 tools/hall_shots.py                 # 전부
  SHOT_ONLY=hall-01,hall-02 python3 tools/hall_shots.py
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

PORT = int(os.environ.get("SHOT_PORT", "3497"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-hall-"), "game.json")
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


def look(page, tx, ty, zoom=1.0, region=None, player=None):
    page.evaluate(
        "([tx,ty,z,reg,pl]) => { const g = window.__game;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && s.scene.key !== reg) { s.scene.start(reg); return; }"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " if (pl && s.me && s.me.sp) { const q = s.view.center(pl[0], pl[1]);"
        "   s.me.sp.setPosition(q.x, q.y); s.me.x = pl[0]; s.me.y = pl[1]; }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region, player],
    )


SHOTS = [
    ("hall-01-academy-overview", 44.0, 38.0, 0.40, "region-academy", None),
    ("hall-02-academy-plaza", 44.0, 38.0, 1.0, "region-academy", None),
    ("hall-03-academy-magicleft", 28.0, 56.0, 0.95, "region-academy", None),
    ("hall-04-academy-magicright", 54.0, 32.0, 0.95, "region-academy", None),
    ("hall-05-academy-hallfront", 30.0, 25.0, 0.9, "region-academy", (30.0, 28.6)),
    ("hall-06-academy-southgate", 73.0, 62.0, 0.85, "region-academy", None),
    ("hall-07-academy-wall", 12.0, 50.0, 0.8, "region-academy", None),
    ("hall-10-hall-overview", 27.0, 53.0, 0.55, "region-academy-hall", None),
    ("hall-11-hall-lobby", 42.0, 40.0, 1.0, "region-academy-hall", (41.5, 41.5)),
    ("hall-12-hall-stairs", 32.0, 40.0, 0.95, "region-academy-hall", None),
    ("hall-13-hall-2f", 30.0, 36.0, 1.0, "region-academy-hall", (30.0, 30.0)),
    ("hall-14-hall-3f", 26.0, 26.0, 0.95, "region-academy-hall", (26.0, 22.0)),
    ("hall-15-hall-4f", 24.0, 16.0, 0.95, "region-academy-hall", (24.0, 12.0)),
    ("hall-16-hall-far", 27.0, 34.0, 0.42, "region-academy-hall", None),
]


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "hallshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "hallshot1234")
            page.fill("#signup-pw2", "hallshot1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(600)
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
            page.wait_for_timeout(2400)

            for name, tx, ty, z, region, player in SHOTS:
                if only and not any(k in name for k in only):
                    continue
                look(page, tx, ty, z, region, player)
                if region:
                    try:
                        page.wait_for_function("([r]) => window.__regionSceneKey === r",
                                               arg=[region], timeout=12000)
                    except Exception:
                        print("   ! 지역 전환 실패:", region)
                    page.wait_for_timeout(1800)
                    look(page, tx, ty, z, None, player)
                page.wait_for_timeout(900)
                info = page.evaluate(
                    "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                    " return (s && s.region ? s.region.name + ' ' + s.region.key + ' ' +"
                    " s.view.W + 'x' + s.view.H : '?'); }")
                print("     ·", name, "→", info)
                path = os.path.join(OUT, name + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:12]:
                print("     ", e[:260])
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
