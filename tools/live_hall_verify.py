#!/usr/bin/env python3
"""라이브 사이트에서 성곽 도시 · 본관 4층 홀 · 개발자 모드가 올라갔는지 확인합니다.

  python3 tools/live_hall_verify.py
"""
import json
import os
import sys
import time

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.local/lib/browser-deps")
if os.path.isdir(os.path.expanduser("~/.cache/ms-playwright")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.expanduser("~/.cache/ms-playwright"))

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = os.environ.get("BASE") or "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview")
fails = []


def check(label, cond, detail=""):
    print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
    if not cond:
        fails.append(label)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=180000)
        page.wait_for_selector("#title-login", state="visible", timeout=180000)
        page.wait_for_timeout(1200)

        # 올라간 파일 확인
        files = page.evaluate("""async () => {
          const out = {};
          for (const u of ['/config.js', '/editor.js', '/main.js', '/textures.js']) {
            const r = await fetch(u, { cache: 'no-store' });
            const t = await r.text();
            out[u] = { status: r.status, len: t.length, body: t.slice(0, 400000) };
          }
          return out;
        }""")
        cfg = files["/config.js"]["body"]
        check("config.js — academy_hall", "academy_hall" in cfg and "s0: 69, s1: 85" in cfg,
              files["/config.js"]["len"])
        check("config.js — 성벽·마법진", "ringPts(44, 38, 41, 34" in cfg and "v-magic-gold" in cfg)
        check("editor.js — 배치 에디터", files["/editor.js"]["status"] == 200 and
              "sword-academy:layout:" in files["/editor.js"]["body"])
        check("textures.js — 홀 굽기", "function bakeHallScene" in files["/textures.js"]["body"])
        check("main.js — 개발자 모드", "/api/dev" in files["/main.js"]["body"])

        # 개발자 모드로 입장
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.click("#to-dev")
        page.wait_for_selector("#dev-code", state="visible", timeout=15000)
        page.fill("#dev-code", "0209")
        page.click("#dev-go")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=90000)
        page.wait_for_timeout(3500)
        st = page.evaluate("() => window.__debugState()")
        check("개발자 모드 입장 (라이브)", st.get("joined") and st.get("nickname") == "개발자",
              json.dumps({k: st.get(k) for k in ("joined", "mapId", "nickname")}, ensure_ascii=False))
        page.wait_for_selector("#ed-toggle:not(.hidden)", state="visible", timeout=10000)
        check("🛠️ 배치 편집 단추", True)
        page.screenshot(path=os.path.join(OUT, "live-hall-01-dev-entry.png"))

        # 화면 — 한 번에 한 장면만 (메모리 때문)
        target = os.environ.get("SCENE", "hall")
        if target == "academy":
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy')")
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy'", timeout=90000)
            page.wait_for_timeout(3500)
            page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy');
              const c = s.cameras.main; c.stopFollow(); c.setZoom(0.42);
              const p = s.view.center(44, 38); c.centerOn(p.x, p.y); }""")
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, "live-hall-02-academy.png"))
            check("성곽 도시 화면", True)
        else:
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall')")
            page.wait_for_function("() => window.__regionSceneKey === 'region-academy-hall'", timeout=90000)
            page.wait_for_timeout(4000)
            hb = page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy-hall');
              const c = s.cameras.main; c.stopFollow(); c.setZoom(0.55);
              const p = s.view.center(27, 53); c.centerOn(p.x, p.y);
              return { bake: !!s.world.hallBake, w: s.world.hallBake && s.world.hallBake.w, h: s.world.hallBake && s.world.hallBake.h }; }""")
            page.wait_for_timeout(1400)
            page.screenshot(path=os.path.join(OUT, "live-hall-03-hall.png"))
            check("본관 홀 그림이 라이브에서 구워짐", hb.get("bake"), json.dumps(hb))

        real = [e for e in errs if "favicon" not in e.lower() and "401" not in e]
        check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:4])[:400])
        b.close()

    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "라이브 확인 모두 통과"))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
