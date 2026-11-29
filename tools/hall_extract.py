#!/usr/bin/env python3
"""본관 홀 고품질 타일셋 — 영무 님이 보내준 시트 4장에서 에셋을 잘라 투명 PNG로 저장합니다.

  python3 tools/hall_extract.py            # public/assets/tileset-hd/indoor/hall/ 에 저장
  python3 tools/hall_extract.py --debug    # /workspace/tmp_hall/_contact.png 로 확인용 모음

바탕(흰색) 지우기
  ① 시트 가장자리에서 이어진 흰 바탕 → 투명
  ② 도형에 둘러싸인 흰 구멍(계단 난간 사이 등) → 투명
     단, 흰 대리석·금빛 하이라이트는 '무늬가 있는 밝은 면'이라 지우지 않습니다.
     (구멍은 색이 바탕색과 거의 같고 표준편차가 아주 작습니다)
  ③ 테두리에 남는 흰 테 → 바탕색을 이웃한 도형 색으로 메운 뒤(색 번짐 방지) 알파만 남깁니다.
"""
import os
import sys
import numpy as np
import cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ATT = "/workspace/attachments/2026-11-29/"
OUT = os.path.join(ROOT, "public/assets/tileset-hd/indoor/hall")
DBG = "/workspace/tmp_hall"

SHEETS = {
    "s1": "image_20261129152558_be15a807de02ddb9c770b95ad458119b-f040933ddcd94489b05782f8d33e2215.jpg",
    "s2": "image_20261129152549_82323ddfa8b609d0efcf24a0e6557a93-46bd0dab6e37497d84b70d3155505aca.jpg",
    "s3": "image_20261129152537_0c8eaa8542a193c58b7c19a0be5bbbd8-27cc433431d64da48ffc035c51a6180c.jpg",
    "s4": "image_20261129152018_ff77efd83f4655cdaf3f74054239eb41-f9e8418f42384ec49647faaf885137e7.jpg",
}

# 이름: (시트, 창(x,y,w,h), 씨앗점, 구멍지우기, 최대크기px)
ASSETS = {
    # ── 바닥·양탄자 ──
    "hall_carpet_star":   ("s1", (40, 755, 1060, 690), (560, 1000), False, 720),
    "hall_carpet_star_px": ("s4", (60, 700, 970, 560), (500, 950), False, 720),
    "hall_medallion":     ("s1", (680, 1395, 336, 236), (850, 1520), False, 260),
    "hall_medallion_px":  ("s4", (645, 1500, 410, 280), (850, 1640), False, 260),
    "hall_block_gold":    ("s1", (615, 435, 490, 336), (860, 600), False, 300),
    "hall_block_gold_px": ("s4", (615, 160, 450, 440), (850, 380), False, 300),
    "hall_runner":        ("s1", (45, 1275, 530, 390), (300, 1450), False, 420),
    "hall_runner_L":      ("s4", (60, 1290, 750, 620), (300, 1500), False, 480),
    # ── 깃발 ──
    "hall_banner_v_small": ("s2", (175, 130, 200, 500), (270, 300), False, 300),
    "hall_banner_v_large": ("s2", (400, 60, 320, 740), (560, 300), False, 360),
    "hall_banner_v_long":  ("s3", (70, 120, 300, 630), (220, 350), False, 330),
    "hall_banner_h":       ("s3", (410, 120, 690, 470), (720, 300), False, 460),
    # ── 아치 문 ──
    "hall_door_arch":      ("s2", (740, 200, 380, 600), (920, 500), True, 280),
    "hall_door_arch_tall": ("s3", (75, 1430, 340, 530), (250, 1700), True, 290),
    "hall_door_small":     ("s2", (535, 1490, 230, 380), (650, 1690), True, 190),
    # ── 계단 ──
    "hall_stairs_a": ("s2", (60, 665, 800, 760), (300, 900), True, 560),
    "hall_stairs_b": ("s2", (625, 715, 470, 580), (900, 900), True, 470),
    "hall_stairs_c": ("s3", (30, 750, 610, 660), (300, 950), True, 480),
    "hall_stairs_d": ("s3", (565, 650, 550, 640), (850, 900), True, 500),
    # ── 기둥 ──
    "hall_column":       ("s2", (880, 1330, 210, 660), (980, 1600), False, 300),
    "hall_column_short": ("s3", (895, 1395, 190, 550), (990, 1650), False, 260),
}

