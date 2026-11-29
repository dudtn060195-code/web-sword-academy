#!/usr/bin/env python3
"""config.js의 NPC · 퀘스트 · 스토리 블록을 2026-11-29 확정 내용으로 바꿔 끼웁니다."""
import io
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = os.path.join(ROOT, "public", "config.js")
TMP = os.path.join(ROOT, "tmp")

src = io.open(CFG, encoding="utf-8").read()


def read(name):
    return io.open(os.path.join(TMP, name), encoding="utf-8").read().rstrip() + "\n"


def cut(text, start_marker, end_marker, new_text):
    i = text.index(start_marker)
    j = text.index(end_marker, i)
    return text[:i] + new_text + "\n" + text[j:]


# 1) NPC — 예전 'Step 6 — 마을 NPC' 머리말부터 QUESTS 앞까지
src = cut(src, "const NPCS = {", "const QUESTS = {", read("config-npcs.js"))
# 2) 사이 퀘스트 — QUESTS부터 QUEST_ORDER 앞까지
src = cut(src, "const QUESTS = {", "const QUEST_ORDER", read("config-quests.js"))
# 3) 메인 이야기 — STORY부터 STORY_ORDER 앞까지 (STORY_CHAPTERS 포함)
src = cut(src, "const STORY = {", "const STORY_ORDER", read("config-story.js"))

io.open(CFG, "w", encoding="utf-8").write(src)
print("config.js 갱신 — %d줄" % len(src.splitlines()))
