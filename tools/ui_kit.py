#!/usr/bin/env python3
"""도트 대화창 UI 시트에서 화면(CSS)에 바로 쓰는 조각을 더 뽑습니다.

  public/assets/tileset-hd/ui/ui_panel_wood.png  대화창 안쪽 마호가니 결(거울 이어 붙임 — 이음매 없음)
  public/assets/tileset-hd/ui/ui_btn.png         선택지 버튼 한 칸(9-slice로 늘려 씀)

  python3 tools/ui_kit.py
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = os.path.join(ROOT, "public", "assets", "tileset-hd", "ui")


def mirrored_tile(src, box, size):
    """가운데 조각을 상하·좌우로 거울 이어 붙여 이음매 없는 타일을 만듭니다."""
    w, h = size
    part = src.crop(box).resize((w, h), Image.LANCZOS)
    quad = Image.new("RGBA", (w * 2, h * 2))
    quad.paste(part, (0, 0))
    quad.paste(part.transpose(Image.FLIP_LEFT_RIGHT), (w, 0))
    quad.paste(part.transpose(Image.FLIP_TOP_BOTTOM), (0, h))
    quad.paste(part.transpose(Image.ROTATE_180), (w, h))
    return quad


def main():
    panel = Image.open(os.path.join(UI, "ui_panel.png")).convert("RGBA")
    wood = mirrored_tile(panel, (320, 150, 576, 330), (256, 180))
    wood.save(os.path.join(UI, "ui_panel_wood.png"), optimize=True)
    print("→ ui_panel_wood.png", wood.size)

    bar = Image.open(os.path.join(UI, "ui_choicebar.png")).convert("RGBA")
    btn = bar.crop((126, 16, 230, 86))
    btn.save(os.path.join(UI, "ui_btn.png"), optimize=True)
    print("→ ui_btn.png", btn.size)


if __name__ == "__main__":
    main()
