#!/usr/bin/env python3
"""제국 아카데미를 '실제 성문'으로 걸어 들어가며 확인하는 스크린샷.

마을 → (북문) 바람의 평원 → (동쪽 성문) 제국 아카데미 순서로 서버 검증을 통과해
이동하므로, 미니맵·지역 이름·장면이 실제 플레이와 똑같이 바뀝니다.
(클릭 이동 = 게임의 clickMove. 걸음은 서버가 한 칸씩 검증합니다)

  python3 tools/academy_live.py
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

PORT = int(os.environ.get("SHOT_PORT", "3493"))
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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-live-"), "game.json")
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


def state(page):
    return page.evaluate("() => window.__debugState()")


def click_move(page, tx, ty):
    """타일 좌표 → 화면(게임 픽셀) 좌표로 바꿔 clickMove를 부릅니다.
    clickMove는 포인터 화면 좌표를 받아 카메라로 월드 좌표를 구합니다."""
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width;"
        " const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return true; }", [tx, ty])


def walk_to(page, tx, ty, tol=1.6, timeout=40000):
    click_move(page, tx, ty)
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        me = state(page).get("me")
        if me and abs(me["x"] - tx) <= tol and abs(me["y"] - ty) <= tol:
            page.wait_for_timeout(250)
            return True
        page.wait_for_timeout(250)
    return False


def main():
    os.makedirs(OUT, exist_ok=True)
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
            cid = "live%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "liveshot1234")
            page.fill("#signup-pw2", "liveshot1234")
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
            page.wait_for_timeout(2600)

            # ① 마을 → 북문: 클릭 이동으로 걸어갑니다(서버가 한 칸씩 검증)
            print("  · 마을 → 광장 북쪽:", walk_to(page, 31.0, 21.0))
            print("  · 마을 → 북문 앞:", walk_to(page, 31.0, 13.4))
            try:
                page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=8000)
            except Exception:
                print("   ! 성문 안내가 뜨지 않았습니다:",
                      page.evaluate("() => window.__debugState().me"))
            page.screenshot(path=os.path.join(OUT, "city-17-portal-ask.png"))
            print("  · preview/city-17-portal-ask.png")
            page.click("#portal-go")
            page.wait_for_function("() => window.__regionSceneKey === 'region-plains'", timeout=15000)
            page.wait_for_timeout(2200)
            print("  · 바람의 평원 도착", state(page).get("me"))

            # ② 평원 동쪽 성문 → 제국 아카데미
            print("  · 평원 → 중앙:", walk_to(page, 24.0, 16.0))
            print("  · 평원 → 동쪽 성문:", walk_to(page, 39.6, 13.0))
            try:
                page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=8000)
            except Exception:
                print("   ! 성문 안내 없음:", state(page).get("me"))
            page.click("#portal-go")
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy'", timeout=15000)
            page.wait_for_timeout(2600)
            st = state(page)
            print("  · 아카데미 도착:", st.get("mapId"), st.get("me"))
            page.screenshot(path=os.path.join(OUT, "city-18-academy-arrival.png"))
            print("  · preview/city-18-academy-arrival.png")

            shots = [
                ("city-19-academy-plaza-live", 44.0, 38.0, 1.0),
                ("city-20-academy-hall-live", 31.0, 31.0, 0.9),
                ("city-21-academy-colosseum-live", 62.0, 27.0, 0.8),
                ("city-22-academy-houses-live", 51.0, 50.0, 0.85),
                ("city-23-academy-shops-live", 36.0, 44.0, 0.9),
                ("city-24-academy-overview", 44.0, 38.0, 0.45),
            ]
            for name, tx, ty, z in shots:
                page.evaluate(
                    "([tx,ty,z]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                    " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
                    " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }", [tx, ty, z])
                page.wait_for_timeout(900)
                page.screenshot(path=os.path.join(OUT, name + ".png"))
                print("  ·", os.path.relpath(os.path.join(OUT, name + ".png"), ROOT))

            # 지도 팝업(대륙 지도 + 지역 지도 + 미니맵이 새 지도로 그려졌는지)
            page.keyboard.press("m")
            page.wait_for_timeout(1000)
            page.screenshot(path=os.path.join(OUT, "city-25-academy-map-popup.png"))
            print("  · preview/city-25-academy-map-popup.png")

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
