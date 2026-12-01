#!/usr/bin/env python3
"""2026-12-01 전 지역 타일셋 시트(11장 + 대화창 UI)에서 그림 덩어리 위치를 찾습니다.

검은 배경(#000000)에 붙은 덩어리를 연결 요소로 묶어 경계 상자를 찍습니다.
이 번호를 보고 build 스크립트의 SPRITES 좌표를 적습니다.

  python3 tools/region_probe.py            # 모두
  python3 tools/region_probe.py lava_a     # 한 장만
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATT = "/workspace/attachments/2026-12-01"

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

BLACK = 26          # 배경으로 볼 검정(최대 채널)
MIN_AREA = 700      # 이보다 작은 덩어리는 버립니다(먼지·노이즈)


def components(arr, black=BLACK, min_area=MIN_AREA):
    solid = arr.max(axis=2) > black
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
