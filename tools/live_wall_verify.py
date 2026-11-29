#!/usr/bin/env python3
"""라이브 사이트(https://web-sword-academy.onrender.com)에서 벽 교체를 확인합니다 — 2026-11-29.

1) 올라간 파일: 벽 패널 20장(HTTP 200 · PNG 크기) · hdset.js의 벽 목록 · textures.js의 paintWall
2) 새 계정으로 마을 → 민가 → 여관, 아카데미 → 도서관 → 상점을 실제 포탈로 드나들며
   방마다 캡처(preview/live-wall-*.png)
3) 콘솔 오류 0건

  python3 tools/live_wall_verify.py
"""
import json
import os
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

deps = "/workspace/.local/lib/browser-deps"
if os.path.isdir(deps) and "LD_LIBRARY_PATH" not in os.environ:
    os.environ["LD_LIBRARY_PATH"] = deps
cache = os.path.expanduser("~/.cache/ms-playwright")
if os.path.isdir(cache) and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = cache

from playwright.sync_api import sync_playwright  # noqa: E402
import shadow_indoor_shots as S  # noqa: E402

BASE = "https://web-sword-academy.onrender.com"
S.BASE = BASE
S.PORT = 0
OUT = os.path.join(ROOT, "preview")
S.OUT = OUT

results = []


def check(label, cond, detail=""):
    results.append((label, bool(cond)))
    print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=90) as r:
        return r.status, r.read()


def main():
    # ── 1) 파일 ──
    man = json.loads(get("/assets/tileset-hd/indoor/walls/manifest.json")[1])
    check("벽 패널 manifest — 20장", len(man) == 20, str(len(man)) + "장")
    bad = []
    for name, m in man.items():
        try:
            st, body = get("/" + m["src"])
            if st != 200 or body[:4] != b"\x89PNG":
                bad.append(name)
        except Exception as e:                      # noqa: BLE001
            bad.append(name + ":" + str(e)[:40])
    check("벽 패널 PNG 20장 내려받기", not bad, ",".join(bad)[:200] or "전부 200 · PNG")
    st, hd = get("/hdset.js")
    hd = hd.decode("utf-8")
    check("hdset.js — 벽 패널 20개 등록", hd.count('"wall_l_') + hd.count('"wall_r_') >= 20,
          "wall_l_ %d · wall_r_ %d" % (hd.count('"wall_l_'), hd.count('"wall_r_')))
    st, tex = get("/textures.js")
    tex = tex.decode("utf-8")
    check("textures.js — 새 벽 이어 붙이기(paintWall)", "const paintWall = (p0, p1, style, lit)" in tex
          and "placeWallPiece" in tex and "WALL_SETS" in tex)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(800)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        cid = "wall%s" % int(time.time() % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "wall12345")
        page.fill("#signup-pw2", "wall12345")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.wait_for_timeout(600)
        page.click("#char-add")
        page.wait_for_selector("#char-create", state="visible", timeout=10000)
        page.fill("#char-name", "벽지")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(2800)
        page.evaluate("() => { window.__pinned = false; }")
        S.clean(page, True)

        for (name, room, portal_id, door, host, center, zoom) in S.ROOMS:
            S.ensure_map(page, host)
            page.evaluate("() => { window.__pinned = false; }")
            S.goto(page, room, door[0], door[1])
            S.room_look(page, center[0], center[1], zoom)
            page.wait_for_timeout(900)
            key = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                                " return s && s.region ? s.region.key : null; }")
            path = os.path.join(OUT, "live-wall-" + room.replace("_", "-") + ".png")
            page.screenshot(path=path)
            shell = page.evaluate(
                "() => { const g = window.__game;"
                " const s = g.scene.getScene(window.__regionSceneKey);"
                " const k = 'in-shell-' + s.region.key;"
                " if (!g.textures.exists(k)) return null;"
                " const img = g.textures.get(k).getSourceImage();"
                " return [img.width, img.height]; }")
            check("라이브 — " + room + " 벽 그림", key == room and bool(shell),
                  str(shell) + " · " + os.path.relpath(path, ROOT))
            # 현관 발판으로 나갔다가 돌아옵니다(포탈 왕복이 살아 있는지)
            exit_pt = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                                    " const pt = (s.region.portals || [])[0]; return pt ? [pt.x, pt.y] : null; }")
            if exit_pt:
                S.goto(page, host, exit_pt[0], exit_pt[1])
                back = page.evaluate("() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                                     " return s && s.region ? s.region.key : null; }")
                check("라이브 — " + room + " 나가기", back == host, back)

        real = [e for e in errors if "favicon" not in e.lower()]
        check("콘솔 오류 0건", not real, "; ".join(real[:4])[:400])
        browser.close()

    bad = [n for n, okk in results if not okk]
    print("\n" + ("전체 통과" if not bad else "실패 %d건: %s" % (len(bad), ", ".join(bad))))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
