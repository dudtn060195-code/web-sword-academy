#!/usr/bin/env python3
"""태양의 사막 · 마왕의 성채 전용 타일셋(2026-12-01, 영무 님) → 투명 PNG.

두 장씩 네 장의 시트(1152×2048)에서 그림을 잘라
  public/assets/tileset-hd/desert/*.png
  public/assets/tileset-hd/demon/*.png
로 저장합니다.

  · 검은 바탕(#000000)은 테두리에서 이어진 것만 지웁니다(그림 속 어두운 색은 살림).
  · 아치·성문·천막·왕좌 안쪽처럼 **닫혀 있는 순수 검정 구멍**도 투명으로 지웁니다.
  · 가장자리는 '검정과 섞인 정도'로 알파를 만들고 검정을 빼서, 모래 위에 얹어도
    검은 테두리(halo)가 남지 않게 합니다.
  · 좌상단 'AI' 워터마크·먼지는 가장 큰 덩어리와 떨어진 작은 덩어리로 버립니다.
  · 잘라 낸 뒤 투명 여백을 잘라 경계 상자만 남깁니다(좌표를 쓰기 쉽게).

  python3 tools/desert_demon_build.py            # PNG 저장 + 확인 그림
  python3 tools/desert_demon_build.py --check    # 확인 그림만
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATT = "/workspace/attachments/2026-12-01"
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd")
PREVIEW = os.path.join(ROOT, "preview")

SHEETS = {
    "desert_a": "image_20261201175602_044676ed69bbee1fabfc25f759ed161a-7669f33d8c814218a65e44c8e311bb34.jpg",
    "desert_b": "image_20261201175553_4c5b595a476c09ffbd66b7239c3eab89-b9c5d6a1d7c3462db92fe5f45b364dcb.jpg",
    "demon_a": "image_20261201180013_6afefbc615bb8c4f811658971a5ad02c-dccf74fee6ee4702851de8a3d303f9d4.jpg",
    "demon_b": "image_20261201175943_20c0e90af0e401d5ad54ec5fc9bbd79f-fd11fb0865d74c0bae4136ecf5b015a7.jpg",
}

BG = 10        # 이보다 어두우면(최대 채널) 바탕 후보
GAP = 4        # 가장자리 알파를 풀어 내는 띠 폭(px)
MIN_KEEP = 0.015   # 가장 큰 덩어리 대비 이만큼 작은 덩어리는 버림(워터마크·먼지)

# 닫힌 구멍 판정 — 시트의 그림 밝기에 맞춰 다르게 봅니다.
# 사막 그림은 밝아서 조금만 어두워도 '구멍'으로 보이지만,
# 마왕성 그림은 그림 자체가 검정에 가까워 넓게 지우면 성벽이 사라집니다.
# 그래서 마왕성은 '바탕과 거의 같은 순수 검정'만 구멍으로 봅니다.
HOLE = {
    "desert": {"pure": 12, "area": 40, "thick": 1.6},
    "demon": {"pure": 7, "area": 70, "thick": 2.6},
}

# (이름, 시트, (x0, y0, x1, y1), 설명) — tools/desert_probe.py 번호로 적었습니다
SPRITES = [
    # ───────────── 태양의 사막 ─────────────
    # 바닥(사각 모래) — 바닥 결 패치로 씁니다
    ("desert_sand_a", "desert_a", (57, 67, 354, 364), "모래 바닥(잔물결)"),
    ("desert_sand_b", "desert_a", (427, 67, 725, 365), "모래 바닥(자갈)"),
    ("desert_sand_c", "desert_a", (799, 67, 1096, 365), "모래 바닥(풀포기·돌)"),
    ("desert_sand_d", "desert_b", (52, 60, 278, 270), "모래 바닥(고른 결)"),
    ("desert_dune_a", "desert_b", (327, 49, 550, 270), "사구 능선"),
    ("desert_dune_b", "desert_b", (51, 327, 278, 550), "큰 사구"),
    ("desert_crack_a", "desert_b", (601, 1169, 826, 1396), "갈라진 마른 바닥"),
    ("desert_crack_b", "desert_b", (52, 1453, 277, 1679), "갈라진 마른 바닥 B"),
    ("desert_pebble", "desert_b", (327, 327, 550, 550), "조약돌 자갈밭"),
    # 사암 절벽
    ("desert_cliff_a", "desert_a", (58, 442, 354, 682), "사암 절벽(왼쪽)"),
    ("desert_cliff_b", "desert_a", (427, 442, 724, 683), "사암 절벽(가운데)"),
    ("desert_cliff_c", "desert_a", (799, 442, 1096, 681), "사암 절벽(오른쪽)"),
    # 야자수
    ("desert_palm_big", "desert_a", (54, 713, 250, 953), "야자수(대)"),
    ("desert_palm_mid", "desert_a", (258, 771, 406, 941), "야자수(중)"),
    ("desert_palm_small", "desert_a", (423, 781, 573, 952), "야자수(소)"),
    ("desert_palm_pair", "desert_b", (327, 863, 550, 1116), "야자수 두 그루"),
    # 선인장
    ("desert_cactus_tall", "desert_a", (623, 740, 712, 988), "선인장(가느다란)"),
    ("desert_cactus_wide", "desert_a", (782, 731, 894, 1002), "선인장(두 팔)"),
    ("desert_cactus_group", "desert_a", (947, 773, 1087, 1028), "선인장 무리"),
    ("desert_cactus_small", "desert_a", (893, 928, 944, 1041), "선인장(아기)"),
    ("desert_cactus_pair", "desert_a", (625, 1036, 739, 1221), "선인장 두 그루"),
    # 천막 · 집
    ("desert_tent", "desert_a", (52, 969, 485, 1278), "사막 천막(대)"),
    ("desert_tent_small", "desert_b", (53, 895, 301, 1113), "사막 천막(소)"),
    ("desert_house_a", "desert_a", (768, 1088, 1096, 1359), "흙벽돌 집(문 오른쪽)"),
    ("desert_house_b", "desert_a", (427, 1243, 751, 1539), "흙벽돌 집(큰)"),
    ("desert_house_c", "desert_a", (68, 1315, 365, 1553), "흙벽돌 집(낮은)"),
    ("desert_house_d", "desert_b", (590, 886, 841, 1107), "흙벽돌 집(창 둘)"),
    ("desert_house_e", "desert_b", (875, 903, 1105, 1117), "흙벽돌 집(문 하나)"),
    # 신전 폐허
    ("desert_colonnade", "desert_a", (63, 1561, 387, 1819), "신전 열주(긴 회랑)"),
    ("desert_arch_a", "desert_a", (464, 1542, 847, 1816), "사막 아치(큰 폐허)"),
    ("desert_arch_b", "desert_b", (871, 1160, 1101, 1411), "사막 아치(문)"),
    ("desert_arch_c", "desert_b", (887, 1468, 1087, 1702), "사막 아치(기둥 둘)"),
    ("desert_arch_d", "desert_b", (57, 1734, 287, 1989), "사막 아치(부서진)"),
    ("desert_arch_e", "desert_b", (330, 1747, 549, 1984), "사막 아치(기울어진)"),
    ("desert_obelisk", "desert_a", (935, 1402, 1089, 1779), "오벨리스크"),
    ("desert_wellpost", "desert_a", (806, 1403, 889, 1544), "우물 도르래"),
    # 바위
    ("desert_rock_a", "desert_a", (63, 1843, 242, 1973), "사암 바위(큰)"),
    ("desert_rock_b", "desert_a", (271, 1862, 430, 1974), "사암 바위(중)"),
    ("desert_rock_c", "desert_a", (452, 1877, 567, 1971), "사암 바위(작은)"),
    ("desert_rock_d", "desert_a", (884, 1822, 1093, 1974), "사암 바위 무리"),
    ("desert_rock_e", "desert_a", (626, 1870, 752, 1968), "사암 자갈 더미"),
    ("desert_rock_f", "desert_b", (611, 1786, 832, 1985), "사암 바위(둥근)"),

    # ───────────── 마왕의 성채 ─────────────
    # 바닥(사각 흑요석) — 바닥 결 패치
    ("demon_floor_a", "demon_a", (55, 1534, 271, 1739), "흑요석 바닥(큰 돌)"),
    ("demon_floor_b", "demon_a", (332, 1534, 545, 1738), "흑요석 바닥(벽돌)"),
    ("demon_floor_c", "demon_a", (56, 1796, 273, 2001), "흑요석 바닥(작은 돌)"),
    ("demon_floor_d", "demon_a", (332, 1796, 544, 1999), "흑요석 바닥(깬 돌)"),
    # 아이소 마름모 판 — 왕좌의 단·바닥 장식
    ("demon_plate_a", "demon_b", (54, 68, 374, 250), "흑요석 판(대)"),
    ("demon_plate_b", "demon_b", (421, 68, 725, 248), "흑요석 판(중)"),
    ("demon_plate_c", "demon_b", (778, 74, 1088, 266), "흑요석 판(얇은)"),
    ("demon_plate_d", "demon_b", (58, 414, 360, 565), "흑요석 판(작은)"),
    ("demon_plate_e", "demon_b", (55, 1358, 375, 1643), "흑요석 판(모서리)"),
    # 성
    ("demon_castle", "demon_b", (579, 778, 999, 1599), "고딕 마왕성"),
    ("demon_keep", "demon_a", (600, 535, 1090, 1185), "마왕성 안쪽 탑"),
    # 성문
    ("demon_gate_spike", "demon_a", (605, 47, 791, 296), "뾰족 성문(작은)"),
    ("demon_gate_spike_b", "demon_a", (882, 42, 1040, 312), "뾰족 성문(큰)"),
    ("demon_gate_small", "demon_a", (48, 879, 182, 1151), "성문(좁은)"),
    ("demon_gate_lava", "demon_a", (336, 871, 531, 1149), "성문(용암 빛)"),
    # 성벽
    ("demon_wall_gate", "demon_b", (758, 402, 1100, 829), "성벽＋아치 대문(철창)"),
    ("demon_wall_long", "demon_b", (48, 634, 192, 968), "성벽(긴)"),
    ("demon_wall_corner", "demon_b", (387, 787, 685, 1106), "성벽(모서리·계단)"),
    ("demon_wall_steps", "demon_b", (467, 438, 683, 761), "성벽(부서진 기둥·계단)"),
    # 왕좌
    ("demon_throne", "demon_a", (58, 1188, 264, 1482), "마왕의 왕좌"),
    ("demon_throne_steps", "demon_b", (70, 951, 427, 1293), "계단 위 왕좌"),
    # 가고일
    ("demon_gargoyle_a", "demon_a", (336, 1226, 531, 1482), "가고일(웅크린)"),
    ("demon_gargoyle_b", "demon_a", (624, 1208, 774, 1454), "가고일(날개 편)"),
    ("demon_gargoyle_c", "demon_b", (398, 1504, 562, 1766), "가고일(받침대)"),
    ("demon_gargoyle_d", "demon_b", (80, 1711, 264, 1986), "가고일(큰 받침대)"),
    ("demon_gargoyle_e", "demon_b", (319, 1756, 458, 1989), "가고일(작은)"),
    # 수정
    ("demon_crystal_purple_a", "demon_a", (886, 348, 1093, 566), "보라 수정(무리)"),
    ("demon_crystal_purple_b", "demon_a", (1045, 118, 1098, 330), "보라 수정(홑)"),
    ("demon_crystal_purple_c", "demon_a", (929, 974, 1056, 1133), "보라 수정(작은 무리)"),
    ("demon_crystal_purple_d", "demon_b", (368, 1242, 508, 1427), "보라 수정(받침대)"),
    ("demon_crystal_red_a", "demon_a", (890, 1534, 1098, 1737), "붉은 수정(바위)"),
    ("demon_crystal_red_b", "demon_b", (527, 1761, 647, 1976), "붉은 수정(홑)"),
    ("demon_crystal_red_c", "demon_b", (955, 1793, 1068, 1986), "붉은 수정(쇠틀)"),
    # 깃발 · 화로
    ("demon_banner_a", "demon_a", (598, 1541, 833, 1992), "붉은 깃발(큰)"),
    ("demon_banner_b", "demon_b", (658, 1575, 876, 1973), "붉은 깃발(찢어진)"),
    ("demon_brazier", "demon_a", (890, 1797, 1098, 2001), "화로(불)"),
    ("demon_brazier_b", "demon_b", (970, 1601, 1071, 1738), "화로(작은)"),
    # 잔해
    ("demon_rubble", "demon_a", (609, 333, 827, 525), "무너진 흑요석 더미"),
    ("demon_rubble_b", "demon_a", (332, 57, 548, 224), "흑요석 잔해 판"),
]


def bg_mask(a):
    """테두리에서 이어진 순수 검정."""
    black = a.max(axis=2) <= BG
    lab, _ = ndimage.label(black)
    edge = set(lab[0, :].tolist()) | set(lab[-1, :].tolist()) | set(lab[:, 0].tolist()) | set(lab[:, -1].tolist())
    edge.discard(0)
    return np.isin(lab, list(edge))


def cut(a, bgs, box, holes_log=None, family="desert"):
    hp = HOLE[family]
    x0, y0, x1, y1 = box
    crop = a[y0:y1, x0:x1]
    bgc = bgs[y0:y1, x0:x1]
    luma = crop.max(axis=2)
    alpha = np.where(bgc, 0, 255).astype(np.uint8)

    # 닫힌 순수 검정 구멍 (아치·성문·천막 안쪽)
    inner = (luma <= hp["pure"]) & ~bgc
    dist = ndimage.distance_transform_edt(inner)
    lab, n = ndimage.label(inner)
    for i in range(1, n + 1):
        m = lab == i
        area = int(m.sum())
        if area < hp["area"]:
            continue
        if float(dist[m].max()) < hp["thick"]:
            continue
        alpha[m] = 0
        if holes_log is not None:
            holes_log.append(area)

    # 가장 큰 덩어리만 남기고 워터마크·먼지 버리기
    solid = alpha > 0
    lab, n = ndimage.label(solid)
    if n > 1:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        big = float(sizes.max())
        for i, s in enumerate(sizes, start=1):
            if s < big * MIN_KEEP:
                alpha[lab == i] = 0

    # 가장자리: 검정과 섞인 정도로 알파를 풀고, 검정을 빼서 색을 되돌립니다
    edge = ndimage.binary_dilation(alpha == 0, np.ones((3, 3)), iterations=GAP) & (alpha > 0)
    if edge.any():
        l = luma.astype(np.float32)
        al = np.clip((l - 3.0) / 26.0, 0.0, 1.0)
        alpha[edge] = np.minimum(alpha[edge], (al[edge] * 255.0).astype(np.uint8))
    rgb = crop.astype(np.float32)
    al = (alpha.astype(np.float32) / 255.0)[..., None]
    safe = np.maximum(al, 0.08)
    rgb = np.clip(rgb / safe, 0, 255)          # 바탕이 검정이므로 관측값 = 알파×색
    rgba = np.dstack([rgb, alpha]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


# 바닥 결 패치로 쓰는 그림 — 테두리의 입체 그늘을 잘라 내고 가운데만 씁니다.
# 시트의 바닥 타일은 가장자리에 그늘·하이라이트가 있어 그대로 이어 붙이면
# 바닥에 검은 마름모 자국이 규칙적으로 남습니다.
PATCH_CROP = 0.62
PATCH_NAMES = {
    'desert_sand_a', 'desert_sand_b', 'desert_sand_c', 'desert_sand_d',
    'desert_dune_a', 'desert_dune_b', 'desert_crack_a', 'desert_crack_b', 'desert_pebble',
    'demon_floor_a', 'demon_floor_b', 'demon_floor_c', 'demon_floor_d',
}


def main():
    check = "--check" in sys.argv
    arrs = {}
    bgs = {}
    for key, name in SHEETS.items():
        a = np.asarray(Image.open(os.path.join(ATT, name)).convert("RGB")).astype(np.int16)
        arrs[key] = a
        bgs[key] = bg_mask(a)

    tiles = []
    counts = {}
    for name, sheet, box, label in SPRITES:
        holes = []
        family = "desert" if name.startswith("desert") else "demon"
        im = cut(arrs[sheet], bgs[sheet], box, holes, family)
        sub = name.split("_")[0]
        counts[sub] = counts.get(sub, 0) + 1
        if not check:
            folder = os.path.join(OUT, sub)
            os.makedirs(folder, exist_ok=True)
            im.save(os.path.join(folder, name + ".png"), optimize=True)
            if name in PATCH_NAMES:
                # 가운데만 잘라 낸 '결 패치' — 바닥에 이어 붙일 때 씁니다
                pw = int(im.width * PATCH_CROP)
                ph = int(im.height * PATCH_CROP)
                x0 = (im.width - pw) // 2
                y0 = (im.height - ph) // 2
                im.crop((x0, y0, x0 + pw, y0 + ph)).save(
                    os.path.join(folder, name + "_patch.png"), optimize=True)
        tiles.append((name, im, label, len(holes)))
        print("  %-24s %3dx%-3d  구멍 %d" % (name, im.width, im.height, len(holes)))
    print("합계 %d개 — %s" % (len(tiles), ", ".join("%s %d" % (k, v) for k, v in counts.items())))

    # 확인 그림 — 바둑판 위에 실제 크기대로
    cols = 8
    cellw = max(t[1].width for t in tiles) + 16
    cellh = max(t[1].height for t in tiles) + 30
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGBA", (cellw * cols, cellh * rows), (34, 34, 40, 255))
    dr = ImageDraw.Draw(sheet)
    for i in range(0, sheet.width, 16):
        for j in range(0, sheet.height, 16):
            if (i // 16 + j // 16) % 2 == 0:
                dr.rectangle([i, j, i + 15, j + 15], fill=(70, 104, 70, 255))
    for k, (name, im, label, _) in enumerate(tiles):
        cx = (k % cols) * cellw + (cellw - im.width) // 2
        cy = (k // cols) * cellh + (cellh - 30 - im.height) // 2
        sheet.alpha_composite(im, (cx, cy))
        dr.text(((k % cols) * cellw + 4, (k // cols) * cellh + cellh - 22), name, fill=(255, 255, 255, 255))
    out = os.path.join(PREVIEW, "_desert_demon_assets.png")
    sheet.save(out)
    print("→", os.path.relpath(out, ROOT))


if __name__ == "__main__":
    main()
