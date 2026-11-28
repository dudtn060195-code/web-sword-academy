#!/usr/bin/env python3
"""라이브 사이트(https://web-sword-academy.onrender.com)에서 확인합니다 — 2026-11-28.

1) 올라간 파일에 바닥 그림자 · 실내 맵 네 곳이 들어갔는지
2) 화면에 실제로 그림자가 깔렸는지 (그림자 그림 개수)
3) 새 계정으로 마을에서 **민가 문 앞까지 걸어가** → '들어가기' → 실내 → 현관 발판 → '나가기' → 문 앞
4) 콘솔 오류 0건

  python3 tools/live_shadow_indoor.py
"""
import json
import os
import sys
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


def click_move(page, tx, ty):
    page.evaluate(
        "([tx,ty]) => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
        " const c = s.cameras.main; const w = s.view.center(tx, ty); const v = c.worldView;"
        " const gx = (w.x - v.x) / v.width * c.width;"
        " const gy = (w.y - v.y) / v.height * c.height;"
        " s.clickMove(gx, gy); return true; }", [tx, ty])


def walk_to(page, tx, ty, tol=1.2, timeout=45000):
    click_move(page, tx, ty)
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        me = page.evaluate("() => window.__debugState().me")
        if me and abs(me["x"] - tx) <= tol and abs(me["y"] - ty) <= tol:
            page.wait_for_timeout(250)
            return True
        page.wait_for_timeout(250)
    return False


def main():
    os.makedirs(OUT, exist_ok=True)
    fails = []

    def check(label, cond, detail=""):
        print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
        if not cond:
            fails.append(label)

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_page(viewport={"width": 1280, "height": 800})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
        page.wait_for_selector("#title-login", state="visible", timeout=120000)
        page.wait_for_timeout(1500)

        files = page.evaluate("""async () => {
          const out = {};
          for (const u of ['/config.js', '/main.js', '/textures.js']) {
            const r = await fetch(u, { cache: 'no-store' });
            const t = await r.text();
            out[u] = { status: r.status, len: t.length, body: t };
          }
          return out;
        }""")
        cfg = files["/config.js"]["body"]
        mainjs = files["/main.js"]["body"]
        tex = files["/textures.js"]["body"]
        check("config.js — 실내 네 곳", all(("  " + k + ": {") in cfg for k in
                                       ["village_house", "village_inn", "academy_library", "academy_shop"]),
              str(files["/config.js"]["len"]) + "B")
        check("config.js — 들어가기/나가기 포탈", "들어가시겠습니까?" in cfg and "밖으로 나가시겠습니까?" in cfg)
        check("main.js — 바닥 그림자 함수", "addGroundShadow" in mainjs and "makeInteriorShellTexture" in mainjs)
        check("textures.js — 그림자 그림 · 실내 바닥", "shadow-cast" in tex and "bakeIndoorGround" in tex)

        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(900)
        page.click("#to-signup")
        page.wait_for_timeout(400)
        cid = "sdw%d" % int(time.time() % 100000)
        page.fill("#signup-id", cid)
        page.fill("#signup-pw", "liveverify1234")
        page.fill("#signup-pw2", "liveverify1234")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.wait_for_timeout(700)
        for _ in range(3):
            page.click("#char-add")
            try:
                page.wait_for_selector("#char-create", state="visible", timeout=5000)
                break
            except Exception:
                page.wait_for_timeout(700)
        page.fill("#char-name", "그림자")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=45000)
        page.wait_for_timeout(3000)

        st0 = page.evaluate("() => window.__debugState()")
        check("마을 입장", st0.get("mapId") == "village", json.dumps(st0.get("me"), ensure_ascii=False))

        # 그림자가 실제로 깔렸는가 — 그림자 텍스처를 쓰는 그림 개수
        sh = page.evaluate(
            "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
            " const list = s.children.list.filter((o) => o.texture &&"
            " (o.texture.key === 'shadow-cast' || o.texture.key === 'shadow-cast-s'));"
            " return { count: list.length, alpha: list.length ? list[0].alpha : 0 }; }")
        check("마을 바닥 그림자 그림", sh["count"] >= 100, "그림 " + str(sh["count"]) + "장 · alpha " + str(sh["alpha"]))
        page.screenshot(path=os.path.join(OUT, "live-sdo-01-village.png"))

        # 문 앞까지 실제로 걸어갑니다 (클릭 이동 · 길찾기)
        ok = walk_to(page, 23.5, 29.4, tol=1.2)
        check("민가 문 앞까지 걸어감", ok, json.dumps(page.evaluate("() => window.__debugState().me")))
        page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=12000)
        label = page.inner_text("#portal-label")
        ask = page.inner_text("#portal-ask")
        check("문 앞 안내 문구", ask.strip() == "들어가시겠습니까?" and label.strip() == "들어가기",
              ask.strip() + " / " + label.strip())
        page.screenshot(path=os.path.join(OUT, "live-sdo-02-house-door.png"))

        page.click("#portal-go")
        page.wait_for_function("() => window.__regionSceneKey === 'region-village-house'", timeout=25000)
        page.wait_for_timeout(2500)
        st = page.evaluate("() => window.__debugState()")
        check("민가 들어감", st.get("mapId") == "village_house",
              json.dumps(st.get("me"), ensure_ascii=False) + " · " + str(st.get("mapId")))
        room = page.evaluate(
            "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
            " return { w: s.region.world.w, h: s.region.world.h, clouds: s.clouds.size,"
            " shell: s.children.list.some((o) => o.texture && String(o.texture.key).indexOf('in-shell-') === 0) }; }")
        check("실내 설정 — 크기·몬스터 0·벽 그림", room["w"] == 14 and room["h"] == 12 and
              room["clouds"] == 0 and room["shell"], json.dumps(room))
        page.screenshot(path=os.path.join(OUT, "live-sdo-03-house-inside.png"))

        # 현관 발판으로 걸어가 '나가기'
        ok2 = walk_to(page, 11.6, 10.2, tol=1.0)
        check("현관 발판까지 걸어감", ok2, json.dumps(page.evaluate("() => window.__debugState().me")))
        page.wait_for_selector("#portal-prompt:not(.hidden)", timeout=12000)
        ask2 = page.inner_text("#portal-ask")
        label2 = page.inner_text("#portal-label")
        check("나가기 안내 문구", ask2.strip() == "밖으로 나가시겠습니까?" and label2.strip() == "나가기",
              ask2.strip() + " / " + label2.strip())
        page.screenshot(path=os.path.join(OUT, "live-sdo-04-house-exit.png"))
        page.click("#portal-go")
        page.wait_for_function("() => window.__regionSceneKey === 'region-village'", timeout=25000)
        page.wait_for_timeout(2500)
        st3 = page.evaluate("() => window.__debugState()")
        me = st3.get("me") or {}
        check("민가에서 나와 문 앞으로", st3.get("mapId") == "village" and
              abs(me.get("x", 0) - 22.0) < 0.2 and abs(me.get("y", 0) - 30.8) < 0.2,
              json.dumps(me, ensure_ascii=False))
        page.screenshot(path=os.path.join(OUT, "live-sdo-05-back-outside.png"))

        real = [e for e in errs if "favicon" not in e.lower()]
        check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:4])[:400])
        b.close()

    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "라이브 확인 모두 통과"))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
