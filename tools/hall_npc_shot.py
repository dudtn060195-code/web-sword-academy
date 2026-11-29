#!/usr/bin/env python3
"""본관 홀 — 4대 오러 교관 + 대화창 일러스트 초상화 스크린샷.

캐릭터를 본관 홀 안(레온 앞)에서 시작하도록 저장 파일을 한 번 고쳐 두고,
그 캐릭터로 접속해 실제로 걸어가 말을 겁니다. (서버가 거리를 확인합니다)

  python3 tools/hall_npc_shot.py
"""
import json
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

PORT = int(os.environ.get("SHOT_PORT", "3496"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


def node_bin():
    for cand in (os.environ.get("NODE_BIN"), shutil.which("node"),
                 "/workspace/tools/node20/bin/node", "/workspace/.local/node/bin/node"):
        if cand and os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다")


def start_server(data):
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["DATA_FILE"] = data
    env["GAME_DATA"] = data
    proc = subprocess.Popen([node_bin(), "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(90):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버가 일찍 종료됐습니다")
            time.sleep(0.25)
    proc.terminate()
    raise SystemExit("서버가 응답하지 않습니다")


def stop(proc):
    proc.terminate()
    try:
        proc.wait(timeout=6)
    except Exception:
        proc.kill()


def api(path, body=None, token=None, method=None):
    req = urllib.request.Request(BASE + path, method=method or ("POST" if body else "GET"))
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(req, data, timeout=10) as r:
        return json.loads(r.read().decode())


def main():
    work = tempfile.mkdtemp(prefix="sword-hallnpc-")
    data = os.path.join(work, "game.json")
    uid = "hallnpc%d" % int(time.time() % 100000)
    pw = "hallnpc1234"

    # ① 저장 파일을 만들고 캐릭터를 본관 홀 안에 세워 둡니다
    server = start_server(data)
    try:
        acc = api("/api/signup", {"username": uid, "password": pw})
        token = acc["token"]
        ch = api("/api/characters", {"name": "영무", "gender": "female"}, token)
        cid = ch["character"]["id"]
    finally:
        stop(server)

    with open(data, encoding="utf-8") as f:
        store = json.load(f)
    rec = store["characters"][cid]
    rec["mapId"] = "academy_hall"
    rec["x"] = 38.0
    rec["y"] = 39.2
    rec["level"] = 5
    rec["exp"] = 30
    rec["hp"] = rec.get("maxHp", 60)
    with open(data, "w", encoding="utf-8") as f:
        json.dump(store, f, ensure_ascii=False)

    server = start_server(data)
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
            page.fill("#login-id", uid)
            page.fill("#login-pw", pw)
            page.click("#login-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(700)
            page.click("#char-grid .cs-card")
            page.wait_for_timeout(600)
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2600)

            region = page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).region.key")
            me = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                               " return s.me ? [s.me.x, s.me.y] : null; }")
            print("  · 지역", region, "· 자리", me)

            # ── 홀 전체 — 교관 셋 + 교장 ──
            page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                          " const c = s.cameras.main; c.stopFollow(); c.setZoom(0.62);"
                          " const p = s.view.center(26, 30); c.centerOn(p.x, p.y); }")
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, "npc-05-hall-instructors.png"))
            print("  · npc-05-hall-instructors.png")

            # ── 레온에게 말 걸기 — 일러스트 초상화 ──
            page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                          " const c = s.cameras.main; c.setZoom(1.25);"
                          " const p = s.view.center(38, 38); c.centerOn(p.x, p.y); }")
            page.wait_for_timeout(500)
            for _ in range(4):
                page.wait_for_selector("#npc-talk", state="visible", timeout=2500)
                page.click("#npc-talk")
                try:
                    page.wait_for_selector("#npc-dialog:not(.hidden)", state="visible", timeout=4000)
                    break
                except Exception:
                    page.wait_for_timeout(400)
            page.wait_for_timeout(900)
            page.screenshot(path=os.path.join(OUT, "npc-06-instructor-leon.png"))
            opened = page.evaluate("() => !document.getElementById('npc-dialog').classList.contains('hidden')")
            print("  · npc-06-instructor-leon.png (대화창 " + ("열림" if opened else "못 열음") + ")")

            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:8]:
                print("     ", e[:200])
            browser.close()
    finally:
        stop(server)
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
