#!/usr/bin/env python3
"""NPC 21명 · 4대 오러 교관 대화창 초상화 · 퀘스트 표시(! · ?) 확인 스크린샷.

  python3 tools/npc_shots.py
  SHOT_ONLY=npc-06 python3 tools/npc_shots.py

실제 플레이처럼 합니다 — NPC 타일을 눌러 걸어가고, 화면 아래 '말 걸기' 단추를 눌러
대화창을 엽니다. (서버가 거리를 확인하므로 이 방식이어야 대화가 열립니다)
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

PORT = int(os.environ.get("SHOT_PORT", "3499"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


def node_bin():
    env_bin = os.environ.get("NODE_BIN")
    if env_bin and os.path.exists(env_bin):
        return env_bin
    found = shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/tools/node20/bin/node", "/workspace/.local/node/bin/node"):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-npc-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    env["DATA_FILE"] = data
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
    raise SystemExit("서버가 응답하지 않습니다")


def look(page, tx, ty, zoom=1.0, region=None):
    page.evaluate(
        "([tx,ty,z,reg]) => { const g = window.__game;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && s.scene.key !== reg) { s.scene.start(reg); return; }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region],
    )


def enter_region(page, key):
    page.evaluate("(k) => { const g = window.__game; const s = g.scene.getScene(window.__regionSceneKey);"
                  " if (s.scene.key !== k) s.scene.start(k); }", key)
    page.wait_for_timeout(2200)


def put_player(page, tx, ty, region=None):
    """화면에서 그 타일을 눌러 걸어가게 합니다 (서버가 거리를 확인하는 실제 이동)."""
    box = page.query_selector("canvas").bounding_box()
    pos = page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const cam = s.cameras.main; const c = s.game.canvas.getBoundingClientRect();"
        " const p = s.view.center(tx, ty);"
        " return [c.left + (p.x - cam.scrollX) * cam.zoom, c.top + (p.y - cam.scrollY) * cam.zoom]; }",
        [tx, ty])
    page.mouse.click(pos[0], pos[1])
    page.wait_for_timeout(600)


def kill_cloud(page, cloud_id):
    """몬스터 구름을 눌러 다가가 싸우고, 이길 때까지 '때리기'를 누릅니다."""
    pos = page.evaluate(
        "([id]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.clouds && s.clouds.get(id); if (!c) return null;"
        " const cam = s.cameras.main; const box = s.game.canvas.getBoundingClientRect();"
        " const p = s.view.center(c.x, c.y);"
        " return [box.left + (p.x - cam.scrollX) * cam.zoom, box.top + (p.y - cam.scrollY) * cam.zoom]; }",
        [cloud_id])
    if not pos:
        return False
    page.mouse.click(pos[0], pos[1])
    page.wait_for_timeout(2000)
    for _ in range(18):
        if page.evaluate("() => document.getElementById('battle-ui').classList.contains('hidden')"):
            return True
        btns = page.query_selector_all("#battle-cmds button")
        hit = False
        for b in btns:
            try:
                if b.is_visible() and b.is_enabled():
                    b.click()
                    hit = True
                    break
            except Exception:
                pass
        page.wait_for_timeout(950)
        if not hit:
            page.wait_for_timeout(400)
    return page.evaluate("() => document.getElementById('battle-ui').classList.contains('hidden')")


def dialog_open(page):
    return page.evaluate("() => { const d = document.getElementById('npc-dialog');"
                         " return !!d && !d.classList.contains('hidden'); }")


def player_dist(page, tx, ty):
    return page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " return s.me ? Math.hypot(s.me.x - tx, s.me.y - ty) : 99; }", [tx, ty])


def hide_log(page):
    # 로그 창이 지도 가운데를 덮으면 클릭이 먹히지 않습니다 — 확인용으로만 잠시 숨깁니다
    page.evaluate("() => { const g = document.getElementById('log'); if (g) g.style.display = 'none'; }")


def click_tile(page, tx, ty):
    """타일 자리로 걸어갑니다 — 게임의 클릭 이동(clickMove)을 그대로 부릅니다.
    (같은 A* 길찾기 · 같은 서버 이동 판정을 씁니다)"""
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const cam = s.cameras.main; const c = s.game.canvas.getBoundingClientRect();"
        " const p = s.view.center(tx, ty);"
        " const sx = (p.x - cam.worldView.x) * cam.zoom;"
        " const sy = (p.y - cam.worldView.y) * cam.zoom;"
        " s.clickMove(sx, sy); }",
        [tx, ty])
    page.wait_for_timeout(120)


def player_pos(page):
    return page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                         " return s.me ? { x: s.me.x, y: s.me.y } : null; }")


def walk_to(page, tx, ty, tries=26):
    """3타일씩 끊어 눌러 걸어갑니다 (화면 밖 먼 곳도 도착).
    NPC를 누르면 '말 걸기'가 되어 걷지 않으므로, NPC 곁은 비껴서 걷습니다."""
    for _ in range(tries):
        me = player_pos(page)
        if not me:
            return False
        d = ((me["x"] - tx) ** 2 + (me["y"] - ty) ** 2) ** 0.5
        if d < 1.0:
            return True
        k = min(1.0, 3.0 / max(d, 0.001))
        step = page.evaluate(
            "([mx,my,tx,ty,k]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
            " const npcs = (s.npcs || []).map((n) => ({ x: n.tileX, y: n.tileY }));"
            " let x = mx + (tx - mx) * k, y = my + (ty - my) * k;"
            " for (let i = 0; i < 6; i++) {"
            "   if (!npcs.some((n) => Math.hypot(n.x - x, n.y - y) < 1.4)) break;"
            "   const ang = (mx - tx) === 0 ? 1.57 : Math.atan2(my - ty, mx - tx) + 1.57;"
            "   x += Math.cos(ang) * 1.2; y += Math.sin(ang) * 1.2;"
            " } return [x, y]; }", [me["x"], me["y"], tx, ty, k])
        click_tile(page, step[0], step[1])
        page.wait_for_timeout(850)
    return False


def walk_near(page, tx, ty):
    """NPC 1.1타일 곁의 걸을 수 있는 자리로 걸어갑니다 (클릭 이동 · 도착 확인)."""
    if player_dist(page, tx, ty) < 1.6:
        return True
    spot = page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " for (let k = 0; k < 20; k++) {"
        "   const a = k * 0.42; const r = 1.1;"
        "   const x = tx + Math.cos(a) * r; const y = ty + Math.sin(a) * r * 0.9;"
        "   if (isWalkable(s.world, x, y)) return [x, y]; }"
        " return null; }", [tx, ty])
    if not spot:
        return False
    walk_to(page, spot[0], spot[1])
    page.wait_for_timeout(600)
    return player_dist(page, tx, ty) < 1.9


def near_npc(page, npc_id, tx, ty):
    """NPC 곁으로 걸어가 '말 걸기'로 대화창을 엽니다."""
    if dialog_open(page):
        return True
    for _ in range(3):
        walk_near(page, tx, ty)
        if dialog_open(page):
            page.wait_for_timeout(600)
            return True
        try:
            page.wait_for_selector("#npc-talk", state="visible", timeout=2500)
            page.click("#npc-talk")
        except Exception:
            continue
        try:
            page.wait_for_selector("#npc-dialog:not(.hidden)", state="visible", timeout=4000)
            page.wait_for_timeout(700)
            return True
        except Exception:
            continue
    return dialog_open(page)


def travel(page, tx, ty):
    """포탈(성문·문) 앞으로 걸어가 '이동/들어가기'를 눌러 실제로 지역을 바꿉니다."""
    walk_to(page, tx, ty)
    page.wait_for_timeout(700)
    try:
        page.wait_for_selector("#portal-prompt:not(.hidden)", state="visible", timeout=3000)
        page.click("#portal-go")
    except Exception:
        return False
    page.wait_for_timeout(2600)
    return True


def cur_region(page):
    return page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).region.key")


def ensure_region(page, key):
    """지금 지역에서 목표 지역까지 실제로 걸어가 들어갑니다."""
    for _ in range(6):
        cur = cur_region(page)
        if cur == key:
            return True
        if cur == "village":
            travel(page, 31.0, 12.2)            # 북문 → 바람의 평원
        elif cur == "plains":
            travel(page, 42.0, 12.5)            # 동쪽 성문 → 제국 아카데미
        elif cur == "academy":
            travel(page, 30.0, 28.8)            # 본관 정문 앞 → 4층 홀
        elif cur == "academy_hall":
            travel(page, 42.4, 41.6)            # 홀 → 아카데미
        elif cur == "academy_library" or cur == "academy_shop":
            travel(page, 12.6, 10.3 if cur == "academy_shop" else 15.6)
        else:
            return False
        page.wait_for_timeout(1200)
    return cur_region(page) == key


def main():
    only = [x for x in (os.environ.get("SHOT_ONLY") or "").split(",") if x]
    def want(name):
        return not only or any(k in name for k in only)
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "npcshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "npcshot1234")
            page.fill("#signup-pw2", "npcshot1234")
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

            # ── 마을 전체 (NPC 6명 · 촌장 ! ) ──
            if want("npc-01"):
                look(page, 31.0, 27.6, 0.78)
                page.wait_for_timeout(900)
                page.screenshot(path=os.path.join(OUT, "npc-01-village.png"))
                print("  · npc-01-village.png")

            # ── 촌장 — 대화창(퀘스트 목록) ──
            if want("npc-02"):
                look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(600)
                okd = near_npc(page, "elder", 28.2, 30.4)
                look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(500)
                page.screenshot(path=os.path.join(OUT, "npc-02-village-chief.png"))
                print("  · npc-02-village-chief.png  (대화창 " + ("열림" if okd else "못 열음") + ")")
                if okd:
                    page.click("#nd-close")
                    page.wait_for_timeout(300)

            # ── 장면 1 수락 → 사냥 → '?' 완료 가능 표시 ──
            if want("npc-03"):
                okd = near_npc(page, "elder", 28.2, 30.4)
                if okd:
                    # 대화창의 장면 1 '수락' 단추
                    try:
                        page.locator("#nd-quests button:has-text(\"수락\")").first.click(timeout=4000)
                        page.wait_for_timeout(900)
                    except Exception:
                        pass
                    page.click("#nd-close")
                    page.wait_for_timeout(400)
                kill_cloud(page, "fog-a")
                look(page, 28.2, 30.4, 1.15)
                page.wait_for_timeout(800)
                page.screenshot(path=os.path.join(OUT, "npc-03-quest-ready.png"))
                print("  · npc-03-quest-ready.png")

            # ── 아카데미 광장 (입학 교관 · 사제 · 수인) ──
            if want("npc-04"):
                t1 = travel(page, 31.0, 12.2)        # 마을 북문 → 바람의 평원
                print("     · 마을→평원", t1, page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).region.key"),
                      player_pos(page))
                t2 = travel(page, 42.0, 12.5)        # 평원 동쪽 성문 → 제국 아카데미
                print("     · 평원→아카데미", t2, page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).region.key"),
                      player_pos(page))
                look(page, 43.0, 39.0, 0.92)
                page.wait_for_timeout(900)
                page.screenshot(path=os.path.join(OUT, "npc-04-academy-plaza.png"))
                print("  · npc-04-academy-plaza.png")

            # ── 본관 홀 — 교관 넷 · 교장 ──
            if want("npc-05"):
                ensure_region(page, "academy_hall")
                look(page, 28.0, 34.0, 0.5)
                page.wait_for_timeout(1000)
                page.screenshot(path=os.path.join(OUT, "npc-05-hall-instructors.png"))
                print("  · npc-05-hall-instructors.png")

            # ── 교관 대화창 — 4분할 일러스트 초상화 ──
            if want("npc-06"):
                ensure_region(page, "academy_hall")
                look(page, 38.0, 38.0, 1.25)
                page.wait_for_timeout(700)
                okd = near_npc(page, "leon", 38.0, 38.0)
                look(page, 38.0, 38.0, 1.25)
                page.wait_for_timeout(500)
                page.screenshot(path=os.path.join(OUT, "npc-06-instructor-leon.png"))
                print("  · npc-06-instructor-leon.png  (대화창 " + ("열림" if okd else "못 열음") + ")")
                if okd:
                    page.click("#nd-close")
                    page.wait_for_timeout(300)

            # ── 퀘스트 목록 HUD ──
            if want("npc-07"):
                look(page, 31.0, 27.6, 1.0)
                page.wait_for_timeout(700)
                page.screenshot(path=os.path.join(OUT, "npc-07-quest-hud.png"))
                print("  · npc-07-quest-hud.png")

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
