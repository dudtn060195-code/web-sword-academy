"""클릭 이동 목표 표시(링 + 가운데 점)가 연타할 때 남지 않는지 확인합니다.

2026-11-27 — '클릭을 빠르게 하면 원형 이펙트는 사라지는데 안에 작은 점이 남는' 버그의
회귀 테스트. showClickMarker()가 새 표시를 그리기 전에 이전 링만 지우고 가운데 점을
지우지 않아, 빠르게 누를수록 점이 화면에 쌓였습니다.

검사 방법
  - 목표 표시는 depth 500001의 타원(링 20×10, 가운데 점 5×3) 두 개뿐입니다.
  - 캔버스를 10번 연속 클릭한 직후 depth 500001 오브젝트가 정확히 2개(링 1 + 점 1)인지,
  - 걷기를 취소한 뒤에는 0개인지(= 씬에 남은 잔상 없음) 확인합니다.

준비물 · 실행은 test/e2e-keyboard.py와 같습니다.
  python3 test/e2e-click-marker.py
"""
import os
import shutil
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

PORT = int(os.environ.get("E2E_CLICK_PORT", "3412"))
BASE = "http://127.0.0.1:%d" % PORT
MARKER_DEPTH = 500001


def node_bin():
    env_bin = os.environ.get("NODE_BIN")
    if env_bin and os.path.exists(env_bin):
        return env_bin
    found = shutil.which("node")
    if found:
        return found
    for cand in ("/workspace/tools/node20/bin/node",):
        if os.path.exists(cand):
            return cand
    raise SystemExit("node를 찾지 못했습니다. NODE_BIN으로 지정해 주세요.")


