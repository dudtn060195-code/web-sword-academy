#!/usr/bin/env python3
"""실내 그림(가구·벽 패널)에 남은 흰 배경을 투명으로 정리합니다.

2026-11-29 영무 님: "책상·테이블·의자 다리 사이 등 도형 안쪽에 갇혀 있던
흰색 배경 구멍"이 아직 남아 있다.

그림을 잘라 낼 때 바깥에서 이어지는 흰색만 지웠기 때문에,
다리 사이·팔걸이 사이·검 사이·촛대 가지 사이처럼 **도형에 둘러싸인**
흰색은 그대로 남아 있었습니다. 이 도구가 그것을 찾아 지웁니다.

  · 바깥에서 이어진 흰색 (테두리 플러드 필)
  · 둘러싸인 밝은 단색 덩어리 (min(RGB) ≥ 234 · 채도 ≤ 12 · 6px 이상)
  · 흰 배경이 남긴 반투명 테두리 (알파 < 170 이면서 아주 밝은 픽셀)
  · 단, 창문 유리처럼 **원래 흰 요소**는 KEEP 상자 안에서 지우지 않습니다

  python3 tools/clean_indoor_white.py --dry
  python3 tools/clean_indoor_white.py
"""
import os
import shutil
import sys
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [
    os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor"),
    os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "walls"),
]
# 바깥 배경만 지우는(둘러싸인 흰색은 원래 그림의 일부인) 폴더 — 여기는 반투명 테두리만 정리
HALO_ONLY = [os.path.join(ROOT, "public", "assets", "tileset-hd")]

# 원래 흰색이 그림의 일부인 자리 — (x0, y0, x1, y1) 안쪽은 지우지 않습니다
KEEP = {
    # 창문 유리 (아치 창 4단 × 2열) — 흰 유리창은 그대로
    "in_window_curtain.png": [(36, 46, 78, 148)],
    # 벽난로 속불(밝은 심지)과 촛불 심지
    "in_fireplace_tall.png": [(30, 96, 76, 140)],
    "in_fireplace_small.png": [(28, 60, 74, 110)],
}
# 밝기·채도 기준
BRIGHT = 234       # min(RGB) 이 값 이상이면 '흰 배경' 후보
SAT = 12           # max-min 이 값 이하이면 무채색
AREA = 6           # 이보다 큰 덩어리만
HALO_A = 170       # 이보다 투명하고 밝은 테두리 픽셀은 지움


def in_keep(name, x, y):
    for (x0, y0, x1, y1) in KEEP.get(name, []):
        if x0 <= x <= x1 and y0 <= y <= y1:
            return True
    return False


def whiteish(p, thr=BRIGHT, sat=SAT):
    return p[3] > 0 and min(p[0], p[1], p[2]) >= thr and max(p[0], p[1], p[2]) - min(p[0], p[1], p[2]) <= sat


def flood_border(px, w, h):
    """테두리에서 이어진 흰색·투명 영역을 투명으로."""
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0)); q.append((x, h - 1))
    for y in range(h):
        q.append((0, y)); q.append((w - 1, y))
    cleared = 0
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h:
            continue
        i = y * w + x
        if seen[i]:
            continue
        p = px[x, y]
        if not (whiteish(p) or p[3] == 0):
            continue
        seen[i] = 1
        if p[3] != 0:
            px[x, y] = (p[0], p[1], p[2], 0)
            cleared += 1
        q.append((x + 1, y)); q.append((x - 1, y))
        q.append((x, y + 1)); q.append((x, y - 1))
    return cleared


def clear_enclosed(px, w, h, name):
    """도형에 둘러싸인 밝은 단색 덩어리(다리·팔걸이 사이)를 투명으로."""
    seen = bytearray(w * h)
    cleared = 0
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if seen[i] or not whiteish(px[x, y]):
                continue
            comp = []
            q = deque([(x, y)])
            seen[i] = 1
            touches = False
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if nx < 0 or ny < 0 or nx >= w or ny >= h:
                        touches = True
                        continue
                    ni = ny * w + nx
                    if seen[ni]:
                        continue
                    np_ = px[nx, ny]
                    if whiteish(np_):
                        seen[ni] = 1
                        q.append((nx, ny))
                    elif np_[3] == 0:
                        # 투명한 바깥과 맞닿아 있으면 이미 지워진 배경입니다
                        touches = True
            if touches or len(comp) < AREA:
                continue
            if all(in_keep(name, cx, cy) for (cx, cy) in comp):
                continue
            keep = [c for c in comp if in_keep(name, c[0], c[1])]
            for cx, cy in comp:
                if keep and (cx, cy) in keep:
                    continue
                p = px[cx, cy]
                px[cx, cy] = (p[0], p[1], p[2], 0)
                cleared += 1
    return cleared


def clear_halo(px, w, h):
    """흰 배경이 남긴 반투명 테두리 — 밝고 무채색인 반투명 픽셀."""
    cleared = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            mn = min(r, g, b)
            if mn >= 236 and max(r, g, b) - mn <= 8 and a < HALO_A:
                px[x, y] = (r, g, b, 0)
                cleared += 1
            elif mn >= 224 and max(r, g, b) - mn <= 10 and a < 48:
                px[x, y] = (r, g, b, 0)
                cleared += 1
    return cleared


def process(path, name, deep, dry):
    im = Image.open(path).convert("RGBA")
    px = im.load()
    w, h = im.size
    before = im.tobytes()
    n = flood_border(px, w, h)
    if deep:
        n += clear_enclosed(px, w, h, name)
    n += clear_halo(px, w, h)
    if im.tobytes() == before:
        return 0
    if not dry:
        im.save(path)
    return n


def main():
    dry = "--dry" in sys.argv
    total = 0
    changed = []
    for d in DIRS:
        bak = os.path.join(d, "_bak")
        for name in sorted(os.listdir(d)):
            if not name.endswith(".png"):
                continue
            path = os.path.join(d, name)
            if not dry:
                os.makedirs(bak, exist_ok=True)
                bp = os.path.join(bak, name)
                if not os.path.exists(bp):
                    shutil.copy2(path, bp)
            n = process(path, name, True, dry)
            if n:
                total += n
                changed.append((os.path.relpath(path, ROOT), n))
    for d in HALO_ONLY:
        for name in sorted(os.listdir(d)):
            if not name.endswith(".png"):
                continue
            path = os.path.join(d, name)
            n = process(path, name, False, dry)
            if n:
                total += n
                changed.append((os.path.relpath(path, ROOT), n))
    for p, n in changed:
        print("  · %-58s %6d px" % (p, n))
    print(("(미리보기) " if dry else "") + "%d개 그림 · %d픽셀 투명화" % (len(changed), total))


if __name__ == "__main__":
    main()
