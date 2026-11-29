#!/usr/bin/env python3
"""본관 홀 마스터 시트 — 덩어리마다 번호를 붙인 확인 그림을 만듭니다."""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ATT = "/workspace/attachments/2026-11-29/1B7258FB-3FED-43D5-89BD-A92B692C93AE-3c9b5f82a1234b91b52f8c889c440acd.jpg"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

im = Image.open(ATT).convert("RGB")
a = np.asarray(im).astype(np.int16)
mx = a.max(axis=2)

black = mx <= 12
lab, n = ndimage.label(black)
edge_ids = set(lab[0, :].tolist()) | set(lab[-1, :].tolist()) | set(lab[:, 0].tolist()) | set(lab[:, -1].tolist())
edge_ids.discard(0)
bg = np.isin(lab, list(edge_ids))
fg = (~bg)
fg = ndimage.binary_opening(fg, np.ones((2, 2)))
lab2, n2 = ndimage.label(fg)
sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
boxes = ndimage.find_objects(lab2)
items = []
for i, (sl, sz) in enumerate(zip(boxes, sizes), start=1):
    if sz < 200:
        continue
    items.append({"id": i, "x0": sl[1].start, "y0": sl[0].start, "x1": sl[1].stop, "y1": sl[0].stop, "area": int(sz)})
# 줄 단위 정렬 (위→아래, 왼→오른쪽)
items.sort(key=lambda it: (round(((it["y0"] + it["y1"]) / 2) / 70), it["x0"]))
for idx, it in enumerate(items):
    it["n"] = idx

print("items:", len(items))
for it in items:
    print("  #%02d  x %4d-%4d  y %4d-%4d  %3dx%-3d  px %6d" % (
        it["n"], it["x0"], it["x1"], it["y0"], it["y1"], it["x1"] - it["x0"], it["y1"] - it["y0"], it["area"]))

# 번호를 붙인 확인 그림 (2배)
Z = 2
sheet = Image.new("RGB", (im.width * Z, im.height * Z), (24, 24, 28))
sheet.paste(im.resize((im.width * Z, im.height * Z), Image.LANCZOS), (0, 0))
dr = ImageDraw.Draw(sheet)
for i, it in enumerate(items):
    x0, y0, x1, y1 = it["x0"] * Z, it["y0"] * Z, it["x1"] * Z, it["y1"] * Z
    dr.rectangle([x0, y0, x1, y1], outline=(0, 255, 120), width=1)
    label = str(i)
    tw = 8 * len(label) + 4
    dr.rectangle([x0, y0 - 14, x0 + tw, y0], fill=(0, 200, 90))
    dr.text((x0 + 2, y0 - 13), label, fill=(0, 0, 0))
for nx in range(0, im.width, 100):
    dr.line([nx * Z, 0, nx * Z, 12], fill=(255, 80, 80), width=1)
    dr.text((nx * Z + 2, 0), str(nx), fill=(255, 120, 120))
for ny in range(0, im.height, 100):
    dr.line([0, ny * Z, 12, ny * Z], fill=(255, 80, 80), width=1)
    dr.text((12, ny * Z + 1), str(ny), fill=(255, 120, 120))
sheet.save(os.path.join(ROOT, "preview", "_hall_sheet_labels.png"))
print("→ preview/_hall_sheet_labels.png")
