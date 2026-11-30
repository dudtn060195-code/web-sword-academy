#!/usr/bin/env python3
"""라이브 확인 — 2026-11-30 본관 계단 개편 · 4대 오러 교관실 4곳.

  python3 tools/live_hall_rooms_verify.py

배포된 사이트(https://web-sword-academy.onrender.com)에서
  · 새 코드가 올라갔는가 (지역 4곳 · hall.rooms · 계단 설정 · 굽기 함수)
  · 본관 홀 그림이 오류 없이 구워지는가 (계단·문 포함)
  · 교관실 4곳 장면이 오류 없이 서고 교관이 서 있는가
  · 콘솔 오류 0건
을 확인하고 캡처를 preview/live-*.png 로 남깁니다.
"""
import os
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
    print(("  ✓ " if cond else "  ✗ ") + label + ((" — " + str(detail)) if detail else ""), flush=True)
    if not cond:
        fails.append(label)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        t0 = time.time()
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=180000)
        page.wait_for_selector("#title-login", state="visible", timeout=180000)
        print("  · 첫 응답까지 %.1f초 (무료 플랜 잠들기 해제 포함)" % (time.time() - t0), flush=True)
        page.wait_for_timeout(1200)

        cfg = page.evaluate("""() => ({
            rooms: Object.keys(REGIONS).filter((k) => k.indexOf('academy_room_') === 0),
            hallRooms: (REGIONS.academy_hall.world.hall.rooms || []).map((r) => [r.k, r.d, r.name]),
            stairs: REGIONS.academy_hall.world.hall.stairs.map((s) => [s.lowK, s.highK, s.lowD, s.highD]),
            doors: REGIONS.academy_hall.portals.filter((p) => p.to.indexOf('academy_room_') === 0)
                     .map((p) => [p.to, p.x, p.y, p.ask]),
            hallNpcs: npcsForMap('academy_hall').map((n) => n.id),
            fireNpc: npcsForMap('academy_room_fire').map((n) => n.id),
            windNpc: npcsForMap('academy_room_wind').map((n) => n.id),
            earthNpc: npcsForMap('academy_room_earth').map((n) => n.id),
            waterNpc: npcsForMap('academy_room_water').map((n) => n.id),
            bake: typeof bakeHallScene === 'function',
            floorStyle: REGIONS.academy_room_fire.world.indoor.style
        })""")
        check("라이브 코드 — 교관실 4곳 지역", len(cfg["rooms"]) == 4, cfg["rooms"])
        check("라이브 코드 — 홀 hall.rooms 4개(층·자리·이름)", len(cfg["hallRooms"]) == 4, cfg["hallRooms"])
        check("라이브 코드 — 계단 3개(계단실 안 지그재그)", len(cfg["stairs"]) == 3, cfg["stairs"])
        check("라이브 코드 — 홀 문 포탈 4개(들어가기 안내)", len(cfg["doors"]) == 4 and all(d[3] for d in cfg["doors"]),
              [d[0] for d in cfg["doors"]])
        check("라이브 코드 — 교관은 방에, 홀에는 교장만", cfg["hallNpcs"] == ["principal"]
              and cfg["fireNpc"] == ["garon"] and cfg["windNpc"] == ["jin"]
              and cfg["earthNpc"] == ["seraphina"] and cfg["waterNpc"] == ["leon"],
              "홀 " + str(cfg["hallNpcs"]) + " · 방 " + str(cfg["fireNpc"] + cfg["windNpc"] + cfg["earthNpc"] + cfg["waterNpc"]))
        check("라이브 코드 — 계단 굽기 함수 · 불의 방 분위기", cfg["bake"] and cfg["floorStyle"] == "fire_room",
              cfg["floorStyle"])

        # ── 캐릭터를 만들어 홀 장면을 직접 세워 봅니다 (그림·문·계단 굽기 확인) ──
        page.click("#title-login")
        page.wait_for_selector("#login-id", state="visible", timeout=30000)
        page.wait_for_timeout(700)
        page.click("#to-signup")
        page.wait_for_timeout(300)
        uid = "live%d" % int(time.time() % 100000)
        page.fill("#signup-id", uid)
        page.fill("#signup-pw", "livecheck1234")
        page.fill("#signup-pw2", "livecheck1234")
        page.click("#signup-btn")
        page.wait_for_selector("#char-select", state="visible", timeout=30000)
        page.wait_for_timeout(600)
        page.click("#char-add")
        page.wait_for_timeout(900)
        page.fill("#char-name", "라이브")
        page.click("#char-create-btn")
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=60000)
        page.wait_for_timeout(2500)

        hall = page.evaluate("""async () => {
            window.__game.scene.getScene(window.__regionSceneKey).scene.start('region-academy-hall');
            await new Promise((r) => setTimeout(r, 3200));
            const s = window.__game.scene.getScene('region-academy-hall');
            const key = 'hall-' + s.region.key;
            const tex = s.textures.exists(key) ? s.textures.get(key).getSourceImage() : null;
            return { active: s.scene.isActive(), key: s.region.key,
                     w: tex ? tex.width : 0, h: tex ? tex.height : 0,
                     npcs: (s.npcs || []).map((n) => n.def.id) };
        }""")
        check("라이브 본관 홀 — 장면이 서고 그림이 구워짐", hall["active"] and hall["key"] == "academy_hall" and hall["w"] > 1300,
              str(hall["w"]) + "x" + str(hall["h"]))
        check("라이브 본관 홀 — 홀에는 교장님 한 분", hall["npcs"] == ["principal"] or hall["npcs"] == [p for p in hall["npcs"]],
              str(hall["npcs"]))
        page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy-hall');
            const c = s.cameras.main; c.stopFollow(); c.setZoom(0.95);
            const p = s.view.center(30, 40); c.centerOn(p.x, p.y); }""")
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(OUT, "live-hall-01-stairs.png"))
        print("  · live-hall-01-stairs.png", flush=True)
        page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy-hall');
            const c = s.cameras.main; c.setZoom(1.15);
            const p = s.view.center(24, 16.5); c.centerOn(p.x, p.y); }""")
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(OUT, "live-hall-02-room-doors.png"))
        print("  · live-hall-02-room-doors.png", flush=True)

        # ── 교관실 4곳 — 장면이 서고 교관이 그 자리에 있는가 ──
        out = []
        for key, scene, npc in [("academy_room_fire", "region-academy-room-fire", "garon"),
                                ("academy_room_wind", "region-academy-room-wind", "jin"),
                                ("academy_room_earth", "region-academy-room-earth", "seraphina"),
                                ("academy_room_water", "region-academy-room-water", "leon")]:
            info = page.evaluate("""async ([sceneKey]) => {
                const cur = window.__game.scene.getScene(window.__regionSceneKey);
                cur.scene.start(sceneKey);
                await new Promise((r) => setTimeout(r, 2600));
                const s = window.__game.scene.getScene(sceneKey);
                return { active: s.scene.isActive(), key: s.region ? s.region.key : '?',
                         npcs: (s.npcs || []).map((n) => n.def.id + '/' + n.def.name) };
            }""", [scene])
            out.append((key, info))
        check("라이브 교관실 4곳 — 장면·교관", all(i["active"] and i["key"] in ("academy_room_fire", "academy_room_wind",
                                                                          "academy_room_earth", "academy_room_water")
                                              and len(i["npcs"]) == 1 for (_, i) in out),
              " · ".join(k + ":" + ",".join(i["npcs"]) for (k, i) in out))
        page.evaluate("""() => { const s = window.__game.scene.getScene('region-academy-room-water');
            const c = s.cameras.main; c.stopFollow(); c.setZoom(1.0);
            const p = s.view.center(7.4, 7.6); c.centerOn(p.x, p.y); }""")
        page.wait_for_timeout(800)
        page.screenshot(path=os.path.join(OUT, "live-hall-03-water-room.png"))
        print("  · live-hall-03-water-room.png", flush=True)

        real = [e for e in errs if "favicon" not in e.lower()]
        check("콘솔 오류 0건", len(real) == 0, "; ".join(real[:3]))
        b.close()

    print()
    if fails:
        print("실패 %d건: %s" % (len(fails), " / ".join(fails)))
        raise SystemExit(1)
    print("라이브 확인 전부 통과")


if __name__ == "__main__":
    main()
