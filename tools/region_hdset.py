#!/usr/bin/env python3
"""전 지역 타일셋(manifest-regions.json)을 public/hdset.js에 합칩니다.

tools/region_build.py가 남긴 목록을 표시 주석 사이의 '전 지역' 묶음으로 끼워 넣습니다
(여러 번 돌려도 결과가 같습니다).

  python3 tools/region_build.py && python3 tools/region_hdset.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
HD = os.path.join(ROOT, "public", "hdset.js")
MAN = os.path.join(ROOT, "public", "assets", "tileset-hd", "manifest-regions.json")

BEGIN = "  /* ── 전 지역 전용 타일셋(2026-12-01 (2) 영무 님 시트 11장) — tools/region_build.py ──\n" \
        "   * 용암·빙하·잔해·늪지·협곡·항구·루미나와 대화창 UI 그림입니다. 바닥(floor·mud·snow)은\n" \
        "   * 가운데만 잘라 낸 결 패치로, 나머지는 hd_ 소품으로 씁니다. */"
END = "  /* ── 전 지역 타일셋 목록 끝 ── */"


def main():
    with open(MAN) as fp:
        man = json.load(fp)
    with open(HD) as fp:
        text = fp.read()

    if BEGIN in text:
        head = text[:text.index(BEGIN)]
        tail = text[text.index(END) + len(END):]
        text = head + tail

    lines = [BEGIN]
    for name in sorted(man):
        m = man[name]
        lines.append("  %s: { src: %s, w: %d, h: %d, ax: %s, label: %s }," % (
            json.dumps(name), json.dumps(m["src"]), m["w"], m["h"],
            json.dumps(m["ax"]), json.dumps(m["label"], ensure_ascii=False)))
    lines.append(END)
    block = "\n".join(lines)

    close = text.rindex("};")
    text = text[:close] + block + "\n" + text[close:]
    with open(HD, "w") as fp:
        fp.write(text)
    print("hdset.js ← 전 지역 그림 %d개" % len(man))


if __name__ == "__main__":
    main()
