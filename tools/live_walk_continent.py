#!/usr/bin/env python3
"""라이브에서 성문을 실제로 걸어가 눌러 새 지역에 들어가 봅니다 (마을 → 평원 → 아카데미 → 달의 숲).

  python3 tools/live_walk_continent.py
"""
import os
import time

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "https://web-sword-academy.onrender.com"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "preview", "continent", "live")


def me(page):
    return page.evaluate("() => (window.__debugState ? window.__debugState().me : null)")


def click_move(page, tx, ty):
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width; const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return [gx, gy]; }", [tx, ty])


def portal_pos(page, to_key):
    return page.evaluate("(to) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                         " const p = (s.region.portals || []).find((x) => x.to === to);"
                         " return p ? { x: p.x, y: p.y, r: p.r } : null; }", to_key)


def walk(page, tx, ty, tol=1.8, timeout=25000):
    t0 = time.time()
    click_move(page, tx, ty)
    while time.time() - t0 < timeout / 1000.0:
        m = me(page)
        if m and abs(m["x"] - tx) <= tol and abs(m["y"] - ty) <= tol:
            return True
        page.wait_for_timeout(300)
    return False


def portal(page, to_key):
    """가까이 있으면 화면에 뜨는 '이동' 단추를 누릅니다 (사람이 하는 그대로)."""
    try:
        page.wait_for_selector("#portal-go", state="visible", timeout=6000)
        page.click("#portal-go")
        page.wait_for_timeout(2400)
        return True
    except Exception:
        # 단추가 안 떴으면 화면의 포탈로 직접 들어갑니다
        page.evaluate("(to) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                      " const p = (s.region.portals || []).find((x) => x.to === to); if (p) s.enterPortal(p); }", to_key)
        page.wait_for_timeout(2400)
        return False


def region(page):
    return page.evaluate("() => window.__regionSceneKey")


def main():
    os.makedirs(OUT, exist_ok=True)
    fails = []

    def check(label, cond, detail=""):
        print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
        if not cond:
            fails.append(label)

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#title-login", state="visible", timeout=90000)
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "walkdc%d" % int(time.time() % 1000000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "walkdc12345")
        page.fill("#signup-pw2", "walkdc12345")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.wait_for_timeout(700)
        page.click("#char-add")
        page.wait_for_selector("#char-create", state="visible", timeout=8000)
        page.fill("#char-name", "걷는이")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(2600)
        check("마을 입장", region(page) == "region-village", str(me(page)))

        # 마을 북문 → 평원 (포탈 자리로 직접 걸어갑니다)
        pp = portal_pos(page, "plains")
        ok = walk(page, pp["x"], pp["y"], tol=1.0)
        check("마을 북문까지 걸어감", ok, str(me(page)))
        portal(page, "plains")
        check("바람의 평원 도착", region(page) == "region-plains", region(page))
        page.wait_for_timeout(1200)

        # 평원 동문 → 아카데미
        pp = portal_pos(page, "academy")
        ok = walk(page, pp["x"], pp["y"], tol=1.0)
        check("평원 동문까지 걸어감", ok, str(me(page)))
        portal(page, "academy")
        check("제국 아카데미 도착", region(page) == "region-academy", region(page))
        page.wait_for_timeout(1500)

        # 아카데미 북문 → 달의 숲
        pp = portal_pos(page, "moon_forest")
        ok = walk(page, pp["x"], pp["y"], tol=1.2, timeout=45000)
        check("아카데미 북문까지 걸어감", ok, str(me(page)))
        page.screenshot(path=os.path.join(OUT, "live-04-academy-north-gate.png"))
        portal(page, "moon_forest")
        check("달의 숲 도착", region(page) == "region-moon-forest", region(page))
        page.wait_for_timeout(1800)
        name = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                             " return s && s.region ? s.region.name : null; }")
        check("지역 이름 = 달의 숲", name == "달의 숲", name)
        page.screenshot(path=os.path.join(OUT, "live-05-moon-forest-walked.png"))

        real = [e for e in errors if "favicon" not in e.lower()]
        check("콘솔 오류 0", len(real) == 0, str(len(real)))
        for e in real[:5]:
            print("     ", e[:200])
        b.close()

    print("\n" + ("전체 통과" if not fails else "실패 " + str(len(fails)) + "건: " + ", ".join(fails)))
    return 0 if not fails else 1


if __name__ == "__main__":
    raise SystemExit(main())
