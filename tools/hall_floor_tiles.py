#!/usr/bin/env python3
"""본관 홀 바닥 — 체크 대리석 타일 한 장(밝은/어두운)과 금테 대리석 타일을 시트에서 잘라 냅니다.

영무 님이 보내준 '픽셀 톤 체크 대리석 바닥' 판은 2:1 아이소 각도로 그려져 있어서,
판 위의 네모 칸 하나를 마름모(64×32)로 되돌리면 홀 바닥 격자에 그대로 맞습니다.

  python3 tools/hall_floor_tiles.py
"""
import os
import numpy as np
import cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ATT = "/workspace/attachments/2026-11-29/"
OUT = os.path.join(ROOT, "public/assets/tileset-hd/indoor/hall")
DBG = "/workspace/tmp_hall"

S4 = "image_20261129152018_ff77efd83f4655cdaf3f74054239eb41-f9e8418f42384ec49647faaf885137e7.jpg"
S1 = "image_20261129152558_be15a807de02ddb9c770b95ad458119b-f040933ddcd94489b05782f8d33e2215.jpg"
# 판 위 네 귀퉁이 (왼 · 위 · 오른쪽) — 앞은 왼+오른−위
QUAD_S4 = {"L": (90, 330), "T": (300, 178), "R": (528, 330)}
# 금테 대리석 판(그림 톤) — 판 하나가 타일 하나
QUAD_S1_GOLD = {"L": (626, 590), "T": (858, 447), "R": (1092, 592)}

DIAMOND = np.float32([[0, 16], [32, 0], [64, 16], [32, 32]])   # 64×32 마름모 네 꼭짓점
SS = 4                                                          # 4배로 굽고 줄입니다


def bg_mask(im):
    f = im.astype(np.float32)
    luma = f.mean(2)
    chroma = f.max(2) - f.min(2)
    return ((luma >= 231) & (chroma <= 20)) | (f.min(2) >= 240)


def quad_of(q):
    L = np.array(q["L"], float); T = np.array(q["T"], float); R = np.array(q["R"], float)
    B = L + R - T
    return np.float32([L, T, R, B])


def flatten(rgb, quad, S=1200):
    dst = np.float32([[0, 0], [S, 0], [S, S], [0, S]])
    M = cv2.getPerspectiveTransform(quad, dst)
    return cv2.warpPerspective(rgb, M, (S, S), flags=cv2.INTER_CUBIC), M


def deskew(img):
    """격자가 화면 축에 딱 맞도록 아주 조금 돌립니다"""
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    e = cv2.Canny(g, 40, 120)
    lines = cv2.HoughLinesP(e, 1, np.pi / 720, 120, minLineLength=img.shape[0] * 0.35, maxLineGap=12)
    ang = []
    if lines is not None:
        for x1, y1, x2, y2 in lines.reshape(-1, 4):
            a = np.degrees(np.arctan2(y2 - y1, x2 - x1))
            a = ((a + 45) % 90) - 45          # -45..45
            if abs(a) < 12:
                ang.append(a)
    if not ang:
        return img, 0.0
    a = float(np.median(ang))
    h, w = img.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), a, 1.0)
    return cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC), a


def grid_lines(img, n=4):
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32)
    S = img.shape[1]
    out = []
    for p in (g.mean(0), g.mean(1)):
        idx = []
        for k in range(1, n):
            guess = int(k * S / n)
            lo, hi = max(0, guess - 90), min(S, guess + 90)
            idx.append(lo + int(np.argmin(p[lo:hi])))
        out.append(idx)
    return out


