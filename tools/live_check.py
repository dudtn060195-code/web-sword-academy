#!/usr/bin/env python3
"""배포된 사이트 점검 — 새 그림 파일이 실제로 올라가고 콘솔 오류가 없는지."""
import json
import os
import sys

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
if "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    cache = os.path.expanduser("~/.cache/ms-playwright")
    if os.path.isdir(cache):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright

BASE = "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/", wait_until="domcontentloaded", timeout=90000)
        page.wait_for_selector("#title-login", state="visible", timeout=90000)
        page.wait_for_timeout(2500)
        page.screenshot(path=os.path.join(HERE, "..", "preview", "hd-19-live-title.png"))

        checks = page.evaluate("""async () => {
          const urls = ['/hdset.js', '/assets/tileset-hd/fountain.png', '/assets/tileset-hd/ground_cobble.png',
            '/assets/tileset-hd/academy.png', '/assets/sprites/hero_m_idle.png', '/assets/sprites/hero_f_walk2.png',
            '/textures.js', '/main.js'];
          const out = {};
          for (const u of urls) {
            try { const r = await fetch(u, { cache: 'no-store' }); const t = await r.blob();
              out[u] = r.status + ' ' + Math.round(t.size / 1024) + 'KB';
            } catch (e) { out[u] = 'ERR ' + e; }
          }
          const js = await (await fetch('/textures.js', { cache: 'no-store' })).text();
          out['has_walk4'] = js.indexOf('walk4') >= 0;
          out['has_hd'] = js.indexOf('HD_LOOK') >= 0;
          return out;
        }""")
        print(json.dumps(checks, ensure_ascii=False, indent=1))
        print("errors:", errors[:6])
        b.close()


main()
