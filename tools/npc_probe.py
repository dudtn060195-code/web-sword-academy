#!/usr/bin/env python3
"""NPC 스프라이트 시트에서 캐릭터 덩어리(연결 성분) 자리를 찾아 봅니다 (탐색용).

  python3 tools/npc_probe.py
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATT = "/workspace/attachments/2026-11-29"

SHEETS = {
    "instructors": os.path.join(ATT, "9E49F0B0-E9BF-432F-AACD-CD7E204FA780-e673fb20c2f64dd1a953fc142ad1afaa.jpg"),
    "npcs": os.path.join(ATT, "6BC5C24D-F5E2-4A3E-AFC7-BE67706DC647-91dd15fa7eb445ad9c0da94d54fd54ed.jpg"),
}


def bg_mask(a):
    """배경(흰색) 후보 — 살짝 회색인 JPEG 잔재까지"""
    mn = a[:, :, :3].min(axis=2)
    mx = a[:, :, :3].max(axis=2)
    return (mn >= 242) & ((mx - mn) <= 8)


for name, path in SHEETS.items():
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    fg = ~bg_mask(a)
    # 아주 작은 점(JPEG 잡티)은 지웁니다
    fg = ndimage.binary_opening(fg, structure=np.ones((3, 3)))
    lab, n = ndimage.label(fg)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    boxes = ndimage.find_objects(lab)
    comps = []
    for i, (sl, sz) in enumerate(zip(boxes, sizes)):
        if sz < 200:
            continue
        y0, y1 = sl[0].start, sl[0].stop
        x0, x1 = sl[1].start, sl[1].stop
        comps.append((x0, y0, x1, y1, int(sz)))
    comps.sort(key=lambda c: (c[1] // 120, c[0]))
    print("== %s : %d개 (image %dx%d)" % (name, len(comps), im.width, im.height))
    for c in comps:
        print("   x %4d-%4d  y %4d-%4d  w %3d h %3d  px %6d" % (c[0], c[2], c[1], c[3], c[2] - c[0], c[3] - c[1], c[4]))
