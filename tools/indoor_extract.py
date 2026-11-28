#!/usr/bin/env python3
"""2026-11-28 — 영무 님이 뽑아 보내신 '실내(건물 안)' 고품질 시트 3장 → 투명 PNG 조각.

hd_extract.py와 같은 방식(테두리에서 번지는 배경 제거 · 흰색 풀어내기 · 덩어리별 경계 상자)으로
조각을 내고, 이번에는 접지(발밑) 기준점 후보까지 같이 적어 둡니다.

  python3 tools/indoor_extract.py
결과: public/assets/tileset-hd/indoor/_raw/s{시트}_{번호}.png + map.json + _contact.png
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hd_extract as H  # noqa: E402

ROOT = H.ROOT
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor")
RAW = os.path.join(OUT, "_raw")

SH = H.SH
SHEETS = [
    "image_20261128142902_d8e8d537e6af92e86d929abdb759448b-755ae82b00d24f389e7426019917ef42.jpg",
    "image_20261128144035_df380edd1b20a6a562b5de9f487be6d6-d2a165204f8c43a5a2dca4a09636fc2c.jpg",
    "image_20261128144056_640eba87e8d5953797b977efa99fa023-9868b3680ecf49749978a5e5e819d448.jpg",
]


def main():
    os.makedirs(RAW, exist_ok=True)
    for f in os.listdir(RAW):
        os.remove(os.path.join(RAW, f))
    mapping = []
    for si, name in enumerate(SHEETS, start=1):
        path = os.path.join(SH, name)
        im = Image.open(path).convert("RGB")
        arr = np.asarray(im)
        bg = H.background_mask(arr)
        rgba = H.make_rgba(arr, bg)
        alpha = rgba[:, :, 3]
        solid = alpha > 90
        comps = H.label_components(solid)
        comps.sort(key=lambda g: (g[1] // 60, g[0]))
        k = 0
        for (x0, y0, x1, y1, area) in comps:
            if area < 500 or (x1 - x0) < 10 or (y1 - y0) < 10:
                continue
            pad = 3
            box = (max(0, x0 - pad), max(0, y0 - pad),
                   min(rgba.shape[1], x1 + pad), min(rgba.shape[0], y1 + pad))
            crop = Image.fromarray(rgba[box[1]:box[3], box[0]:box[2]], "RGBA")
            crop = H.trim(crop)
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

    cols = 8
    cell = 230
    rows = (len(mapping) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell + 26), (60, 66, 60))
    dr = ImageDraw.Draw(sheet)
    for i, m in enumerate(mapping):
        img = Image.open(os.path.join(RAW, m["file"])).convert("RGBA")
        img.thumbnail((cell - 14, cell - 42), Image.LANCZOS)
        cx = (i % cols) * cell
        cy = (i // cols) * cell
        sheet.paste(img, (cx + (cell - img.width) // 2, cy + 26), img)
        dr.text((cx + 4, cy + cell - 30), "%s" % m["file"], fill=(255, 235, 180))
        dr.text((cx + 4, cy + cell - 16), "%dx%d" % (m["w"], m["h"]), fill=(180, 220, 255))
        dr.rectangle([cx, cy, cx + cell - 1, cy + cell - 1], outline=(120, 130, 110))
    sheet.save(os.path.join(RAW, "_contact.png"))
    print("contact:", os.path.join(RAW, "_contact.png"))


if __name__ == "__main__":
    main()
