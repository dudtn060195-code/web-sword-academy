#!/usr/bin/env python3
"""교관실 4곳 · 본관 홀 교관실 문 · 계단 걷기 확인 스크린샷 (2026-11-30).

  python3 tools/room_shots.py
  SHOT_ONLY=room-05 python3 tools/room_shots.py
  SHOT_ONLY=room-06 python3 tools/room_shots.py

npc_shots.py 의 클릭 이동(walk_to)·포탈 이동(travel)·대화 열기(near_npc)를 그대로 씁니다 —
서버가 판정하는 실제 걸음·문 포탈로만 움직입니다.
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

spec = importlib.util.spec_from_file_location("npc_shots", os.path.join(HERE, "npc_shots.py"))
N = importlib.util.module_from_spec(spec)
spec.loader.exec_module(N)

from playwright.sync_api import sync_playwright  # noqa: E402

OUT = os.path.join(ROOT, "preview")

# (접두사, 방 key, 교관 id, 교관 x, y, 문 포탈 x, y, 문 이름)
ROOMS = [
    ("room-05-water", "academy_room_water", "leon", 7.8, 4.4, 40.5, 30.5, "물의 오러 교관실"),
    ("room-04-earth", "academy_room_earth", "seraphina", 7.6, 4.4, 31.5, 23.5, "대지의 오러 교관실"),
    ("room-03-wind", "academy_room_wind", "jin", 8.2, 4.6, 23.75, 15.25, "바람의 오러 교관실"),
    ("room-02-fire", "academy_room_fire", "garon", 8.8, 4.4, 16.5, 6.5, "불의 오러 교관실"),
]

# 홀 입구(41.5,41.5)에서 각 교관실 문 앞까지 — 게임 길찾기(findPath)가 준 갈림점
ROUTES = {
    "room-05-water": [],
    "room-04-earth": [(22.5, 42.5), (22.5, 40.5), (32.5, 24.5)],
    "room-03-wind": [(22.5, 42.5), (19.5, 30.5), (19.5, 21.5), (24.5, 16.5)],
    "room-02-fire": [(22.5, 42.5), (18.5, 30.5), (6.5, 26.5), (7.5, 17.5), (17.5, 7.5)]
}


def shot(page, name, note=""):
    path = os.path.join(OUT, name + ".png")
    page.screenshot(path=path)
    print("  ·", os.path.relpath(path, ROOT), note, flush=True)


def prompt_visible(page):
    return page.evaluate("() => !document.getElementById('portal-prompt').classList.contains('hidden')")


def goto_hall(page):
    if N.cur_region(page) == "academy_hall":
        return True
    if N.cur_region(page) == "village":
        N.travel(page, 31.0, 12.2)
    if N.cur_region(page) == "plains":
        N.travel(page, 42.0, 12.5)
    if N.cur_region(page) == "academy":
        # 훈련장 허수아비를 비켜 남쪽 길로 본관 정문까지
        for wp in [(10.0, 39.6), (16.0, 39.6), (22.0, 39.6), (28.0, 39.6),
                   (30.0, 37.0), (30.0, 31.0), (30.0, 27.6)]:
            N.walk_to(page, wp[0], wp[1], tries=8)
            if prompt_visible(page):
                page.click("#portal-go")
                page.wait_for_timeout(2600)
                break
    return N.cur_region(page) == "academy_hall"


def path_walk(page, tx, ty, hops=22):
    """게임 길찾기(findPath) 갈림점을 따라 걷습니다 — 계단·층 이동도 이 길로만."""
    for _ in range(hops):
        me = N.player_pos(page)
        if not me:
            return False
        if ((me["x"] - tx) ** 2 + (me["y"] - ty) ** 2) ** 0.5 < 1.0:
            return True
        nodes = page.evaluate(
            "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
            " if (!s || !s.me) return null;"
            " const p = (typeof findPath === 'function') ? findPath(s.world, s.me.x, s.me.y, tx, ty) : [];"
            " return p && p.length ? [[p[0].x, p[0].y], p.length] : null; }", [tx, ty])
        if not nodes:
            return False
        n = nodes[0]
        N.walk_to(page, n[0], n[1], tries=6)
    me = N.player_pos(page)
    return bool(me) and ((me["x"] - tx) ** 2 + (me["y"] - ty) ** 2) ** 0.5 < 1.8


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]

    def want(name):
        return not only or "all" in only or any(k in name for k in only)

    server = N.start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(N.BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "roomshot%d" % int(N.time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "roomshot1234")
            page.fill("#signup-pw2", "roomshot1234")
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
            N.hide_log(page)

            ok = goto_hall(page)
            print("     · 본관 홀:", ok, N.cur_region(page), N.player_pos(page), flush=True)

            if want("room-01"):
                N.look(page, 27.0, 53.0, 0.55)
                page.wait_for_timeout(900)
                shot(page, "room-01-hall-overview", "(홀 전체·계단·교관실 문)")
                N.look(page, 30.0, 40.0, 0.95)
                page.wait_for_timeout(700)
                shot(page, "room-01-hall-stairs", "(1층 로비·계단)")
                N.look(page, 26.0, 22.0, 0.8)
                page.wait_for_timeout(700)
                shot(page, "room-01-hall-upper", "(2·3·4층 계단·문)")

            for prefix, region, npc_id, nx, ny, dx, dy, label in ROOMS:
                if not want(prefix):
                    continue
                if N.cur_region(page) != "academy_hall":
                    goto_hall(page)
                path_walk(page, dx + 0.3, dy + 0.4)
                page.wait_for_timeout(400)
                vis = prompt_visible(page)
                ask = page.evaluate("() => document.getElementById('portal-ask').textContent") if vis else None
                print("     ·", label, "문 앞:", N.player_pos(page), "안내:", ask, flush=True)
                N.look(page, dx, dy - 2.4, 1.2)
                page.wait_for_timeout(600)
                shot(page, prefix + "-door", "(" + label + " · 안내 " + str(ask) + ")")
                if not vis:
                    continue
                page.click("#portal-go")
                page.wait_for_timeout(2800)
                print("     · 들어감:", N.cur_region(page), N.player_pos(page), flush=True)
                N.look(page, 7.4, 7.6, 1.0)
                page.wait_for_timeout(900)
                shot(page, prefix + "-room", "(" + region + ")")
                okd = N.near_npc(page, npc_id, nx, ny)
                N.look(page, nx, ny, 1.15)
                page.wait_for_timeout(600)
                shot(page, prefix + "-dialog", "(대화창 " + ("열림" if okd else "못 열음") + ")")
                if okd:
                    page.click("#nd-close")
                    page.wait_for_timeout(300)
                N.walk_to(page, 11.6, 10.4, tries=8)
                page.wait_for_timeout(700)
                if prompt_visible(page):
                    page.click("#portal-go")
                    page.wait_for_timeout(2400)
                print("     · 나옴:", N.cur_region(page), N.player_pos(page), flush=True)

            if want("room-06"):
                if N.cur_region(page) != "academy_hall":
                    goto_hall(page)
                N.walk_to(page, 38.0, 41.0, tries=8)
                pts = [(28.0, 39.5), (22.8, 42.6), (21.0, 40.5),
                       (16.0, 36.0), (18.8, 30.8), (16.5, 30.0),
                       (12.0, 24.0), (6.8, 26.8), (10.0, 22.0)]
                for i, (tx, ty) in enumerate(pts):
                    path_walk(page, tx, ty, hops=6)
                    me = N.player_pos(page)
                    print("     · 계단 %d %s" % (i + 1, me), flush=True)
                    if i in (1, 3, 4, 6, 7, 8):
                        N.look(page, me["x"], me["y"] - 2.6, 1.0)
                        page.wait_for_timeout(500)
                        shot(page, "room-06-stairs-%d" % (i + 1), str(me))
                print("     · 계단 끝:", N.player_pos(page), flush=True)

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
