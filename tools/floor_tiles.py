#!/usr/bin/env python3
"""새 바닥 타일 시트 2장에서 바닥 타일을 잘라 이음매 없는 결 그림으로 만듭니다.

  attachments/2026-11-28/image_20261128090921_*.jpg   (풀3 · 흙3 · 돌3 · 경계3)
  attachments/2026-11-28/image_20261128090903_*.jpg   (풀·흙·돌·경계 4줄)

  python3 tools/floor_tiles.py

결과
  public/assets/tileset-hd/floor_grass_a|b|c.png   160×160 (이음매 없음)
  public/assets/tileset-hd/floor_dirt_a|b|c.png
  public/assets/tileset-hd/floor_stone_a|b|c.png
  public/assets/tileset-hd/floor_edge_a|b|c.png    풀↔흙 경계 타일 원본
  public/assets/tileset-hd/ground_grass.png         (게임이 바닥 결로 쓰는 그림)
  public/assets/tileset-hd/ground_dirt.png
  public/assets/tileset-hd/ground_cobble.png
"""
import os
import sys
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd")
ATT = os.path.join(os.path.dirname(ROOT), "..", "attachments", "2026-11-28")

SHEET1 = "image_20261128090921_168cef47b9b0f1e7fd346a5afa552d83-d2957ab0b62b401f8a29024c6916261b.jpg"
SHEET2 = "image_20261128090903_ffe65ba6db8abf371747e940125b4d34-65adb763958f4febabb602cf06ae9a64.jpg"


def find_tiles(path, min_area=4000):
    """흰 배경이 아닌 정사각형 타일들의 상자(box)를 찾습니다."""
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = im.load()
    mask = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if min(r, g, b) < 236:          # 배경(흰색)이 아니면 내용
                mask[y * w + x] = 1
    seen = bytearray(w * h)
    boxes = []
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if not mask[i] or seen[i]:
                continue
            q = deque([(x, y)])
            seen[i] = 1
            x0 = x1 = x
            y0 = y1 = y
            area = 0
            while q:
                cx, cy = q.popleft()
                area += 1
                x0 = min(x0, cx); x1 = max(x1, cx)
                y0 = min(y0, cy); y1 = max(y1, cy)
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if mask[ni] and not seen[ni]:
                            seen[ni] = 1
                            q.append((nx, ny))
            bw = x1 - x0 + 1
            bh = y1 - y0 + 1
            if area < min_area or bw < 60 or bh < 60:
                continue
            if not (0.78 <= bw / bh <= 1.28):
                continue
            boxes.append((x0, y0, x1 + 1, y1 + 1))
    boxes.sort(key=lambda b: (b[1], b[0]))
    # 줄(row)로 묶기 — y0가 60px 안쪽이면 같은 줄
    rows = []
    for b in boxes:
        if rows and abs(b[1] - rows[-1][0][1]) < 80:
            rows[-1].append(b)
        else:
            rows.append([b])
    out = []
    for row in rows:
        row.sort(key=lambda b: b[0])
        out.append(row)
    return im, out


def inner(im, box, ratio):
    """타일 안쪽만 잘라 냅니다(둥근 모서리·그림자 제거)."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    mx = int(w * (1 - ratio) / 2)
    my = int(h * (1 - ratio) / 2)
    return im.crop((x0 + mx, y0 + my, x1 - mx, y1 - my))


def mirrored(tile, size=160):
    """거울 타일링 — 가장자리가 스스로 이어지는(이음매 없는) 결."""
    w, h = tile.size
    quad = Image.new("RGB", (w * 2, h * 2))
    quad.paste(tile, (0, 0))
    quad.paste(tile.transpose(Image.FLIP_LEFT_RIGHT), (w, 0))
    quad.paste(tile.transpose(Image.FLIP_TOP_BOTTOM), (0, h))
    quad.paste(tile.transpose(Image.ROTATE_180), (w, h))
    cx = w
    cy = h
    return quad.crop((cx - size // 2, cy - size // 2, cx + size // 2, cy + size // 2))


def seamless(tile, second=None, size=160):
    """이음매 없는 결 두 장을 섞어, 거울 대칭이 눈에 덜 띄게 만듭니다."""
    base = mirrored(tile, size)
    if second is not None:
        alt = mirrored(second, size)
        base = Image.blend(base, alt, 0.34)
    return base


def save(im, name):
    p = os.path.join(OUT, name)
    im.save(p)
    print("  ·", os.path.relpath(p, ROOT), im.size)


def main():
    s1, rows1 = find_tiles(os.path.join(ATT, SHEET1))
    s2, rows2 = find_tiles(os.path.join(ATT, SHEET2))
    print("시트1 줄:", [len(r) for r in rows1], " 시트2 줄:", [len(r) for r in rows2])

    # 시트1 — 4줄 × 3칸 : 풀 3 · 흙 3 · 돌 3 · 경계 3
    kinds = ["grass", "dirt", "stone", "edge"]
    letters = ["a", "b", "c"]
    for ri, row in enumerate(rows1[:4]):
        kind = kinds[ri]
        for ci, box in enumerate(row[:3]):
            tile = inner(s1, box, 0.86 if kind != "stone" else 0.62)
            save(tile, "floor_%s_%s.png" % (kind, letters[ci]))
            if ci == 0 and kind in ("grass", "dirt", "stone"):
                global FIRST
                FIRST[kind] = tile

    # 시트1의 세 번째 풀 타일(꽃 핀 풀)을 밝은 결로
    bright = inner(s1, rows1[0][2], 0.86)

    # 시트2 — 4줄 × 4칸 : 풀 · 흙 · 돌 · 경계
    if rows2 and len(rows2[0]) >= 4:
        for ci, box in enumerate(rows2[0][:3]):
            kind = ["grass", "dirt", "stone"][ci]
            tile = inner(s2, box, 0.62 if kind == "stone" else 0.86)
            save(tile, "floor2_%s.png" % kind)
            if kind in ("grass", "dirt", "stone"):
                SECOND[kind] = tile

    # 게임 바닥 결 — 새 시트에서 만든 이음매 없는 그림으로 교체
    save(seamless(FIRST["grass"], bright), "ground_grass.png")
    save(seamless(FIRST["dirt"], SECOND.get("dirt")), "ground_dirt.png")
    save(seamless(FIRST["stone"], SECOND.get("stone")), "ground_cobble.png")


FIRST = {}
SECOND = {}

if __name__ == "__main__":
    main()
