#!/usr/bin/env python3
"""본관 홀 모듈형 계단 — 1층에서 4층까지 **실제로 걸어서** 올라가며 확인합니다.

  python3 tools/hall_stair_walk.py                 # 로컬(localhost) 게임
  BASE=https://web-sword-academy.onrender.com python3 tools/hall_stair_walk.py --live

하는 일
  · 홀에 들어가 1층 로비에서 시작
  · 계단 발치 → 층계참 → 꼭대기 → 위층 복도를 차례로 눌러(클릭 이동) 걸어 올라갑니다
  · 한 걸음마다 발밑 높이(elevOf)를 재어 계단이 끊김 없이 이어지는지 확인
  · 발치·층계참·꼭대기에서 스크린샷을 찍습니다 (preview/hall-walk-*.png)
"""
import json
import math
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

LIVE = "--live" in sys.argv
PORT = int(os.environ.get("WALK_PORT", "3499"))
BASE = os.environ.get("BASE") or ("https://web-sword-academy.onrender.com" if LIVE else "http://127.0.0.1:%d" % PORT)
OUT = os.path.join(ROOT, "preview")

# 계단 기하 — config.js hall.stairL/stairW 와 같은 값
L, Wd = 3.6, 2.4


def node_bin():
    env_bin = os.environ.get("NODE_BIN")
    if env_bin and os.path.exists(env_bin):
        return env_bin
    found = shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/tools/node20/bin/node",):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-walk-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen([node_bin(), "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(120):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버가 일찍 종료됐습니다 (port %d)" % PORT)
            time.sleep(0.5)
    proc.terminate()
    raise SystemExit("서버가 응답하지 않았습니다")


def stairs(s_top_list=(65, 49, 33), d=-21):
    out = []
    for i, s_top in enumerate(s_top_list):
        sxy = s_top + L + Wd / 2
        dxy = d + 2 * Wd
        xa = (sxy + dxy) / 2
        ya = (sxy - dxy) / 2
        out.append({
            "k": i + 1,
            "foot": (xa + L - 0.5, (ya + ya + Wd) / 2),
            "land": ((xa - Wd + xa) / 2, (ya + ya + Wd) / 2),
            "top": ((xa - Wd + xa) / 2, ya - 0.6),
            "floor": ((30.0, 32.0), (22.0, 24.0), (14.0, 18.0))[i],
        })
    return out


def shot(page, name):
    path = os.path.join(OUT, "hall-walk-%s.png" % name)
    page.screenshot(path=path)
    print("     ·", os.path.relpath(path, ROOT))
    return path


def main():
    server = None if LIVE else start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = b.new_page(viewport={"width": 1440, "height": 900})
            errs = []
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
            page.wait_for_selector("#title-login", state="visible", timeout=90000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=30000)
            page.wait_for_timeout(700)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "hallwalk%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "hallwalk1234")
            page.fill("#signup-pw2", "hallwalk1234")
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
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)

            # 홀 장면으로 들어가 로비 가운데에 세웁니다 — 계단을 걸어 보는 확인용
            page.evaluate("""() => {
                const g = window.__game;
                const s = g.scene.getScene('region-academy-hall');
                if (!s.scene.isActive()) s.scene.start('region-academy-hall');
            }""")
            page.wait_for_timeout(2500)
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy-hall'", timeout=25000)
            page.evaluate("""() => {
                const s = window.__game.scene.getScene('region-academy-hall');
                if (!s.me) {
                    s.onWelcome({ id: 'walk-me', nickname: '영무', gender: 'male',
                                  x: 41.5, y: 41.5,
                                  you: { x: 41.5, y: 41.5, facing: 1, gender: 'male', level: 1, hp: 60, maxHp: 60 } });
                }
                s.setLocked(false);
            }""")
            page.wait_for_timeout(900)

            def pos():
                return page.evaluate("""() => {
                    const s = window.__game.scene.getScene('region-academy-hall');
                    const e = s.view.elevOf(s.me.x, s.me.y);
                    return { x: +s.me.x.toFixed(2), y: +s.me.y.toFixed(2), e: Math.round(e),
                             key: window.__regionSceneKey };
                }""")

            def put(x, y):
                page.evaluate("""([x,y]) => {
                    const s = window.__game.scene.getScene('region-academy-hall');
                    const q = s.view.center(x, y);
                    s.me.sp.setPosition(q.x, q.y);
                    s.me.x = x; s.me.y = y;
                    if (s.moveCamAnchor) { const c = s.cameras.main; c.centerOn(q.x, q.y); }
                }""", [x, y])
                page.wait_for_timeout(350)

            def click_tile(tx, ty):
                """타일 자리를 화면에서 눌러 그리로 걷게 합니다."""
                page.evaluate("""([tx,ty]) => {
                    const s = window.__game.scene.getScene('region-academy-hall');
                    const cam = s.cameras.main;
                    const p = s.view.center(tx, ty);
                    const v = cam.worldView;
                    const sx = (p.x - v.x) * cam.zoom;
                    const sy = (p.y - v.y) * cam.zoom;
                    s.clickMove(sx, sy);
                }""", [tx, ty])

            def walk_to(tx, ty, tries=3, timeout=9.0):
                best = None
                for _ in range(tries):
                    click_tile(tx, ty)
                    ok, q = wait_arrive(tx, ty, timeout=timeout)
                    best = (ok, q)
                    if ok:
                        return best
                return best

            def wait_arrive(tx, ty, timeout=9.0):
                t0 = time.time()
                last = None
                while time.time() - t0 < timeout:
                    q = pos()
                    d = math.hypot(q["x"] - tx, q["y"] - ty)
                    if d < 0.45:
                        return True, q
                    if last is not None and abs(last["x"] - q["x"]) < 0.001 and abs(last["y"] - q["y"]) < 0.001:
                        # 더 못 가면 그 자리에서 멈춘 것으로 봅니다
                        return d < 0.9, q
                    last = q
                    page.wait_for_timeout(150)
                return False, pos()

            put(41.5, 41.5)
            page.wait_for_timeout(600)
            st = pos()
            print("  · 시작", st)
            shot(page, "00-lobby")
            report = []
            for s in stairs():
                print("  ── %d층 계단" % s["k"])
                for label, (tx, ty) in (("발치", s["foot"]), ("층계참", s["land"]), ("꼭대기", s["top"])):
                    ok, q = walk_to(tx, ty)
                    print("     %s (%.1f, %.1f) → %s  e=%d" % (label, tx, ty, "도착" if ok else "못 감", q["e"]))
                    report.append(dict(stair=s["k"], part=label, ok=ok, x=q["x"], y=q["y"], e=q["e"]))
                    if ok:
                        shot(page, "%d%d-%s" % (s["k"], len(report), label))
                # 위층 복도로
                tx, ty = s["floor"]
                ok, q = walk_to(tx, ty, timeout=10)
                print("     %d층 복도 (%.1f, %.1f) → %s  e=%d" % (s["k"] + 1, tx, ty, "도착" if ok else "못 감", q["e"]))
                report.append(dict(stair=s["k"], part="floor%d" % (s["k"] + 1), ok=ok, x=q["x"], y=q["y"], e=q["e"]))
                shot(page, "%d%d-floor%d" % (s["k"], len(report), s["k"] + 1))
            print("  · 콘솔 오류:", len(errs), errs[:3])
            print(json.dumps(report, ensure_ascii=False))
            b.close()
    finally:
        if server:
            server.terminate()


if __name__ == "__main__":
    main()
