#!/usr/bin/env python3
"""제국 아카데미 본관 4층 홀 — 실제로 걸어 들어가 층을 오르며 확인합니다.

마을 → 바람의 평원 → 제국 아카데미 → 본관 정문(포탈) → 1층 로비 → 계단 →
2·3·4층 복도까지 서버 검증을 거쳐 걸어 올라가며 캡처합니다.

  python3 tools/hall_live.py            # 로컬 서버
  BASE=https://web-sword-academy.onrender.com python3 tools/hall_live.py   # 라이브
"""
import json
import os
import subprocess
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
deps = os.environ.get("BROWSER_DEPS_DIR", "/workspace/.local/lib/browser-deps")
if deps and os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = int(os.environ.get("SHOT_PORT", "3499"))
LOCAL = "http://127.0.0.1:%d" % PORT
BASE = os.environ.get("BASE") or LOCAL
OUT = os.path.join(ROOT, "preview")
LIVE = not BASE.startswith("http://127.")


def node_bin():
    return os.environ.get("NODE_BIN") or "/workspace/tools/node20/bin/node"


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-halllive-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen([node_bin(), "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(LOCAL + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버 종료")
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def click_move(page, tx, ty):
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width;"
        " const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return true; }", [tx, ty])


def walk_to(page, tx, ty, tol=1.4, timeout=45):
    """목표까지 걸어갑니다. 길이 끊기면(멈춤) 다시 눌러 이어 걷습니다."""
    t0 = time.time()
    last = None
    still = 0
    click_move(page, tx, ty)
    while time.time() - t0 < timeout:
        st = page.evaluate("() => window.__debugState()")
        if st.get("inBattle"):
            page.evaluate("() => window.__debugAction('flee')")
            page.wait_for_timeout(1800)
            continue
        me = st.get("me")
        if me and abs(me["x"] - tx) <= tol and abs(me["y"] - ty) <= tol:
            page.wait_for_timeout(300)
            return True
        if me:
            key = (round(me["x"], 1), round(me["y"], 1))
            if key == last:
                still += 1
                if still >= 4:
                    click_move(page, tx, ty)
                    still = 0
            else:
                still = 0
            last = key
        page.wait_for_timeout(250)
    return False


def look(page, tx, ty, zoom=1.0):
    page.evaluate(
        "([tx,ty,z]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }", [tx, ty, zoom])


