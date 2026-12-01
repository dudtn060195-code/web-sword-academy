#!/usr/bin/env python3
"""제국의 대륙 — 신규 11개 지역 + 대륙 지도 UI·모바일 스크린샷.

city_shots.py와 같은 방식(Playwright headless Chromium)으로 서버를 띄우고
새 계정으로 마을에 들어간 뒤, 지역 씬을 직접 시작해 카메라만 옮기며 찍습니다.

  python3 tools/continent_shots.py                 # 전체
  SHOT_ONLY=moon,map python3 tools/continent_shots.py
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

PORT = int(os.environ.get("SHOT_PORT", "3521"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview", "continent")


def node_bin():
    env_bin = os.environ.get("NODE_BIN")
    if env_bin and os.path.exists(env_bin):
        return env_bin
    found = shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/.local/node/bin/node", "/workspace/tools/node20/bin/node"):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-cont-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["DATA_FILE"] = data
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
        " if (!g || !g.scene) return;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && (!s || s.scene.key !== reg)) { s = g.scene.getScene(reg); if (s) s.scene.start(reg); return; }"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " if (pl && s.me && s.me.sp) { const q = s.view.center(pl[0], pl[1]);"
        "   s.me.sp.setPosition(q.x, q.y); s.me.x = pl[0]; s.me.y = pl[1]; }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " if (s.veil) s.veil.setScale(1 / z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region, player],
    )


# (이름, 카메라 x, y, 줌, 씬 키, 옮겨 세울 자리)
SHOTS = [
    ("cont-01-academy-north-gate", 44.0, 9.0, 0.85, "region-academy", (44.0, 12.0)),
    ("cont-02-academy-ne-gate", 68.0, 16.0, 0.9, "region-academy", None),
    ("cont-03-academy-sw-gate", 23.0, 59.0, 0.9, "region-academy", (24.0, 57.0)),
    ("cont-04-moon-forest-shrine", 12.0, 14.0, 1.0, "region-moon-forest", (14.0, 14.5)),
    ("cont-05-moon-forest-overview", 20.0, 17.0, 0.5, "region-moon-forest", None),
    ("cont-06-lumina-island-center", 19.0, 17.0, 0.95, "region-lumina-island", (19.0, 21.0)),
    ("cont-07-lumina-island-overview", 19.0, 17.0, 0.5, "region-lumina-island", None),
    ("cont-08-yailin-port-dock", 12.0, 20.0, 0.95, "region-yailin-port", (14.0, 20.0)),
    ("cont-09-yailin-port-plaza", 25.0, 20.0, 0.85, "region-yailin-port", (25.0, 23.5)),
    ("cont-10-yailin-port-overview", 24.0, 20.0, 0.48, "region-yailin-port", None),
    ("cont-11-magic-plains-windmill", 12.0, 24.0, 0.95, "region-magic-plains", (16.0, 22.0)),
    ("cont-12-magic-plains-circle", 34.0, 22.0, 1.0, "region-magic-plains", (34.0, 25.5)),
    ("cont-13-magic-plains-overview", 23.0, 19.0, 0.5, "region-magic-plains", None),
    ("cont-14-sun-desert-temple", 14.0, 18.0, 0.95, "region-sun-desert", (15.5, 21.0)),
    ("cont-14b-sun-desert-trade", 23.0, 15.6, 0.95, "region-sun-desert", None),
    ("cont-15-sun-desert-oasis", 31.0, 8.5, 1.0, "region-sun-desert", None),
    ("cont-15b-sun-desert-oasis-south", 10.0, 27.0, 1.0, "region-sun-desert", None),
    ("cont-15c-sun-desert-hub", 21.0, 18.0, 0.9, "region-sun-desert", None),
    ("cont-15d-sun-desert-cliff", 36.0, 15.0, 0.95, "region-sun-desert", None),
    ("cont-16-sun-desert-overview", 21.0, 18.0, 0.5, "region-sun-desert", None),
    ("cont-17-forgotten-kingdom-hall", 23.0, 19.5, 0.95, "region-forgotten-kingdom", (23.0, 23.5)),
    ("cont-18-forgotten-kingdom-overview", 23.0, 19.0, 0.5, "region-forgotten-kingdom", None),
    ("cont-19-dwarf-citadel-plaza", 23.0, 19.0, 0.95, "region-dwarf-citadel", (23.0, 24.0)),
    ("cont-20-dwarf-citadel-gate", 8.0, 15.0, 0.95, "region-dwarf-citadel", None),
    ("cont-21-dwarf-citadel-overview", 23.0, 19.0, 0.48, "region-dwarf-citadel", None),
    ("cont-22-glacier-island-shrine", 19.0, 16.0, 0.95, "region-glacier-island", (19.0, 21.0)),
    ("cont-23-glacier-island-overview", 19.0, 17.0, 0.5, "region-glacier-island", None),
    ("cont-24-demon-citadel-throne", 25.0, 15.0, 0.95, "region-demon-citadel", (25.0, 19.0)),
    ("cont-24b-demon-citadel-castle", 20.0, 12.0, 0.8, "region-demon-citadel", None),
    ("cont-24c-demon-citadel-west-gate", 4.0, 16.0, 0.95, "region-demon-citadel", None),
    ("cont-24d-demon-citadel-south-gate", 14.0, 31.0, 0.95, "region-demon-citadel", None),
    ("cont-24e-demon-citadel-yard", 22.0, 22.0, 0.95, "region-demon-citadel", None),
    ("cont-25-demon-citadel-overview", 22.0, 19.0, 0.5, "region-demon-citadel", None),
    ("cont-26-lava-mountains-ridge", 16.0, 14.0, 0.95, "region-lava-mountains", (16.0, 20.0)),
    ("cont-27-lava-mountains-overview", 22.0, 19.0, 0.5, "region-lava-mountains", None),
    ("cont-28-volcano-island-crater", 21.0, 12.0, 0.9, "region-volcano-island", (21.0, 17.0)),
    ("cont-29-volcano-island-overview", 21.0, 24.0, 0.5, "region-volcano-island", None),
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
            renderer_q = "" if os.environ.get("RENDERER") == "webgl" else "?renderer=canvas"
            page.goto(BASE + "/" + renderer_q, wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "contshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "contshot1234")
            page.fill("#signup-pw2", "contshot1234")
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
                    page.wait_for_timeout(2000)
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

            # ── 대륙 지도 팝업 (데스크톱·아이폰) ──
            if not only or any(k in "map" for k in only):
                look(page, 44, 38, 0.55, "region-academy", None)
                page.wait_for_timeout(1200)
                page.click("#minimap-open")
                page.wait_for_timeout(1200)
                page.screenshot(path=os.path.join(OUT, "cont-30-map-popup-desktop.png"))
                print("  · preview/continent/cont-30-map-popup-desktop.png")
                # 거점 누르기 — 대륙 지도 가운데에서 두 번째 거점(달의 숲) 근처
                box = page.eval_on_selector("#world-map-canvas", "el => { const r = el.getBoundingClientRect();"
                                            " return {x: r.x, y: r.y, w: r.width, h: r.height}; }")
                # CONTINENT_NODES 달의 숲 = (0.321, 0.227)
                page.mouse.click(box["x"] + box["w"] * 0.321, box["y"] + box["h"] * 0.227)
                page.wait_for_timeout(600)
                page.screenshot(path=os.path.join(OUT, "cont-31-map-popup-node.png"))
                print("  · preview/continent/cont-31-map-popup-node.png")
                page.keyboard.press("Escape")
                page.wait_for_timeout(400)

                # 같은 화면을 아이폰 크기(430×932)로 바꿔 지도 팝업을 다시 찍습니다
                page.set_viewport_size({"width": 430, "height": 932})
                page.wait_for_timeout(1200)
                page.click("#minimap-open")
                page.wait_for_timeout(1400)
                page.screenshot(path=os.path.join(OUT, "cont-32-map-popup-iphone.png"))
                print("  · preview/continent/cont-32-map-popup-iphone.png")
                page.keyboard.press("Escape")
                page.set_viewport_size({"width": 1280, "height": 800})

            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:12]:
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
