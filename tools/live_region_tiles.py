#!/usr/bin/env python3
"""라이브(배포된 사이트)에서 새 타일셋 지역과 도트 대화창을 확인합니다.

  BASE=https://web-sword-academy.onrender.com python3 tools/live_region_tiles.py
  SHOT_ONLY=lava,dialog python3 tools/live_region_tiles.py

콘솔 오류 수와 함께 preview/live-<이름>.png 로 저장합니다.
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import hd_shots as H  # noqa: E402  (look: 카메라/지역 전환)
import npc_shots as N  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = os.environ.get("BASE") or "https://web-sword-academy.onrender.com"
OUT = os.path.join(ROOT, "preview")

SHOTS = [
    ("lava", "region-lava-mountains", 21.0, 17.0, 1.0),
    ("glacier", "region-glacier-island", 19.0, 15.6, 1.0),
    ("ruins", "region-frozen-ruins", 19.0, 16.0, 1.0),
    ("forgotten", "region-forgotten-kingdom", 23.0, 17.4, 1.0),
    ("swamp", "region-swamp", 25.4, 24.0, 1.0),
    ("port", "region-yailin-port", 12.0, 19.6, 1.0),
    ("lumina", "region-lumina-island", 19.0, 16.4, 1.0),
]


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]

    def want(name):
        return not only or any(k in name for k in only)

    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
        page = b.new_page(viewport={"width": 1440, "height": 900})
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=60000)
        page.wait_for_timeout(700)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "lv%d" % (int(time.time()) % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "live12345")
        page.fill("#signup-pw2", "live12345")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=60000)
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
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=90000)
        page.wait_for_timeout(2600)

        def shot(name):
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path)
            print("  ·", os.path.relpath(path, ROOT))

        if want("dialog"):
            # 라이브는 첫 로딩이 느려 씬의 view가 늦게 준비됩니다 — 준비될 때까지 기다립니다.
            try:
                page.wait_for_function(
                    "() => { const g = window.__game; const k = window.__regionSceneKey;"
                    " const s = g && k && g.scene && g.scene.getScene(k); return !!(s && s.view && s.cameras); }",
                    timeout=60000)
            except Exception as e:
                print("     · 씬 대기 실패:", e)
            page.wait_for_timeout(1500)
            N.look(page, 28.2, 30.4, 1.15)
            page.wait_for_timeout(700)
            opened = N.near_npc(page, "elder", 28.2, 30.4)
            page.wait_for_timeout(700)
            print("     · 라이브 대화 열림:", opened)
            N.look(page, 28.2, 30.4, 1.15)
            page.wait_for_timeout(400)
            shot("live-dialog-desktop")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(1200)
            N.look(page, 28.2, 30.4, 1.15)
            page.wait_for_timeout(500)
            shot("live-dialog-iphone")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(700)
            try:
                page.click("#nd-close", timeout=2500)
            except Exception:
                pass

        for name, scene, x, y, z in SHOTS:
            if not want(name):
                continue
            H.look(page, x, y, z, scene)
            page.wait_for_timeout(1900)
            H.look(page, x, y, z, scene)
            page.wait_for_timeout(900)
            shot("live-region-" + name)
        print("  · 콘솔 오류:", len(errs))
        for e in errs[:6]:
            print("     ", e)
        b.close()


if __name__ == "__main__":
    main()
