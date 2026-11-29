#!/usr/bin/env python3
"""라이브 사이트 확인 — NPC 21명 · 퀘스트 표시(!) · 대화창 · 홀 그림 55장.

  python3 tools/live_npc_hall_verify.py
"""
import os
import socket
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
        t0 = time.time()
        page.goto(BASE + "/?renderer=canvas", wait_until="domcontentloaded", timeout=180000)
        page.wait_for_selector("#title-login", state="visible", timeout=180000)
        print("  · 첫 응답까지 %.1f초 (무료 플랜 잠들기 해제 포함)" % (time.time() - t0))
        page.wait_for_timeout(1200)

        # ── 올라간 파일 · 등록 ──
        counts = page.evaluate("""async () => {
            // hdset.js를 그대로 받아 등록 수를 셉니다 (전역 변수에 의존하지 않게)
            const js = await (await fetch('hdset.js', { cache: 'no-store' })).text();
            const hall = (js.match(/\"hall_[a-z0-9_]+\":/g) || []).length;
            const npc = (js.match(/\"npc_[a-z0-9_]+\":/g) || []).length;
            const ports = (js.match(/\"portrait_[a-z0-9_]+\":/g) || []).length;
            const probe = async (u) => { try { const r = await fetch(u, { cache: 'no-store' });
                return r.ok ? (await r.blob()).size : 0; } catch (e) { return 0; } };
            const s1 = await probe('assets/tileset-hd/indoor/hall/hall_railing.png');
            const s2 = await probe('assets/tileset-hd/npcs/npc_garon.png');
            const s3 = await probe('assets/tileset-hd/npcs/portrait_seraphina.png');
            const four = [];
            for (const n of ['garon', 'seraphina', 'jin', 'leon']) {
                four.push(await probe('assets/tileset-hd/npcs/portrait_' + n + '.png'));
            }
            return { hall, npc, ports, s1, s2, s3, four };
        }""")
        check("라이브 hdset — 홀 그림 55장", counts["hall"] == 55, counts["hall"])
        check("라이브 hdset — NPC 21장", counts["npc"] == 21, counts["npc"])
        # 초상화는 대화창이 그림 경로로 바로 읽습니다 (hdset 등록 대상이 아님)
        four = counts.get("four") or []
        check("교관 초상화 4장 파일 응답", len(four) == 4 and all(v > 50000 for v in four), four)
        check("홀 그림 파일 응답", counts["s1"] > 10000, counts["s1"])
        check("NPC 그림 파일 응답", counts["s2"] > 3000, counts["s2"])
        check("초상화 파일 응답", counts["s3"] > 50000, counts["s3"])

        # ── 캐릭터 만들어 마을로 ──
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
        page.wait_for_selector("#hud:not(.hidden)", state="visible", timeout=40000)
        page.wait_for_timeout(3000)

        state = page.evaluate("""() => { const s = window.__game.scene.getScene(window.__regionSceneKey);
            const npcs = (s.npcs || []).map((n) => ({ id: n.def.id, name: n.def.name,
              mark: n.mark ? (n.mark.text || '') : '', look: n.def.look }));
            const cd = document.getElementById('quest-panel') || document.getElementById('quest-list');
            return { key: s.region.key, npcs: npcs,
                     hudQuest: (document.getElementById('hud-quest') || {}).textContent || '' }; }""")
        ids = [n["id"] for n in state["npcs"]]
        check("마을 NPC 6명이 서 있음", state["key"] == "village" and len(state["npcs"]) >= 6,
              state["key"] + " · " + ", ".join(n["name"] for n in state["npcs"]))
        marks = [n for n in state["npcs"] if n["mark"] == "!"]
        check("촌장 머리 위 수락 가능 표시(!)", any(n["id"] == "elder" for n in marks),
              ", ".join(n["id"] + ":" + n["mark"] for n in state["npcs"]))

        page.screenshot(path=os.path.join(OUT, "live-npc-01-village.png"))
        print("  · live-npc-01-village.png")

        # ── 촌장 대화창 (퀘스트 목록) ──
        opened = False
        try:
            page.wait_for_selector("#npc-talk", state="visible", timeout=6000)
            page.click("#npc-talk")
            page.wait_for_selector("#npc-dialog:not(.hidden)", state="visible", timeout=6000)
            opened = True
        except Exception:
            pass
        page.wait_for_timeout(800)
        rows = page.evaluate("""() => Array.from(document.querySelectorAll('#nd-quests .nd-q-name'))
            .map((e) => e.textContent)""")
        check("촌장 대화창이 열리고 퀘스트 목록이 보임", opened and len(rows) >= 2,
              " · ".join(rows))
        page.screenshot(path=os.path.join(OUT, "live-npc-02-dialog.png"))
        print("  · live-npc-02-dialog.png")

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
