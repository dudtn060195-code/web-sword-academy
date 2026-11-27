#!/usr/bin/env python3
"""플레이어 캐릭터 시트(3열×4행) → 투명 PNG 낱장.

영무 님이 보내준 저해상도 픽셀 캐릭터 시트는 1152×2048 JPG이고,
그림 픽셀 하나가 화면 11px 크기로 그려져 있습니다. 11px 블록을 하나의
픽셀로 되돌려(도트 원본 복원) 게임에 넣습니다.

  public/assets/hero/m_1.png … m_12.png  (행·열 순서)
  public/assets/hero/_contact.png        (확인용)
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(os.path.dirname(ROOT), "..", "attachments", "2026-11-28",
                   "image_20261128020404_839ad2adffb69d65579e6a3624af495a-0eaffa73443a4a46b43954695acf130d.jpg")
OUT = os.path.join(ROOT, "public", "assets", "hero")
K = 11          # 그림 픽셀 한 칸의 크기(px)


def best_offset(cell):
    """11px 격자가 가장 잘 맞는 시작 오프셋 — 블록 안 색이 고를수록 좋습니다."""
    best, best_score = (0, 0), None
    for oy in range(K):
        for ox in range(K):
            h = (cell.shape[0] - oy) // K
            w = (cell.shape[1] - ox) // K
            if h < 8 or w < 8:
                continue
            blocks = cell[oy:oy + h * K, ox:ox + w * K].reshape(h, K, w, K, 3)
            score = float(blocks.std(axis=(1, 3)).mean())
            if best_score is None or score < best_score:
                best_score = score
                best = (ox, oy)
    return best


def reduce_cell(cell, ox, oy):
    """11px 블록 → 1px. 블록에서 가장 많은 색(최빈값)을 그 픽셀의 색으로 씁니다.
    JPG 번짐은 블록 가장자리에만 번지므로, 가운데 값이 가장 또렷합니다."""
    h = (cell.shape[0] - oy) // K
    w = (cell.shape[1] - ox) // K
    blocks = cell[oy:oy + h * K, ox:ox + w * K].reshape(h, K, w, K, 3)
    q = (blocks // 4).astype(np.int32)
    key = q[:, :, :, :, 0] * 10000 + q[:, :, :, :, 1] * 100 + q[:, :, :, :, 2]
    flat = key.transpose(0, 2, 1, 3).reshape(h, w, K * K)
    out = np.zeros((h, w, 3), np.uint8)
    for y in range(h):
        for x in range(w):
            vals, cnt = np.unique(flat[y, x], return_counts=True)
            m = vals[cnt.argmax()]
            out[y, x] = [min(255, (m // 10000) * 4 + 2),
                         min(255, ((m // 100) % 100) * 4 + 2),
                         min(255, (m % 100) * 4 + 2)]
    mn = out.min(axis=2)
    mx = out.max(axis=2)
    bg = (mn > 214) & ((mx - mn) < 26)
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[:, :, :3] = out
    rgba[:, :, 3] = np.where(bg, 0, 255)
    return Image.fromarray(rgba, "RGBA")


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))
    im = Image.open(SRC).convert("RGB")
    arr = np.asarray(im).astype(float)
    CW = im.width // 3
    CH = im.height // 4
    ox, oy = best_offset(arr[0:CH, 0:CW])
    print("grid offset", ox, oy, "cell", CW, CH)

    frames = []
    for r in range(4):
        for c in range(3):
            cell = arr[r * CH:(r + 1) * CH, c * CW:(c + 1) * CW]
            spr = reduce_cell(cell, ox, oy)
            bbox = spr.getbbox()
            spr = spr.crop(bbox)
            n = r * 3 + c + 1
            spr.save(os.path.join(OUT, "m_%02d.png" % n))
            frames.append((n, spr.copy()))
            print(n, spr.size)

    # 확인용 — 4배로 키워 한 장에
    cellw = max(s.width for _, s in frames) * 4 + 18
    cellh = max(s.height for _, s in frames) * 4 + 30
    sheet = Image.new("RGB", (cellw * 3, cellh * 4), (40, 48, 44))
    dr = ImageDraw.Draw(sheet)
    for n, s in frames:
        i = n - 1
        big = s.resize((s.width * 4, s.height * 4), Image.NEAREST)
        x = (i % 3) * cellw + (cellw - big.width) // 2
        y = (i // 3) * cellh + 6
        sheet.paste(big, (x, y), big)
        dr.text(((i % 3) * cellw + 6, (i // 3) * cellh + cellh - 20), "#%d %dx%d" % (n, s.width, s.height),
                fill=(255, 235, 180))
    sheet.save(os.path.join(OUT, "_contact.png"))

    # ── 게임에 넣을 8장 — 발끝 중심을 같은 자리에 맞춰 걸을 때 떨리지 않게 ──
    pics = {n: s for n, s in frames}
    PICK = {
        "m": {"idle": 1, "walk": [2, 5, 6]},
        "f": {"idle": 7, "walk": [9, 8, 12]},
    }
    sprites = os.path.join(ROOT, "public", "assets", "sprites")
    made = {}
    for sex, pick in PICK.items():
        chosen = [pick["idle"]] + pick["walk"]
        # 발끝(아래 두 줄)의 가운데와 바닥을 기준으로 한 캔버스
        canvas_w = max(pics[n].width for n in chosen) + 8
        canvas_h = max(pics[n].height for n in chosen) + 2
        for i, n in enumerate(chosen):
            spr = pics[n]
            a = np.asarray(spr)[:, :, 3]
            rows = np.nonzero((a > 0).any(axis=1))[0]
            fy = rows.max()
            band = a[max(0, fy - 1):fy + 1]
            xs = np.nonzero((band > 0).any(axis=0))[0]
            cx = (xs.min() + xs.max()) / 2.0
            out = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
            px = int(round(canvas_w / 2.0 - cx))
            py = canvas_h - 1 - int(fy)
            out.alpha_composite(spr, (px, py))
            name = "hero_%s_%s" % (sex, "idle" if i == 0 else "walk%d" % i)
            out.save(os.path.join(sprites, name + ".png"))
            made[name] = out.size
            print(name, out.size, "shift", px, py)
    print("made", len(made))
    with open(os.path.join(OUT, "frames.json"), "w") as fp:
        json.dump([{"n": n, "w": s.width, "h": s.height} for n, s in frames], fp)


if __name__ == "__main__":
    main()
