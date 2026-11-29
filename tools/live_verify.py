#!/usr/bin/env python3
"""배포된 라이브 사이트 점검 — 2026-11-28 피드백 반영 확인.

  python3 tools/live_verify.py
"""
import json
import os
import time

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview", "_check")


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.wait_for_timeout(2000)

        code = page.evaluate("""async () => {
          const out = {};
          for (const u of ['/main.js', '/clouds.js', '/textures.js', '/assets/tileset-hd/ground_grass.png',
                           '/assets/tileset-hd/floor_grass_a.png']) {
            try {
              const r = await fetch(u, { cache: 'no-store' });
              const t = await r.blob();
              out[u] = r.status + ' ' + Math.round(t.size / 1024) + 'KB';
            } catch (e) { out[u] = 'ERR'; }
          }
          const main = await (await fetch('/main.js', { cache: 'no-store' })).text();
          out.hasCamAnchor = main.indexOf('camAnchor') >= 0;
          out.hasChannel = main.indexOf("channel: 'whisper'") >= 0;
          out.playerDepthY = main.indexOf('const playerDepth = (screenY) => screenY') >= 0;
          const clouds = await (await fetch('/clouds.js', { cache: 'no-store' })).text();
          out.villageClouds = (clouds.match(/map: 'village'/g) || []).length;
          out.hasTier = clouds.indexOf('cloudTierOf') >= 0;
          return out;
        }""")
        print(json.dumps(code, ensure_ascii=False, indent=1))

        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(900)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "live%d" % int(time.time() % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", cid + "pw12")
        page.fill("#signup-pw2", cid + "pw12")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=40000)
        page.wait_for_timeout(700)
        for _ in range(3):
            page.click("#char-add")
            try:
                page.wait_for_selector("#char-create", state="visible", timeout=5000)
                break
            except Exception:
                page.wait_for_timeout(800)
        page.fill("#char-name", "확인")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(2600)

        info = page.evaluate("""() => {
          const s = window.__game.scene.getScene(window.__regionSceneKey);
          const f = document.getElementById('chat-form').getBoundingClientRect();
          const out = { form: { l: Math.round(f.left), r: Math.round(f.right), w: Math.round(f.width) },
                        vw: innerWidth, cloudCount: s.clouds ? s.clouds.size : -1,
                        hasCamAnchor: !!s.camAnchor };
          const tiers = {};
          if (s.clouds) for (const v of s.clouds.values()) tiers[v.def.id] = (function(){ return v.def.tier; })();
          out.tiers = tiers;
          return out;
        }""")
        print(json.dumps(info, ensure_ascii=False))

        sc = [0]
        page.evaluate("""async () => {
          const s = window.__game.scene.getScene(window.__regionSceneKey);
          window.__cam = [];
          for (let i = 0; i < 16; i++) { window.__cam.push(s.cameras.main.scrollY); await new Promise(r => setTimeout(r, 90)); }
        }""")
        cam = page.evaluate("() => window.__cam")
        print("idle scrollY range:", round(max(cam) - min(cam), 2))
        page.screenshot(path=os.path.join(OUT, "live-village.png"))

        page.select_option("#chat-channel", "whisper")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT, "live-chat-whisper.png"))

        real = [e for e in errs if "favicon" not in e.lower()]
        print("console errors:", len(real), real[:4])
        b.close()


if __name__ == "__main__":
    main()