def main():
    os.makedirs(OUT, exist_ok=True)
    fails = []
    server = None if LIVE else start_server()

    def check(label, cond, detail=""):
        print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
        if not cond:
            fails.append(label)

    def shot(page, name):
        path = os.path.join(OUT, name + ".png")
        page.screenshot(path=path)
        print("  ·", os.path.relpath(path, ROOT))

    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = b.new_page(viewport={"width": 1440, "height": 900})
            errs = []
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
            page.wait_for_selector("#title-login", state="visible", timeout=120000)
            page.wait_for_timeout(1200)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=30000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(400)
            cid = "hallv%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "hallverify1234")
            page.fill("#signup-pw2", "hallverify1234")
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

            # 마을 → 평원 → 아카데미 (실제 성문)
            walk_to(page, 31.0, 11.5, tol=0.7)
            page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=15000)
            page.click("#portal-go")
            page.wait_for_function("() => window.__regionSceneKey === 'region-plains'", timeout=60000)
            page.wait_for_timeout(2400)
            ok_a = walk_to(page, 24.0, 16.0)
            ok_b = walk_to(page, 42.0, 12.5, tol=0.6)
            print("     · 평원 이동", ok_a, ok_b, json.dumps(page.evaluate("() => window.__debugState().me"), ensure_ascii=False))
            page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=15000)
            print("     · 안내:", page.inner_text("#portal-prompt").replace("\n", " / ")[:90])
            page.click("#portal-go")
            try:
                page.wait_for_function("() => window.__regionSceneKey === 'region-academy'", timeout=30000)
            except Exception:
                print("     ! 아카데미 전환 실패 —", json.dumps(page.evaluate("() => ({scene: window.__regionSceneKey, st: window.__debugState()})"), ensure_ascii=False)[:600])
                raise
            page.wait_for_timeout(2600)
            check("제국 아카데미 도착", page.evaluate("() => window.__debugState().mapId") == "academy")
            shot(page, "hall-20-academy-arrival")

            # 본관 정문까지 걸어가 들어가기
            ok1 = walk_to(page, 30.0, 26.9, tol=0.7, timeout=60)
            check("본관 정문 계단 앞까지 걸어감", ok1, json.dumps(page.evaluate("() => window.__debugState().me")))
            page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=15000)
            prompt = page.inner_text("#portal-ask") if page.query_selector("#portal-ask") else ""
            check("본관 들어가기 안내", "들어가" in prompt, prompt)
            shot(page, "hall-21-hall-door-prompt")
            page.click("#portal-go")
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy-hall'", timeout=60000)
            page.wait_for_timeout(2600)
            st = page.evaluate("() => window.__debugState()")
            check("본관 4층 홀 입장", st.get("mapId") == "academy_hall", json.dumps(st.get("me"), ensure_ascii=False))
            shot(page, "hall-22-hall-lobby-live")

            # 로비 → 계단 → 2층 → 3층 → 4층
            # 2026-11-30 (2) — 새 계단 자리(d −21~−13 · 8단)에 맞춘 길.
            #   계단은 발치(아래 끝)로 들어가 꼭대기에서 위층 난간 틈으로 나옵니다.
            route = [
                ("1층 로비", 37.0, 37.0),
                ("1층 계단 발치", 27.5, 39.5),
                ("2층 계단 꼭대기", 23.0, 43.0),
                ("2층 복도", 26.0, 32.0),
                ("2층 계단 발치", 17.0, 35.0),
                ("3층 계단 꼭대기", 19.0, 31.0),
                ("3층 복도", 16.0, 26.0),
                ("3층 계단 발치", 11.5, 24.0),
                ("4층 계단 꼭대기", 7.0, 27.0),
                ("4층 복도", 10.0, 20.0)
            ]
            SHOT_AT = {0: 1, 2: 2, 6: 3, 9: 4}
            for i, (name, tx, ty) in enumerate(route):
                ok = walk_to(page, tx, ty, tol=1.6, timeout=45)
                me = page.evaluate("() => window.__debugState().me")
                check(name + " 도착", ok, json.dumps(me, ensure_ascii=False))
                if i in SHOT_AT:
                    page.wait_for_timeout(700)
                    shot(page, "hall-23-floor-%d-live" % SHOT_AT[i])
            st2 = page.evaluate("() => window.__debugState()")
            check("4층 복도에 서 있음", st2.get("me", {}).get("y", 0) < 30,
                  json.dumps(st2.get("me"), ensure_ascii=False))

            # 다시 내려와 나가기 (SKIP_EXIT=1 이면 건너뜀)
            if os.environ.get("SKIP_EXIT") == "1":
                print("  · 나가기 확인은 건너뜁니다 (SKIP_EXIT=1)")
                real = [e for e in errs if "favicon" not in e.lower()]
                check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:4])[:400])
                b.close()
                print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "홀 걸어가기 확인 모두 통과"))
                raise SystemExit(1 if fails else 0)
            for tx, ty in [(7.0, 27.0), (11.5, 24.0), (16.0, 26.0), (19.0, 31.0), (17.0, 35.0), (26.0, 32.0), (23.0, 43.0), (37.0, 37.0)]:
                walk_to(page, tx, ty, tol=2.2, timeout=45)
            ok_out = walk_to(page, 42.4, 41.6, tol=1.0, timeout=45)
            check("1층 정문 앞까지 내려와 걸어감", ok_out,
                  json.dumps(page.evaluate("() => window.__debugState().me"), ensure_ascii=False))
            page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=15000)
            page.click("#portal-go")
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy'", timeout=60000)
            page.wait_for_timeout(2200)
            st3 = page.evaluate("() => window.__debugState()")
            check("정문으로 다시 나옴", st3.get("mapId") == "academy", json.dumps(st3.get("me"), ensure_ascii=False))
            shot(page, "hall-24-hall-exit-live")

            real = [e for e in errs if "favicon" not in e.lower()]
            check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:4])[:400])
            b.close()
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=5)
            except Exception:
                server.kill()

    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "홀 걸어가기 확인 모두 통과"))
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
