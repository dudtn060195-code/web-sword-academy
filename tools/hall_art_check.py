#!/usr/bin/env python3
"""홀 그림에 어떤 고품질 그림이 실제로 들어갔는지 확인합니다."""
import os, subprocess, tempfile, time, urllib.request, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
deps = os.environ.get("BROWSER_DEPS_DIR", "/workspace/.local/lib/browser-deps")
if deps and os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
if "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    cache = os.path.expanduser("~/.cache/ms-playwright")
    if os.path.isdir(cache):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get("SHOT_PORT", "3477"))
BASE = "http://127.0.0.1:%d" % PORT
NODE = os.environ.get("NODE_BIN") or "/workspace/tools/node20/bin/node"


def main():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-art-"), "game.json")
    env = dict(os.environ); env["PORT"] = str(PORT); env["GAME_DATA"] = data
    proc = subprocess.Popen([NODE, "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16); break
        except Exception:
            time.sleep(0.25)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = b.new_page(viewport={"width": 900, "height": 700})
            logs = []
            page.on("console", lambda m: logs.append("%s: %s" % (m.type, m.text)))
            page.on("pageerror", lambda e: logs.append("pageerror: %s" % e))
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(600)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "artchk%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid); page.fill("#signup-pw", "artchk1234"); page.fill("#signup-pw2", "artchk1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(400)
            for _ in range(3):
                page.click("#char-add")
                try:
                    page.wait_for_selector("#char-create", state="visible", timeout=4000); break
                except Exception:
                    page.wait_for_timeout(500)
            page.fill("#char-name", "아트")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1500)
            info = page.evaluate("""() => {
              const g = window.__game;
              const names = ['hall_floor_light','hall_floor_dark','hall_floor_gold','hall_carpet_star',
                'hall_carpet_star_px','hall_medallion','hall_door_arch','hall_banner_v_large','hall_banner_h',
                'hall_stairs_a','hall_column'];
              const out = {};
              for (const n of names) out[n] = g.textures.exists('art-hd_' + n);
              return out;
            }""")
            print(json.dumps(info, ensure_ascii=False, indent=1))
            print("콘솔:", [l for l in logs if 'error' in l.lower()][:6])
            b.close()
    finally:
        proc.terminate()


if __name__ == "__main__":
    main()
