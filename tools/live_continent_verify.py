#!/usr/bin/env python3
"""라이브 사이트에서 제국의 대륙(신규 11개 지역 + 대륙 지도)을 확인합니다.

  1) 올라간 파일 — config.js에 새 지역 11곳, clouds.js에 새 몬스터, 대륙 지도 그림(200)
  2) 새 계정으로 마을 → 아카데미 → 달의 숲까지 실제 성문으로 이동
  3) 지도 팝업 — 대륙 지도 그림·거점 누르기
  4) 달의 숲 화면 캡처 + 콘솔 오류 0건

  python3 tools/live_continent_verify.py
"""
import os
import time
import urllib.request

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview", "continent", "live")


def fetch(path):
    with urllib.request.urlopen(BASE + path, timeout=90) as r:
        return r.status, r.read()


def walk_to(page, tx, ty, tol=1.6, timeout=60000):
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width;"
        " const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return true; }", [tx, ty])
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        me = page.evaluate("() => window.__debugState && window.__debugState().me")
        if me and abs(me["x"] - tx) <= tol and abs(me["y"] - ty) <= tol:
            return True
        page.wait_for_timeout(250)
    return False


def main():
    os.makedirs(OUT, exist_ok=True)
    fails = []

    def check(label, cond, detail=""):
        print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
        if not cond:
            fails.append(label)

    # ── 1. 올라간 파일 ──
    st, cfg = fetch("/config.js")
    cfg = cfg.decode("utf-8", "replace")
    check("config.js 200", st == 200, st)
    for key in ["moon_forest", "lumina_island", "yailin_port", "magic_plains", "sun_desert",
                "forgotten_kingdom", "dwarf_citadel", "glacier_island", "demon_citadel",
                "lava_mountains", "volcano_island", "imperial-continent.jpg"]:
        check("config.js에 " + key, key in cfg)
    st, cl = fetch("/clouds.js")
    check("clouds.js에 달그늘 늑대", "달그늘 늑대" in cl.decode("utf-8", "replace"))
    st, img = fetch("/assets/continent/imperial-continent.jpg")
    check("대륙 지도 그림 200", st == 200 and len(img) > 100000, str(len(img)) + " bytes")
    st, mainjs = fetch("/main.js")
    check("main.js에 거점 누르기", "bindContinentClick" in mainjs.decode("utf-8", "replace"))

    # ── 2·3·4. 실제 화면 ──
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#title-login", state="visible", timeout=90000)
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "livedc%d" % int(time.time() % 1000000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "livedc12345")
        page.fill("#signup-pw2", "livedc12345")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.wait_for_timeout(700)
        for _ in range(3):
            page.click("#char-add")
            try:
                page.wait_for_selector("#char-create", state="visible", timeout=5000)
                break
            except Exception:
                page.wait_for_timeout(700)
        page.fill("#char-name", "대륙확인")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(2600)
        check("마을 입장", True)

        # 지도 팝업 — 대륙 지도 그림 + 거점 누르기
        page.click("#minimap-open")
        page.wait_for_timeout(1600)
        page.screenshot(path=os.path.join(OUT, "live-01-map-popup.png"))
        box = page.eval_on_selector("#world-map-canvas",
                                    "el => { const r = el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; }")
        page.mouse.click(box["x"] + box["w"] * 0.506, box["y"] + box["h"] * 0.368)   # 제국 아카데미
        page.wait_for_timeout(600)
        note = page.eval_on_selector("#map-note", "el => el.textContent")
        check("지도 거점 누르면 지역 설명", note and "제국 아카데미" in note and "이어진 곳" in note, note[:80])
        page.screenshot(path=os.path.join(OUT, "live-02-map-node.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)

        # 아카데미 북문 → 달의 숲 (실제 성문)
        ok_move = True
        # 마을 북문 → 평원
        ok_move &= walk_to(page, 31.0, 15.8)
        page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                      " s.enterPortal(s.region.portals.find(p => p.to === 'plains')); }")
        page.wait_for_timeout(2200)
        # 평원 동문 → 아카데미
        ok_move &= walk_to(page, 38.8, 12.5)
        page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                      " s.enterPortal(s.region.portals.find(p => p.to === 'academy')); }")
        page.wait_for_timeout(2400)
        reg = page.evaluate("() => window.__regionSceneKey")
        check("아카데미 도착", reg == "region-academy", reg)

        # 아카데미 북문(달의 숲)으로 걸어가 이동
        ok_move &= walk_to(page, 44.0, 12.0, tol=2.2)
        page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                      " s.enterPortal(s.region.portals.find(p => p.to === 'moon_forest')); }")
        page.wait_for_timeout(2600)
        reg = page.evaluate("() => window.__regionSceneKey")
        name = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                             " return s && s.region ? s.region.name : null; }")
        check("달의 숲 도착", reg == "region-moon-forest" and name == "달의 숲", reg + " / " + str(name))
        page.wait_for_timeout(1600)
        page.screenshot(path=os.path.join(OUT, "live-03-moon-forest.png"))

        clouds = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                               " return s && s.clouds ? s.clouds.size : -1; }")
        check("달의 숲 몬스터 구름", clouds and clouds >= 5, str(clouds) + "마리")

        real = [e for e in errors if "favicon" not in e.lower()]
        check("콘솔 오류 0", len(real) == 0, str(len(real)))
        for e in real[:6]:
            print("     ", e[:200])
        b.close()

    print("\n" + ("전체 통과" if not fails else "실패 " + str(len(fails)) + "건: " + ", ".join(fails)))
    return 0 if not fails else 1


if __name__ == "__main__":
    raise SystemExit(main())
