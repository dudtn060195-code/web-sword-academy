#!/usr/bin/env python3
"""2026-11-28 — 바닥 그림자(전체 맵) · 작은 건물 실내 맵 확인용 스크린샷.

test/e2e-*.py 와 같은 방식(Playwright headless Chromium)으로 로컬 서버를 띄우고,
새 계정으로 마을에 들어간 뒤
  · 건물 문 앞 안내 → '들어가기' → 실내(민가·여관·도서관·상점) → 현관 발판 → '나가기'
    (포탈은 화면 클릭이 아니라 서버 map:enter로 실제 이동합니다 — 걸어가듯 3타일씩)
  · 야외 지역(마을·아카데미·숲·늪지·평원)의 바닥 그림자
를 찍습니다.

  python3 tools/shadow_indoor_shots.py
  SHOT_ONLY=sdo-11 python3 tools/shadow_indoor_shots.py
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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-shadow-"), "game.json")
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


SCENE_OF = {
    "village": "region-village",
    "plains": "region-plains",
    "academy": "region-academy",
    "forest": "region-forest",
    "swamp": "region-swamp",
    "canyon": "region-canyon",
    "frost_peak": "region-frost-peak",
    "frozen_ruins": "region-frozen-ruins",
    "village_house": "region-village-house",
    "village_inn": "region-village-inn",
    "academy_library": "region-academy-library",
    "academy_shop": "region-academy-shop",
}


def clean(page, on=True):
    """확인용 — 화면을 가리는 HUD(미니맵·퀘스트·로그·하단바·채팅)를 잠시 숨깁니다.
    포탈 안내(#portal-prompt)는 남겨 두어 '들어가기/나가기' 확인을 찍을 수 있게 합니다."""
    page.evaluate(
        "([on]) => { const ids = ['side-panel', 'log', 'bottom-bar', 'chat-form', 'joy', 'npc-prompt', 'relic-prompt'];"
        "  for (const id of ids) { const n = document.getElementById(id); if (!n) continue;"
        "    n.style.visibility = on ? 'hidden' : ''; } }", [on])


def look(page, tx, ty, zoom=1.0, region=None):
    """카메라만 옮겨 찍는 야외 확인용 (지역을 직접 바꿔도 됩니다)"""
    page.evaluate(
        "([tx,ty,z,reg]) => { const g = window.__game;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && s.scene.key !== reg) { s.scene.start(reg); return; }"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y);"
        " s.__pinned = true; }",
        [tx, ty, zoom, region],
    )


def room_look(page, tx, ty, zoom=1.0):
    """실내 — 인물을 방 가운데로 두고 카메라를 잠시 고정"""
    page.evaluate(
        "([tx,ty,z]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y);"
        " s.__pinned = true; }",
        [tx, ty, zoom],
    )


def hop_to(page, x, y):
    """서버가 한 번에 4타일까지만 받으므로 2.5타일씩 나눠 '걸어갑니다'."""
    page.evaluate(
        "async ([tx,ty]) => {"
        " const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " if (!s || !s.me) return;"
        " const sleep = (ms) => new Promise((r) => setTimeout(r, ms));"
        " for (let i = 0; i < 140; i++) {"
        "   const dx = tx - s.me.x, dy = ty - s.me.y;"
        "   const d = Math.hypot(dx, dy);"
        "   if (d < 0.35) break;"
        "   const k = Math.min(1, 2.4 / d);"
        "   s.me.x += dx * k; s.me.y += dy * k;"
        "   const q = s.view.center(s.me.x, s.me.y);"
        "   s.me.sp.setPosition(q.x, q.y); s.placeVisual(s.me, q.x, q.y); s.moveCamAnchor(q.x, q.y);"
        "   s.send(true);"
        "   await sleep(120);"
        " } }",
        [x, y],
    )


def goto(page, to_map, x, y):
    """포탈 자리로 걸어가 map:enter 를 보내고, 새 지역이 그려질 때까지 기다립니다."""
    hop_to(page, x, y)
    page.wait_for_timeout(360)
    page.evaluate(
        "([to]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " if (s && s.enterPortal) s.enterPortal({ to }); }", [to_map])
    page.wait_for_function("([k]) => window.__regionSceneKey === k", arg=[SCENE_OF[to_map]], timeout=20000)
    page.wait_for_timeout(1500)


