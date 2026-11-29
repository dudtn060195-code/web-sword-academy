#!/usr/bin/env python3
"""라이브(또는 지정 주소)에서 본관 홀 새 타일셋이 실제로 올라왔는지 확인합니다.

  python3 tools/live_hall_tiles.py            # https://web-sword-academy.onrender.com
  BASE=http://127.0.0.1:3499 python3 tools/live_hall_tiles.py
"""
import os
import sys

os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.local/lib/browser-deps")
if os.path.isdir(os.path.expanduser("~/.cache/ms-playwright")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.expanduser("~/.cache/ms-playwright"))
from playwright.sync_api import sync_playwright  # noqa: E402

BASE = os.environ.get("BASE") or "https://web-sword-academy.onrender.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "preview")
NAMES = ["hall_floor_light", "hall_floor_dark", "hall_floor_gold", "hall_carpet_star",
         "hall_carpet_star_px", "hall_medallion", "hall_door_arch", "hall_door_arch_tall",
         "hall_door_small", "hall_banner_v_large", "hall_banner_v_small", "hall_banner_v_long",
         "hall_banner_h", "hall_stairs_a", "hall_stairs_b", "hall_stairs_c", "hall_stairs_d",
         "hall_column", "hall_column_short", "hall_runner", "hall_runner_L",
         "hall_medallion_px", "hall_block_gold", "hall_block_gold_px"]
fails = []


def check(label, cond, detail=""):
    print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
    if not cond:
        fails.append(label)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
        page = b.new_page(viewport={"width": 1200, "height": 800})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=180000)
        page.wait_for_selector("#title-login", state="visible", timeout=180000)
        page.wait_for_timeout(1000)

        # 24장이 그대로 내려오는가 (HTTP 200 · PNG 서명)
        res = page.evaluate("""async (names) => {
          const out = {};
          for (const n of names) {
            const u = '/assets/tileset-hd/indoor/hall/' + n + '.png';
            const r = await fetch(u, { cache: 'no-store' });
            const buf = await r.arrayBuffer();
            const b = new Uint8Array(buf);
            const png = b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71;
            out[n] = { status: r.status, bytes: b.length, png };
          }
          return out;
        }""", NAMES)
        bad = {k: v for k, v in res.items() if v["status"] != 200 or not v["png"]}
        check("홀 그림 24장 내려받기", not bad, "모두 200 · PNG" if not bad else bad)
        sizes = {k: v["bytes"] for k, v in res.items()}
        check("그림 크기(바이트)", all(v > 1500 for v in sizes.values()),
              "최소 %d · 최대 %d" % (min(sizes.values()), max(sizes.values())))

        # 개발자 모드로 들어가 홀 그림을 굽고, 그 그림에 새 타일이 쓰였는지
        page.click("#title-login")
        page.wait_for_timeout(400)
        page.click("#to-dev")
        page.wait_for_selector("#dev-code", state="visible", timeout=20000)
        page.fill("#dev-code", "0209")
        page.click("#dev-go")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(1800)
        info = page.evaluate("""() => {
          const g = window.__game;
          const names = ['hall_floor_light','hall_floor_dark','hall_carpet_star','hall_door_arch',
            'hall_stairs_a','hall_column','hall_banner_h'];
          const tex = {};
          for (const n of names) tex[n] = g.textures.exists('art-hd_' + n);
          return tex;
        }""")
        check("라이브 텍스처 등록", all(info.values()), info)
        page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall')")
        page.wait_for_timeout(3000)
        baked = page.evaluate("""() => {
          const s = window.__game.scene.getScene('region-academy-hall');
          if (!s || !s.textures.exists('hall-academy_hall')) return null;
          const src = s.textures.get('hall-academy_hall').getSourceImage();
          if (s && !s.me && s.createPlayerVisual) {
            s.me = s.createPlayerVisual({ id: 'live', nickname: '확인', gender: 'male',
              element: null, x: 41.5, y: 41.5, facing: 1 });
            s.me.x = 41.5; s.me.y = 41.5;
          }
          const c = s.cameras.main;
          c.stopFollow(); c.setZoom(1.35);
          const p = s.view.center(41.5, 41.5); c.centerOn(p.x, p.y);
          return { w: src.width, h: src.height };
        }""")
        check("라이브에서 홀 그림 구움", bool(baked), baked)
        page.wait_for_timeout(900)
        path = os.path.join(OUT, "hall-35-live-lobby-tiles.png")
        page.screenshot(path=path)
        print("  ·", os.path.relpath(path, os.path.join(HERE, "..")))
        real = [e for e in errs if "favicon" not in e.lower()]
        check("콘솔 오류 0건", not real, "; ".join(real[:3])[:300])
        b.close()
    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "라이브 확인 모두 통과"))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
