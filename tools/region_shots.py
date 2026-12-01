#!/usr/bin/env python3
"""전 지역 전용 타일셋 + 도트 대화창 확인용 스크린샷.

새 계정으로 마을에 들어간 뒤, 고품질 그림을 적용한 지역들을 차례로 열어 대표 뷰를 찍고,
마지막으로 마비노기풍 대화창(PC·아이폰)과 유적 조사 창을 찍습니다.

  python3 tools/region_shots.py
  SHOT_ONLY=lava,glacier,dialog python3 tools/region_shots.py
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import hd_shots as H  # noqa: E402  (서버·카메라 도우미)
import npc_shots as N  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

OUT = os.path.join(ROOT, "preview")
BASE = H.BASE


# (파일 이름, 지역 scene key, 카메라 x, y, 줌, 설명)
SHOTS = [
    ("region-01-swamp", "region-swamp", 25.4, 24.0, 1.0, "그림자 늪지 — 용 두개골과 뒤틀린 고목"),
    ("region-02-swamp-over", "region-swamp", 20.0, 19.0, 0.5, "그림자 늪지 — 진흙 바닥·보라 독 늪지 전체"),
    ("region-03-canyon", "region-canyon", 21.0, 17.0, 1.0, "용굴 협곡 — 용 화석과 붉은 바위탑"),
    ("region-04-canyon-over", "region-canyon", 21.0, 18.0, 0.5, "용굴 협곡 — 협곡 바위 벽 전체"),
    ("region-05-frost-peak", "region-frost-peak", 19.6, 14.6, 1.0, "서리 봉우리 — 거대 얼음 수정과 설원"),
    ("region-06-frost-over", "region-frost-peak", 20.0, 18.0, 0.5, "서리 봉우리 — 눈·얼음 바닥 전체"),
    ("region-07-frozen-ruins", "region-frozen-ruins", 19.0, 16.0, 1.0, "얼어붙은 고대 유적 — 얼어붙은 왕좌"),
    ("region-08-forgotten", "region-forgotten-kingdom", 23.0, 17.4, 1.0, "잊혀진 왕국 — 계단 위 대왕좌와 대아치"),
    ("region-09-glacier-island", "region-glacier-island", 19.0, 15.6, 1.0, "빙하의 섬 — 얼어붙은 수정 신전"),
    ("region-10-lava", "region-lava-mountains", 21.0, 17.0, 1.0, "용암의 산맥 — 용암 강과 현무암 절벽"),
    ("region-11-lava-over", "region-lava-mountains", 22.0, 18.0, 0.5, "용암의 산맥 — 화산과 용암 지대 전체"),
    ("region-12-volcano", "region-volcano-island", 20.0, 13.4, 1.0, "화산섬 — 분화구와 흑요석 가시"),
    ("region-13-yailin", "region-yailin-port", 12.0, 19.6, 1.0, "예일린 항구 — 범선·부두·기중기"),
    ("region-14-yailin-town", "region-yailin-port", 26.0, 21.0, 0.8, "예일린 항구 — 광장과 푸른 난간"),
    ("region-15-lumina", "region-lumina-island", 19.0, 16.4, 1.0, "루미나 섬 — 거대 마법 수정과 룬 차원문"),
]


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]

    def want(name):
        return not only or any(k in name for k in only)

    os.makedirs(OUT, exist_ok=True)
    server = H.start_server()
    errs = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=60000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=30000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "rg%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "region1234")
            page.fill("#signup-pw2", "region1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=30000)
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
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
            page.wait_for_timeout(2400)

            def shot(name):
                path = os.path.join(OUT, name + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            # ── 도트 대화창(PC·화면) — 마을 촌장에게 말 걸기 (지역을 옮기기 전에) ──
            if want("dialog"):
                N.look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(600)
                opened = N.near_npc(page, "elder", 28.2, 30.4)
                page.wait_for_timeout(700)
                print("     · 대화 열림:", opened)
                N.look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(400)
                shot("dialog-01-frame-desktop")
                # 휴대폰(iPhone 390×844)
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(1200)
                N.look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(500)
                shot("dialog-02-frame-iphone")
                page.set_viewport_size({"width": 1440, "height": 900})
                page.wait_for_timeout(800)
                try:
                    page.click("#nd-close", timeout=2500)
                    page.wait_for_timeout(400)
                except Exception:
                    pass

            for name, scene, x, y, z, label in SHOTS:
                if not want(name):
                    continue
                H.look(page, x, y, z, scene)
                page.wait_for_timeout(1800)
                H.look(page, x, y, z, scene)
                page.wait_for_timeout(900)
                print("  ·", label)
                shot(name)

            print("  · 콘솔 오류:", len(errs))
            for e in errs[:8]:
                print("     ", e)
            browser.close()
    finally:
        server.terminate()


if __name__ == "__main__":
    main()
