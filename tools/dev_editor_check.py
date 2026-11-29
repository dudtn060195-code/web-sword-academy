#!/usr/bin/env python3
"""개발자 모드(0209) + 배치 편집 확인 — E2E.

  python3 tools/dev_editor_check.py            # 로컬
  BASE=https://web-sword-academy.onrender.com python3 tools/dev_editor_check.py
"""
import json
import os
import subprocess
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.local/lib/browser-deps")
if os.path.isdir(os.path.expanduser("~/.cache/ms-playwright")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.expanduser("~/.cache/ms-playwright"))

from playwright.sync_api import sync_playwright  # noqa: E402

PORT = int(os.environ.get("SHOT_PORT", "3502"))
LOCAL = "http://127.0.0.1:%d" % PORT
BASE = os.environ.get("BASE") or LOCAL
OUT = os.path.join(ROOT, "preview")
LIVE = not BASE.startswith("http://127.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-ed-"), "game.json")
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    env["GAME_DATA"] = data
    proc = subprocess.Popen(["/workspace/tools/node20/bin/node", "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(LOCAL + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버 종료")
            time.sleep(0.25)
    raise SystemExit("서버 응답 없음")


def main():
    fails = []

    def check(label, cond, detail=""):
        print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""))
        if not cond:
            fails.append(label)

    server = None if LIVE else start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=['--disable-dev-shm-usage'])
            page = b.new_page(viewport={"width": 1440, "height": 900})
            errs = []
            page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
            page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=120000)
            page.wait_for_selector("#title-login", state="visible", timeout=120000)
            page.wait_for_timeout(900)

            # 잘못된 코드는 막힌다
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.click("#to-dev")
            page.wait_for_selector("#dev-code", state="visible", timeout=8000)
            page.fill("#dev-code", "1111")
            page.click("#dev-go")
            page.wait_for_timeout(1200)
            err1 = page.inner_text("#err") if page.query_selector("#err") else ""
            check("틀린 코드는 거절", "맞지 않" in err1 or "코드" in err1, err1[:80])

            # 0209 → 즉시 입장
            page.fill("#dev-code", "0209")
            page.click("#dev-go")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
            page.wait_for_timeout(3000)
            st = page.evaluate("() => window.__debugState()")
            check("개발자 모드 입장", st.get("joined") and st.get("nickname") == "개발자",
                  json.dumps({k: st.get(k) for k in ("joined", "mapId", "nickname")}, ensure_ascii=False))
            check("개발자 표시 저장", page.evaluate("() => localStorage.getItem('sword-academy:dev')") == "1")
            page.wait_for_selector("#ed-toggle:not(.hidden)", state="visible", timeout=8000)
            check("배치 편집 단추 노출", True)
            page.screenshot(path=os.path.join(OUT, "ed-01-dev-entry.png"))

            # 편집 켜기
            page.click("#ed-toggle")
            page.wait_for_selector("#ed-panel:not(.hidden)", state="visible", timeout=8000)
            page.wait_for_timeout(600)
            n0 = page.evaluate("() => window.ED.state.items.length")
            check("편집 모드 켜짐 · 배치 항목", n0 > 20, n0)
            page.screenshot(path=os.path.join(OUT, "ed-02-editor-on.png"))

            # 실제 마우스로 소품 집어 옮기기 (화면 가운데 근처 항목)
            target = page.evaluate("""() => {
              const ED = window.ED;
              const s = ED.state.scene, c = s.cameras.main, v = c.worldView;
              let best = -1, bestD = 1e9, pt = null;
              ED.state.items.forEach((it, i) => {
                const w = s.view.center(it.x, it.y);
                const gx = (w.x - v.x) / v.width * c.width;
                const gy = (w.y - v.y) / v.height * c.height;
                const d = Math.hypot(gx - c.width / 2, gy - c.height / 2);
                if (d < bestD) { bestD = d; best = i; pt = { gx, gy }; }
              });
              return { i: best, gx: pt.gx, gy: pt.gy, item: ED.state.items[best] };
            }""")
            snap_before = page.evaluate("() => JSON.stringify(window.ED.state.items)")
            page.mouse.move(target["gx"], target["gy"])
            page.mouse.down()
            page.mouse.move(target["gx"] + 70, target["gy"] + 40, steps=6)
            page.mouse.up()
            page.wait_for_timeout(700)
            snap_after = page.evaluate("() => JSON.stringify(window.ED.state.items)")
            moved_items = []
            try:
                a = json.loads(snap_before)
                b2 = json.loads(snap_after)
                for i in range(min(len(a), len(b2))):
                    if a[i].get("x") != b2[i].get("x") or a[i].get("y") != b2[i].get("y"):
                        moved_items.append({"i": i, "look": b2[i].get("look"), "before": [a[i].get("x"), a[i].get("y")],
                                            "after": [b2[i].get("x"), b2[i].get("y")]})
            except Exception:
                pass
            check("마우스로 소품 끌어 옮기기", len(moved_items) >= 1, json.dumps(moved_items[:2], ensure_ascii=False))
            check("옮긴 좌표가 패널에 표시", "타일 (" in (page.inner_text("#ed-pos") if page.query_selector("#ed-pos") else ""),
                  (page.inner_text("#ed-pos") if page.query_selector("#ed-pos") else "")[:60])
            page.screenshot(path=os.path.join(OUT, "ed-04-drag.png"))

            # 팔레트에서 추가 / 삭제 / 뒤집기
            page.select_option("#ed-palette", "v-statue")
            page.click("#ed-add")
            page.wait_for_timeout(500)
            n1 = page.evaluate("() => window.ED.state.items.length")
            check("팔레트에서 추가", n1 == n0 + 1, str(n0) + " → " + str(n1))
            page.click("#ed-flip")
            page.wait_for_timeout(300)
            check("좌우 반전", page.evaluate("() => !!window.ED.state.items[window.ED.state.selected].flip"))
            page.click("#ed-del")
            page.wait_for_timeout(300)
            n2 = page.evaluate("() => window.ED.state.items.length")
            check("삭제", n2 == n0, str(n1) + " → " + str(n2))

            # localStorage 저장 · JSON 복사
            saved = page.evaluate("() => localStorage.getItem('sword-academy:layout:village')")
            check("배치 localStorage 저장", bool(saved) and "items" in (saved or ""), (saved or "")[:60])
            page.click("#ed-copy")
            page.wait_for_timeout(600)
            js = page.evaluate("() => { const b = document.getElementById('ed-json'); return b.classList.contains('hidden') ? '' : b.textContent; }")
            ok_json = False
            try:
                data = json.loads(js)
                ok_json = data.get("mapId") == "village" and len(data.get("items", [])) == n2
            except Exception:
                ok_json = False
            check("배치 JSON 복사(모달)", ok_json, js[:90])
            page.screenshot(path=os.path.join(OUT, "ed-03-copy-json.png"))

            # 새로고침해도 배치가 남는가
            page.evaluate("() => window.ED.state.items[0].x += 2")
            page.evaluate("() => window.ED.state.items[0].x -= 2")
            page.click("#ed-reset")
            page.wait_for_timeout(600)
            check("초기화", page.evaluate("() => !localStorage.getItem('sword-academy:layout:village')"))

            # 편집을 끄고 걸어 다니기
            page.click("#ed-toggle")
            page.wait_for_timeout(500)
            check("편집 끄기", page.evaluate("() => !window.ED.state.active"))
            me0 = page.evaluate("() => window.__debugState().me")
            page.mouse.click(760, 300)
            page.wait_for_timeout(2500)
            me1 = page.evaluate("() => window.__debugState().me")
            check("편집을 끄면 다시 걸어다님", me0 != me1, json.dumps([me0, me1], ensure_ascii=False))

            # 실내(민가)에서도 배치 편집이 되는가
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-village-house')")
            page.wait_for_function("() => window.__regionSceneKey === 'region-village-house'", timeout=30000)
            page.wait_for_timeout(2200)
            n_in = page.evaluate("() => window.ED.state.items.length")
            check("실내(민가)에서도 배치 항목", n_in >= 6, n_in)
            page.click("#ed-toggle")
            page.wait_for_timeout(600)
            page.select_option("#ed-palette", "hd_in_bookcase")
            page.click("#ed-add")
            page.wait_for_timeout(500)
            n_in2 = page.evaluate("() => window.ED.state.items.length")
            check("실내에 가구 추가", n_in2 == n_in + 1, str(n_in) + " → " + str(n_in2))
            page.screenshot(path=os.path.join(OUT, "ed-05-indoor.png"))
            page.evaluate("() => { localStorage.removeItem('sword-academy:layout:village_house'); }")

            # 일반 로그인 화면은 그대로 (개발자 단추는 보이되 단추만)
            real = [e for e in errs if "favicon" not in e.lower() and "401" not in e]
            check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:3])[:300])
            b.close()
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=5)
            except Exception:
                server.kill()

    print("\n" + ("실패 " + str(len(fails)) + "건: " + ", ".join(fails) if fails else "개발자 모드·배치 편집 확인 모두 통과"))
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
