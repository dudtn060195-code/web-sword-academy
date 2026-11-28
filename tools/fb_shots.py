#!/usr/bin/env python3
"""2026-11-28 플레이 피드백(1·2·3·4·7번) 확인용 스크린샷.

test/e2e-*.py 와 같은 방식(Playwright headless Chromium)으로 서버를 띄우고,
새 계정으로 마을에 들어간 뒤 카메라만 옮겨 가며 찍습니다.

  python3 tools/fb_shots.py            # 데스크톱 1280×800
  python3 tools/fb_shots.py --mobile   # 아이폰 세로 390×844
  FB_ONLY=fountain,fence python3 tools/fb_shots.py
"""
import json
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

PORT = int(os.environ.get("SHOT_PORT", "3477"))
BASE = "http://127.0.0.1:%d" % PORT
OUT = os.path.join(ROOT, "preview", "_check")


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
    data = os.path.join(tempfile.mkdtemp(prefix="sword-fb-"), "game.json")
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


def look(page, tx, ty, zoom=1.0, region=None, player=None, follow=False):
    page.evaluate(
        "([tx,ty,z,reg,pl,fw]) => { const g = window.__game;"
        " let s = g.scene.getScene(window.__regionSceneKey);"
        " if (reg && s.scene.key !== reg) { s.scene.start(reg); return; }"
        " if (!s || !s.cameras || !s.cameras.main) return;"
        " if (pl && s.me && s.me.sp) { const q = s.view.center(pl[0], pl[1]);"
        "   s.me.x = pl[0]; s.me.y = pl[1]; s.me.sp.setPosition(q.x, q.y); }"
        " const c = s.cameras.main; c.stopFollow(); c.setZoom(z);"
        " if (fw && s.me) c.startFollow(s.me.sp, true, 0.25, 0.25, 0, 26);"
        " const p = s.view.center(tx, ty); if (!fw) c.centerOn(p.x, p.y); }",
        [tx, ty, zoom, region, player, follow],
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    mobile = "--mobile" in sys.argv
    landscape = "--landscape" in sys.argv
    only = [x for x in (os.environ.get("FB_ONLY") or "").split(",") if x]
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            if landscape:
                viewport = {"width": 844, "height": 390}
            elif mobile:
                viewport = {"width": 390, "height": 844}
            else:
                viewport = {"width": 1280, "height": 800}
            page = browser.new_page(viewport=viewport)
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(900)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "fbshot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "fbshot1234")
            page.fill("#signup-pw2", "fbshot1234")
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

            def shot(name):
                if only and not any(k in name for k in only):
                    return
                suffix = ".ls" if landscape else (".m" if mobile else "")
                path = os.path.join(OUT, name + suffix + ".png")
                page.screenshot(path=path)
                print("  ·", os.path.relpath(path, ROOT))

            shots = [
                ("fb-01-plaza", dict(tx=47.5, ty=41.5, zoom=1.0)),
                ("fb-02-fountain", dict(tx=47.5, ty=41.5, zoom=1.7)),
                ("fb-03-farm-fence", dict(tx=26.0, ty=34.0, zoom=1.3)),
                ("fb-04-bridge", dict(tx=63.0, ty=78.6, zoom=1.4)),
                ("fb-05-depth-house", dict(tx=46.0, ty=58.0, zoom=1.2, region="region-village", player=(46.0, 58.6))),
                ("fb-06-depth-house-front", dict(tx=46.0, ty=60.5, zoom=1.2, player=(46.0, 60.9))),
                ("fb-07-depth-tree", dict(tx=46.0, ty=61.5, zoom=1.3, player=(46.0, 64.4))),
                ("fb-06b-depth-front", dict(tx=46.0, ty=62.6, zoom=1.2, player=(45.6, 63.6))),
                ("fb-07b-depth-behind", dict(tx=46.0, ty=58.4, zoom=1.2, player=(45.6, 59.4))),
                ("fb-08-chat", dict(tx=47.5, ty=41.5, zoom=1.0)),
                ("fb-09-plains", dict(tx=24.0, ty=18.0, zoom=1.0, region="region-plains")),
                ("fb-10-village-hunt", dict(tx=63.5, ty=71.4, zoom=1.1, region="region-village")),
                ("fb-11-swamp", dict(tx=19.0, ty=20.0, zoom=1.0, region="region-swamp")),
                ("fb-12-frost", dict(tx=20.0, ty=20.0, zoom=1.0, region="region-frost-peak")),
                ("fb-13-ruins", dict(tx=19.0, ty=22.0, zoom=1.0, region="region-frozen-ruins")),
                ("fb-14-canyon", dict(tx=20.0, ty=19.0, zoom=1.0, region="region-canyon")),
                ("fb-15-forest", dict(tx=19.0, ty=20.0, zoom=1.0, region="region-forest")),
                ("fb-16-academy", dict(tx=20.0, ty=21.0, zoom=1.0, region="region-academy")),
                ("fb-17-tree", dict(tx=59.8, ty=48.4, zoom=1.8)),
            ]
            for name, kw in shots:
                look(page, **kw)
                page.wait_for_timeout(1500 if kw.get("region") else 800)
                if kw.get("region"):
                    try:
                        page.wait_for_function(
                            "([r]) => window.__regionSceneKey === r",
                            arg=[kw["region"]], timeout=8000)
                    except Exception:
                        look(page, **kw)
                        page.wait_for_timeout(2500)
                    try:
                        page.wait_for_function(
                            "([r]) => window.__regionSceneKey === r", arg=[kw["region"]], timeout=12000)
                    except Exception:
                        page.wait_for_timeout(2000)
                    page.wait_for_timeout(500)
                    look(page, kw["tx"], kw["ty"], kw["zoom"], None, kw.get("player"))
                    page.wait_for_timeout(800)
                shot(name)

            # 움직임 감지용 두 장 (1번: 배경 흔들림)
            if not mobile:
                look(page, 47.5, 41.5, 1.0)
                page.wait_for_timeout(900)
                shot("fb-20-motion-a")
                page.wait_for_timeout(700)
                shot("fb-21-motion-b")

            if not mobile:
                # 채팅 창 위치·채널 UI 정보
                info = page.evaluate("""() => {
                  const f = document.getElementById('chat-form');
                  const r = f.getBoundingClientRect();
                  const sel = document.getElementById('chat-channel');
                  return { form: { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
                                   width: Math.round(r.width), height: Math.round(r.height) },
                           vw: innerWidth, vh: innerHeight,
                           hasChannel: !!sel, channel: sel ? sel.value : null,
                           options: sel ? Array.from(sel.options).map(o => o.value + ':' + o.textContent) : [] };
                }""")
                print("chat:", json.dumps(info, ensure_ascii=False))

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