def cell_to_diamond(rgb, x, y, w, h, pad=0.02):
    """평면 칸 하나를 64×32 마름모 타일로"""
    src = np.float32([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])
    dst = DIAMOND * SS
    M = cv2.getPerspectiveTransform(src, dst)
    big = cv2.warpPerspective(rgb, M, (64 * SS, 32 * SS), flags=cv2.INTER_CUBIC)
    im = Image.fromarray(big).resize((64, 32), Image.LANCZOS)
    W, H = im.size
    yy, xx = np.mgrid[0:H, 0:W]
    a = 1.0 - (np.abs((xx + 0.5) / W - 0.5) / 0.5 + np.abs((yy + 0.5) / H - 0.5) / 0.5)
    al = np.clip(a * (W / 2.0) / 1.3 + 0.12, 0, 1)
    return Image.fromarray(np.dstack([np.array(im), (al * 255).astype(np.uint8)]), "RGBA")


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(DBG, exist_ok=True)
    made = []

    # ── ① 체크 대리석 — 밝은 칸 / 어두운 칸 ──
    rgb = np.array(Image.open(ATT + S4).convert("RGB"))
    flat, _ = flatten(rgb, quad_of(QUAD_S4))
    flat, ang = deskew(flat)
    print("체크 판 기울기 %.2f°" % ang)
    Image.fromarray(flat).save(os.path.join(DBG, "_floor_flat.png"))
    vx, hy = grid_lines(flat)
    print("세로 경계", vx, "가로 경계", hy)
    xs = [0] + vx + [flat.shape[1]]
    ys = [0] + hy + [flat.shape[0]]
    g = cv2.cvtColor(flat, cv2.COLOR_RGB2GRAY).astype(np.float32)
    cells = []
    for j in range(4):
        for i in range(4):
            x, y = xs[i], ys[j]
            w, h = xs[i + 1] - x, ys[j + 1] - y
            m = g[y + int(h * 0.28):y + int(h * 0.72), x + int(w * 0.28):x + int(w * 0.72)]
            cells.append((float(m.mean()), i, j, (x, y, w, h)))
    cells.sort()
    picks = {"hall_floor_dark": cells[3], "hall_floor_light": cells[-4]}
    for name, (val, i, j, (x, y, w, h)) in picks.items():
        img = cell_to_diamond(flat, x, y, w, h)
        img.save(os.path.join(OUT, name + ".png"))
        made.append((name, img))
        print("  %-18s 칸 (%d,%d) 밝기 %.0f" % (name, i, j, val))

    # ── ② 금테 대리석 판 하나 = 타일 하나 ──
    rgb1 = np.array(Image.open(ATT + S1).convert("RGB"))
    q = quad_of(QUAD_S1_GOLD)
    L, T, R, B = q
    # 마름모 그대로 64×32로 줄입니다
    x0, y0 = int(L[0]) - 3, int(T[1]) - 3
    x1, y1 = int(R[0]) + 3, int(B[1]) + 3
    crop = Image.fromarray(rgb1[y0:y1, x0:x1]).resize((96, 48), Image.LANCZOS)
    W, H = crop.size
    yy, xx = np.mgrid[0:H, 0:W]
    a = 1.0 - (np.abs((xx + 0.5) / W - 0.5) / 0.5 + np.abs((yy + 0.5) / H - 0.5) / 0.5)
    al = np.clip(a * (W / 2.0) / 1.3 + 0.12, 0, 1)
    gold = Image.fromarray(np.dstack([np.array(crop), (al * 255).astype(np.uint8)]), "RGBA")
    gold.save(os.path.join(OUT, "hall_floor_gold.png"))
    made.append(("hall_floor_gold", gold))

    # 확인용 — 어두운 바탕에 타일을 바둑판으로 깔아 봅니다
    cell = 64
    prev = Image.new("RGBA", (cell * 6, 32 * 6 + 8), (26, 24, 22, 255))
    for j in range(5):
        for i in range(5):
            t = made[0][1] if (i + j) % 2 else made[1][1]
            prev.alpha_composite(t, (i * cell, j * 32))
    for k, (name, img) in enumerate(made):
        prev.alpha_composite(img, (k * 80, 4))
        img.save(os.path.join(DBG, name + ".png"))
    prev.save(os.path.join(DBG, "_floor_preview.png"))
    print("확인:", os.path.join(DBG, "_floor_preview.png"))


if __name__ == "__main__":
    main()
