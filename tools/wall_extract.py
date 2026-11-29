#!/usr/bin/env python3
"""2026-11-29 — 영무 님이 보내신 '벽 패널' 시트 4장 → 투명 PNG 벽 조각.

좌향(`/`) 2장 · 우향(`\\`) 2장. 각 시트에 벽 패널 5개씩(테마: 민가 회벽+널판 / 여관 붉은 벽돌 /
여관 반목조 돌벽 / 도서관 문장 석재 / 아카데미 파랑·금빛 석재).

hd_extract.py의 배경 지우기·덩어리 나누기를 그대로 쓰고, 벽 패널마다
  · 그림이 놓인 평행사변형(밑변·윗변 기울기, 세로 높이)을 재어 map.json에 적어 둡니다.
  · 세로 변은 화면에 수직, 밑변·윗변은 2:1 아이소 각도 — 잘라 낸 뒤에도 그 각도를 그대로 씁니다.

  python3 tools/wall_extract.py
결과: public/assets/tileset-hd/indoor/walls/_raw/w{시트}_{번호}.png + map.json + _contact.png
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import hd_extract as H  # noqa: E402

OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "walls")
RAW = os.path.join(OUT, "_raw")
SH = H.SH

SHEETS = [
    ("w1", "image_20261128155417_22002a49bd92db87a27c595774f21e65-beeb956aa0374f17a5ca59a764eee6c9.jpg", "L"),
    ("w2", "image_20261128155414_22002a49bd92db87a27c595774f21e65-9f9d7bf0bd144b849e800b638d069e13.jpg", "R"),
    ("w3", "image_20261128155438_9c0c8ce7f6ffd4472fa4ba35c96baef5-15b1d2b7afc940dd94ae07108fb57f6c.jpg", "L"),
    ("w4", "image_20261128155448_9c0c8ce7f6ffd4472fa4ba35c96baef5-a3037818f3f24adf839435287e1238b8.jpg", "R"),
]


def solid_bbox(rgba):
    a = rgba[:, :, 3] > 110
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a.any(axis=0))[0]
    if not len(xs) or not len(ys):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def edge_lines(rgba):
    """밑변·윗변 기울기와 세로 높이를 잽니다.

    · 윗변: 열마다 가장 위의 진한 픽셀 → 가운데 구간 최소제곱 (그림자 영향 없음)
    · 밑변: 열마다 가장 아래의 진한 픽셀 → 가운데 구간 최소제곱
    """
    a = rgba[:, :, 3] > 170
    h, w = a.shape
    cols = np.where(a.any(axis=0))[0]
    if len(cols) < 20:
        return None
    x0, x1 = int(cols.min()), int(cols.max())
    lo = x0 + int((x1 - x0) * 0.22)
    hi = x0 + int((x1 - x0) * 0.78)
    xs, tops, bots = [], [], []
    for x in range(lo, hi + 1):
        ys = np.where(a[:, x])[0]
        if not len(ys):
            continue
        xs.append(x)
        tops.append(int(ys.min()))
        bots.append(int(ys.max()))
    if len(xs) < 10:
        return None
    xs = np.asarray(xs, float)
    tops = np.asarray(tops, float)
    bots = np.asarray(bots, float)
    st = np.polyfit(xs, tops, 1)[0]
    sb = np.polyfit(xs, bots, 1)[0]
    return {
        "topSlope": round(float(-st), 4),      # 오른쪽으로 갈수록 올라가는 정도(양수)
        "botSlope": round(float(-sb), 4),
        "faceH": round(float(np.median(bots - tops)), 1),
        "x0": x0, "x1": x1,
    }


def main():
    os.makedirs(RAW, exist_ok=True)
    for f in os.listdir(RAW):
        os.remove(os.path.join(RAW, f))
    mapping = []
    for sid, name, direction in SHEETS:
        im = Image.open(os.path.join(SH, name)).convert("RGB")
        arr = np.asarray(im)
        bg = H.background_mask(arr)
        rgba = H.make_rgba(arr, bg)
        solid = rgba[:, :, 3] > 90
        comps = H.label_components(solid)
        comps.sort(key=lambda g: (g[1] // 80, g[0]))
        k = 0
        for (x0, y0, x1, y1, area) in comps:
            if area < 3000 or (x1 - x0) < 40 or (y1 - y0) < 30:
                continue
            pad = 4
            box = (max(0, x0 - pad), max(0, y0 - pad),
                   min(rgba.shape[1], x1 + pad), min(rgba.shape[0], y1 + pad))
            crop = Image.fromarray(rgba[box[1]:box[3], box[0]:box[2]], "RGBA")
            crop = H.trim(crop)
            if crop is None:
                continue
            k += 1
            fn = "%s_%02d.png" % (sid, k)
            crop.save(os.path.join(RAW, fn))
            geo = edge_lines(np.asarray(crop))
            mapping.append({"id": "%s_%02d" % (sid, k), "sheet": sid, "dir": direction,
                            "file": fn, "w": crop.width, "h": crop.height,
                            "bbox": [x0, y0, x1, y1], "area": int(area), "geo": geo})
            print("%-6s %-3s %4dx%-4d box=%s slope %s faceH %s" % (
                "%s_%02d" % (sid, k), direction, crop.width, crop.height,
                (x0, y0, x1, y1),
                geo and geo["topSlope"], geo and geo["faceH"]))
    with open(os.path.join(RAW, "map.json"), "w") as fh:
        json.dump(mapping, fh, indent=1, ensure_ascii=False)

    # 확인용 한 장 — 회색 바탕에 잘라 낸 조각을 늘어놓습니다
    cell_w, cell_h = 340, 300
    per_row = 5
    rows = (len(mapping) + per_row - 1) // per_row
    sheet = Image.new("RGB", (cell_w * per_row, cell_h * rows), (70, 74, 80))
    dr = ImageDraw.Draw(sheet)
    for i, m in enumerate(mapping):
        im = Image.open(os.path.join(RAW, m["file"])).convert("RGBA")
        k = min(1.0, (cell_w - 20) / im.width, (cell_h - 40) / im.height)
        im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
        cx = (i % per_row) * cell_w + cell_w // 2
        cy = (i // per_row) * cell_h + cell_h // 2
        sheet.paste(im, (cx - im.width // 2, cy - im.height // 2), im)
        dr.text((cx - 40, cy + cell_h // 2 - 30), m["id"], fill=(255, 255, 255))
    sheet.save(os.path.join(RAW, "_contact.png"))
    print("조각", len(mapping), "개 →", os.path.relpath(RAW, ROOT))


if __name__ == "__main__":
    main()
