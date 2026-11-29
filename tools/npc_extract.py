#!/usr/bin/env python3
"""영무 님이 보내준 NPC 도트 시트 2장 → 투명 PNG 21장 + 교관 일러스트 초상화 4장.

  1) 4대 오러 교관 2등신 도트 (가론 · 세라피나 · 진 · 레온)
  2) 마을·제국·아카데미 일반 NPC 17명 (교장 + 16명)

흰 배경(바깥 + 다리 사이처럼 닫힌 구멍)을 투명으로 지우고, 게임 화면 크기로 줄여
public/assets/tileset-hd/npcs/ 에 저장합니다.

  python3 tools/npc_extract.py
  python3 tools/npc_extract.py --check   # 확인용 격자 그림만 (저장 안 함)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATT = "/workspace/attachments/2026-11-29"
OUT = os.path.join(ROOT, "public", "assets", "tileset-hd", "npcs")
PREVIEW = os.path.join(ROOT, "preview")

INSTRUCTORS = {
    "src": os.path.join(ATT, "9E49F0B0-E9BF-432F-AACD-CD7E204FA780-e673fb20c2f64dd1a953fc142ad1afaa.jpg"),
    "out_h": 62,
    "names": ["npc_garon", "npc_seraphina", "npc_jin", "npc_leon"],
}
NPCS = {
    "src": os.path.join(ATT, "6BC5C24D-F5E2-4A3E-AFC7-BE67706DC647-91dd15fa7eb445ad9c0da94d54fd54ed.jpg"),
    "out_h": 54,
    "names": [
        # 1줄 7명
        "npc_villager_woman", "npc_boy", "npc_girl", "npc_youngman",
        "npc_elder", "npc_granny", "npc_principal",
        # 2줄 5명
        "npc_knight", "npc_gatekeeper", "npc_beast_lion", "npc_beast_wolf", "npc_beast_rabbit",
        # 3줄 5명
        "npc_merchant", "npc_blacksmith", "npc_innkeeper", "npc_scholar", "npc_priest",
    ],
}

PORTRAITS = {
    "src": os.path.join(ATT, "image_20261129153912_9e85b03c599669db9654645fe63eec8a-f1fc836b01de464d9dfdf149f15ad6f4.jpg"),
    # 2×2 4분할 — 좌상 가론 · 우상 세라피나 · 좌하 진 · 우하 레온
    "names": [("portrait_garon", 0, 0), ("portrait_seraphina", 1, 0),
              ("portrait_jin", 0, 1), ("portrait_leon", 1, 1)],
    "out_w": 220,
}

BG_MIN = 242          # 이보다 밝고 색이 고르면 배경 후보
DARK = 96             # 구멍 둘레를 '검은 테두리'로 볼 밝기
HOLE_MIN = 40         # 이보다 큰 닫힌 흰 덩어리만 구멍으로 봅니다


def near_white(a):
    mn = a[:, :, :3].min(axis=2)
    mx = a[:, :, :3].max(axis=2)
    return (mn >= BG_MIN) & ((mx - mn) <= 10)


def sprite_boxes(path):
    """시트에서 캐릭터 자리를 찾습니다 (연결 성분 → 줄·칸 순서)."""
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    fg = ~near_white(a)
    fg = ndimage.binary_opening(fg, structure=np.ones((3, 3)))
    lab, n = ndimage.label(fg)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    boxes = ndimage.find_objects(lab)
    comps = []
    for sl, sz in zip(boxes, sizes):
        if sz < 200:
            continue
        comps.append([sl[1].start, sl[0].start, sl[1].stop, sl[0].stop])
    # 줄 묶기 — 위에서부터 120px 안쪽이면 같은 줄
    comps.sort(key=lambda c: ((c[1] + c[3]) // 2, c[0]))
    rows = []
    for c in comps:
        cy = (c[1] + c[3]) / 2
        for row in rows:
            if abs(row["cy"] - cy) < 110:
                row["items"].append(c)
                row["cy"] = float(np.mean([(i[1] + i[3]) / 2 for i in row["items"]]))
                break
        else:
            rows.append({"cy": cy, "items": [c]})
    out = []
    for row in rows:
        out.extend(sorted(row["items"], key=lambda c: c[0]))
    return out


def clean_alpha(rgb, box):
    """크롭 한 장 — 바깥 흰 배경 + 닫힌 흰 구멍(다리 사이 등)을 투명으로."""
    x0, y0, x1, y1 = box
    pad = 4
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(rgb.shape[1], x1 + pad), min(rgb.shape[0], y1 + pad)
    crop = rgb[y0:y1, x0:x1].astype(np.int16)
    h, w = crop.shape[:2]
    white = near_white(crop)

    # 1) 테두리에서 이어진 흰색 = 바깥 배경
    lab, n = ndimage.label(white)
    edge = set()
    edge.update(lab[0, :].tolist())
    edge.update(lab[-1, :].tolist())
    edge.update(lab[:, 0].tolist())
    edge.update(lab[:, -1].tolist())
    edge.discard(0)
    outer = np.isin(lab, list(edge))
    alpha = np.where(outer, 0, 255).astype(np.uint8)

    # 2) 닫힌 흰 덩어리 — 둘레가 검은 테두리면 구멍(다리 사이·팔 사이)
    luma = crop[:, :, :3].mean(axis=2)
    dark = luma < DARK
    inside = white & ~outer
    lab2, n2 = ndimage.label(inside)
    holes = 0
    for i in range(1, n2 + 1):
        comp = lab2 == i
        area = int(comp.sum())
        if area < HOLE_MIN:
            continue
        ring = ndimage.binary_dilation(comp, np.ones((3, 3))) & ~comp
        ring_px = int(ring.sum())
        if ring_px == 0:
            continue
        dark_ratio = float((ring & dark).sum()) / ring_px
        if dark_ratio >= 0.55:
            alpha[comp] = 0
            holes += 1

    # 3) 옅은 흰 테두리(JPEG 잔재) — 투명한 곳에 붙은 아주 밝은 픽셀
    near_t = ndimage.binary_dilation(alpha == 0, np.ones((3, 3)))
    fringe = near_t & (alpha > 0) & (luma >= 236)
    alpha[fringe] = 0

    return crop.astype(np.uint8), alpha, holes


def resize_rgba(rgb, alpha, out_h):
    """알파를 곱한 상태로 줄여 어두운 테두리가 끼지 않게 합니다."""
    h, w = alpha.shape
    out_w = max(1, int(round(w * out_h / h)))
    a = alpha.astype(np.float32) / 255.0
    prem = rgb.astype(np.float32) * a[:, :, None]
    im_p = Image.fromarray(np.clip(prem, 0, 255).astype(np.uint8), "RGB").resize((out_w, out_h), Image.LANCZOS)
    im_a = Image.fromarray(alpha, "L").resize((out_w, out_h), Image.LANCZOS)
    p = np.asarray(im_p).astype(np.float32)
    aa = np.asarray(im_a).astype(np.float32) / 255.0
    rgb_out = np.where(aa[:, :, None] > 0.004, p / np.maximum(aa[:, :, None], 0.004), 0)
    a_out = (aa * 255.0)
    a_out[a_out < 26] = 0                      # 옅은 잔재는 지웁니다
    out = np.dstack([np.clip(rgb_out, 0, 255), a_out]).astype(np.uint8)
    # 아래·오른쪽 빈 여백 정리
    ys, xs = np.where(out[:, :, 3] > 0)
    if len(ys):
        out = out[0:ys.max() + 1, 0:xs.max() + 1]
    return Image.fromarray(out, "RGBA")


def make_sheet(spec, out_dir, check):
    rgb = np.asarray(Image.open(spec["src"]).convert("RGB"))
    boxes = sprite_boxes(spec["src"])
    names = spec["names"]
    assert len(boxes) == len(names), "%s: 자리 %d개 vs 이름 %d개" % (spec["src"], len(boxes), len(names))
    tiles = []
    holes_total = 0
    for box, name in zip(boxes, names):
        crop, alpha, holes = clean_alpha(rgb, box)
        holes_total += holes
        img = resize_rgba(crop, alpha, spec["out_h"])
        tiles.append((name, img))
        if not check:
            img.save(os.path.join(out_dir, name + ".png"))
        print("  %-20s %3dx%-3d → %2dx%-2d  구멍 %d" % (name, crop.shape[1], crop.shape[0], img.width, img.height, holes))
    # 확인용 — 체크무늬 위에 3배로 늘어놓기
    z = 3
    pad = 10
    tw = max(t.width for _, t in tiles) * z + pad
    th = max(t.height for _, t in tiles) * z + pad
    sheet = Image.new("RGBA", (tw * len(tiles), th + 18), (32, 32, 36, 255))
    dr = ImageDraw.Draw(sheet)
    for i in range(0, sheet.width, 8):
        for j in range(0, sheet.height, 8):
            if (i // 8 + j // 8) % 2 == 0:
                dr.rectangle([i, j, i + 7, j + 7], fill=(70, 120, 70, 255))
    for i, (name, t) in enumerate(tiles):
        big = t.resize((t.width * z, t.height * z), Image.NEAREST)
        sheet.alpha_composite(big, (i * tw + pad // 2, 4))
        dr.text((i * tw + 4, sheet.height - 15), name.replace("npc_", ""), fill=(255, 255, 255, 255))
    out = os.path.join(PREVIEW, "npc-sheet-" + os.path.basename(spec["src"])[:8] + ".png")
    if not os.path.isdir(os.path.dirname(out)):
        out = os.path.join("/tmp", os.path.basename(out))
    sheet.save(out)
    print("  → 격자 %s (구멍 %d개)" % (out, holes_total))
    return out


def make_portraits(check):
    im = Image.open(PORTRAITS["src"]).convert("RGB")
    w, h = im.size
    hw, hh = w // 2, h // 2
    top_cut = 60          # 원본 왼쪽 위에 찍힌 'AI' 표시를 잘라 냅니다 (네 칸 모두 같은 틀)
    for name, col, row in PORTRAITS["names"]:
        q = im.crop((col * hw, row * hh + top_cut, (col + 1) * hw, (row + 1) * hh))
        out_w = PORTRAITS["out_w"]
        out_h = int(round(q.height * out_w / q.width))
        q = q.resize((out_w, out_h), Image.LANCZOS)
        if not check:
            q.save(os.path.join(OUT, name + ".png"), optimize=True)
        print("  %-20s %dx%d → %dx%d" % (name, hw, hh, q.width, q.height))


def main():
    check = "--check" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    print("[4대 오러 교관]")
    a = make_sheet(INSTRUCTORS, OUT, check)
    print("[일반 NPC 17명]")
    b = make_sheet(NPCS, OUT, check)
    print("[교관 초상화 4장]")
    make_portraits(check)
    print("확인 그림:", a, b)


if __name__ == "__main__":
    main()
