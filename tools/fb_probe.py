#!/usr/bin/env python3
"""장면 구성 진단 — 특정 자리 근처의 Phaser 오브젝트 목록을 찍습니다.

  python3 tools/fb_probe.py 47.5 41.5 200
"""
import json
import os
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

PORT = int(os.environ.get("SHOT_PORT", "3478"))
BASE = "http://127.0.0.1:%d" % PORT


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-probe-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen(["/workspace/tools/node20/bin/node", "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버 종료")
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    tx = float(sys.argv[1]) if len(sys.argv) > 1 else 47.5
    ty = float(sys.argv[2]) if len(sys.argv) > 2 else 41.5
    rad = float(sys.argv[3]) if len(sys.argv) > 3 else 220
    region = sys.argv[4] if len(sys.argv) > 4 else None
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(800)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "fbprobe%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "fbprobe1234")
            page.fill("#signup-pw2", "fbprobe1234")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.wait_for_timeout(500)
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
            page.wait_for_timeout(2200)
            if region:
                page.evaluate("([r]) => { const s = window.__game.scene.getScene(window.__regionSceneKey); s.scene.start(r); }", [region])
                page.wait_for_timeout(4000)
            out = page.evaluate("""([tx,ty,rad]) => {
              const s = window.__game.scene.getScene(window.__regionSceneKey);
              const c = s.cameras.main; c.stopFollow(); c.setZoom(1);
              const p = s.view.center(tx, ty); c.centerOn(p.x, p.y);
              const out = [];
              for (const o of s.children.list) {
                if (!o.getBounds) continue;
                const b = o.getBounds();
                if (Math.abs((b.x + b.width / 2) - p.x) > rad) continue;
                if (Math.abs((b.y + b.height / 2) - p.y) > rad) continue;
                out.push({ type: o.type, tex: o.texture ? o.texture.key : null,
                  x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
                  depth: o.depth, alpha: o.alpha, tint: o.tintTopLeft, visible: o.visible });
              }
              const cam = s.cameras.main;
              const dbg = { key: s.scene.key, isActive: s.scene.isActive(), cam: { x: cam.scrollX, y: cam.scrollY, w: cam.width, h: cam.height, zoom: cam.zoom }, ground: !!s.textures.get('ground-' + s.region.key), children: s.children.list.length };
              return { dbg, me: s.me ? { x: s.me.x, y: s.me.y, depth: s.me.sp.depth, sy: s.me.sy } : null, list: out };
            }""", [tx, ty, rad])
            print(json.dumps(out, ensure_ascii=False, indent=1))
            if os.environ.get("HIDE"):
                page.evaluate("""(keys) => {
                  const s = window.__game.scene.getScene(window.__regionSceneKey);
                  for (const o of s.children.list) {
                    if (o.texture && keys.includes(o.texture.key)) o.setVisible(false);
                  }
                }""", [os.environ["HIDE"].split(",")])
                page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(ROOT, "preview", "_check", "probe.png"))
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
