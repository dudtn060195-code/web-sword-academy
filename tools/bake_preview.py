#!/usr/bin/env python3
"""본관 홀 굽기(bakeHallScene) 미리보기 캡처 — 게임을 띄우지 않고 그림만 1:1로 저장합니다.

  python3 tools/bake_preview.py                 # preview/_bake_full.png
  NAME=_bake_try COLOR=1 python3 tools/bake_preview.py
  CROP=0,120,672,420 ZOOM=2 python3 tools/bake_preview.py   # 잘라서 확대
"""
import http.server
import os
import socketserver
import threading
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


def serve(port):
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=ROOT, **kw)

        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", port), H)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    port = int(os.environ.get("PREVIEW_PORT", "3613"))
    name = os.environ.get("NAME", "_bake_full")
    zoom = float(os.environ.get("ZOOM", "1"))
    out = os.path.join(ROOT, "preview", name + ".png")
    os.makedirs(os.path.join(ROOT, "preview"), exist_ok=True)
    httpd = serve(port)
    base = "http://127.0.0.1:%d" % port
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            page = b.new_page(viewport={"width": 1700, "height": 1200}, device_scale_factor=2)
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.goto(base + "/tools/bake_hall_preview.html" + os.environ.get("Q", ""), wait_until="load", timeout=90000)
            page.wait_for_function("() => window.__bakeReady === true", timeout=90000)
            info = page.evaluate("() => window.__bake || {error: window.__bakeError}")
            print("  · 굽기:", info)
            if info.get("error"):
                print(info["error"])
            page.set_viewport_size({"width": int(info["w"] * zoom) + 40, "height": int(info["h"] * zoom) + 40})
            page.evaluate("""(z) => { const c = document.querySelector('#wrap canvas') || document.querySelector('#wrap img');
                c.style.zoom = z; }""", zoom)
            page.wait_for_timeout(250)
            el = page.query_selector("#wrap")
            el.screenshot(path=out)
            print("  ·", os.path.relpath(out, ROOT))
            if errs:
                print("  ! 오류:", errs[:3])
            b.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
