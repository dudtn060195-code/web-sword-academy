#!/usr/bin/env python3
"""2026-12-01 (2) — 전 지역 전용 타일셋 11장 + 도트 대화창 UI → 투명 PNG.

영무 님이 보내준 고품질 아이소메트릭 시트 11장(5개 테마)과 대화창 프레임 시트 1장에서
그림을 잘라
  public/assets/tileset-hd/lava/*.png
  public/assets/tileset-hd/glacier/*.png
  public/assets/tileset-hd/ruins/*.png
  public/assets/tileset-hd/swamp_canyon/*.png
  public/assets/tileset-hd/harbor_lumina/*.png
  public/assets/tileset-hd/ui/*.png
로 저장하고, 크기·이름 목록을 manifest.json에 남깁니다(tools/region_hdset.py가 hdset.js로 옮김).

  · 검은 바탕(#000000)은 테두리에서 이어진 것만 지웁니다(그림 속 어두운 색은 살림).
  · 아치·성문·해골 눈·탑 안쪽처럼 **닫혀 있는 순수 검정 구멍**도 투명으로 지웁니다.
  · 가장자리는 '검정과 섞인 정도'로 알파를 만들고 검정을 빼서, 바닥에 얹어도
    검은 테두리(halo)가 남지 않게 합니다.
  · 좌상단 'AI' 워터마크·먼지는 가장 큰 덩어리와 떨어진 작은 덩어리로 버립니다.
  · 바닥 타일은 가장자리에 입체 그늘이 있어 그대로 이어 붙이면 검은 마름모 자국이 남으므로,
    가운데만 잘라 낸 결 패치(*_patch.png)를 함께 만듭니다.

  python3 tools/region_build.py            # PNG 저장 + 확인 그림
  python3 tools/region_build.py --check    # 확인 그림만
  python3 tools/region_build.py --only lava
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
    "lava_a": "image_20261201180430_40434e987d4db9f4429263fb4eacded3-90cd94cdefb341c3aad49628c547bbbb.jpg",
    "lava_b": "image_20261201180442_c6c99eeff8b6dd91694f35b6da95f9ec-bafde0cde827473b9c6b76b31cd9b23e.jpg",
    "glacier_a": "image_20261201180446_0e25bce94c8a3475f973988e368356be-673e14de38894b8887885aad181ec126.jpg",
    "glacier_b": "image_20261201180457_82f01eaf4f2813676d7cf237a761e73e-dcd483b8456e4f6a9f50208b6bc7fa1e.jpg",
    "ruins_a": "image_20261201180449_9924a882ee3033e4fcc360439b4c6031-05b724c0fec4476c934c523e3fa41183.jpg",
    "ruins_b": "image_20261201180500_49645fd8fe1b1ee9630beef8022940e9-1b73c803544c4b4d8dfd04fa20db1ae4.jpg",
    "swamp_a": "image_20261201180453_be168dbe7d232bcefcab6b590bbcbb78-9e1384f7efd14fa1ab6ce6981413a603.jpg",
    "canyon_a": "image_20261201180505_cfb2085039bcd97a360ec77146a67aec-dee4f526b4214432b206ccd01e690e52.jpg",
    "harbor_a": "0E9DEC23-79F3-4EF9-8016-7245E1DCA92E-07aae9faa49148c5a8e7b8094218304d.jpg",
    "harbor_b": "image_20261201181009_a7b7debc4d4da35f1b424c8e17759c0c-43316658e1374d01b57a3d99c165884f.jpg",
    "lumina_a": "image_20261201181023_38a92f4b28a17ffd83850c260f684a08-a68dce93ddc844babf675fa696819b8e.jpg",
    "ui": "image_20261201181811_9aaa5b01867163477494dca2819b25ad-de1c18d5e5ec40888c6b080e858f814c.jpg",
}

BG = 10        # 이보다 어두우면(최대 채널) 바탕 후보 (테마 기본값)
GAP = 5        # 가장자리 알파를 풀어 내는 띠 폭(px)
MIN_KEEP = 0.015   # 가장 큰 덩어리 대비 이만큼 작은 덩어리는 버림(워터마크·먼지)

# 테마마다 시트의 검정 바탕 톤이 다릅니다. 밝은 그림(빙하·유적)은 바탕에 푸른 기운이
# 살짝 섞여 있어(밝기 10~25) 조금 넉넉히 잡아야 그림 둘레의 검은 판이 남지 않습니다.
# 반대로 어두운 그림(용암·늪지)은 넉넉히 잡으면 바위 그늘까지 지워지므로 낮게 둡니다.
BG_OF = {
    "lava": 13,
    "glacier": 26,
    "ruins": 22,
    "swamp_canyon": 14,
    "harbor_lumina": 20,
    "ui": 12,
}

# 닫힌 구멍 판정 — 테마마다 그림 밝기가 달라 다르게 봅니다.
# 어두운 그림(용암·늪지)은 넓게 지우면 바위 그늘이 사라지므로 '바탕과 거의 같은 순수 검정'만 구멍으로 봅니다.
HOLE = {
    "lava": {"pure": 8, "area": 70, "thick": 2.4},
    "glacier": {"pure": 11, "area": 50, "thick": 1.9},
    "ruins": {"pure": 11, "area": 45, "thick": 1.7},
    "swamp_canyon": {"pure": 8, "area": 70, "thick": 2.4},
    "harbor_lumina": {"pure": 9, "area": 55, "thick": 2.0},
    "ui": {"pure": 6, "area": 400, "thick": 5.0},
}

# (이름, 시트, (x0, y0, x1, y1), 설명) — tools/region_probe.py 번호로 적었습니다
SPRITES = [
    # ══════════════════ 1. 용암의 산맥 · 화산섬 ══════════════════
    # 현무암 바닥 — 바닥 결 패치로 씁니다
    ("lava_floor_a", "lava_a", (45, 50, 297, 223), "현무암 바닥(잔자갈)"),
    ("lava_floor_b", "lava_a", (315, 49, 571, 224), "현무암 바닥(고른 돌)"),
    ("lava_floor_c", "lava_a", (46, 233, 298, 404), "현무암 바닥(균열)"),
    ("lava_floor_d", "lava_a", (315, 233, 571, 403), "현무암 바닥(자갈)"),
    ("lava_floor_e", "lava_a", (45, 413, 299, 586), "현무암 바닥(판)"),
    ("lava_floor_f", "lava_a", (316, 414, 567, 582), "현무암 바닥(모래재)"),
    ("lava_floor_g", "lava_a", (46, 602, 298, 775), "현무암 바닥(작은 돌)"),
    ("lava_floor_h", "lava_a", (316, 603, 571, 778), "현무암 바닥(이끼)"),
    ("lava_floor_ember", "lava_a", (856, 604, 1112, 780), "현무암 바닥(용암 균열)"),
    ("lava_floor_ash", "lava_a", (856, 791, 1112, 966), "현무암 바닥(재)"),
    ("lava_floor_big", "lava_b", (50, 448, 352, 750), "현무암 바닥(큰 널판)"),
    ("lava_floor_flow", "lava_b", (419, 447, 735, 776), "용암이 흐르는 바닥"),
    # 용암 강 · 웅덩이
    ("lava_river_a", "lava_a", (586, 49, 839, 566), "용암 강(곧은 줄기)"),
    ("lava_river_b", "lava_a", (854, 50, 1112, 587), "용암 강(굽은 줄기)"),
    ("lava_river_c", "lava_a", (583, 557, 841, 965), "용암 강(짧은 줄기)"),
    ("lava_pool", "lava_b", (798, 421, 1108, 774), "용암 웅덩이(연기)"),
    ("lava_crater", "lava_b", (795, 894, 1116, 1192), "화산 분화구"),
    ("lava_volcano", "lava_a", (41, 1196, 565, 1661), "불타는 화산(분화)"),
    # 현무암 절벽 · 바위
    ("lava_cliff_a", "lava_a", (49, 986, 318, 1210), "현무암 절벽(왼쪽)"),
    ("lava_cliff_b", "lava_a", (788, 1016, 1074, 1253), "현무암 절벽(넓은 대)"),
    ("lava_cliff_c", "lava_a", (576, 1193, 859, 1426), "현무암 절벽(오른쪽)"),
    ("lava_ledge", "lava_a", (367, 1398, 574, 1576), "현무암 바위 단"),
    ("lava_plateau", "lava_b", (51, 879, 355, 1194), "용암 균열 바위판"),
    ("lava_rock_a", "lava_a", (62, 1676, 201, 1802), "검은 바위(큰)"),
    ("lava_rock_b", "lava_a", (117, 1883, 191, 1957), "검은 바위(작은)"),
    ("lava_rock_c", "lava_b", (583, 1476, 668, 1572), "검은 자갈 바위"),
    ("lava_rock_d", "lava_b", (535, 1412, 609, 1482), "검은 돌(작은)"),
    # 뾰족 바위(흑요석 가시)
    ("lava_spike_a", "lava_a", (317, 977, 422, 1145), "흑요석 가시(대)"),
    ("lava_spike_b", "lava_a", (432, 980, 510, 1159), "흑요석 가시(중)"),
    ("lava_spike_c", "lava_a", (524, 1014, 588, 1188), "흑요석 가시(가는)"),
    ("lava_spike_d", "lava_b", (556, 904, 636, 1059), "흑요석 기둥"),
    ("lava_spike_e", "lava_b", (419, 949, 489, 1140), "흑요석 가시(홑)"),
    ("lava_spike_f", "lava_b", (463, 976, 557, 1179), "흑요석 가시 무리"),
    # 불탄 고목
    ("lava_deadtree_a", "lava_a", (903, 1302, 1108, 1628), "불탄 고목(굽은)"),
    ("lava_deadtree_b", "lava_a", (570, 1452, 746, 1748), "불탄 고목(곧은)"),
    ("lava_deadtree_c", "lava_a", (763, 1425, 912, 1664), "불탄 고목(잔가지)"),
    ("lava_deadtree_d", "lava_a", (275, 1575, 402, 1904), "불탄 고목(가느다란)"),
    ("lava_deadtree_e", "lava_a", (426, 1596, 575, 1831), "불탄 그루터기"),
    ("lava_deadtree_f", "lava_b", (59, 1344, 234, 1685), "불탄 큰 고목"),
    ("lava_deadtree_g", "lava_b", (148, 1253, 238, 1483), "불탄 고목(마른 가지)"),
    # 불꽃 수정
    ("lava_crystal_a", "lava_a", (690, 1713, 772, 1809), "불꽃 수정(작은)"),
    ("lava_crystal_b", "lava_a", (828, 1715, 937, 1824), "불꽃 수정(중)"),
    ("lava_crystal_c", "lava_a", (987, 1702, 1102, 1823), "불꽃 수정(대)"),
    ("lava_crystal_d", "lava_a", (455, 1848, 577, 1960), "불꽃 수정(바위)"),
    ("lava_crystal_e", "lava_a", (664, 1849, 785, 1984), "불꽃 수정(무리)"),
    ("lava_crystal_f", "lava_a", (831, 1869, 945, 1983), "불꽃 수정(홑)"),
    ("lava_crystal_g", "lava_a", (990, 1862, 1100, 1984), "불꽃 수정(쌍)"),
    ("lava_crystal_h", "lava_b", (832, 1369, 1088, 1638), "불꽃 수정(큰 무리)"),

    # ══════════════════ 2. 빙하의 섬 · 서리 봉우리 · 얼어붙은 유적 ══════════════════
    ("glacier_snow_a", "glacier_a", (64, 66, 371, 365), "눈바닥(돌)"),
    ("glacier_ice_brick_a", "glacier_a", (433, 65, 736, 364), "얼음 벽돌 바닥"),
    ("glacier_ice_a", "glacier_a", (797, 68, 1095, 364), "푸른 얼음 바닥"),
    ("glacier_snow_rock_a", "glacier_a", (65, 409, 369, 704), "눈 덮인 바위 바닥"),
    ("glacier_ice_brick_b", "glacier_a", (434, 410, 730, 703), "얼음 벽돌 바닥 B"),
    ("glacier_ice_b", "glacier_a", (798, 410, 1094, 704), "얼음 바닥(깨진)"),
    ("glacier_snow_b", "glacier_a", (433, 750, 734, 1057), "눈바닥(고른)"),
    ("glacier_snow_rock_b", "glacier_a", (796, 753, 1093, 1060), "눈 덮인 돌 바닥"),
    ("glacier_snow_c", "glacier_b", (49, 440, 366, 777), "눈바닥(두꺼운 눈)"),
    ("glacier_crack_a", "glacier_b", (420, 441, 737, 776), "갈라진 얼음 바닥"),
    ("glacier_ice_c", "glacier_b", (791, 441, 1105, 776), "얼음 바닥(판)"),
    # 빙하 절벽 · 소나무 · 수정 · 아치 · 바위
    ("glacier_cliff_a", "glacier_a", (66, 757, 434, 1555), "빙하 절벽(큰)"),
    ("glacier_cliff_b", "glacier_b", (74, 856, 374, 1237), "얼음 절벽(단)"),
    ("glacier_pine_a", "glacier_a", (475, 1095, 734, 1598), "눈 덮인 소나무"),
    ("glacier_pine_b", "glacier_b", (445, 870, 713, 1303), "눈 덮인 소나무 B"),
    ("glacier_crystal_a", "glacier_a", (770, 1142, 1062, 1585), "거대 얼음 수정"),
    ("glacier_crystal_b", "glacier_b", (821, 874, 1063, 1262), "얼음 수정 무리"),
    ("glacier_arch_a", "glacier_a", (73, 1549, 515, 1982), "눈 덮인 아치"),
    ("glacier_arch_b", "glacier_b", (80, 1329, 497, 1894), "눈 덮인 아치 B"),
    ("glacier_rock_a", "glacier_a", (544, 1684, 721, 1853), "눈 덮인 바위(쌍)"),
    ("glacier_rock_b", "glacier_a", (730, 1698, 1085, 1954), "눈 덮인 바위 무리"),
    ("glacier_rock_c", "glacier_b", (577, 1440, 1082, 1834), "눈 쌓인 바위 벽"),

    # ══════════════════ 3. 잊혀진 왕국 ══════════════════
    ("ruins_floor_a", "ruins_a", (61, 122, 378, 344), "이끼 낀 석조 바닥(큰 돌)"),
    ("ruins_floor_b", "ruins_a", (418, 122, 735, 343), "이끼 낀 석조 바닥(판)"),
    ("ruins_floor_c", "ruins_a", (777, 122, 1091, 342), "이끼 낀 석조 바닥(자갈)"),
    ("ruins_floor_d", "ruins_a", (59, 399, 378, 621), "이끼 낀 석조 바닥(금)"),
    ("ruins_floor_e", "ruins_a", (419, 402, 735, 619), "이끼 낀 석조 바닥(깬 돌)"),
    ("ruins_floor_f", "ruins_a", (777, 400, 1090, 621), "이끼 낀 석조 바닥(작은 돌)"),
    ("ruins_floor_g", "ruins_b", (34, 61, 350, 271), "이끼 낀 석조 바닥(마모)"),
    ("ruins_floor_h", "ruins_b", (407, 74, 724, 278), "이끼 낀 석조 바닥(풀)"),
    ("ruins_floor_i", "ruins_b", (37, 361, 358, 572), "이끼 낀 석조 바닥(벽돌)"),
    ("ruins_floor_j", "ruins_b", (413, 567, 728, 776), "이끼 낀 석조 바닥(틈)"),
    ("ruins_floor_k", "ruins_b", (410, 1790, 738, 2010), "이끼 낀 석조 바닥(옅은 이끼)"),
    # 긴 돌바닥 회랑 — 광장 바닥으로 깝니다
    ("ruins_plaza_a", "ruins_b", (198, 202, 725, 530), "이끼 낀 돌 회랑(긴 것)"),
    ("ruins_plaza_b", "ruins_b", (106, 1105, 596, 1427), "이끼 낀 돌 회랑(넓은 것)"),
    # 성벽 · 탑 · 기둥
    ("ruins_tower", "ruins_a", (81, 668, 367, 997), "무너진 성탑"),
    ("ruins_wall_window", "ruins_a", (461, 713, 752, 984), "부서진 성벽(창)"),
    ("ruins_wall_a", "ruins_b", (788, 43, 1112, 379), "부서진 성벽(긴)"),
    ("ruins_wall_b", "ruins_b", (753, 320, 1113, 695), "부서진 성벽(계단)"),
    ("ruins_column_a", "ruins_a", (155, 1046, 296, 1412), "덩굴 낀 대리석 기둥"),
    ("ruins_column_short", "ruins_a", (884, 742, 1021, 995), "부러진 대리석 기둥"),
    ("ruins_column_b", "ruins_b", (230, 637, 366, 1066), "덩굴 낀 기둥 B"),
    ("ruins_column_c", "ruins_b", (53, 704, 189, 1181), "덩굴 낀 기둥 C"),
    ("ruins_column_stub", "ruins_b", (412, 844, 547, 1132), "부러진 기둥(짧은)"),
    # 왕좌 · 성문 · 아치 · 기사 석상
    ("ruins_throne", "ruins_a", (414, 1029, 706, 1421), "고대 왕좌"),
    ("ruins_throne_grand", "ruins_b", (602, 709, 1115, 1345), "계단 위 대왕좌"),
    ("ruins_gate", "ruins_a", (791, 1112, 1089, 1462), "이끼 낀 성문"),
    ("ruins_arch_a", "ruins_a", (399, 1534, 748, 1960), "덩굴 낀 대아치"),
    ("ruins_arch_b", "ruins_a", (813, 1538, 1077, 1945), "석조 아치"),
    ("ruins_arch_c", "ruins_b", (624, 1366, 1090, 1983), "거대 석조 아치"),
    ("ruins_statue_a", "ruins_a", (110, 1465, 319, 1948), "기사 석상(대)"),
    ("ruins_statue_b", "ruins_b", (102, 1461, 288, 1916), "기사 석상(검)"),
    ("ruins_statue_c", "ruins_b", (385, 1470, 549, 1776), "기사 석상(소)"),

    # ══════════════════ 4. 그림자 늪지 · 용굴 협곡 ══════════════════
    ("swamp_mud_a", "swamp_a", (45, 64, 319, 337), "진흙 바닥(돌)"),
    ("swamp_mud_b", "swamp_a", (439, 63, 711, 337), "진흙 바닥(이끼)"),
    ("swamp_mud_c", "swamp_a", (45, 369, 319, 642), "진흙 바닥(판)"),
    ("swamp_poison_a", "swamp_a", (829, 64, 1107, 335), "보라 독 늪지(작은 웅덩이)"),
    ("swamp_poison_b", "swamp_a", (433, 369, 708, 636), "보라 독 늪지(넓은)"),
    ("swamp_poison_c", "swamp_a", (829, 366, 1106, 640), "보라 독 늪지(번진)"),
    ("swamp_poison_d", "swamp_a", (48, 1389, 329, 1670), "보라 독 늪지(웅덩이)"),
    ("canyon_dirt_a", "canyon_a", (53, 435, 360, 768), "마른 흙바닥(낙엽)"),
    ("canyon_dirt_b", "canyon_a", (423, 434, 731, 768), "마른 흙바닥(자갈)"),
    ("canyon_poison", "canyon_a", (793, 434, 1102, 769), "보라 독 웅덩이(협곡)"),
    # 뒤틀린 고목
    ("swamp_tree_a", "swamp_a", (47, 660, 367, 1003), "뒤틀린 고목(이끼)"),
    ("swamp_tree_b", "swamp_a", (426, 663, 751, 992), "뒤틀린 고목(넓은)"),
    ("swamp_tree_c", "swamp_a", (825, 660, 1112, 1001), "뒤틀린 고목(가지)"),
    ("swamp_tree_big", "canyon_a", (47, 798, 534, 1511), "뒤틀린 거목"),
    # 용 두개골 · 갈비뼈 화석
    ("swamp_skull_a", "swamp_a", (46, 1005, 397, 1357), "용 두개골(정면)"),
    ("swamp_skull_b", "swamp_a", (430, 1003, 776, 1352), "용 두개골(옆)"),
    ("swamp_skull_side", "canyon_a", (579, 784, 1096, 1235), "용 두개골+척추 화석"),
    ("swamp_ribs", "swamp_a", (791, 1089, 1080, 1331), "용 갈비뼈 화석"),
    # 붉은 협곡 바위
    ("canyon_butte_a", "swamp_a", (428, 1405, 728, 1665), "붉은 협곡 바위(탑)"),
    ("canyon_butte_b", "swamp_a", (808, 1402, 1109, 1675), "붉은 협곡 바위(탑 B)"),
    ("canyon_butte_c", "swamp_a", (424, 1710, 724, 1970), "붉은 협곡 바위(기둥)"),
    ("canyon_butte_d", "swamp_a", (809, 1711, 1107, 1973), "붉은 협곡 바위(기둥 B)"),
    ("canyon_butte_e", "swamp_a", (45, 1711, 332, 1980), "붉은 협곡 바위(모서리)"),
    ("canyon_spires", "canyon_a", (511, 1211, 1084, 1618), "붉은 협곡 뾰족 바위"),

    # ══════════════════ 5. 예일린 항구 · 루미나 섬 ══════════════════
    ("harbor_ship_a", "harbor_a", (14, 15, 426, 354), "대형 범선(깃발)"),
    ("harbor_ship_b", "harbor_b", (85, 75, 951, 976), "대형 범선(돛 활짝)"),
    ("harbor_ship_c", "lumina_a", (182, 87, 843, 800), "대형 범선(닻)"),
    ("harbor_pier_a", "harbor_a", (600, 69, 1203, 363), "나무 부두(긴 것)"),
    ("harbor_pier_b", "harbor_b", (96, 903, 1087, 1503), "나무 부두(기중기 딸린 것)"),
    ("harbor_dock_small", "harbor_a", (1143, 127, 1289, 267), "나룻배 정박 소부두"),
    ("harbor_dock", "lumina_a", (87, 1017, 586, 1374), "나무 부두(혼자 선 것)"),
    ("harbor_crane_a", "harbor_a", (1311, 69, 1523, 410), "항구 기중기"),
    ("harbor_crane_b", "lumina_a", (656, 866, 1106, 1377), "항구 기중기(화물)"),
    ("harbor_rowboat_a", "harbor_a", (395, 229, 593, 370), "나룻배"),
    ("harbor_rowboat_b", "harbor_b", (136, 1012, 403, 1200), "나룻배(물결)"),
    ("harbor_rowboat_c", "lumina_a", (161, 858, 418, 1072), "나룻배(큰 것)"),
    ("harbor_cart", "harbor_a", (925, 385, 1115, 554), "화물 수레(자루)"),
    ("harbor_wagon", "harbor_a", (1109, 402, 1316, 596), "덮개 마차"),
    ("harbor_cargo", "harbor_a", (715, 422, 894, 607), "화물 상자·자루"),
    ("harbor_crate", "harbor_a", (1018, 550, 1084, 624), "나무 상자"),
    ("harbor_lamp", "harbor_a", (1316, 453, 1408, 651), "부두 등불"),
    ("harbor_banner", "harbor_a", (1428, 457, 1507, 688), "푸른 깃발 기둥"),
    ("harbor_steps", "harbor_a", (762, 655, 936, 797), "돌계단(부두)"),
    ("harbor_wall_rail", "harbor_a", (27, 677, 340, 774), "푸른 성벽·난간(긴 것)"),
    ("harbor_wall_a", "harbor_a", (1231, 654, 1370, 797), "푸른 성벽(아치·깃발)"),
    ("harbor_wall_b", "harbor_a", (962, 660, 1202, 773), "푸른 성벽·난간(깃발)"),
    ("harbor_wall_c", "harbor_a", (377, 672, 551, 782), "푸른 성벽·난간(짧은)"),
    ("harbor_pillar_a", "harbor_a", (596, 678, 641, 775), "푸른 돌기둥(소)"),
    ("harbor_pillar_b", "harbor_a", (687, 665, 736, 782), "푸른 돌기둥(대)"),
    ("harbor_lighthouse", "harbor_a", (1331, 728, 1523, 1006), "등대"),
    ("harbor_island_a", "harbor_a", (14, 801, 239, 989), "풀 덮인 바위섬"),
    ("harbor_island_b", "harbor_a", (267, 831, 443, 989), "바위섬"),
    ("harbor_beach", "harbor_a", (472, 844, 694, 998), "모래 해변"),
    ("harbor_palm", "harbor_a", (968, 793, 1099, 992), "야자수"),
    ("harbor_jungle", "harbor_a", (1119, 849, 1299, 991), "열대 풀숲"),
    # 루미나 — 거대 마법 수정 · 룬스톤 차원문
    ("lumina_crystal_a", "harbor_a", (24, 374, 287, 650), "거대 마법 수정(무리)"),
    ("lumina_crystal_b", "harbor_b", (188, 1525, 467, 1943), "거대 마법 수정(홑)"),
    ("lumina_crystal_c", "lumina_a", (210, 1405, 480, 1900), "거대 마법 수정(빛나는)"),
    ("lumina_gate_a", "harbor_a", (327, 380, 670, 654), "룬 차원문(기둥 넷)"),
    ("lumina_gate_b", "harbor_b", (644, 1438, 1069, 1972), "룬 차원문(아치)"),
    ("lumina_gate_c", "lumina_a", (608, 1458, 1072, 1991), "룬 차원문(석조 아치)"),
    ("lumina_oasis", "harbor_a", (723, 819, 955, 994), "수정 오아시스"),

    # ══════════════════ 6. 마비노기풍 도트 대화창 UI ══════════════════
    ("ui_panel", "ui", (80, 503, 1070, 927), "대화창 패널(마호가니·금테)"),
    ("ui_nameplate", "ui", (358, 1039, 792, 1153), "이름표 장식판"),
    ("ui_arrow", "ui", (988, 1040, 1030, 1098), "다음 화살표(▶)"),
    ("ui_arrow_alt", "ui", (250, 1210, 287, 1272), "다음 화살표(작은 것)"),
    ("ui_close", "ui", (971, 1213, 1051, 1281), "닫기 버튼(X)"),
    ("ui_choicebar", "ui", (80, 1408, 1070, 1505), "선택지 버튼 바"),
]

# 바닥 결 패치 — (가로·세로로 남길 비율, 세로 중심 위치)
# 아이소 타일은 아랫면(옆면)이 어두워서, 중심을 조금 위로 올려 '윗면'만 남깁니다.
PATCH = {
    **{n: (0.58, 0.44) for n in [
        "lava_floor_a", "lava_floor_b", "lava_floor_c", "lava_floor_d", "lava_floor_e",
        "lava_floor_f", "lava_floor_g", "lava_floor_h", "lava_floor_ember", "lava_floor_ash",
        "lava_floor_big", "lava_floor_flow",
    ]},
    **{n: (0.34, 0.31) for n in [
        "glacier_snow_a", "glacier_ice_brick_a", "glacier_ice_a", "glacier_snow_rock_a",
        "glacier_ice_brick_b", "glacier_ice_b", "glacier_snow_b", "glacier_snow_rock_b",
    ]},
    **{n: (0.48, 0.40) for n in [
        "glacier_snow_c", "glacier_crack_a", "glacier_ice_c",
    ]},
    **{n: (0.48, 0.38) for n in [
        "ruins_floor_a", "ruins_floor_b", "ruins_floor_c", "ruins_floor_d", "ruins_floor_e",
        "ruins_floor_f", "ruins_floor_g", "ruins_floor_h", "ruins_floor_i", "ruins_floor_j",
        "ruins_floor_k",
    ]},
    **{n: (0.48, 0.38) for n in [
        "swamp_mud_a", "swamp_mud_b", "swamp_mud_c",
        "swamp_poison_a", "swamp_poison_b", "swamp_poison_c", "swamp_poison_d",
        "canyon_dirt_a", "canyon_dirt_b", "canyon_poison",
    ]},
}


SHEET_FAMILY = {
    "lava_a": "lava", "lava_b": "lava",
    "glacier_a": "glacier", "glacier_b": "glacier",
    "ruins_a": "ruins", "ruins_b": "ruins",
    "swamp_a": "swamp_canyon", "canyon_a": "swamp_canyon",
    "harbor_a": "harbor_lumina", "harbor_b": "harbor_lumina", "lumina_a": "harbor_lumina",
    "ui": "ui",
}
FAMILY_OF_SHEET = SHEET_FAMILY


# 시트마다 검정 바탕 위에 AI가 그려 둔 '어두운 그림자·빛무리'가 있는 그림들.
# 바탕 임계값을 높여 그 판을 지웁니다(그림 자체는 밝아 잃지 않습니다).
SPRITE_BG = {
    "glacier_crystal_a": 46,
    "glacier_cliff_a": 44,
    "glacier_cliff_b": 40,
    "lumina_crystal_a": 52,
    "lumina_crystal_b": 58,
    "lumina_crystal_c": 58,
    "lumina_gate_a": 30,
    "swamp_tree_big": 26,
    "swamp_skull_side": 26,
    "harbor_ship_b": 26,
    "harbor_ship_c": 26,
    "harbor_pier_b": 24,
    "ruins_plaza_a": 26,
    "ruins_plaza_b": 26,
}

# 그림 하나만 남기기(이웃 그림의 모서리가 섞여 들어온 자리)
ONE = {
    "ruins_plaza_a", "ruins_plaza_b", "ruins_column_a", "ruins_column_b",
    "ruins_column_c", "swamp_tree_big", "swamp_skull_side", "swamp_tree_a",
    "swamp_tree_b", "swamp_tree_c",
}


def family_of(name):
    if name.startswith("ui_"):
        return "ui"
    if name.startswith("lava_"):
        return "lava"
    if name.startswith("glacier_"):
        return "glacier"
    if name.startswith("ruins_"):
        return "ruins"
    if name.startswith("swamp_") or name.startswith("canyon_"):
        return "swamp_canyon"
    if name.startswith("harbor_") or name.startswith("lumina_"):
        return "harbor_lumina"
    return "lava"


def folder_of(name):
    return family_of(name)


def bg_mask(a, bg=BG):
    """테두리에서 이어진 순수 검정(테마별 임계값)."""
    black = a.max(axis=2) <= bg
    lab, _ = ndimage.label(black)
    edge = set(lab[0, :].tolist()) | set(lab[-1, :].tolist()) | set(lab[:, 0].tolist()) | set(lab[:, -1].tolist())
    edge.discard(0)
    return np.isin(lab, list(edge))


# 반투명하게 깔린 AI의 검은 빛무리·그늘 — 밝기로 알파를 한 번 더 죄어 지웁니다.
# (수정·유적 장식은 그대로 두고, 빛을 내는 수정 그림에만 씁니다)
GLOW_CUT = {
    "lumina_crystal_a": (46, 120),
    "lumina_crystal_b": (46, 120),
    "lumina_crystal_c": (46, 120),
    "glacier_crystal_a": (46, 120),
}


def cut(a, bgs, box, family, holes_log=None, one=False, glow=None):
    hp = HOLE[family]
    x0, y0, x1, y1 = box
    crop = a[y0:y1, x0:x1]
    bgc = bgs[y0:y1, x0:x1]
    luma = crop.max(axis=2)
    alpha = np.where(bgc, 0, 255).astype(np.uint8)

    # 닫힌 순수 검정 구멍 (아치·성문·해골 눈·탑 안쪽)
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
        keep = sizes.argmax() + 1
        for i, s in enumerate(sizes, start=1):
            if one:
                if i != keep:
                    alpha[lab == i] = 0
            elif s < big * MIN_KEEP:
                alpha[lab == i] = 0

    # 가장자리: 검정과 섞인 정도로 알파를 풀고, 검정을 빼서 색을 되돌립니다
    edge = ndimage.binary_dilation(alpha == 0, np.ones((3, 3)), iterations=GAP) & (alpha > 0)
    if edge.any():
        l = luma.astype(np.float32)
        al = np.clip((l - 3.0) / 26.0, 0.0, 1.0)
        alpha[edge] = np.minimum(alpha[edge], (al[edge] * 255.0).astype(np.uint8))
    rgb = crop.astype(np.float32)
    if glow:
        lo, hi = glow
        k = np.clip((luma.astype(np.float32) - lo) / float(hi - lo), 0.0, 1.0)
        alpha = (alpha.astype(np.float32) * k).astype(np.uint8)
    al = (alpha.astype(np.float32) / 255.0)[..., None]
    safe = np.maximum(al, 0.08)
    rgb = np.clip(rgb / safe, 0, 255)          # 바탕이 검정이므로 관측값 = 알파×색
    rgba = np.dstack([rgb, alpha]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def patch_of(im, frac, yc):
    pw = max(8, int(im.width * frac))
    ph = max(8, int(im.height * frac))
    x0 = (im.width - pw) // 2
    y0 = int(im.height * yc - ph / 2)
    y0 = max(0, min(im.height - ph, y0))
    return im.crop((x0, y0, x0 + pw, y0 + ph))


def flatten_patch(p, radius=14):
    """바닥 결 패치의 큰 명암 얼룩을 덜어 냅니다(고주파만 남김).

    바닥은 타일마다 다른 자리에서 패치를 샘플하므로, 패치에 큰 그라데이션이 있으면
    타일 경계가 네모 블록처럼 드러납니다. 평균 밝기 + 세밀한 결만 남기고
    큰 얼룩은 지워, 넓은 바닥이 한 장의 결처럼 이어져 보이게 합니다.
    """
    arr = np.asarray(p).astype(np.float32)
    rgb, al = arr[..., :3], arr[..., 3]
    low = np.dstack([
        ndimage.gaussian_filter(rgb[..., c], radius, mode="wrap") for c in range(3)
    ])
    mean = rgb.reshape(-1, 3).mean(axis=0)
    out = np.clip(mean + (rgb - low) * 1.05, 0, 255)
    return Image.fromarray(np.dstack([out, al]).astype(np.uint8), "RGBA")


def main():
    check = "--check" in sys.argv
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1]

    arrs, bgs = {}, {}
    for key, name in SHEETS.items():
        a = np.asarray(Image.open(os.path.join(ATT, name)).convert("RGB")).astype(np.int16)
        arrs[key] = a
        bgs[key] = bg_mask(a, BG_OF.get(FAMILY_OF_SHEET[key], BG))

    manifest_path = os.path.join(OUT, "manifest-regions.json")
    manifest = {}
    if os.path.exists(manifest_path):
        with open(manifest_path) as fp:
            manifest = json.load(fp)

    groups = {}
    for name, sheet, box, label in SPRITES:
        fam = family_of(name)
        if only and fam != only and not (only == "ui" and fam == "ui"):
            continue
        holes = []
        bgsheet = bgs[sheet]
        if name in SPRITE_BG:
            bgsheet = bg_mask(arrs[sheet], SPRITE_BG[name])
        im = cut(arrs[sheet], bgsheet, box, fam, holes, one=name in ONE, glow=GLOW_CUT.get(name))
        folder = folder_of(name)
        rec = {"src": "assets/tileset-hd/%s/%s.png" % (folder, name),
               "w": im.width, "h": im.height, "ax": 0.5, "label": label}
        if not check:
            d = os.path.join(OUT, folder)
            os.makedirs(d, exist_ok=True)
            im.save(os.path.join(d, name + ".png"), optimize=True)
            if name in PATCH:
                frac, yc = PATCH[name]
                p = flatten_patch(patch_of(im, frac, yc))
                p.save(os.path.join(d, name + "_patch.png"), optimize=True)
                manifest[name + "_patch"] = {
                    "src": "assets/tileset-hd/%s/%s_patch.png" % (folder, name),
                    "w": p.width, "h": p.height, "ax": 0.5, "label": label + " 결 패치"}
            manifest[name] = rec
        groups.setdefault(folder, []).append((name, im, label, len(holes)))
        print("  %-22s %3dx%-3d  구멍 %d" % (name, im.width, im.height, len(holes)))

    if not check:
        with open(manifest_path, "w") as fp:
            json.dump(manifest, fp, ensure_ascii=False, indent=1, sort_keys=True)
        print("→ manifest %d개" % len(manifest))

    # 확인 그림 — 테마마다 바둑판 위에 실제 크기대로
    for folder, tiles in groups.items():
        cols = 8
        cellw = max(t[1].width for t in tiles) + 14
        cellh = max(t[1].height for t in tiles) + 26
        rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new("RGBA", (cellw * cols, cellh * rows), (34, 34, 40, 255))
        dr = ImageDraw.Draw(sheet)
        for i in range(0, sheet.width, 16):
            for j in range(0, sheet.height, 16):
                if (i // 16 + j // 16) % 2 == 0:
                    dr.rectangle([i, j, i + 15, j + 15], fill=(70, 104, 70, 255))
        for k, (name, im, label, _) in enumerate(tiles):
            cx = (k % cols) * cellw + (cellw - im.width) // 2
            cy = (k // cols) * cellh + (cellh - 26 - im.height) // 2
            sheet.alpha_composite(im, (cx, cy))
            dr.text(((k % cols) * cellw + 3, (k // cols) * cellh + cellh - 20), name, fill=(255, 255, 255, 255))
        out = os.path.join(PREVIEW, "_region_assets_%s.png" % folder)
        sheet.save(out)
        print("→", os.path.relpath(out, ROOT), "%d개" % len(tiles))


if __name__ == "__main__":
    main()
