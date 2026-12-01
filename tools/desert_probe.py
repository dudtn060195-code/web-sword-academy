#!/usr/bin/env python3
"""2026-12-01 시트(태양의 사막·마왕의 성채)에서 그림 덩어리 위치를 찾습니다.

검은 배경(#000000)에 붙은 덩어리를 연결 요소로 묶어 경계 상자를 찍습니다.
이 번호를 보고 tools/desert_demon_build.py의 SPRITES 좌표를 적습니다.

  python3 tools/desert_probe.py            # 네 장 모두
  python3 tools/desert_probe.py desert_a   # 한 장만
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATT = "/workspace/attachments/2026-12-01"

SHEETS = {
    "desert_a": "image_20261201175602_044676ed69bbee1fabfc25f759ed161a-7669f33d8c814218a65e44c8e311bb34.jpg",
    "desert_b": "image_20261201175553_4c5b595a476c09ffbd66b7239c3eab89-b9c5d6a1d7c3462db92fe5f45b364dcb.jpg",
    "demon_a": "image_20261201180013_6afefbc615bb8c4f811658971a5ad02c-dccf74fee6ee4702851de8a3d303f9d4.jpg",
    "demon_b": "image_20261201175943_20c0e90af0e401d5ad54ec5fc9bbd79f-fd11fb0865d74c0bae4136ecf5b015a7.jpg",
}

BLACK = 26          # 배경으로 볼 검정(최대 채널) — 시트마다 톤이 조금 달라 넉넉히
MIN_AREA = 700      # 이보다 작은 덩어리는 버립니다(먼지·노이즈)


def components(arr, black=BLACK, min_area=MIN_AREA):
    solid = arr.max(axis=2) > black
    # 아주 얇은 연결(JPEG 번짐)로 붙지 않게 살짝 닫음
    solid = ndimage.binary_closing(solid, np.ones((3, 3)))
    lab, n = ndimage.label(solid)
    out = []
    for i in range(1, n + 1):
        m = lab == i
        area = int(m.sum())
        if area < min_area:
            continue
        ys, xs = np.where(m)
        out.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, area))
    out.sort(key=lambda b: (round(b[1] / 40), b[0]))
    return out


def main():
    want = sys.argv[1:] or list(SHEETS)
    for name in want:
        path = os.path.join(ATT, SHEETS[name])
        arr = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
        boxes = components(arr)
        print("==", name, len(boxes))
        for k, (x0, y0, x1, y1, a) in enumerate(boxes):
            print("  %2d  (%4d, %4d, %4d, %4d)  %3dx%-3d  a=%d" % (k, x0, y0, x1, y1, x1 - x0, y1 - y0, a))
        # 번호를 그린 확인 그림
        prev = os.path.join(ROOT, "preview", "_probe_" + name + ".png")
        vis = Image.open(path).convert("RGB").copy()
        dr = ImageDraw.Draw(vis)
        for k, (x0, y0, x1, y1, a) in enumerate(boxes):
            dr.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(0, 255, 90))
            dr.text((x0 + 3, y0 + 2), str(k), fill=(255, 255, 0))
        vis.save(prev)
        print("  →", os.path.relpath(prev, ROOT))


if __name__ == "__main__":
    main()
