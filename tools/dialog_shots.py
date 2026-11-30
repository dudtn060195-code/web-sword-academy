#!/usr/bin/env python3
"""마비노기풍 NPC 대화창 캡처 — 교관(전용 일러스트) · 일반 NPC · 아이폰 화면.

  python3 tools/dialog_shots.py
  SHOT_ONLY=desk-elder python3 tools/dialog_shots.py

대화창 상태(초상화 클래스·크기, 상자 높이·스크롤)도 함께 찍어 확인합니다.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import npc_shots as N  # noqa: E402  (서버·걷기 도우미를 그대로 씁니다)
from playwright.sync_api import sync_playwright  # noqa: E402

OUT = os.path.join(ROOT, "preview")
BASE = os.environ.get("BASE") or N.BASE
LIVE = "127.0.0.1" not in BASE and "localhost" not in BASE


def dump(page):
    return page.evaluate("""() => {
      const d = document.getElementById('npc-dialog');
      const stand = document.getElementById('nd-portrait-box');
      const img = document.getElementById('nd-portrait');
      const card = d && d.querySelector('.nd-card');
      const cs = card && getComputedStyle(card);
      return {
        open: !!d && !d.classList.contains('hidden'),
        standClass: stand ? stand.className : null,
        standRect: stand ? [Math.round(stand.getBoundingClientRect().left), Math.round(stand.getBoundingClientRect().top),
                            Math.round(stand.getBoundingClientRect().width), Math.round(stand.getBoundingClientRect().height)] : null,
        standDisplay: stand ? getComputedStyle(stand).display : null,
        imgSrc: img ? (img.src || '').slice(0, 24) + '…' + (img.src || '').length : null,
        imgBox: img ? [img.naturalWidth, img.naturalHeight, Math.round(img.getBoundingClientRect().width),
                       Math.round(img.getBoundingClientRect().height)] : null,
        cardRect: card ? [Math.round(card.getBoundingClientRect().left), Math.round(card.getBoundingClientRect().top),
                          Math.round(card.getBoundingClientRect().width), Math.round(card.getBoundingClientRect().height)] : null,
        scroll: card ? [card.scrollHeight, card.clientHeight] : null,
        maxH: cs ? cs.maxHeight : null
      };
    }""")


def login(page):
    page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
    page.wait_for_selector("#title-login", state="visible", timeout=60000)
    page.click("#title-login")
    page.wait_for_selector("#login-id", state="visible", timeout=30000)
    page.wait_for_timeout(700)
    page.click("#to-signup")
    page.wait_for_timeout(300)
    cid = "dlg%d" % (int(__import__("time").time()) % 100000)
    page.fill("#signup-id", cid)
    page.fill("#signup-pw", "dialog1234")
    page.fill("#signup-pw2", "dialog1234")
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
    page.wait_for_timeout(2600)



def in_battle(page):
    try:
        return bool(page.evaluate("() => { const s=window.__game.scene.getScene(window.__regionSceneKey); return s && s.inBattle; }"))
    except Exception:
        return False


def flee_if_battle(page):
    if not in_battle(page):
        return False
    try:
        page.evaluate("() => window.__debugAction('flee')")
    except Exception:
        pass
    page.wait_for_timeout(2200)
    return True


def go(page, tx, ty, tries=26):
    """걸어갑니다 — 가는 길에 훈련 허수아비와 부딪혀 전투가 열리면 도망쳐 이어 걷습니다."""
    for _ in range(3):
        N.walk_to(page, tx, ty, tries=tries)
        if flee_if_battle(page):
            continue
        me = N.player_pos(page)
        if me and abs(me["x"] - tx) < 1.2 and abs(me["y"] - ty) < 1.2:
            return True
    return False



def travel2(page, tx, ty, tries=3):
    """포탈 앞으로 걸어가 '이동/들어가기'를 누릅니다 (전투가 열리면 도망쳐 이어서).
    문 앞은 걷는 칸이 좁아 몇 군데 자리에서 다시 디뎌 봅니다."""
    offsets = [(0, 0), (0, 0.7), (0.6, 0.2), (-0.6, 0.2), (0, 1.2), (0.9, 0.6), (-0.9, 0.6)]
    for _ in range(tries):
        for ox, oy in offsets:
            if flee_if_battle(page):
                continue
            N.click_tile(page, tx + ox, ty + oy)
            page.wait_for_timeout(900)
            if page.evaluate("() => !document.getElementById('portal-prompt').classList.contains('hidden')"):
                page.click("#portal-go")
                page.wait_for_timeout(3000)
                return True
        if flee_if_battle(page):
            continue
    return False


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]

    def want(name):
        return not only or any(k in name for k in only)

    server = None if LIVE else N.start_server()
    print('  · 대상:', BASE)
    fails = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errs = []
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            login(page)

            def shot(name):
                path = os.path.join(OUT, name + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            def close_dialog():
                try:
                    page.click("#nd-close", timeout=2500)
                    page.wait_for_timeout(300)
                except Exception:
                    pass

            # ── 일반 NPC(촌장) — 도트 그림 + 갈색 상자 ──
            if want("desk-elder"):
                N.look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(500)
                ok = N.near_npc(page, "elder", 28.2, 30.4)
                page.wait_for_timeout(500)
                print("     · 대화 열림:", ok, dump(page))
                shot("dialog-01-elder-desktop")
                close_dialog()

            # ── 아이폰(390×844) — 일반 NPC ──
            if want("mob-elder"):
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(900)
                N.look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(400)
                ok = N.near_npc(page, "elder", 28.2, 30.4)
                page.wait_for_timeout(500)
                print("     · 모바일 대화 열림:", ok, dump(page))
                shot("dialog-02-elder-iphone")
                close_dialog()
                page.set_viewport_size({"width": 1440, "height": 900})
                page.wait_for_timeout(600)

            # ── 본관 홀 교관(레온) — 전용 일러스트 ──
            if want("desk-leon") or want("mob-leon"):
                page.set_viewport_size({"width": 1440, "height": 900})
                page.wait_for_timeout(400)
                if N.cur_region(page) != "academy_hall":
                    flee_if_battle(page)
                    travel2(page, 31.0, 12.2)          # 마을 북문 → 바람의 평원
                    travel2(page, 42.0, 12.5)          # 평원 동쪽 성문 → 제국 아카데미
                    travel2(page, 30.0, 27.2)          # 아카데미 본관 정문 → 4층 홀
                print("     · 지역:", N.cur_region(page))
                # 1층 물의 오러 교관실 문(홀 포탈 40.5,30.5) → 방 안 레온(7.8,4.4)
                travel2(page, 40.5, 30.5)
                print("     · 지역:", N.cur_region(page))
                # 1층 물의 오러 교관실 문(홀 포탈 40.5,30.5) → 방 안 레온(7.8,4.4)
                go(page, 40.5, 30.5)
                page.wait_for_timeout(700)
                try:
                    page.wait_for_selector("#portal-prompt:not(.hidden)", state="visible", timeout=6000)
                    page.click("#portal-go")
                    page.wait_for_timeout(2600)
                except Exception as e:
                    print("     ! 교관실 문 열기 실패", e)
                print("     · 지역:", N.cur_region(page))
                N.look(page, 8.0, 5.0, 1.2)
                page.wait_for_timeout(800)
                ok = N.near_npc(page, "leon", 7.8, 4.4)
                page.wait_for_timeout(600)
                print("     · 교관 대화 열림:", ok, dump(page))
                if want("desk-leon"):
                    shot("dialog-03-instructor-desktop")
                if want("mob-leon"):
                    page.set_viewport_size({"width": 390, "height": 844})
                    page.wait_for_timeout(900)
                    N.look(page, 8.0, 6.0, 0.62)
                    page.wait_for_timeout(500)
                    print("     · 교관 모바일:", dump(page))
                    shot("dialog-04-instructor-iphone")
                    page.set_viewport_size({"width": 1440, "height": 900})
                close_dialog()

            real = [e for e in errs if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real), real[:3])
            browser.close()
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=5)
            except Exception:
                server.kill()
    print("실패", len(fails))


if __name__ == "__main__":
    main()
