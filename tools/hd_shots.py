#!/usr/bin/env python3
"""고품질 타일셋 적용 확인용 스크린샷 — 마을·아카데미·숲·늪지.

test/e2e-*.py 와 같은 방식(Playwright headless Chromium)으로 서버를 띄우고,
새 계정으로 마을에 들어간 뒤 카메라만 옮겨 가며 찍습니다.

  python3 tools/hd_shots.py [--out preview]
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

PORT = int(os.environ.get("SHOT_PORT", "3455"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview")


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
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-shot-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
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


def look(page, tx, ty, zoom=1.0, region=None, player=None):
    page.evaluate(
        "([tx,ty,z,reg,pl]) => { const g = window.__game;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && s.scene.key !== reg) { s.scene.start(reg); return; }"
        " if (pl && s.me && s.me.sp) { const q = s.view.center(pl[0], pl[1]);"
        "   s.me.sp.setPosition(q.x, q.y); s.me.x = pl[0]; s.me.y = pl[1]; }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " const p = s.view.center(tx, ty); c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region, player],
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + ("/?renderer=canvas" if os.environ.get("SHOT_RENDERER") != "webgl" else "/"), wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(1200)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "hdshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "hdshot1234")
            page.fill("#signup-pw2", "hdshot1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(600)

            def open_create():
                for _ in range(3):
                    page.click("#char-add")
                    try:
                        page.wait_for_selector("#char-create", state="visible", timeout=4000)
                        return True
                    except Exception:
                        page.wait_for_timeout(700)
                return False

            if os.environ.get("SHOT_UI") == "1":
                page.screenshot(path=os.path.join(OUT, "hd-00-char-select.png"))
                open_create()
                page.wait_for_timeout(400)
                page.screenshot(path=os.path.join(OUT, "hd-00b-char-create.png"))
                page.click("#char-cancel")
                page.wait_for_timeout(500)
            open_create()
            page.fill("#char-name", "영무")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(2200)

            # 걷는 모습 — 카메라가 캐릭터를 따라가게 두고 키를 누른 채로 찍습니다
            page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                          " const c = s.cameras.main; c.setZoom(1); if (s.me) c.startFollow(s.me.sp, true, 0.25, 0.25, 0, 26); }")
            page.wait_for_timeout(600)
            page.keyboard.down("s")
            page.wait_for_timeout(420)
            page.screenshot(path=os.path.join(OUT, "hd-15-walk-a.png"))
            page.wait_for_timeout(160)
            page.screenshot(path=os.path.join(OUT, "hd-16-walk-b.png"))
            page.keyboard.up("s")
            page.wait_for_timeout(400)
            page.keyboard.down("d")
            page.wait_for_timeout(420)
            page.screenshot(path=os.path.join(OUT, "hd-17-walk-right.png"))
            page.keyboard.up("d")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, "hd-18-idle.png"))

            loaded = page.evaluate(
                "() => { const g = window.__game; const out = [];"
                " g.textures.getTextureKeys().forEach((k) => { if (k.indexOf('art-hd_') === 0) out.push(k); });"
                " return out.length; }")
            print("  · 올라온 고품질 그림:", loaded)

            shots = [
                ("hd-01-village-plaza", 47.5, 41.5, 1.0, None),
                ("hd-02-village-farm", 27.0, 33.0, 1.0, None),
                ("hd-03-village-bridge", 63.0, 76.0, 1.0, None),
                ("hd-04-village-market", 66.0, 38.0, 1.0, None),
                ("hd-05-village-overview", 47.0, 42.0, 0.42, None),
                ("hd-06-academy-plaza", 20.0, 21.0, 1.0, "region-academy"),
                ("hd-07-academy-hall", 20.0, 13.0, 1.0, None),
                ("hd-08-academy-yard", 20.0, 29.0, 1.0, None),
                ("hd-09-forest-ruins", 26.0, 16.0, 1.0, "region-forest"),
                ("hd-10-forest-path", 12.0, 19.0, 1.0, None),
                ("hd-11-swamp", 18.0, 20.0, 1.0, "region-swamp"),
                ("hd-12-plains", 20.0, 19.0, 1.0, "region-plains"),
                ("hd-13-depth-house", 46.0, 58.0, 1.0, "region-village"),
                ("hd-14-depth-tree", 46.0, 61.5, 1.0, None),
            ]
            for name, tx, ty, z, region in shots:
                look(page, tx, ty, z, region)
                if name == "hd-13-depth-house":
                    look(page, 46.0, 58.0, 1.0, None, (46.0, 58.6))
                if name == "hd-14-depth-tree":
                    look(page, 46.0, 61.5, 1.0, None, (46.0, 64.6))
                page.wait_for_timeout(900 if region is None else 1600)
                if region:
                    look(page, tx, ty, z, None)
                    page.wait_for_timeout(700)
                path = os.path.join(OUT, name + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            real = [e for e in errors if "favicon" not in e.lower()]
            print("  · 콘솔 오류:", len(real))
            for e in real[:8]:
                print("     ", e[:200])
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
