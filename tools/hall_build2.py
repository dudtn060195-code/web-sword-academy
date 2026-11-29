#!/usr/bin/env python3
"""본관 홀 마스터 시트(2026-11-29, 영무 님) → 투명 PNG 에셋.

검은 배경(#000000)을 지우고, 난간 아치·의자/책상 다리 사이·문 아치 안쪽처럼
'닫혀 있는 순수 검정 구멍'도 함께 지웁니다. 그림 자체의 어두운 색(어두운 나무·
그림자)은 건드리지 않습니다 — 배경과 같은 순수 검정(최대 채널 ≤ 12)만 지웁니다.

  python3 tools/hall_build2.py
  python3 tools/hall_build2.py --check    # 확인용 격자만
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = "/workspace/attachments/2026-11-29/1B7258FB-3FED-43D5-89BD-A92B692C93AE-3c9b5f82a1234b91b52f8c889c440acd.jpg"
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "hall")
PREVIEW = os.path.join(ROOT, "preview")

BLACK = 12          # 이보다 어두우면(최대 채널) 배경 후보
HOLE_AREA = 12      # 닫힌 구멍으로 볼 최소 넓이(px)
HOLE_R = 0.9        # 닫힌 구멍으로 볼 최소 두께(거리변환 반지름)

# 이름 → 시트 안 자리 (x0, y0, x1, y1)  — tools/hall_sheet_probe.py의 번호와 같습니다
SPRITES = {
    # ── 바닥(체크 대리석) ──
    "hall_floor_light": (384, 45, 494, 125),
    "hall_floor_dark": (518, 43, 635, 127),
    "hall_floor_alt": (814, 38, 958, 139),
    "hall_floor_small": (1420, 47, 1518, 118),
    # ── 바닥 메달리온(금빛 나침반 대리석) ──
    "hall_medallion": (1277, 174, 1402, 272),
    "hall_medallion_small": (1419, 181, 1521, 265),
    # ── 붉은 카펫 ──
    "hall_carpet_star": (15, 165, 201, 288),
    "hall_carpet": (217, 176, 361, 275),
    "hall_carpet_corner": (653, 176, 784, 273),
    "hall_carpet_cross": (988, 293, 1115, 398),
    "hall_carpet_plain": (1128, 301, 1256, 405),
    "hall_carpet_small": (865, 303, 975, 381),
    # ── 계단 ──
    "hall_stairs_a": (28, 300, 152, 428),
    "hall_stairs_b": (397, 301, 574, 428),
    "hall_stairs_c": (17, 442, 183, 551),
    "hall_stairs_d": (207, 443, 371, 550),
    "hall_stairs_wide": (390, 453, 590, 541),
    "hall_stairs_small": (625, 444, 727, 541),
    "hall_stairs_step": (746, 437, 858, 538),
    # ── 난간 · 발코니 ──
    "hall_railing": (1171, 425, 1409, 534),
    "hall_railing_end": (1020, 423, 1143, 542),
    "hall_wall_corner": (885, 432, 1006, 531),
    "hall_pillar_plain": (1437, 445, 1477, 540),
    "hall_pillar_tall": (1488, 420, 1525, 526),
    # ── 벽 · 창 · 문 ──
    "hall_wall": (18, 565, 201, 686),
    "hall_wall_window": (218, 566, 368, 684),
    "hall_wall_banners": (386, 566, 628, 685),
    "hall_window": (819, 562, 929, 684),
    "hall_door": (23, 703, 169, 854),
    "hall_door_small": (194, 732, 285, 853),
    "hall_gate": (317, 719, 417, 853),
    "hall_arch": (448, 713, 570, 852),
    # ── 기둥 ──
    "hall_column": (957, 555, 1007, 693),
    "hall_column_alt": (1048, 553, 1099, 694),
    "hall_column_short": (1241, 558, 1291, 691),
    "hall_column_white": (616, 714, 655, 855),
    # ── 깃발(파란 별) ──
    "hall_banner_h": (707, 720, 935, 858),
    "hall_banner_v_large": (1091, 716, 1189, 847),
    "hall_banner_v_long": (1333, 714, 1393, 855),
    "hall_banner_v_small": (1020, 716, 1054, 845),
    "hall_banner_pole": (961, 714, 987, 857),
    "hall_banner_mid": (645, 567, 717, 675),
    "hall_banner_wall": (806, 877, 870, 988),
    # ── 가구 · 장식 ──
    "hall_desk": (25, 885, 193, 990),
    "hall_stool": (240, 918, 297, 976),
    "hall_bookcase": (322, 878, 434, 983),
    "hall_lectern": (466, 889, 544, 986),
    "hall_candle_triple": (572, 878, 618, 985),
    "hall_candle": (638, 880, 685, 985),
    "hall_bust": (719, 878, 766, 987),
    "hall_crystal": (948, 879, 1001, 986),
    "hall_vase": (1035, 904, 1084, 985),
    "hall_chest": (1103, 903, 1183, 971),
    "hall_board": (1202, 881, 1293, 988),
    "hall_carpet_diamond": (1300, 897, 1413, 972),
}


def load():
    im = Image.open(SRC).convert("RGB")
    return np.asarray(im).astype(np.int16)


def background_mask(a):
    """테두리에서 이어진 순수 검정"""
    black = a.max(axis=2) <= BLACK
    lab, _ = ndimage.label(black)
    edge = set(lab[0, :].tolist()) | set(lab[-1, :].tolist()) | set(lab[:, 0].tolist()) | set(lab[:, -1].tolist())
    edge.discard(0)
    return np.isin(lab, list(edge))


BG = None


def cut(a, box, holes_log=None):
    global BG
    if BG is None:
        BG = background_mask(a)
    x0, y0, x1, y1 = box
    crop = a[y0:y1, x0:x1]
    bgc = BG[y0:y1, x0:x1]
    alpha = np.where(bgc, 0, 255).astype(np.uint8)
    luma = crop.max(axis=2)

    # 닫힌 순수 검정 구멍 — 배경과 이어지지 않았고, 두께·넓이가 충분한 것만
    inner = (luma <= BLACK) & ~bgc
    dist = ndimage.distance_transform_edt(inner)
    lab, n = ndimage.label(inner)
    for i in range(1, n + 1):
        m = lab == i
        area = int(m.sum())
        if area < HOLE_AREA:
            continue
        if float(dist[m].max()) < HOLE_R:
            continue
        alpha[m] = 0
        if holes_log is not None:
            holes_log.append((box[0] + int(np.where(m)[1].min()), box[1] + int(np.where(m)[0].min()), area))

    # 테두리 잔재 — 투명한 곳에 붙은 아주 어두운 픽셀(JPEG 번짐)
    near_t = ndimage.binary_dilation(alpha == 0, np.ones((3, 3)))
    fringe = near_t & (alpha > 0) & (luma <= 18)
    alpha[fringe] = 0
    rgba = np.dstack([crop, alpha]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def main():
    check = "--check" in sys.argv
    a = load()
    os.makedirs(OUT, exist_ok=True)
    tiles = []
    holes_total = []
    for name, box in SPRITES.items():
        holes = []
        im = cut(a, box, holes)
        tiles.append((name, im))
        holes_total.extend(holes)
        if not check:
            im.save(os.path.join(OUT, name + ".png"), optimize=True)
        print("  %-22s %3dx%-3d  구멍 %d" % (name, im.width, im.height, len(holes)))
    print("닫힌 구멍 %d개 투명화" % len(holes_total))

    # 확인 그림 — 체크무늬 위에 1.4배로 늘어놓기
    z = 1.4
    cols = 6
    cellw = int(max(t.width for _, t in tiles) * z) + 12
    cellh = int(max(t.height for _, t in tiles) * z) + 26
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGBA", (cellw * cols, cellh * rows), (28, 28, 34, 255))
    dr = ImageDraw.Draw(sheet)
    for i in range(0, sheet.width, 16):
        for j in range(0, sheet.height, 16):
            if (i // 16 + j // 16) % 2 == 0:
                dr.rectangle([i, j, i + 15, j + 15], fill=(62, 96, 62, 255))
    for k, (name, t) in enumerate(tiles):
        cx = (k % cols) * cellw
        cy = (k // cols) * cellh
        big = t.resize((max(1, int(t.width * z)), max(1, int(t.height * z))), Image.LANCZOS)
        sheet.alpha_composite(big, (cx + 6, cy + 4))
        dr.text((cx + 6, cy + cellh - 18), name.replace("hall_", ""), fill=(255, 255, 255, 255))
    out = os.path.join(PREVIEW, "_hall_assets.png")
    sheet.save(out)
    print("→", out)


if __name__ == "__main__":
    main()
