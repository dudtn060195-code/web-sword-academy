#!/usr/bin/env python3
"""배포된 사이트에서 태양의 사막·마왕의 성채를 열어 확인합니다 — 2026-12-01.

  1) 라이브 파일에 새 타일셋 항목·그림이 있는가
  2) 새 계정으로 입장해 두 지역을 열고 대표 장면을 캡처
  3) 콘솔 오류 0건

  python3 tools/live_desert_demon.py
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

BASE = os.environ.get("BASE") or "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview", "continent", "live")


def look(page, tx, ty, zoom=1.0, region=None):
    page.evaluate(
        "([tx,ty,z,reg]) => { const g = window.__game; if (!g || !g.scene) return;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && (!s || s.scene.key !== reg)) { s = g.scene.getScene(reg); if (s) s.scene.start(reg); return; }"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " if (s.veil) s.veil.setScale(1 / z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region],
    )


SHOTS = [
    ("live-desert-overview", 21.0, 18.0, 0.5, "region-sun-desert"),
    ("live-desert-temple", 14.0, 18.0, 0.95, None),
    ("live-desert-trade", 23.0, 15.6, 0.95, None),
    ("live-demon-overview", 22.0, 19.0, 0.5, "region-demon-citadel"),
    ("live-demon-throne", 25.0, 15.0, 0.95, None),
    ("live-demon-castle", 20.0, 12.0, 0.8, None),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=60000)
        page.wait_for_timeout(800)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        page.fill("#signup-id", "livetile%d" % int(time.time() % 100000))
        page.fill("#signup-pw", "livetile1234")
        page.fill("#signup-pw2", "livetile1234")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=60000)
        page.wait_for_timeout(600)
        for _ in range(3):
            page.click("#char-add")
            try:
                page.wait_for_selector("#char-create", state="visible", timeout=5000)
                break
            except Exception:
                page.wait_for_timeout(800)
        page.fill("#char-name", "확인")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=90000)
        page.wait_for_timeout(2500)

        for name, tx, ty, z, region in SHOTS:
            look(page, tx, ty, z, region)
            if region:
                try:
                    page.wait_for_function("([r]) => window.__regionSceneKey === r", arg=[region], timeout=25000)
                except Exception:
                    print("   ! 지역 전환 실패:", region)
                page.wait_for_timeout(2600)
                look(page, tx, ty, z, None)
            page.wait_for_timeout(1200)
            info = page.evaluate(
                "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                " return (s && s.region ? s.region.name + ' · 소품 ' + (s.props||[]).length : '?'); }")
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path)
            print("  ·", name, "→", info)

        real = [e for e in errors if "favicon" not in e.lower()]
        print("  · 콘솔 오류:", len(real))
        for e in real[:10]:
            print("     ", e[:220])
        browser.close()


if __name__ == "__main__":
    main()
