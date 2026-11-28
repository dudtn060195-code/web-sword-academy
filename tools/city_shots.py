#!/usr/bin/env python3
"""맵 개편(초보자 마을 축소 · 제국 아카데미 도시 확장) 확인용 스크린샷.

test/e2e-*.py 와 같은 방식(Playwright headless Chromium)으로 서버를 띄우고,
새 계정으로 마을에 들어간 뒤 카메라만 옮겨 가며 찍습니다.

  python3 tools/city_shots.py                 # 기본 목록
  SHOT_ONLY=city-01,city-02 python3 tools/city_shots.py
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

PORT = int(os.environ.get("SHOT_PORT", "3491"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview", "_check")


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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-city-"), "game.json")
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
        " else if (pl) { const q = s.view.center(pl[0], pl[1]);"
        "   if (!s.__probe) s.__probe = s.add.circle(q.x, q.y - 18, 11, 0xff3b30).setStrokeStyle(2, 0xffffff);"
        "   s.__probe.setPosition(q.x, q.y - 18).setDepth(q.y); }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region, player],
    )


SHOTS = [
    ("city-01-village-overview", 31.0, 28.0, 0.46, "region-village", None),
    ("city-02-village-plaza", 31.0, 27.6, 1.0, "region-village", None),
    ("city-03-village-farm", 17.0, 20.0, 1.0, "region-village", None),
    ("city-04-village-south", 40.0, 45.0, 0.95, "region-village", None),
    ("city-07-village-north", 31.0, 13.0, 0.9, "region-village", None),
    ("city-08-village-market", 43.0, 31.0, 0.95, "region-village", None),
    ("city-05-academy-overview", 44.0, 38.0, 0.40, "region-academy", None),
    ("city-06-academy-plaza", 44.0, 38.0, 1.0, "region-academy", None),
    ("city-09-academy-hall", 31.0, 30.0, 0.85, "region-academy", None),
    ("city-10-academy-colosseum", 61.0, 27.0, 0.85, "region-academy", None),
    ("city-11-academy-shops", 37.0, 44.0, 0.9, "region-academy", None),
    ("city-12-academy-houses", 51.0, 50.0, 0.85, "region-academy", None),
    ("city-13-academy-yard", 21.0, 34.0, 1.1, "region-academy", None),
    ("city-14-academy-colosseum-behind", 61.0, 20.0, 0.9, "region-academy", (61.0, 13.6)),
    ("city-15-academy-colosseum-front", 61.0, 26.0, 0.9, "region-academy", (67.4, 28.6)),
    ("city-16-academy-park", 22.0, 57.0, 0.95, "region-academy", None),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(1000)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "cityshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "cityshot1234")
            page.fill("#signup-pw2", "cityshot1234")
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
                                               arg=[region], timeout=10000)
                    except Exception:
                        print("   ! 지역 전환 실패:", region)
                    page.wait_for_timeout(1600)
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
            for e in real[:10]:
                print("     ", e[:240])
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
