#!/usr/bin/env python3
"""고품질 타일셋 시트 → 투명 PNG 조각 내기.

영무 님이 보내준 5장의 흰 배경 JPG 시트(1152×2048)에서 그림 하나하나를
잘라 투명 PNG로 저장합니다.

  · 흰 배경은 테두리에서부터 번지며 지웁니다(그림 안의 흰색은 살립니다).
  · 가장자리는 '흰색과 섞인 정도'로 알파를 만들고, 그만큼 흰색을 빼서
    흰 테두리(halo)가 남지 않게 합니다.
  · 연결된 덩어리(러닝 유니온-파인드)마다 경계 상자를 구해 조각으로 저장합니다.

결과: public/assets/tileset-hd/_raw/s{sheet}_{index}.png + map.json
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd")
RAW = os.path.join(OUT, "_raw")

SH = os.path.join(os.path.dirname(ROOT), "..", "attachments", "2026-11-28")
SHEETS = [
    "image_20261128013247_8b5d16f333073cd5c5c6b37aaf1595d6-c11eb54e380640f48663d6073aee47ed.jpg",
    "image_20261128013300_9774ce8c2d3e9fb0e3e53f1912500e24-eaedcbf7d920420dbd96de6d61cf8cae.jpg",
    "image_20261128013313_9dd3d652fcbc77ecb39f7011c999d70f-819fc7a00ac64112a9b3e3f1803ce2fe.jpg",
    "image_20261128013326_720e931468c83083e346bc697ffc8355-2410d19280eb4ba586f42c8eca6f91ba.jpg",
    "image_20261128013341_68401673eb0b504c0677122176df4e8d-6a5a2b80eca44a0783a8dd1ecb9b5baf.jpg",
]


def dilate(mask, r):
    """3×3 최대 필터 r번 (scipy 없이)."""
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        m[1:, :] |= out[:-1, :]
        m[:-1, :] |= out[1:, :]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def background_mask(arr):
    """테두리에서 이어진 '중립 밝은' 픽셀 = 배경."""
    mn = arr.min(axis=2)
    mx = arr.max(axis=2)
    like = (mn >= 230) & ((mx - mn) <= 12)
    h, w = like.shape
    bg = np.zeros((h, w), bool)
    # 배경 후보 중 테두리에 닿은 것에서 번지기
    frontier = np.zeros((h, w), bool)
    frontier[0, :] = like[0, :]
    frontier[-1, :] = like[-1, :]
    frontier[:, 0] = like[:, 0]
    frontier[:, -1] = like[:, -1]
    bg |= frontier
    while frontier.any():
        grow = dilate(frontier, 1) & like & ~bg
        if not grow.any():
            break
        bg |= grow
        frontier = grow
    return bg


def make_rgba(arr, bg):
    """배경을 지우고 가장자리 알파·색을 흰색에서 풀어 냅니다."""
    h, w, _ = arr.shape
    f = arr.astype(np.float32)
    bgcol = np.float32([249.0, 249.0, 248.0])

    diff = np.abs(f - bgcol)
    d = np.maximum(diff.max(axis=2), (f.max(axis=2) - f.min(axis=2)))
    alpha = np.clip(d / 55.0, 0.0, 1.0)

    band = dilate(bg, 3) & ~bg
    a = np.where(band, alpha, 1.0)
    a[bg] = 0.0

    # 흰색과 섞인 픽셀에서 흰색을 빼 냅니다: C = bg + (P - bg) / a
    out = f.copy()
    m = band & (a > 0.02)
    if m.any():
        av = a[m][:, None]
        out[m] = np.clip(bgcol + (f[m] - bgcol) / av, 0, 255)

    rgba = np.dstack([out, a * 255.0]).astype(np.uint8)
    # 아주 옅은 잡티 제거
    rgba[rgba[:, :, 3] < 30, 3] = 0
    return rgba


def label_components(solid):
    """행(run) 단위 유니온-파인드 — 4-이웃 연결 덩어리."""
    h, w = solid.shape
    runs = []          # (y, x0, x1) 끝 미포함
    row_runs = []      # 각 행의 run 인덱스 목록
    for y in range(h):
        row = solid[y]
        idxs = []
        x = 0
        while x < w:
            if row[x]:
                x0 = x
                while x < w and row[x]:
                    x += 1
                idxs.append(len(runs))
                runs.append((y, x0, x))
            else:
                x += 1
        row_runs.append(idxs)

    parent = list(range(len(runs)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(i, j):
        ri, rj = find(i), find(j)
        if ri != rj:
            parent[rj] = ri

    for y in range(1, h):
        prev = row_runs[y - 1]
        cur = row_runs[y]
        i = j = 0
        while i < len(prev) and j < len(cur):
            ay, ax0, ax1 = runs[prev[i]]
            by, bx0, bx1 = runs[cur[j]]
            if ax1 > bx0 and bx1 > ax0:
                union(prev[i], cur[j])
            if ax1 < bx1:
                i += 1
            else:
                j += 1

    groups = {}
    for i, (y, x0, x1) in enumerate(runs):
        r = find(i)
        g = groups.get(r)
        if g is None:
            groups[r] = [x0, y, x1, y + 1, (x1 - x0)]
        else:
            g[0] = min(g[0], x0)
            g[1] = min(g[1], y)
            g[2] = max(g[2], x1)
            g[3] = max(g[3], y + 1)
            g[4] += (x1 - x0)
    return list(groups.values())


def trim(img):
    a = np.asarray(img)[:, :, 3]
    ys, xs = np.where(a > 24)
    if not len(xs):
        return None
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def main():
    os.makedirs(RAW, exist_ok=True)
    for f in os.listdir(RAW):
        os.remove(os.path.join(RAW, f))
    mapping = []
    for si, name in enumerate(SHEETS, start=1):
        path = os.path.join(SH, name)
        im = Image.open(path).convert("RGB")
        arr = np.asarray(im)
        bg = background_mask(arr)
        rgba = make_rgba(arr, bg)
        alpha = rgba[:, :, 3]
        solid = alpha > 90
        comps = label_components(solid)
        comps.sort(key=lambda g: (g[1] // 40, g[0]))
        k = 0
        for (x0, y0, x1, y1, area) in comps:
            if area < 600 or (x1 - x0) < 12 or (y1 - y0) < 12:
                continue
            pad = 3
            box = (max(0, x0 - pad), max(0, y0 - pad),
                   min(rgba.shape[1], x1 + pad), min(rgba.shape[0], y1 + pad))
            crop = Image.fromarray(rgba[box[1]:box[3], box[0]:box[2]], "RGBA")
            crop = trim(crop)
            if crop is None:
                continue
            k += 1
            fn = "s%d_%02d.png" % (si, k)
            crop.save(os.path.join(RAW, fn))
            mapping.append({"file": fn, "sheet": si, "index": k,
                            "box": list(box), "w": crop.width, "h": crop.height})
        print("sheet %d → %d pieces" % (si, k))

    with open(os.path.join(RAW, "map.json"), "w") as fp:
        json.dump(mapping, fp, indent=1)

    # 확인용 — 잘라 낸 조각을 격자로 붙이고 번호를 씁니다
    cols = 6
    cell = 240
    rows = (len(mapping) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell + 20), (60, 66, 60))
    dr = ImageDraw.Draw(sheet)
    for i, m in enumerate(mapping):
        img = Image.open(os.path.join(RAW, m["file"])).convert("RGBA")
        img.thumbnail((cell - 16, cell - 40), Image.LANCZOS)
        cx = (i % cols) * cell
        cy = (i // cols) * cell
        sheet.paste(img, (cx + (cell - img.width) // 2, cy + 8), img)
        dr.text((cx + 6, cy + cell - 28), "%s %dx%d" % (m["file"], m["w"], m["h"]),
                fill=(255, 235, 180))
        dr.rectangle([cx, cy, cx + cell - 1, cy + cell - 1], outline=(120, 130, 110))
    sheet.save(os.path.join(RAW, "_contact.png"))
    print("total", len(mapping))


if __name__ == "__main__":
    main()