def start_server():
    data = os.path.join(tempfile.mkdtemp(prefix="sword-click-"), "game.json")
    env = dict(os.environ)
    env.update({"PORT": str(PORT), "DATA_FILE": data, "STORE_FLUSH_MS": "150"})
    proc = subprocess.Popen([node_bin(), "server.js"], cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read(16)
            return proc
        except Exception:
            if proc.poll() is not None:
                raise SystemExit("서버가 일찍 종료됐습니다 (port %d)" % PORT)
            time.sleep(0.25)
    proc.terminate()
    raise SystemExit("서버가 20초 안에 응답하지 않았습니다")


class Checker:
    def __init__(self):
        self.rows = []

    def check(self, name, cond, detail=""):
        self.rows.append({"name": name, "pass": bool(cond), "detail": detail})
        print(("  ✓ " if cond else "  ✗ ") + name + (" — " + detail if detail else ""))
        return bool(cond)

    def summary(self):
        failed = [r for r in self.rows if not r["pass"]]
        print("\n" + ("실패 %d건" % len(failed) if failed else "전체 통과") +
              " (%d개 확인)" % len(self.rows))
        return 0 if not failed else 1


MARKER_JS = """() => {
  const g = window.__game;
  if (!g) return null;
  const s = g.scene.getScene(window.__regionSceneKey);
  if (!s || !s.children) return null;
  const kids = s.children.list.filter(o => o.depth === %d);
  return {
    total: kids.length,
    rings: kids.filter(o => o.width >= 15).length,
    dots: kids.filter(o => o.width < 15).length,
    named: kids.filter(o => o.name === 'clickMarkerDot').length,
    trackedDot: !!s.clickMarkerDot,
    trackedRing: !!s.clickMarker,
    tweens: s.tweens.getTweens
      ? s.tweens.getTweens().filter(t => t.targets && t.targets.some(o => o && o.depth === %d)).length
      : -1
  };
}""" % (MARKER_DEPTH, MARKER_DEPTH)


def markers(page):
    return page.evaluate(MARKER_JS)


def player(page):
    return page.evaluate(
        "() => { const g = window.__game; if (!g) return null;"
        " const s = g.scene.getScene(window.__regionSceneKey);"
        " return (s && s.me) ? { x: s.me.x, y: s.me.y, locked: !!s.locked } : null; }"
    )


def main():
    ck = Checker()
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 900, "height": 700})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded")
            # 2026-11-27 — 타이틀 메뉴가 먼저 뜨므로 '로그인'을 눌러 로그인 카드를 엽니다.
            page.wait_for_selector("#title-login", state="visible", timeout=40000)
            page.click("#title-login")
            page.wait_for_selector("#login-id", state="visible", timeout=20000)
            page.wait_for_timeout(2000)

            # ── 새 계정 → 캐릭터 → 마을 입장
            page.click("#to-signup")
            page.wait_for_timeout(300)
            cid = "clickbot%d" % int(time.time() % 100000)
            page.fill("#signup-id", cid)
            page.fill("#signup-pw", "clickmarker123")
            page.fill("#signup-pw2", "clickmarker123")
            page.click("#signup-btn")
            page.wait_for_selector("#char-select", state="visible", timeout=20000)
            page.click("#char-add")
            page.wait_for_selector("#char-create", state="visible", timeout=10000)
            page.fill("#char-name", "클릭검사")
            page.click("#char-create-btn")
            page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=30000)
            page.wait_for_timeout(1800)

            start = markers(page)
            ck.check("마을 입장 — 목표 표시 오브젝트 0개", start is not None and start["total"] == 0,
                     str(start))

            me = player(page)
            ck.check("캐릭터 위치를 읽음", me is not None, str(me))

            canvas = page.query_selector("#game canvas") or page.query_selector("canvas")
            box = canvas.bounding_box()
            cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

            # ── ① 결정적 검사: 표시를 10번 새로 그려도 링 1 + 점 1만 남아야 함
            #    (예전 코드는 링만 지우고 점을 남겨, 이 순서로 점이 10개 쌓였습니다)
            repeat = page.evaluate(
                "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                " for (let i = 0; i < 10; i++) s.showClickMarker(400 + i, 400 + i); return true; }"
            )
            ck.check("표시 10번 연속 생성 — 남는 오브젝트 2개", repeat is True, "호출 완료")
            stack = markers(page)
            ck.check("링 1개 + 가운데 점 1개만 남음 (잔상 점 0개)",
                     stack is not None and stack["total"] == 2
                     and stack["rings"] == 1 and stack["dots"] == 1,
                     str(stack))
            ck.check("링 트윈도 하나만 돌아감",
                     stack is not None and stack["tweens"] == 1,
                     "트윈 %s개" % (stack or {}).get("tweens"))
            page.evaluate("() => window.__game.scene.getScene(window.__regionSceneKey).clearClickMarker()")

            # ── ② 실제 마우스로 빠르게 10번 클릭 (걸어갈 거리가 있는 곳)
            #   2026-11-29 — 마을에 NPC가 서게 되어, NPC를 누르면 '말 걸기'가 됩니다.
            #   그래서 NPC에서 떨어진 타일을 골라 그 화면 자리를 누릅니다.
            spots = page.evaluate(
                "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                " const cam = s.cameras.main; const box = s.game.canvas.getBoundingClientRect();"
                " const npcs = (s.npcs || []).map((n) => ({ x: n.tileX, y: n.tileY }));"
                " const out = [];"
                " for (let k = 0; k < 24 && out.length < 10; k++) {"
                "   const a = k * 0.83; const r = 4 + (k % 3);"
                "   const tx = s.me.x + Math.cos(a) * r; const ty = s.me.y + Math.sin(a) * r * 0.8;"
                "   if (npcs.some((n) => Math.hypot(n.x - tx, n.y - ty) < 3.0)) continue;"
                "   if (!isWalkable(s.world, tx, ty)) continue;"
                "   const p = s.view.center(tx, ty);"
                "   const sx = box.left + (p.x - cam.scrollX) * cam.zoom;"
                "   const sy = box.top + (p.y - cam.scrollY) * cam.zoom;"
                "   out.push([Math.round(sx), Math.round(sy)]);"
                " } return out; }"
            )
            assert spots and len(spots) >= 6, "클릭할 자리를 찾지 못했습니다: %s" % (spots,)
            page.mouse.move(spots[0][0], spots[0][1])
            peak_total, peak_dots, samples = 0, 0, 0
            for sx, sy in spots:
                page.mouse.click(sx, sy)
                page.wait_for_timeout(70)
                snap = markers(page)
                if snap:
                    samples += 1
                    peak_total = max(peak_total, snap["total"])
                    peak_dots = max(peak_dots, snap["dots"])
            ck.check("빠른 클릭 10번 — 한 번도 2개를 넘지 않음",
                     samples == len(spots) and samples >= 6 and peak_total <= 2 and peak_dots <= 1,
                     "샘플 %d회 · 최대 전체 %d · 최대 점 %d" % (samples, peak_total, peak_dots))

            right_after = markers(page)
            ck.check("연타 직후 링 1개 + 가운데 점 1개",
                     right_after is not None and right_after["total"] == 2
                     and right_after["rings"] == 1 and right_after["dots"] == 1,
                     str(right_after))

            # ── ③ 걷기 취소(키 입력) → 표시 전부 정리
            page.keyboard.down("d")
            page.wait_for_timeout(300)
            page.keyboard.up("d")
            page.wait_for_timeout(500)
            after_cancel = markers(page)
            ck.check("걷기 취소 후 목표 표시 오브젝트 0개 (링·점 모두 정리)",
                     after_cancel is not None and after_cancel["total"] == 0
                     and not after_cancel["trackedDot"] and not after_cancel["trackedRing"],
                     str(after_cancel))

            # ── ④ 클릭 → 도착까지 기다린 뒤에도 0개 (NPC에서 떨어진 타일)
            spot2 = page.evaluate(
                "() => { const s = window.__game.scene.getScene(window.__regionSceneKey);"
                " const cam = s.cameras.main; const box = s.game.canvas.getBoundingClientRect();"
                " const npcs = (s.npcs || []).map((n) => ({ x: n.tileX, y: n.tileY }));"
                " for (let k = 0; k < 40; k++) {"
                "   const a = k * 0.77; const r = 3 + (k % 2);"
                "   const tx = s.me.x + Math.cos(a) * r; const ty = s.me.y + Math.sin(a) * r * 0.8;"
                "   if (npcs.some((n) => Math.hypot(n.x - tx, n.y - ty) < 3.0)) continue;"
                "   if (!isWalkable(s.world, tx, ty)) continue;"
                "   const p = s.view.center(tx, ty);"
                "   return [Math.round(box.left + (p.x - cam.scrollX) * cam.zoom),"
                "           Math.round(box.top + (p.y - cam.scrollY) * cam.zoom)]; }"
                " return null; }"
            )
            assert spot2, "클릭할 자리를 찾지 못했습니다"
            page.mouse.click(spot2[0], spot2[1])
            page.wait_for_timeout(120)
            during = markers(page)
            page.wait_for_timeout(5000)
            after_arrive = markers(page)
            ck.check("클릭 직후 표시 2개 → 도착 뒤 0개",
                     during is not None and during["total"] == 2
                     and after_arrive is not None and after_arrive["total"] == 0,
                     "직후 %s → 도착 %s" % (during, after_arrive))

            shot = os.path.join(ROOT, "preview", "s11-click-marker-rapid.png")
            page.screenshot(path=shot)

            ck.check("콘솔 페이지 오류 없음", not errors, "; ".join(errors[:3]))
            browser.close()
            print("  · 스크린샷: %s" % os.path.relpath(shot, ROOT))
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()

    return ck.summary()


if __name__ == "__main__":
    sys.exit(main())
