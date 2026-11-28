#!/usr/bin/env python3
"""2026-11-28 — 실내 고품질 그림 조각을 게임 이름으로 등록.

indoor_extract.py가 낸 _raw 조각을 골라 크기를 줄여
public/assets/tileset-hd/indoor/*.png 로 저장하고, indoor/manifest.json을 씁니다.
(hd_build.py가 이 manifest를 hdset.js에 함께 넣습니다.)

  python3 tools/indoor_extract.py && python3 tools/indoor_build.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor")
RAW = os.path.join(OUT, "_raw")

# (조각, 이름, 긴 변 최대 px, 설명)
PIECES = [
    ("s1_04", "in_fireplace_tall", 187, "벽난로(높은 돌벽난로)"),
    ("s1_05", "in_wall_panel", 234, "벽 판넬(회벽+널판)"),
    ("s1_06", "in_window_curtain", 203, "빨간 커튼 창문"),
    ("s1_07", "in_door", 187, "나무 문"),
    ("s1_08", "in_bookcase", 234, "원목 책장"),
    ("s1_09", "in_bed", 234, "침대(푸른 이불)"),
    ("s3_01", "in_desk", 187, "서재 책상(책·잉크)"),
    ("s3_02", "in_table", 179, "원목 탁자"),
    ("s3_03", "in_chair", 156, "나무 의자"),
    ("s3_05", "in_stool", 129, "나무 걸상"),
    ("s3_06", "in_armchair", 148, "안락의자"),
    ("s3_07", "in_sword_rack", 179, "검 거치대"),
    ("s3_08", "in_armor", 195, "기사 갑옷 스탠드"),
    ("s3_09", "in_shield_stand", 176, "방패·배너 거치대"),
    ("s3_10", "in_dummy", 195, "짚 허수아비"),
    ("s3_11", "in_crystal", 125, "푸른 마법 수정"),
    ("s3_12", "in_lantern_hang", 164, "걸이 등불"),
    ("s3_13", "in_candle_stand", 148, "촛대"),
    ("s3_14", "in_sconce", 148, "벽걸이 3구 촛대"),
    ("s3_15", "in_torch", 148, "횃불"),
    ("s3_16", "in_oil_lamp", 117, "기름 램프"),
    ("s2_12", "in_fireplace_small", 148, "작은 돌벽난로"),
    ("s2_13", "in_stand_lamp", 133, "스탠드 램프"),
    ("s2_11", "in_candle_triple", 140, "3구 촛대"),
]

# 바닥 — (조각, 이름, 가로 px)  위쪽 마름모 면만 잘라 2:1로 저장합니다
FLOORS = [
    ("s1_01", "in_floor_wood", 128),
    ("s1_02", "in_floor_wood_dark", 128),
    ("s1_03", "in_floor_stone", 128),
]


def fit(im, long_side):
    w, h = im.size
    k = min(1.0, float(long_side) / max(w, h))
    if k >= 1.0:
        return im
    return im.resize((max(1, int(round(w * k))), max(1, int(round(h * k)))), Image.LANCZOS)


def anchor_x(im):
    a = np.asarray(im)[:, :, 3]
    xs = np.where((a > 40).any(axis=0))[0]
    if not len(xs):
        return 0.5
    cols = (a[:, xs.min():xs.max() + 1] > 40).sum(axis=0).astype(float)
    return round(float((cols * np.arange(len(cols))).sum() / cols.sum() + xs.min()) / im.width, 3)


def main():
    manifest = {}
    items = []
    for raw, name, size, label in PIECES:
        im = Image.open(os.path.join(RAW, raw + ".png")).convert("RGBA")
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        im = fit(im, size)
        im.save(os.path.join(OUT, name + ".png"))
        manifest[name] = {"src": "assets/tileset-hd/indoor/%s.png" % name,
                          "w": im.width, "h": im.height,
                          "ax": anchor_x(im), "label": label}
        items.append((name, im.copy()))

    for raw, name, wide in FLOORS:
        im = Image.open(os.path.join(RAW, raw + ".png")).convert("RGBA")
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        # 위쪽 마름모 면(2:1)만 남기고 아래 두께는 버립니다 — 바닥에 이어 깔기 위해
        top = im.crop((0, 0, im.width, int(round(im.width / 2.0))))
        top = top.resize((wide, wide // 2), Image.LANCZOS)
        top.save(os.path.join(OUT, name + ".png"))
        manifest[name] = {"src": "assets/tileset-hd/indoor/%s.png" % name,
                          "w": top.width, "h": top.height,
                          "ax": 0.5, "label": name + " 바닥"}
        items.append((name, top.copy()))

    with open(os.path.join(OUT, "manifest.json"), "w") as fp:
        json.dump(manifest, fp, indent=1, ensure_ascii=False)

    cols = 7
    cell = 190
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell), (40, 46, 40))
    dr = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(items):
        thumb = im.copy()
        thumb.thumbnail((cell - 16, cell - 34), Image.LANCZOS)
        cx = (i % cols) * cell
        cy = (i // cols) * cell
        sheet.paste(thumb, (cx + (cell - thumb.width) // 2, cy + 24), thumb)
        dr.text((cx + 5, cy + 5), name, fill=(255, 235, 180))
        dr.rectangle([cx, cy, cx + cell - 1, cy + cell - 1], outline=(110, 120, 105))
    sheet.save(os.path.join(OUT, "_contact.png"))
    print("실내 그림 %d개 → %s" % (len(items), OUT))


if __name__ == "__main__":
    main()
