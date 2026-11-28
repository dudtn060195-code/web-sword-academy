#!/usr/bin/env python3
"""스프라이트 PNG의 흰 배경 잔재를 지웁니다 (2026-11-28 플레이 피드백 3번).

 - 테두리에서 이어진 흰 픽셀(플러드 필) → 투명
 - 울타리·다리 난간 사이처럼 '둘러싸여 남은' 순백 영역 → 투명 (지정한 그림만)
 - 아주 옅은 흰 테두리(알파 < 40, 밝기 235+) → 투명 (모든 그림)

  python3 tools/clean_white.py --dry     # 무엇이 바뀔지만 보기
  python3 tools/clean_white.py           # 실제로 덮어쓰기
"""
import os
import sys
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [
    os.path.join(ROOT, "public", "assets", "tileset-hd"),
    os.path.join(ROOT, "public", "assets", "sprites"),
]

# 흰색이 그림에 전혀 쓰이지 않는 소품 — 밝은 흰색을 모두 배경으로 봅니다.
STRICT = {
    "fence.png", "bridge.png", "fence_long.png", "fence_short.png",
    "tree_broad.png", "tree_lush.png", "tree_fruit.png", "tree_cypress.png",
    "tree_fir.png", "tree_small.png", "cart.png", "windmill.png",
    "stall_blue.png", "stall_red.png", "colosseum.png", "academy.png",
    "academy_pillar.png", "banner_a.png", "banner_b.png", "banner_c.png",
}

# 회색·흰색이 그림에 전혀 없는 소품(나무·울타리) — 옅은 회색 잔재까지 지웁니다.
STRICT_GRAY = {
    "fence.png", "bridge.png", "fence_long.png", "fence_short.png",
    "tree_broad.png", "tree_lush.png", "tree_fruit.png", "tree_cypress.png",
    "tree_fir.png", "tree_small.png",
}

# 둘러싸인 순백 영역도 배경으로 보는 그림 (나무·울타리·다리처럼 구멍이 남은 것들)
ENCLOSED = {
    "fence.png", "bridge.png", "fence_long.png", "fence_short.png",
    "tree_broad.png", "tree_lush.png", "tree_fruit.png", "tree_cypress.png",
    "tree_fir.png", "tree_small.png", "weapon_rack.png", "well.png",
    "windmill.png", "cart.png", "stall_blue.png", "stall_red.png",
    "colosseum.png", "academy.png", "academy_pillar.png", "banner_a.png",
    "banner_b.png", "banner_c.png",
}

WHITE = 246      # 이보다 밝으면 흰 배경 후보
PURE = 252       # 둘러싸인 구멍으로 볼 만큼 순수한 흰색
MIN_AREA = 5     # 이보다 큰 덩어리만 지웁니다(작은 하이라이트는 남김)


def is_white(p, thr=WHITE):
    return p[3] > 0 and p[0] >= thr and p[1] >= thr and p[2] >= thr


def flood_border(px, w, h):
    """테두리에서 이어진 흰 픽셀을 투명으로."""
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            q.append((x, y))
    cleared = 0
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h:
            continue
        i = y * w + x
        if seen[i]:
            continue
        p = px[x, y]
        if not (is_white(p) or p[3] == 0):
            continue
        seen[i] = 1
        if p[3] != 0:
            px[x, y] = (p[0], p[1], p[2], 0)
            cleared += 1
        q.append((x + 1, y)); q.append((x - 1, y))
        q.append((x, y + 1)); q.append((x, y - 1))
    return cleared


def clear_enclosed(px, w, h):
    """둘러싸인 순백 덩어리(울타리·난간 사이 구멍)를 투명으로."""
    seen = bytearray(w * h)
    cleared = 0
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if seen[i]:
                continue
            p = px[x, y]
            if not is_white(p, PURE):
                continue
            # 덩어리 모으기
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
                    if is_white(np_, PURE):
                        seen[ni] = 1
                        q.append((nx, ny))
                    elif np_[3] == 0:
                        touches = True
            if touches or len(comp) < MIN_AREA:
                continue
            for cx, cy in comp:
                q2 = px[cx, cy]
                px[cx, cy] = (q2[0], q2[1], q2[2], 0)
                cleared += 1
    return cleared


def clear_strict(px, w, h, gray=False):
    """그림에 흰색을 쓰지 않는 소품 — 남은 흰 픽셀을 모두 지웁니다."""
    cleared = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a:
                continue
            mn = min(r, g, b)
            mx = max(r, g, b)
            if (mn >= 238) or (mn >= 226 and mx - mn <= 12) or (gray and mn >= 198 and mx - mn <= 14):
                px[x, y] = (r, g, b, 0)
                cleared += 1
    return cleared


def clear_fringe(px, w, h):
    """아주 옅은 흰 테두리(알파 < 40)를 지웁니다."""
    cleared = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if 0 < a < 40 and r >= 235 and g >= 235 and b >= 235:
                px[x, y] = (r, g, b, 0)
                cleared += 1
    return cleared


def main():
    dry = "--dry" in sys.argv
    total = 0
    changed = []
    for d in DIRS:
        for name in sorted(os.listdir(d)):
            if not name.endswith(".png"):
                continue
            if name.startswith("ground_"):
                continue      # 이음매 없이 이어 붙이는 바닥 결 그림 — 흰색이 원래 그림의 일부입니다
            if name.startswith(("flower_", "fx_", "eslash_", "hero_")):
                continue      # 흰 꽃잎·검기·주인공 하이라이트는 그림의 일부입니다
            path = os.path.join(d, name)
            im = Image.open(path).convert("RGBA")
            px = im.load()
            w, h = im.size
            before = im.tobytes()
            n = flood_border(px, w, h)
            if name in STRICT:
                n += clear_strict(px, w, h, name in STRICT_GRAY)
            if name in ENCLOSED:
                n += clear_enclosed(px, w, h)
            n += clear_fringe(px, w, h)
            after = im.tobytes()
            if after == before:
                continue
            total += n
            changed.append((os.path.relpath(path, ROOT), n))
            if not dry:
                im.save(path)
    for p, n in changed:
        print("  · %-56s %5d px" % (p, n))
    print(("(미리보기) " if dry else "") + "%d개 그림 · %d픽셀 투명화" % (len(changed), total))


if __name__ == "__main__":
    main()
