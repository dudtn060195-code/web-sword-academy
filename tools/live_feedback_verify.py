#!/usr/bin/env python3
"""2026-12-01 피드백 1차 — 라이브(배포된 사이트) 확인.

https://web-sword-academy.onrender.com 에 새 계정으로 들어가
포탈 비석 · 몬스터 Lv · 원형 전투 게이지 · 상점까지 실제로 해 봅니다.

  python3 tools/live_feedback_verify.py
"""
import os
import sys
import time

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

BASE = "https://web-sword-academy.onrender.com"
OUT = os.path.join(ROOT, "preview")
GATE_PLAINS = (31.0, 11.2)
SHOPKEEPER = (36.8, 29.6)
CLOUD = (41.5, 45.7)


def walk_to(page, x, y):
    st = page.evaluate("""() => {
      const s = window.__game.scene.getScene(window.__regionSceneKey);
      return s && s.me ? { x: s.me.x, y: s.me.y } : null;
    }""")
    if not st:
        return
    sx, sy = st["x"], st["y"]
    dist = ((x - sx) ** 2 + (y - sy) ** 2) ** 0.5
    steps = max(1, int(dist / 2.5) + (1 if dist % 2.5 else 0))
    for i in range(1, steps + 1):
        t = i / steps
        page.evaluate("""([x, y]) => {
          const s = window.__game.scene.getScene(window.__regionSceneKey);
          if (!s || !s.me) return;
          s.me.x = x; s.me.y = y;
          const c = s.view.center(x, y);
          s.me.sp.setPosition(c.x, c.y);
          s.cameras.main.centerOn(c.x, c.y);
          if (typeof s.send === 'function') s.send(true);
        }""", [sx + (x - sx) * t, sy + (y - sy) * t])
        page.wait_for_timeout(45)
    page.wait_for_timeout(260)


def look(page, tx, ty, zoom=1.0):
    page.evaluate("""([tx, ty, z]) => {
      const s = window.__game.scene.getScene(window.__regionSceneKey);
      if (!s || !s.cameras) return;
      const c = s.cameras.main;
      c.stopFollow(); c.setZoom(z);
      const p = s.view.center(tx, ty);
      c.centerOn(p.x, p.y);
    }""", [tx, ty, zoom])
    page.wait_for_timeout(500)


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)

        t0 = time.time()
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        print("  · 첫 화면까지 %.1f초 (무료 서버 깨어나기)" % (time.time() - t0))

        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(700)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "livefb%d" % int(time.time() % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "livefb1234")
        page.fill("#signup-pw2", "livefb1234")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.click("#char-add")
        page.wait_for_selector("#char-create", state="visible", timeout=8000)
        page.fill("#char-name", "라이브")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
        page.wait_for_timeout(2600)
        print("  · 새 계정", cid, "· 마을 입장")

        def shot(name):
            path = os.path.join(OUT, name + ".png")
            page.screenshot(path=path)
            print("  ·", os.path.relpath(path, ROOT))

        look(page, GATE_PLAINS[0], GATE_PLAINS[1] + 0.6, 1.3)
        page.wait_for_timeout(700)
        shot("live-01-portal-stone")

        look(page, CLOUD[0], CLOUD[1] - 0.6, 1.35)
        page.wait_for_timeout(700)
        shot("live-02-cloud-level")

        walk_to(page, SHOPKEEPER[0] - 0.4, SHOPKEEPER[1] + 0.6)
        page.wait_for_timeout(600)
        page.wait_for_function(
            """() => {
              const p = document.getElementById('npc-prompt');
              const b = document.getElementById('npc-talk');
              return p && b && !p.classList.contains('hidden') && b.textContent.includes('잡화상');
            }""", timeout=9000)
        page.click("#npc-talk")
        page.wait_for_selector("#npc-dialog:not(.hidden)", timeout=8000)
        page.wait_for_timeout(400)
        page.click("#nd-shop")
        page.wait_for_selector("#shop-panel:not(.hidden)", timeout=8000)
        page.wait_for_timeout(500)
        shot("live-03-shop")
        bought = page.evaluate("""() => {
          const rows = Array.from(document.querySelectorAll('#shop-list .shop-buy'));
          return rows.length;
        }""")
        print("  · 상점 품목", bought, "개")
        page.evaluate("() => document.getElementById('shop-close').click()")
        page.wait_for_timeout(400)

        walk_to(page, CLOUD[0], CLOUD[1] + 0.9)
        page.wait_for_function(
            "() => document.getElementById('battle-ui').classList.contains('show')", timeout=20000)
        page.wait_for_timeout(900)
        shot("live-04-battle-gauge")
        page.wait_for_function(
            "() => document.getElementById('battle-ring').classList.contains('show')", timeout=15000)
        page.wait_for_timeout(500)
        shot("live-05-battle-ring")
        page.click("#battle-cmds .bcmd[data-kind='skill']")
        page.wait_for_timeout(600)
        shot("live-06-skill-picker")

        real = [e for e in errors if "favicon" not in e.lower()]
        print("  · 콘솔 오류:", len(real))
        for e in real[:8]:
            print("     ", e[:240])
        browser.close()


if __name__ == "__main__":
    main()
