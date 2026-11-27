#!/usr/bin/env python3
"""잘라 낸 조각(_raw)을 게임이 쓰는 크기·이름의 PNG로 정리합니다.

  · 조각 안에 섞인 먼지·이웃 그림 조각(작은 섬)을 지웁니다.
  · 게임 타일(64×32)에 맞는 크기로 Lanczos 축소합니다.
  · 바닥 그림은 가장자리를 피해 잘라 이어 붙여도 이음매가 보이지 않게 합니다.
  · 결과를 public/assets/tileset-hd/*.png 로 저장하고,
    public/hdset.js(그림 목록·바닥 기준점)를 만들어 줍니다.
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd")
RAW = os.path.join(OUT, "_raw")

# ── 조각 → 게임 그림 이름 / 크기 ─────────────────────────────
# max: 긴 변 기준 크기(px).  s: 1.0일 때 화면에 그려지는 크기입니다.
PIECES = [
    # 시트 1 — 숲·들판
    ("s1_04", "tree_lush", 132),
    ("s1_05", "stone_pillar", 68),
    ("s1_06", "cliff", 132),
    ("s1_07", "flowers", 112),
    ("s1_01", "hex_grass", 150),
    ("s1_02", "hex_flowers", 150),
    ("s1_03", "hex_moss", 150),
    # 시트 2 — 제국 아카데미
    ("s2_01", "academy", 560),
    ("s2_02", "marble_tile", 300),
    ("s2_03", "stairs", 190),
    ("s2_04", "dummy", 58),
    ("s2_05", "weapon_rack", 88),
    ("s2_06", "colosseum", 420),
    ("s2_07", "academy_pillar", 66),
    # 시트 3 — 마을 명물
    ("s3_01", "fountain", 150),
    ("s3_02", "bridge", 250),
    ("s3_03", "cart", 95),
    ("s3_04", "wheat", 165),
    ("s3_05", "banner_a", 100),
    ("s3_07", "banner_b", 104),
    ("s3_10", "banner_c", 98),
    ("s3_06", "lantern_a", 54),
    ("s3_08", "lantern_b", 58),
    ("s3_09", "lantern_c", 52),
    ("s3_11", "signpost", 62),
    # 시트 4 — 마을 건물
    ("s4_01", "house_blue", 250),
    ("s4_02", "house_red", 250),
    ("s4_03", "manor", 430),
    ("s4_04", "watchtower", 120),
    ("s4_05", "windmill", 185),
    ("s4_06", "stall_red", 112),
    ("s4_07", "stall_blue", 112),
    # 시트 5 — 바닥·성벽·자연·소품
    ("s5_06", "tree_broad", 122),
    ("s5_08", "tree_fruit", 106),
    ("s5_07", "wall_a", 190),
    ("s5_09", "wall_b", 190),
    ("s5_10", "rocks", 96),
    ("s5_11", "bush_flower", 86),
    ("s5_12", "fence", 150),
    ("s5_13", "barrel", 40),
    ("s5_16", "barrel_small", 32),
    ("s5_14", "well", 88),
    ("s5_15", "crates", 80),
    ("s5_17", "brazier", 48),
    ("s5_18", "gate_arch", 168),
    ("s5_19", "gate_door", 68),
    ("s5_20", "gate_open", 88),
    ("s5_21", "gate_small", 140),
]

# 바닥 — (조각, 이름, 자를 영역 비율)
GROUND = [
    ("s5_02", "ground_grass", (0.10, 0.12, 0.90, 0.90)),
    ("s5_03", "ground_cobble", (0.20, 0.20, 0.80, 0.80)),
    ("s5_04", "ground_dirt", (0.10, 0.12, 0.90, 0.90)),
    ("s5_05", "ground_water", (0.05, 0.45, 0.57, 0.95)),
]
GROUND_PX = 160

# 조각 안에 다른 그림이 걸쳐 온 자리 — 지울 영역(비율)
ERASE = {
    "s2_01": [(0.86, 0.84, 1.0, 1.0)],   # 오른쪽 아래 대리석 타일 조각
    "s5_09": [(0.64, 0.0, 1.0, 0.24)],   # 위쪽 성벽 조각
    "s5_12": [(0.60, 0.86, 1.0, 1.0)],   # 오른쪽 아래 상자 조각
}

LABEL = {
    "tree_lush": "무성한 큰 나무", "stone_pillar": "이끼 낀 돌기둥", "cliff": "풀 덮인 절벽",
    "flowers": "들꽃 무리", "hex_grass": "육각 잔디 타일", "hex_flowers": "육각 꽃밭 타일",
    "hex_moss": "육각 이끼 타일", "academy": "제국 아카데미", "marble_tile": "대리석 바닥",
    "stairs": "돌계단", "dummy": "훈련 허수아비", "weapon_rack": "무기 걸이",
    "colosseum": "원형 투기장", "academy_pillar": "깃발 대리석 기둥", "fountain": "중앙 분수대",
    "bridge": "나무 다리", "wheat": "밀밭", "cart": "짐수레", "banner_a": "푸른 깃발(소)",
    "banner_b": "푸른 깃발(대)", "banner_c": "푸른 깃발(중)", "lantern_a": "등불(소)",
    "lantern_b": "등불(대)", "lantern_c": "등불(중)", "signpost": "이정표",
    "house_blue": "푸른 지붕 집", "house_red": "붉은 지붕 집", "manor": "쌍탑 저택",
    "watchtower": "돌 망루", "windmill": "풍차", "stall_red": "붉은 천막 노점",
    "stall_blue": "푸른 천막 노점", "tree_broad": "활엽수", "tree_fruit": "열매 맺은 나무",
    "wall_a": "성벽(긴)", "wall_b": "성벽(짧은)", "rocks": "돌무더기",
    "bush_flower": "꽃 핀 덤불", "fence": "나무 울타리", "barrel": "나무 통",
    "barrel_small": "작은 나무 통", "well": "돌 우물", "crates": "나무 상자",
    "brazier": "화로", "gate_arch": "아치 성문", "gate_door": "성문 문짝",
    "gate_open": "열린 성문", "gate_small": "작은 성문", "ground_grass": "풀바닥",
    "ground_cobble": "조약돌 바닥", "ground_dirt": "흙바닥", "ground_water": "물바닥",
}


def dilate(mask, r=1):
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        m[1:, :] |= out[:-1, :]
        m[:-1, :] |= out[1:, :]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def components(mask):
    """행 run 유니온-파인드 — (라벨 배열, 덩어리 목록)"""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32) - 1
    runs = []
    row_runs = []
    for y in range(h):
        row = mask[y]
        idxs = []
        x = 0
        while x < w:
            if row[x]:
                x0 = x
                while x < w and row[x]:
                    x += 1
                idxs.append(len(runs))
                runs.append((y, x0, x))
                lab[y, x0:x] = len(runs) - 1
            else:
                x += 1
        row_runs.append(idxs)
    parent = list(range(len(runs)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for y in range(1, h):
        prev, cur = row_runs[y - 1], row_runs[y]
        i = j = 0
        while i < len(prev) and j < len(cur):
            a = runs[prev[i]]
            b = runs[cur[j]]
            if a[2] > b[1] and b[2] > a[1]:
                ra, rb = find(prev[i]), find(cur[j])
                if ra != rb:
                    parent[rb] = ra
            if a[2] < b[2]:
                i += 1
            else:
                j += 1
    areas = {}
    for i, (y, x0, x1) in enumerate(runs):
        r = find(i)
        areas[r] = areas.get(r, 0) + (x1 - x0)
    # run 인덱스 → 덩어리 뿌리 로 바꾼 라벨
    root_map = np.array([find(i) for i in range(len(runs))] or [0], np.int32)
    lab = np.where(lab >= 0, root_map[np.clip(lab, 0, None)], -1)
    return lab, parent, areas


def strip_ground(im):
    """다리 그림에 딸린 잔디·모래·물(둑)을 지워 나무 판자만 남깁니다.
    게임 안의 진짜 강물 위에 놓아야 하기 때문입니다."""
    a = np.asarray(im).astype(int)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    solid = a[:, :, 3] > 8
    water = solid & (b > 110) & (b > r + 25)
    sand = solid & (r > 150) & (g > 135) & (b > 115) & (b < 190) & (np.abs(r - g) < 30) & (r > b + 15)
    grass = solid & (g > r + 12) & (g > b + 14)
    env = water | sand | grass
    h, w = env.shape
    front = np.zeros((h, w), bool)
    front[0, :] = env[0, :]
    front[-1, :] = env[-1, :]
    front[:, 0] = env[:, 0]
    front[:, -1] = env[:, -1]
    seen = front.copy()
    while front.any():
        grow = dilate(front, 1) & env & ~seen
        if not grow.any():
            break
        seen |= grow
        front = grow
    out = np.asarray(im).copy()
    out[seen, 3] = 0
    # 다리 밑에 갇힌 물·모래도 지웁니다(게임의 진짜 물이 그 아래로 보입니다)
    out[water | sand | grass, 3] = 0
    return Image.fromarray(out, "RGBA")


def clean_islands(im):
    """그림 안에 섞인 아주 작은 덩어리(먼지·이웃 조각)를 지웁니다."""
    a = np.asarray(im)[:, :, 3]
    solid = a > 60
    lab, parent, areas = components(solid)
    if not areas:
        return im
    biggest = max(areas.values())
    small = [r for r, ar in areas.items() if ar < max(240, biggest * 0.025)]
    if not small:
        return im
    mask_small = np.isin(lab, small)
    out = np.asarray(im).copy()
    out[mask_small, 3] = 0
    return Image.fromarray(out, "RGBA")


def anchor_x(im):
    """그림 맨 아래 2% 줄의 불투명 픽셀 가운데 — 바닥에 닿는 점."""
    a = np.asarray(im)[:, :, 3]
    h, w = a.shape
    rows = max(2, int(h * 0.02))
    for k in range(rows):
        y = h - 1 - k
        xs = np.nonzero(a[y] > 40)[0]
        if len(xs):
            return float((xs.min() + xs.max()) / 2.0 / w)
    return 0.5


def fit(im, target):
    w, h = im.size
    long_side = max(w, h)
    k = target / float(long_side)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    return im.resize((nw, nh), Image.LANCZOS)


def main():
    manifest = {}
    contact_items = []

    for raw, name, size in PIECES:
        p = os.path.join(RAW, raw + ".png")
        im = Image.open(p).convert("RGBA")
        if raw == "s3_02":
            im = strip_ground(im)
        for (ex0, ey0, ex1, ey1) in ERASE.get(raw, []):
            box = (int(im.width * ex0), int(im.height * ey0),
                   int(im.width * ex1), int(im.height * ey1))
            im.paste((0, 0, 0, 0), box)
        im = clean_islands(im)
        # 잘라 낸 뒤 남은 빈 가장자리 정리
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        im = fit(im, size)
        im.save(os.path.join(OUT, name + ".png"))
        manifest[name] = {
            "src": "assets/tileset-hd/%s.png" % name,
            "w": im.width, "h": im.height,
            "ax": round(anchor_x(im), 3),
            "label": LABEL.get(name, name),
        }
        contact_items.append((name, im.copy()))

    for raw, name, box in GROUND:
        p = os.path.join(RAW, raw + ".png")
        im = Image.open(p).convert("RGB")
        w, h = im.size
        crop = im.crop((int(w * box[0]), int(h * box[1]), int(w * box[2]), int(h * box[3])))
        # 정사각형으로 맞추고 160px
        side = min(crop.size)
        x0 = (crop.width - side) // 2
        y0 = (crop.height - side) // 2
        crop = crop.crop((x0, y0, x0 + side, y0 + side)).resize((GROUND_PX, GROUND_PX), Image.LANCZOS)
        crop.save(os.path.join(OUT, name + ".png"))
        manifest[name] = {"src": "assets/tileset-hd/%s.png" % name,
                          "w": GROUND_PX, "h": GROUND_PX, "ax": 0.5,
                          "label": LABEL.get(name, name)}
        contact_items.append((name, crop.convert("RGBA")))

    # hdset.js — 브라우저가 바로 읽는 목록
    lines = ["/* 고품질 타일셋 — tools/hd_build.py 가 만든 목록(자동 생성). */",
             "'use strict';", "", "const HD_SET = {"]
    for name, m in manifest.items():
        lines.append("  %s: { src: %s, w: %d, h: %d, ax: %s, label: %s }," % (
            json.dumps(name), json.dumps(m["src"]), m["w"], m["h"],
            json.dumps(m["ax"]), json.dumps(m["label"], ensure_ascii=False)))
    lines.append("};")
    lines.append("")
    with open(os.path.join(ROOT, "public", "hdset.js"), "w") as fp:
        fp.write("\n".join(lines))

    with open(os.path.join(OUT, "manifest.json"), "w") as fp:
        json.dump(manifest, fp, indent=1, ensure_ascii=False)

    # 확인용 격자 그림 — 어두운 바닥 위에서 흰 테두리가 있는지 봅니다
    cols = 7
    cell = 210
    rows = (len(contact_items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell), (34, 46, 40))
    dr = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(contact_items):
        im = im.copy()
        im.thumbnail((cell - 18, cell - 34), Image.LANCZOS)
        cx = (i % cols) * cell
        cy = (i // cols) * cell
        sheet.paste(im, (cx + (cell - im.width) // 2, cy + 6), im)
        dr.text((cx + 5, cy + cell - 22), name, fill=(255, 236, 190))
    sheet.save(os.path.join(OUT, "_check.png"))
    total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT) if n.endswith(".png"))
    print("pieces", len(manifest), "total %.1f KB" % (total / 1024.0))


if __name__ == "__main__":
    main()
