#!/usr/bin/env python3
"""본관 홀 계단 시트(2026-11-30, 영무 님) → 투명 PNG 파츠.

흰 바탕을 지우고, 난간 기둥 사이처럼 '닫혀 있는 흰 구멍'도 함께 지웁니다.
바탕과 그림의 경계는 흰색과 섞인 가장자리라, 픽셀마다 흰빛에서 얼마나 떨어졌는지로
알파를 주고(가장자리 부드럽게) 흰빛을 되돌려(un-white) 깎아 냅니다.

  python3 tools/hall_stairs_build.py            # 파츠 저장 + 확인 그림
  python3 tools/hall_stairs_build.py --check    # 확인 그림만
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = ("/workspace/attachments/2026-11-30/"
       "79BF40E6-6DB0-4116-AF78-06BB984C3E82-5a23ff9b56714a75b2e9d78bf8b56e6f.jpg")
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "hall")
PREVIEW = os.path.join(ROOT, "preview")

WHITE_IN = 236       # 이보다 밝으면(가장 어두운 채널) 완전 투명
WHITE_OUT = 250      # 이보다 어두우면 완전 불투명
ALPHA_MIN = 0.18     # 이보다 옅은 알파는 지움(JPEG 잔재가 바탕에 옅은 사각 얼룩을 남기지 않게)
TRIM = 1             # 테두리 여백(px)
TRIM_ALPHA = 60      # 테두리를 잴 때 볼 알파(옅은 잔재 무시)

# 이름 → 시트 안 자리 (x0, y0, x1, y1) — 시트의 파츠 경계
SPRITES = {
    # ── 긴 계단(8단 · 양쪽 난간) ──
    "hall2_stairs_long": (30, 568, 293, 757),
    "hall2_stairs_long_b": (320, 573, 573, 762),
    # ── 중간 계단(6단) ──
    "hall2_stairs_mid": (820, 375, 1039, 538),
    "hall2_stairs_mid_b": (587, 358, 803, 541),
    # ── 짧은 계단(3~4단) ──
    "hall2_stairs_short": (873, 207, 1044, 360),
    "hall2_stairs_short_b": (1082, 211, 1236, 355),
    # ── 계단 꼭대기(카펫 한 단) ──
    "hall2_stairs_top": (1054, 400, 1233, 525),
    # ── 계단참(landing) ──
    "hall2_land_carpet": (1261, 403, 1467, 533),
    "hall2_land_marble": (799, 569, 1020, 714),
    "hall2_land_rail": (1053, 560, 1285, 718),
    "hall2_land_steps": (1075, 763, 1288, 924),
    "hall2_land_steps_b": (1319, 764, 1510, 924),
    # ── 난간 ──
    "hall2_rail_ramp": (462, 185, 622, 350),
    "hall2_rail_ramp_b": (682, 189, 829, 349),
    "hall2_rail_end": (1414, 46, 1506, 162),
    "hall2_rail_turn": (1284, 226, 1505, 328),
    # ── 넓은 계단참(카펫/대리석) ──
    "hall2_platform": (20, 798, 274, 968),
    "hall2_platform_b": (538, 789, 800, 957),
    "hall2_platform_c": (288, 804, 519, 960),
}


def load():
    return np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)


def cut(a, box):
    x0, y0, x1, y1 = box
    crop = a[y0:y1, x0:x1]
    mn = crop.min(axis=2)
    al = np.clip((WHITE_OUT - mn) / (WHITE_OUT - WHITE_IN), 0.0, 1.0)
    al = np.where(al < ALPHA_MIN, 0.0, al)
    # 흰빛 되돌리기 — 반투명 가장자리가 흰 테를 두르지 않게
    af = al[..., None]
    col = np.where(af > 0.004, (crop - 255.0 * (1.0 - af)) / np.maximum(af, 0.004), crop)
    col = np.clip(col, 0, 255)
    rgba = np.dstack([col, al * 255.0]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    bb = im.split()[3].point(lambda v: 255 if v >= TRIM_ALPHA else 0).getbbox()
    if bb and TRIM:
        im = im.crop((max(0, bb[0] - TRIM), max(0, bb[1] - TRIM),
                      min(im.width, bb[2] + TRIM), min(im.height, bb[3] + TRIM)))
    return im


def main():
    check = "--check" in sys.argv
    a = load()
    os.makedirs(OUT, exist_ok=True)
    tiles = []
    for name, box in SPRITES.items():
        im = cut(a, box)
        tiles.append((name, im))
        if not check:
            im.save(os.path.join(OUT, name + ".png"), optimize=True)
        print("  %-20s %3dx%-3d" % (name, im.width, im.height))

    z = 1.3
    cols = 5
    cellw = int(max(t.width for _, t in tiles) * z) + 16
    cellh = int(max(t.height for _, t in tiles) * z) + 28
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGBA", (cellw * cols, cellh * rows), (26, 26, 32, 255))
    dr = ImageDraw.Draw(sheet)
    for i in range(0, sheet.width, 16):
        for j in range(0, sheet.height, 16):
            if (i // 16 + j // 16) % 2 == 0:
                dr.rectangle([i, j, i + 15, j + 15], fill=(70, 104, 70, 255))
    for k, (name, t) in enumerate(tiles):
        cx = (k % cols) * cellw
        cy = (k // cols) * cellh
        big = t.resize((int(t.width * z), int(t.height * z)), Image.LANCZOS)
        sheet.alpha_composite(big, (cx + 8, cy + 6))
        dr.text((cx + 8, cy + cellh - 18), name.replace("hall2_", ""), fill=(255, 255, 255, 255))
    out = os.path.join(PREVIEW, "_h2_parts.png")
    sheet.save(out)
    print("→", out)


if __name__ == "__main__":
    main()