def shoot(page, name, note=""):
    path = os.path.join(OUT, name + ".png")
    page.screenshot(path=path)
    info = page.evaluate(
        "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " return (s && s.region ? s.region.name + ' · ' + s.region.key + ' · 그림 ' +"
        " s.children.length + '장' : '?'); }")
    print("  ·", os.path.relpath(path, ROOT), "→", info, note)


ROOMS = [
    ("sdo-11-house", "village_house", "village-house", (23.5, 28.5), "village", (7.4, 6.4), 1.6),
    ("sdo-12-inn", "village_inn", "village-inn", (36.5, 25.5), "village", (8.2, 6.8), 1.5),
    ("sdo-13-library", "academy_library", "academy-library", (46.5, 29.5), "academy", (9.2, 7.2), 1.25),
    ("sdo-14-shop", "academy_shop", "academy-shop", (28.5, 48.5), "academy", (7.6, 6.0), 1.5),
]

SHOTS = [
    ("sdo-01-village-plaza", "village", 31.0, 27.6, 1.0),
    ("sdo-02-village-house-door", "village", 23.5, 28.5, 1.15),
    ("sdo-03-village-market", "village", 43.0, 30.0, 1.0),
    ("sdo-04-academy-plaza", "academy", 44.0, 38.0, 1.0),
    ("sdo-05-academy-library-door", "academy", 46.5, 29.5, 1.1),
    ("sdo-06-village-overview", "village", 31.0, 28.0, 0.46),
    ("sdo-07-academy-overview", "academy", 44.0, 38.0, 0.40),
    ("sdo-08-forest", "forest", 20.0, 18.0, 0.95),
    ("sdo-09-swamp", "swamp", 18.0, 20.0, 0.95),
    ("sdo-10-plains", "plains", 22.0, 18.0, 0.85),
    ("sdo-08b-canyon", "canyon", 20.0, 19.0, 0.9),
    ("sdo-09b-frost-peak", "frost_peak", 20.0, 20.0, 0.9),
    ("sdo-10b-frozen-ruins", "frozen_ruins", 19.0, 17.0, 0.9),
    ("sdo-16-village-farm", "village", 20.0, 22.0, 1.15),
    ("sdo-17-village-farm-close", "village", 21.5, 21.0, 1.85),
    ("sdo-18-village-shadows", "village", 26.0, 34.0, 1.8),
    ("sdo-19-academy-shadows", "academy", 44.0, 38.0, 1.8),
]


def ensure_map(page, map_id):
    """지금 서버가 보는 지역을 map_id로 맞춥니다(포탈을 실제로 지나갑니다)."""
    cur = page.evaluate(
        "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " return s && s.region ? s.region.key : null; }")
    if cur == map_id:
        return
    if cur in ("village_house", "village_inn"):
        goto(page, "village", 11.6, 10.3)
        cur = "village"
    elif cur in ("academy_library", "academy_shop"):
        goto(page, "academy", 15.6, 12.3 if cur == "academy_library" else 12.6)
        cur = "academy"
    if map_id == "academy":
        if cur == "village":
            goto(page, "plains", 31.0, 12.8)
            goto(page, "academy", 42.0, 12.6)
        elif cur == "plains":
            goto(page, "academy", 42.0, 12.6)
    elif map_id == "village":
        if cur == "academy":
            goto(page, "plains", 2.0, 40.0)
            goto(page, "village", 1.9, 19.5)
        elif cur == "plains":
            goto(page, "village", 1.9, 19.5)


def main():
    os.makedirs(OUT, exist_ok=True)
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]

    def want(name):
        return (not only) or any(k in name for k in only)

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
            cid = "shadows%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "shadow1234")
            page.fill("#signup-pw2", "shadow1234")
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
            page.fill("#char-name", "그림자")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2600)
            page.evaluate("() => { window.__pinned = false; }")
            clean(page, True)

            # ── 1) 실내 네 곳 — 실제 포탈로 들어가고 나옵니다 ──
            for (name, room, portal_id, door, host, center, zoom) in ROOMS:
                if not (want(name) or want(name + "-arrive") or want(name + "-exit")):
                    continue
                ensure_map(page, host)
                page.evaluate("() => { window.__pinned = false; }")
                # 문 앞으로 걸어가 안내가 뜨는 순간
                hop_to(page, door[0], door[1] + 1.2)
                page.wait_for_timeout(1200)
                if want(name + "-door-prompt"):
                    shoot(page, name + "-door-prompt", "(문 앞 안내)")
                goto(page, room, door[0], door[1])
                if want(name + "-arrive"):
                    shoot(page, name + "-arrive", "(도착 직후)")
                room_look(page, center[0], center[1], zoom)
                page.wait_for_timeout(1000)
                shoot(page, name, "(실내)")
                if name == "sdo-11-house":
                    # HUD(미니맵·퀘스트·하단바)가 실내에서도 정상인지 한 장
                    clean(page, False)
                    page.wait_for_timeout(700)
                    shoot(page, "sdo-15-house-hud", "(HUD 포함)")
                    clean(page, True)
                # 현관 발판으로 가서 '나가기' 안내
                exit_pt = page.evaluate(
                    "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                    " const pt = (s.region.portals || [])[0]; return pt ? [pt.x, pt.y] : null; }")
                if exit_pt:
                    page.evaluate(
                        "([x,y]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                        " s.me.x = x; s.me.y = y - 0.15; const q = s.view.center(s.me.x, s.me.y);"
                        " s.me.sp.setPosition(q.x, q.y); s.placeVisual(s.me, q.x, q.y);"
                        " s.moveCamAnchor(q.x, q.y); s.send(true); }", exit_pt)
                    page.wait_for_timeout(1600)
                    room_look(page, center[0], center[1] + 2.0, zoom)
                    page.wait_for_timeout(400)
                    if want(name + "-exit-prompt"):
                        shoot(page, name + "-exit-prompt", "(현관 발판 · 나가기 안내)")
                    # 실제로 나갑니다
                    goto(page, host, exit_pt[0], exit_pt[1])

            # ── 2) 야외 그림자 — 카메라만 옮겨 찍습니다 ──
            for (name, region, tx, ty, z) in SHOTS:
                if not want(name):
                    continue
                look(page, 0, 0, 1.0, SCENE_OF[region])
                try:
                    page.wait_for_function("([r]) => window.__regionSceneKey === r",
                                           arg=[SCENE_OF[region]], timeout=12000)
                except Exception:
                    print("   ! 지역 전환 실패:", region)
                page.wait_for_timeout(1500)
                look(page, tx, ty, z, None)
                page.wait_for_timeout(900)
                shoot(page, name)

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
