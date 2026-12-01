#!/usr/bin/env python3
"""바닥 텍스처 한 장을 PNG로 떠 봅니다(결 패치가 어떻게 깔렸는지 확인용).

  python3 tools/dump_ground.py region-glacier-island preview/_ground.png
"""
import base64
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import hd_shots as H  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCENE = sys.argv[1] if len(sys.argv) > 1 else "region-glacier-island"
OUT = sys.argv[2] if len(sys.argv) > 2 else "preview/_ground.png"

JS = """(sceneKey) => {
  const g = window.__game;
  const s = g.scene.getScene(sceneKey) || g.scene.getScene(window.__regionSceneKey);
  const keys = g.textures.getTextureKeys().filter((k) => /ground/i.test(k));
  const out = { keys: keys.slice(0, 8), scene: s && s.scene.key };
  const want = 'ground-' + sceneKey.slice('region-'.length).replace(/-/g, '_');
  const key = keys.indexOf(want) >= 0 ? want : (keys.find((k) => k.indexOf('ground-') === 0) || keys[0]);
  if (!key) return out;
  const tex = g.textures.get(key);
  const src = tex.getSourceImage();
  const cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  cv.getContext('2d').drawImage(src, 0, 0);
  out.w = src.width; out.h = src.height; out.key = key; out.want = want; out.keysAll = keys;
  out.url = cv.toDataURL('image/png').slice(0, 64);
  out.data = cv.toDataURL('image/png');
  return out;
}"""


def main():
    server = H.start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = b.new_page(viewport={"width": 1280, "height": 800})
            page.goto(H.BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            page.wait_for_selector("#title-login", state="visible", timeout=60000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=30000)
            page.wait_for_timeout(600)
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "gd%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "ground1234")
            page.fill("#signup-pw2", "ground1234")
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
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
            page.wait_for_timeout(2200)
            H.look(page, 19, 17, 1, SCENE)
            page.wait_for_timeout(2200)
            res = page.evaluate(JS, SCENE)
            print({k: v for k, v in res.items() if k != "data"})
            data = res.get("data", "")
            if data.startswith("data:image/png;base64,"):
                raw = base64.b64decode(data.split(",", 1)[1])
                with open(os.path.join(ROOT, OUT), "wb") as fp:
                    fp.write(raw)
                print("→", OUT, len(raw), "bytes")
            b.close()
    finally:
        server.terminate()


if __name__ == "__main__":
    main()