BG_MEAN = None


def load(sheet):
    rgb = np.array(Image.open(ATT + SHEETS[sheet]).convert("RGB"))
    return rgb


def bg_mask(im):
    """흰 바탕 후보 — 밝고 색기가 거의 없는 픽셀"""
    f = im.astype(np.float32)
    luma = f.mean(2)
    chroma = f.max(2) - f.min(2)
    return ((luma >= 231) & (chroma <= 20)) | (f.min(2) >= 240)


def outer_bg(bg):
    """창 가장자리와 이어진 바탕"""
    h, w = bg.shape
    m = np.zeros((h + 2, w + 2), np.uint8)
    seed = bg.astype(np.uint8)
    m[1:-1, 1:-1] = seed
    m[0, :] = 1
    m[-1, :] = 1
    m[:, 0] = 1
    m[:, -1] = 1
    n, lab = cv2.connectedComponents(m, connectivity=4)
    edge = set(lab[0, :].tolist()) | set(lab[-1, :].tolist()) | set(lab[:, 0].tolist()) | set(lab[:, -1].tolist())
    out = np.isin(lab, list(edge)) & (m > 0)
    return out[1:-1, 1:-1]


def holes_mask(im, bg, outer, bg_mean):
    """둘러싸인 흰 구멍 — 바탕색과 거의 같고 무늬가 없는 덩어리만"""
    h, w = bg.shape
    cand = bg & (~outer)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(cand.astype(np.uint8), connectivity=4)
    out = np.zeros((h, w), bool)
    for i in range(1, n):
        x, y, ww, hh, area = stats[i]
        if area < 60:
            continue
        sel = (lab == i)
        px = im[sel].astype(np.float32)
        mean = px.mean(0)
        std = px.std(0).mean()
        # 바탕색(±7)과 거의 같고, 무늬 없이 평평한 곳만 → 구멍
        if np.abs(mean - bg_mean).max() <= 9 and std <= 4.2:
            out |= sel
    return out


def fill_from_object(rgb, alpha, passes=4):
    """투명해진 자리의 색을 이웃한 도형 색으로 채웁니다 (축소할 때 흰 테가 끼지 않게)"""
    out = rgb.astype(np.float32).copy()
    a = alpha.astype(np.float32) / 255.0
    for _ in range(passes):
        k = np.ones((3, 3), np.float32)
        known = a > 0.02
        wsum = cv2.filter2D(known.astype(np.float32), -1, k, borderType=cv2.BORDER_REPLICATE)
        for c in range(3):
            vsum = cv2.filter2D(out[:, :, c] * known, -1, k, borderType=cv2.BORDER_REPLICATE)
            fill = np.where(wsum > 0, vsum / np.maximum(wsum, 1e-6), 0)
            need = (~known) & (wsum > 0)
            out[:, :, c][need] = fill[need]
        a = np.where(a > 0.02, a, np.where(wsum > 0, 0.02, 0))
    return np.clip(out, 0, 255).astype(np.uint8)


