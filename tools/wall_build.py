#!/usr/bin/env python3
"""2026-11-29 — 벽 패널 조각(_raw/map.json)을 게임 그림으로 정리합니다.

  · 필요한 20조각만 골라 이름을 붙이고(좌향 L / 우향 R · 테마 5종 · 끝기둥판 _p),
    게임에서 쓰는 크기로 줄여 public/assets/tileset-hd/indoor/walls/*.png 로 저장합니다.
  · 조각마다 '밑변 왼쪽 끝 y(by) · 밑변 기울기(bw) · 세로 높이(fh)'를 다시 재어
    manifest.json과 hdset.js에 함께 적습니다 — 벽을 이어 붙일 때 쓰는 값입니다.

  python3 tools/wall_extract.py && python3 tools/wall_build.py && python3 tools/indoor_hdset.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import wall_extract as E  # noqa: E402

OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "walls")
RAW = os.path.join(OUT, "_raw")
HD = os.path.join(ROOT, "public", "hdset.js")

BEGIN = "  /* ── 실내 벽 패널(좌향·우향) — tools/wall_build.py가 만든 목록 ── */"
END = "  /* ── 실내 벽 패널 목록 끝 ── */"

# (조각, 이름, 긴 변 px, 설명)  — 벽을 이어 붙일 때 쓰는 값이라 240px면 충분합니다
PIECES = [
    # ── 좌향(`/`) — 왼쪽 위 북서쪽 벽 ──
    ("w3_02", "wall_l_house", 240, "민가 벽(크림 회벽+나무 널판) 좌향"),
    ("w3_01", "wall_l_timber", 240, "여관 벽(반목조 돌벽) 좌향"),
    ("w3_03", "wall_l_brick", 240, "여관 벽(붉은 벽돌) 좌향"),
    ("w3_04", "wall_l_stone", 240, "도서관 벽(문장 석재) 좌향"),
    ("w3_05", "wall_l_academy", 240, "아카데미 벽(파랑·금빛 석재) 좌향"),
    ("w1_03", "wall_l_house_p", 240, "민가 벽·끝기둥판 좌향"),
    ("w1_02", "wall_l_timber_p", 240, "여관 반목조 벽·끝기둥판 좌향"),
    ("w1_01", "wall_l_brick_p", 240, "여관 벽돌 벽·끝기둥판 좌향"),
    ("w1_04", "wall_l_stone_p", 260, "도서관 석재 벽·끝기둥판 좌향"),
    ("w1_05", "wall_l_academy_p", 240, "아카데미 석재 벽·끝기둥판 좌향"),
    # ── 우향(`\\`) — 오른쪽 위 북동쪽 벽 ──
    ("w4_01", "wall_r_house", 240, "민가 벽(크림 회벽+나무 널판) 우향"),
    ("w4_02", "wall_r_timber", 240, "여관 벽(반목조 돌벽) 우향"),
    ("w4_03", "wall_r_brick", 240, "여관 벽(붉은 벽돌) 우향"),
    ("w4_05", "wall_r_stone", 240, "도서관 벽(문장 석재) 우향"),
    ("w4_04", "wall_r_academy", 240, "아카데미 벽(파랑·금빛 석재) 우향"),
    ("w2_01", "wall_r_house_p", 240, "민가 벽·끝기둥판 우향"),
    ("w2_02", "wall_r_timber_p", 240, "여관 반목조 벽·끝기둥판 우향"),
    ("w2_03", "wall_r_brick_p", 240, "여관 벽돌 벽·끝기둥판 우향"),
    ("w2_05", "wall_r_stone_p", 260, "도서관 석재 벽·끝기둥판 우향"),
    ("w2_04", "wall_r_academy_p", 240, "아카데미 석재 벽·끝기둥판 우향"),
]


def fit(im, long_side):
    w, h = im.size
    k = float(long_side) / max(w, h)
    return im.resize((max(1, int(round(w * k))), max(1, int(round(h * k)))), Image.LANCZOS)


def end_face_width(im, direction):
    """조각 끝에 그려진 '벽 단면'(어두운 세로 띠)의 폭을 잽니다.

    이 띠는 벽이 끊긴 자리(방 모서리)에만 있어야 하는데, 조각을 그대로 이어 붙이면
    이음매마다 이 띠가 되풀이되어 벽이 툭툭 끊긴 것처럼 보입니다.
    그래서 이어 붙이는 조각은 이 띠를 잘라 내고, 방 모서리에만 온전한 조각을 씨웁니다.
    (플라스터 면의 밝기가 띠 안쪽에서 확 밝아지는 자리를 찾습니다.)
    """
    a = np.asarray(im).astype(float)
    alpha = a[:, :, 3]
    ys = np.where(alpha > 200)[0]
    y0, y1 = ys.min(), ys.max()
    hgt = y1 - y0
    rows = range(int(y0 + 0.30 * hgt), int(y0 + 0.55 * hgt))
    w = a.shape[1]
    prof = []
    for x in range(w):
        col = [a[y, x, :3].mean() for y in rows if alpha[y, x] > 200]
        prof.append(float(np.mean(col)) if col else np.nan)
    prof = np.asarray(prof)
    d = np.abs(np.diff(prof))
    span = min(60, w - 2)
    if direction == "L":
        i = int(np.nanargmax(d[:span])) + 1
    else:
        i = int(np.nanargmax(d[w - span:])) + (w - span) + 1
        i = w - i                      # 오른쪽 끝에서 잰 폭
    return max(6, min(46, i + 2))


def main():
    with open(os.path.join(RAW, "map.json")) as fp:
        raw = {m["id"]: m for m in json.load(fp)}

    manifest = {}
    items = []
    for rid, name, size, label in PIECES:
        m = raw[rid]
        im = Image.open(os.path.join(RAW, m["file"])).convert("RGBA")
        # 비율은 그대로 두고 긴 변만 줄입니다(밑변 기울기는 그대로 남습니다)
        im = fit(im, size)
        im.save(os.path.join(OUT, name + ".png"))
        # 줄인 그림에서 기울기·높이를 다시 잽니다
        geo = E.edge_lines(np.asarray(im))
        if geo is None:
            raise SystemExit("기울기를 재지 못했습니다: " + name)
        # 윗변(x=0) y — 윗변은 끝까지 곧아서 이 선을 기준으로 벽 천장 높이를 맞춥니다.
        # (아래 끝 모서리는 그림에서 비스듬히 깎여 있어 기준으로 쓰면 벽이 뜹니다)
        a = np.asarray(im)[:, :, 3] > 170
        xs, tops, bots = [], [], []
        lo = geo["x0"] + int((geo["x1"] - geo["x0"]) * 0.22)
        hi = geo["x0"] + int((geo["x1"] - geo["x0"]) * 0.78)
        for x in range(lo, hi + 1):
            ys = np.where(a[:, x])[0]
            if len(ys):
                xs.append(x)
                tops.append(int(ys.min()))
                bots.append(int(ys.max()))
        slope, icept = np.polyfit(np.asarray(xs, float), np.asarray(tops, float), 1)
        ty = float(icept)                     # x=0 일 때 윗변 y
        fh = float(np.median(np.asarray(bots, float) - np.asarray(tops, float)))
        bw = float(-slope)                    # 오른쪽으로 갈수록 올라가면 +
        # 이어 붙이는 조각은 끝의 '벽 단면' 띠를 잘라 냅니다(모서리 조각 _p는 온전히)
        side = "L" if name.startswith("wall_l") else "R"
        # 끝의 '벽 단면' 띠 폭 — 재어 둔 값이 들쭉날쭉할 때가 있어 폭의 14~22% 안으로 묶습니다
        cut = end_face_width(im, side)
        cut = max(int(round(im.width * 0.14)), min(int(round(im.width * 0.22)), cut))
        cut += 3                                # 단면의 밝은 테두리를 넘겨 자릅니다
        if side == "L":
            sx, sw, tye = cut, im.width - cut, ty - bw * cut
        else:
            sx, sw, tye = 0, im.width - cut, ty
        manifest[name] = {
            "src": "assets/tileset-hd/indoor/walls/%s.png" % name,
            "w": im.width, "h": im.height,
            "bw": round(bw, 4), "ty": round(ty, 2), "fh": round(fh, 2),
            "cut": cut, "sx": sx, "sw": sw, "tye": round(tye, 2),
            "label": label,
        }
        items.append((name, im.copy()))
        print("%-18s %3dx%-4d bw %+0.4f ty %6.1f fh %5.1f cut %2d → sx %2d sw %3d" % (
            name, im.width, im.height, bw, ty, fh, cut, sx, sw))

    with open(os.path.join(OUT, "manifest.json"), "w") as fp:
        json.dump(manifest, fp, indent=1, ensure_ascii=False)

    # ── contact sheet ──
    cols, cell = 5, 260
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell), (58, 62, 68))
    dr = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(items):
        th = im.copy()
        th.thumbnail((cell - 20, cell - 36), Image.LANCZOS)
        cx = (i % cols) * cell + (cell - th.width) // 2
        cy = (i // cols) * cell + (cell - th.height) // 2
        sheet.paste(th, (cx, cy), th)
        dr.text(((i % cols) * cell + 6, (i // cols) * cell + cell - 22), name, fill=(255, 236, 190))
    sheet.save(os.path.join(RAW, "_check.png"))

    # ── hdset.js — 벽 패널 묶음만 갈아 끼웁니다 ──
    with open(HD) as fp:
        text = fp.read()
    if BEGIN in text:
        head = text[:text.index(BEGIN)]
        tail = text[text.index(END) + len(END):]
        text = head + tail
    lines = [BEGIN]
    for name, m in manifest.items():
        lines.append(
            "  %s: { src: %s, w: %d, h: %d, ax: 0.5, bw: %s, ty: %s, tye: %s, fh: %s, sx: %d, sw: %d, label: %s },"
            % (json.dumps(name), json.dumps(m["src"]), m["w"], m["h"],
               json.dumps(m["bw"]), json.dumps(m["ty"]), json.dumps(m["tye"]), json.dumps(m["fh"]),
               m["sx"], m["sw"],
               json.dumps(m["label"], ensure_ascii=False)))
    lines.append(END)
    block = "\n".join(lines)
    close = text.rindex("};")
    text = text[:close] + block + "\n" + text[close:]
    with open(HD, "w") as fp:
        fp.write(text)
    total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT) if n.endswith(".png"))
    print("벽 패널 %d개 · %.0f KB → %s" % (len(manifest), total / 1024.0, os.path.relpath(OUT, ROOT)))


if __name__ == "__main__":
    main()
