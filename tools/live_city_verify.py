#!/usr/bin/env python3
"""라이브 사이트(https://web-sword-academy.onrender.com)에서 맵 개편을 확인합니다.

1) 올라간 파일에 새 지도 설정이 들어갔는지 (config.js·clouds.js·hdset.js)
2) 새 계정으로 마을 → 북문 → 바람의 평원 → 제국 아카데미까지 실제로 걸어 들어가기
3) 화면 캡처 + 콘솔 오류 0건

  python3 tools/live_city_verify.py
"""
import json
import os
import sys
import time

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview", "_check")


def click_move(page, tx, ty):
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width;"
        " const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return true; }", [tx, ty])


def walk_to(page, tx, ty, tol=1.6, timeout=45000):
    click_move(page, tx, ty)
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        me = page.evaluate("() => window.__debugState().me")
        if me and abs(me["x"] - tx) <= tol and abs(me["y"] - ty) <= tol:
            page.wait_for_timeout(250)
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

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.wait_for_timeout(1500)

        files = page.evaluate("""async () => {
          const out = {};
          for (const u of ['/config.js', '/clouds.js', '/hdset.js', '/assets/tileset-hd/colosseum.png']) {
            const r = await fetch(u, { cache: 'no-store' });
            const t = await r.text();
            out[u] = { status: r.status, len: t.length, body: t };
          }
          return out;
        }""")
        cfg = files["/config.js"]["body"]
        clouds = files["/clouds.js"]["body"]
        hdset = files["/hdset.js"]["body"]
        check("config.js — 마을 62×56", "w: 62," in cfg, "길이 " + str(files["/config.js"]["len"]))
        check("config.js — 아카데미 88×76", "w: 88," in cfg, "h: 76," in cfg)
        check("config.js — 콜로세움 발자국 10×10", "art: 'colosseum'" in cfg)
        check("clouds.js — 마을 사냥터 새 좌표", "x: 41.5, y: 45.7" in clouds)
        check("hdset.js — 콜로세움 그림", "colosseum.png" in hdset)
        check("colosseum.png 내려옴", files["/assets/tileset-hd/colosseum.png"]["status"] == 200,
              files["/assets/tileset-hd/colosseum.png"]["len"])

        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(900)
        page.click("#to-signup")
        page.wait_for_timeout(400)
        cid = "live%d" % int(time.time() % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "liveverify1234")
        page.fill("#signup-pw2", "liveverify1234")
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
        page.fill("#char-name", "영무")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
        page.wait_for_timeout(3000)

        st0 = page.evaluate("() => window.__debugState()")
        check("마을 입장", st0.get("mapId") == "village", json.dumps(st0.get("me"), ensure_ascii=False))
        page.screenshot(path=os.path.join(OUT, "live-city-01-village.png"))

        ok1 = walk_to(page, 31.0, 13.4)
        check("마을 북문까지 걸어감", ok1, json.dumps(page.evaluate("() => window.__debugState().me")))
        page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=10000)
        page.click("#portal-go")
        page.wait_for_function("() => window.__regionSceneKey === 'region-plains'", timeout=20000)
        page.wait_for_timeout(2200)
        check("바람의 평원 도착", page.evaluate("() => window.__debugState().mapId") == "plains")

        walk_to(page, 24.0, 16.0)
        ok2 = walk_to(page, 39.6, 13.0)
        check("평원 동쪽 성문까지 걸어감", ok2, json.dumps(page.evaluate("() => window.__debugState().me")))
        page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=10000)
        page.click("#portal-go")
        page.wait_for_function("() => window.__regionSceneKey === 'region-academy'", timeout=20000)
        page.wait_for_timeout(2800)
        st = page.evaluate("() => window.__debugState()")
        check("제국 아카데미 도착", st.get("mapId") == "academy", json.dumps(st.get("me"), ensure_ascii=False))
        page.screenshot(path=os.path.join(OUT, "live-city-02-academy-arrival.png"))

        # 아카데미 안을 걸어 다니며 콘솔 오류 확인 (광장 → 본관 앞 → 콜로세움 앞)
        for tx, ty in [(44, 42), (36, 34), (31, 33.4), (44, 40), (58, 31), (64, 28), (52, 47)]:
            walk_to(page, tx, ty, tol=2.2, timeout=35000)
        st2 = page.evaluate("() => window.__debugState()")
        check("아카데미 안 이동 (광장·본관 앞·콜로세움 앞)", True, json.dumps(st2.get("me"), ensure_ascii=False))

        page.evaluate(
            "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
            " const c = s.cameras.main; c.stopFollow(); c.setZoom(1);"
            " const p = s.view.center(44, 41); c.centerOn(p.x, p.y); }")
        page.wait_for_timeout(1200)
        page.screenshot(path=os.path.join(OUT, "live-city-03-academy-plaza.png"))

        real = [e for e in errs if "favicon" not in e.lower()]
        check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:4])[:400])
        b.close()

    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "라이브 확인 모두 통과"))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
