#!/usr/bin/env python3
"""2026-12-01 피드백 1차 — 화면 확인용 스크린샷.

영무 님 스케치(캐릭터를 감싸는 노란 원형 게이지 + 스킬/기본공격/아이템/도망)와
이번 1차 구현(스킬 15칸 · 상점 · 포탈 돌 · 몬스터 Lv · 캐릭터 카드 · 입학 문)을
실제 브라우저(Playwright headless Chromium)로 찍습니다.

  python3 tools/feedback_shots.py             # 데스크톱 1280×800
  python3 tools/feedback_shots.py --mobile    # 아이폰 세로 390×844

결과: preview/feedback-*.png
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

PORT = int(os.environ.get("SHOT_PORT", "3491"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")

# 초보자의 마을 — 북문(바람의 평원)·잡화상·안개 구름
GATE_PLAINS = (31.0, 11.2)
SHOPKEEPER = (36.8, 29.6)
CLOUD = (41.5, 45.7)          # fog-a 돌풍의 그림자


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
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-fb1-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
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
    raise SystemExit("서버가 20초 안에 응답하지 않았습니다")


def region_key(page):
    return page.evaluate("() => window.__regionSceneKey")


def me_pos(page):
    return page.evaluate("""() => {
      const s = window.__game.scene.getScene(window.__regionSceneKey);
      return s && s.me ? { x: s.me.x, y: s.me.y } : null;
    }""")


def walk_to(page, x, y):
    """서버 이동 제한(4타일)에 걸리지 않게 2.5타일씩 나눠 걸어갑니다."""
    st = me_pos(page)
    if not st:
        return
    sx, sy = st["x"], st["y"]
    dist = ((x - sx) ** 2 + (y - sy) ** 2) ** 0.5
    steps = max(1, int(dist / 2.5) + (1 if dist % 2.5 else 0))
    for i in range(1, steps + 1):
        t = i / steps
        page.evaluate("""([x, y]) => {
          const s = window.__game.scene.getScene(window.__regionSceneKey);
          if (!s || !s.me) return;
          s.me.x = x; s.me.y = y;
          const c = s.view.center(x, y);
          s.me.sp.setPosition(c.x, c.y);
          const cam = s.cameras.main;
          cam.centerOn(c.x, c.y);
          if (typeof s.send === 'function') s.send(true);
        }""", [sx + (x - sx) * t, sy + (y - sy) * t])
        page.wait_for_timeout(45)
    page.wait_for_timeout(260)


def walk_path(page, pts):
    """여러 지점을 차례로 — 훈련장 허수아비를 스치지 않는 길로 돌아갈 때 씁니다."""
    for (x, y) in pts:
        walk_to(page, x, y)


def look(page, tx, ty, zoom=1.0):
    page.evaluate("""([tx, ty, z]) => {
      const s = window.__game.scene.getScene(window.__regionSceneKey);
      if (!s || !s.cameras) return;
      const c = s.cameras.main;
      c.stopFollow();
      c.setZoom(z);
      const p = s.view.center(tx, ty);
      c.centerOn(p.x, p.y);
    }""", [tx, ty, zoom])
    page.wait_for_timeout(500)


def portal(page, to, at):
    """at(타일)으로 걸어가 성문 안내를 띄우고 '이동'을 누릅니다."""
    for attempt in range(3):
        walk_to(page, at[0], at[1])
        page.wait_for_timeout(900)
        if page.evaluate("() => !document.getElementById('portal-prompt').classList.contains('hidden')"):
            break
        print("  · 성문 안내를 다시 기다립니다:", to, at, region_key(page), me_pos(page))
        page.wait_for_timeout(700)
    page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=8000)
    page.wait_for_timeout(250)
    page.click("#portal-go")
    want = "region-" + to.replace("_", "-")
    page.wait_for_function("([k]) => window.__regionSceneKey === k", arg=[want], timeout=20000)
    page.wait_for_timeout(900)


def talk(page, name):
    """가까이 있는 NPC가 이 사람일 때까지 기다렸다가 말을 겁니다."""
    page.wait_for_function(
        """([n]) => {
          const p = document.getElementById('npc-prompt');
          const b = document.getElementById('npc-talk');
          return p && b && !p.classList.contains('hidden') && b.textContent.includes(n);
        }""", arg=[name], timeout=9000)
    page.click("#npc-talk")
    page.wait_for_selector("#npc-dialog:not(.hidden)", timeout=8000)
    page.wait_for_timeout(400)


def main():
    os.makedirs(OUT, exist_ok=True)
    mobile = "--mobile" in sys.argv
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            viewport = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 800}
            page = browser.new_page(viewport=viewport)
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)

            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(600)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "fbshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "fbshot1234")
            page.fill("#signup-pw2", "fbshot1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(500)

            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=5000)
            page.fill("#char-name", "영무")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2600)

            def shot(name):
                suffix = ".m" if mobile else ""
                path = os.path.join(OUT, name + suffix + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            # ── 1) 필드: 포탈 돌 · 몬스터 이름표(Lv.N) ──
            look(page, GATE_PLAINS[0], GATE_PLAINS[1] + 0.6, 1.3)
            page.wait_for_timeout(700)
            shot("feedback-01-portal-stone")

            look(page, CLOUD[0], CLOUD[1] - 0.6, 1.35)
            page.wait_for_timeout(700)
            shot("feedback-02-cloud-level")

            # ── 2) 상점 (마을 잡화상) ──
            walk_to(page, SHOPKEEPER[0] - 0.4, SHOPKEEPER[1] + 0.6)
            page.wait_for_timeout(600)
            talk(page, "잡화상")
            page.click("#nd-shop")
            page.wait_for_selector("#shop-panel:not(.hidden)", timeout=6000)
            page.wait_for_timeout(500)
            shot("feedback-03-shop")
            page.evaluate("() => document.getElementById('shop-close').click()")
            page.wait_for_timeout(400)

            # ── 3) 촌장의 부탁 전 — 아카데미 성문이 막히는 화면 (피드백 15번) ──
            portal(page, "plains", GATE_PLAINS)
            plain_gate_pt = page.evaluate("""() => {
              const p = REGIONS.plains.portals.find((x) => x.to === 'academy');
              return [p.x, p.y];
            }""")
            walk_to(page, plain_gate_pt[0], plain_gate_pt[1])
            page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=9000)
            page.wait_for_timeout(400)
            shot("feedback-12-academy-gate-blocked")
            page.click("#portal-cancel")
            page.wait_for_timeout(300)
            back_pt = page.evaluate("""() => {
              const p = REGIONS.plains.portals.find((x) => x.to === 'village');
              return [p.x, p.y];
            }""")
            portal(page, "village", back_pt)
            page.wait_for_timeout(400)

            # ── 4) 촌장의 장면 1을 받고 성문을 지나 아카데미로 ──
            walk_to(page, 28.2, 31.0)
            talk(page, "마을 촌장")
            page.wait_for_timeout(300)
            page.evaluate("""() => {
              const b = document.querySelector('#nd-quests .nd-quest button');
              if (b) b.click();
            }""")
            page.wait_for_timeout(900)
            page.evaluate("""() => {
              const b = document.getElementById('nd-close');
              if (b) b.click();
            }""")
            page.wait_for_timeout(400)

            portal(page, "plains", GATE_PLAINS)
            # 평원 → 아카데미 성문
            plain_gate = page.evaluate("""() => {
              const p = REGIONS.plains.portals.find((x) => x.to === 'academy');
              return [p.x, p.y];
            }""")
            portal(page, "academy", plain_gate)
            page.wait_for_timeout(600)
            # 서쪽 성문에서 본관까지 — 훈련장 허수아비를 스치지 않게 돌아갑니다.
            walk_path(page, [(8.0, 22.0), (30.0, 20.0)])

            # ── 4) 본관 → 1층 물의 교관실 → 레온 → 오러 고르기 ──
            hall_door = page.evaluate("""() => {
              const p = REGIONS.academy.portals.find((x) => x.to === 'academy_hall');
              return [p.x, p.y];
            }""")
            portal(page, "academy_hall", hall_door)
            water_door = page.evaluate("""() => {
              const p = REGIONS.academy_hall.portals.find((x) => x.to === 'academy_room_water');
              return [p.x, p.y];
            }""")
            portal(page, "academy_room_water", water_door)

            leon = page.evaluate("""() => {
              const n = npcsForMap('academy_room_water')[0];
              return [n.x, n.y + 0.55];
            }""")
            walk_to(page, leon[0], leon[1])
            talk(page, "레온")
            shot("feedback-04-instructor-voice")
            page.click("#nd-job")
            page.wait_for_selector("#job-panel:not(.hidden)", timeout=6000)
            page.wait_for_timeout(500)
            shot("feedback-05-job-panel")
            page.click(".jp-el[data-element='fire']")
            page.wait_for_timeout(1200)
            page.evaluate("() => { const b = document.getElementById('job-close'); if (b) b.click(); }")
            page.wait_for_timeout(400)

            # 홀 → 아카데미 광장 → 훈련장 허수아비
            back_door = page.evaluate("""() => {
              const p = REGIONS.academy_room_water.portals[0];
              return [p.x, p.y];
            }""")
            portal(page, "academy_hall", back_door)
            hall_out = page.evaluate("""() => {
              const p = REGIONS.academy_hall.portals.find((x) => x.to === 'academy');
              return [p.x, p.y];
            }""")
            portal(page, "academy", hall_out)

            # ── 5) 기술 창 — 장착 15칸 ──
            page.evaluate("() => document.getElementById('menu-skill').click()")
            page.wait_for_timeout(600)
            shot("feedback-06-skill-sheet-15")
            page.evaluate("() => { const b = document.querySelector('#sheet-skill .sheet-close'); if (b) b.click(); }")
            page.wait_for_timeout(400)

            # ── 6) 전투 — 원형 게이지 · 단추 넷 · 스킬/아이템 고르기 ──
            walk_to(page, 21.0, 34.9)
            page.wait_for_function(
                "() => document.getElementById('battle-ui').classList.contains('show')", timeout=15000)
            page.wait_for_timeout(800)
            shot("feedback-07-battle-gauge")
            page.wait_for_function(
                "() => document.getElementById('battle-ring').classList.contains('show')", timeout=8000)
            page.wait_for_timeout(350)
            shot("feedback-08-battle-ring")

            page.click("#battle-cmds .bcmd[data-kind='skill']")
            page.wait_for_timeout(450)
            shot("feedback-09-skill-picker")
            page.evaluate("() => { const b = document.querySelector('#skill-picker .bpick:not(.bpick-cancel)'); if (b) b.click(); }")
            page.wait_for_timeout(900)
            shot("feedback-13-skill-cooldown")
            page.evaluate("() => { const b = document.querySelector('#skill-picker .bpick-cancel'); if (b) b.click(); }")
            page.wait_for_timeout(250)
            page.click("#battle-cmds .bcmd[data-kind='item']")
            page.wait_for_timeout(450)
            shot("feedback-10-item-picker")
            page.evaluate("() => { const b = document.querySelector('#item-picker .bpick-cancel'); if (b) b.click(); }")
            page.wait_for_timeout(250)

            page.evaluate("() => { if (window.__debugAction) window.__debugAction('flee'); }")
            page.wait_for_timeout(2600)

            # ── 7) 캐릭터 선택 — 클래스·오러 표시 (피드백 7번) ──
            page.evaluate("() => document.getElementById('menu-settings').click()")
            page.wait_for_timeout(400)
            page.evaluate("() => document.getElementById('hud-characters').click()")
            page.wait_for_selector("#char-select:not(.hidden)", timeout=8000)
            page.wait_for_timeout(1000)
            shot("feedback-11-character-select")

            # ── 8) 입학 문 앞 안내 (촌장의 부탁 전) — 다시 마을에서 확인 ──
            page.evaluate("() => document.getElementById('logout-btn').click()")
            page.wait_for_timeout(700)
            page.evaluate("() => document.getElementById('title-login').click()")
            page.wait_for_timeout(500)
            page.fill("#login-id", cid)
            page.fill("#login-pw", "fbshot1234")
            page.click("#login-btn")
            page.wait_for_selector("#char-select:not(.hidden)", timeout=15000)
            page.wait_for_timeout(600)

            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:8]:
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