def extract(name, spec, debug=False):
    sheet, (bx, by, bw, bh), seed, use_holes, maxdim = spec
    im = load(sheet)
    H, W, _ = im.shape
    x0 = max(0, bx); y0 = max(0, by)
    x1 = min(W, bx + bw); y1 = min(H, by + bh)
    cut = im[y0:y1, x0:x1].copy()
    bg = bg_mask(cut)
    outer = outer_bg(bg)
    bg_mean = np.median(cut[outer].reshape(-1, 3), axis=0) if outer.any() else np.array([247, 246, 244], float)
    alpha = np.where(outer, 0, 255).astype(np.uint8)
    # 씨앗점이 속한 덩어리만 남깁니다 (이웃 에셋이 창에 걸쳤을 때)
    solid = (~outer).astype(np.uint8)
    sx, sy = seed[0] - x0, seed[1] - y0
    sx = min(max(sx, 0), cut.shape[1] - 1); sy = min(max(sy, 0), cut.shape[0] - 1)
    # 이웃 에셋과 살짝 닿아 한 덩어리가 된 경우 — 3px 깎아 다리를 끊고 다시 잇습니다
    opened = cv2.erode(solid, np.ones((7, 7), np.uint8))
    n, lab = cv2.connectedComponents(opened, connectivity=8)
    keep = lab[sy, sx] if opened[sy, sx] else 0
    if not keep:
        n, lab = cv2.connectedComponents(solid, connectivity=8)
        keep = lab[sy, sx]
        if not keep:
            raise SystemExit("씨앗점이 도형 위에 없습니다: " + name)
        comp = (lab == keep)
    else:
        comp = cv2.dilate((lab == keep).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        comp &= solid.astype(bool)
    alpha[~comp] = 0
    for (ex, ey, ew, eh) in spec[5] if len(spec) > 5 else []:
        alpha[max(0, ey - y0):max(0, ey + eh - y0), max(0, ex - x0):max(0, ex + ew - x0)] = 0
    if use_holes:
        hm = holes_mask(cut, bg, outer, bg_mean)
        hm &= comp
        alpha[hm] = 0
    # 테두리 다듬기 — 1px 깎고 살짝 번지게
    a = alpha.astype(np.float32) / 255.0
    er = cv2.erode(a, np.ones((3, 3), np.float32), iterations=1)
    a = cv2.GaussianBlur(er, (3, 3), 0.6)
    a = np.where(a < 0.06, 0, a)
    alpha = np.clip(a * 255, 0, 255).astype(np.uint8)
    rgb = fill_from_object(cut, alpha)
    # 여백 잘라내기
    ys, xs = np.where(alpha > 4)
    if len(ys) == 0:
        raise SystemExit("빈 그림: " + name)
    ty0, ty1 = ys.min(), ys.max() + 1
    tx0, tx1 = xs.min(), xs.max() + 1
    rgb = rgb[ty0:ty1, tx0:tx1]
    alpha = alpha[ty0:ty1, tx0:tx1]
    h, w = alpha.shape
    if debug:
        print("    [%s] 창 %d,%d  잘라낸 자리 %d,%d  크기 %dx%d" % (name, x0, y0, tx0, ty0, w, h))
    if maxdim and max(h, w) > maxdim:
        s = maxdim / float(max(h, w))
        nw, nh = max(1, round(w * s)), max(1, round(h * s))
        rgb = cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)
        alpha = cv2.resize(alpha, (nw, nh), interpolation=cv2.INTER_AREA)
        w, h = nw, nh
    rgba = np.dstack([rgb, alpha])
    return Image.fromarray(rgba, "RGBA")


def write_contact(images):
    os.makedirs(DBG, exist_ok=True)
    pad = 12
    cols = 5
    cell = 260
    rows = (len(images) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * (cell + pad) + pad, rows * (cell + pad) + pad), (32, 34, 40, 255))
    from PIL import ImageDraw
    dr = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate(images):
        r, c = divmod(i, cols)
        x = pad + c * (cell + pad)
        y = pad + r * (cell + pad)
        t = img.copy()
        t.thumbnail((cell, cell - 16), Image.LANCZOS)
        sheet.alpha_composite(t, (x + (cell - t.width) // 2, y + 16 + (cell - 16 - t.height) // 2))
        dr.text((x + 2, y + 2), "%s %dx%d" % (name, img.width, img.height), fill=(255, 220, 150, 255))
    p = os.path.join(DBG, "_contact.png")
    sheet.save(p)
    print("contact:", p)


def main():
    debug = "--debug" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(DBG, exist_ok=True)
    made = []
    for name, spec in ASSETS.items():
        if only and name not in only:
            continue
        img = extract(name, spec, debug)
        path = os.path.join(OUT, name + ".png")
        img.save(path)
        img.save(os.path.join(DBG, name + ".png"))
        made.append((name, img))
        print("  %-22s %4dx%-4d %s" % (name, img.width, img.height, os.path.relpath(path, ROOT)))
    if debug:
        write_contact(made)


if __name__ == "__main__":
    main()
