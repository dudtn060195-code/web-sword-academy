'use strict';

/* ------------------------------------------------------------------
 * Step 6 — 퀘스트 규칙 (서버 판정)
 *
 * 전투(lib/battle-engine.js)와 같은 방식으로, 판정은 전부 여기서 하고
 * server.js와 브라우저는 결과만 주고받습니다.
 *
 * 상태(state) 하나 = 캐릭터가 들고 있는 퀘스트 장부
 *   { active: { 'q-aura': { progress: 0, acceptedAt } },
 *     done:   { 'q-aura': { at } } }
 * 이 모양 그대로 lib/store/base.js가 캐릭터에 저장하고,
 * 새로고침·서버 재시작 뒤에도 그대로 이어집니다.
 *
 * 퀘스트 하나의 상태
 *   'locked'    선행 퀘스트를 아직 끝내지 못함 (수락 불가)
 *   'available' 아직 받지 않음 → NPC에 '!' 표시
 *   'active'    진행 중          → NPC에 회색 '?' 표시
 *   'ready'     목표 달성, 보고만 하면 됨 → NPC에 '?' 표시
 *   'done'      보상까지 받음
 *
 * 서버가 막는 것 (테스트로 확인)
 *   · 이미 받은 퀘스트를 또 받기 (already-active / already-done)
 *   · 선행 퀘스트 없이 받기 (locked)
 *   · 목표를 채우지 않고 완료 요청 (not-done)
 *   · 받지 않은 퀘스트 완료 요청 (not-active)
 *   · 완료한 퀘스트의 보상 다시 받기 (already-done)
 * ------------------------------------------------------------------ */

const { QUESTS, QUEST_ORDER, NPCS, npcsForMap, npcOf, questMarksFor, ELEMENTS, STORY } = require('../public/config.js');
const storyEngine = require('./story-engine.js');

const MAX_ENTRIES = 60;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function clone(value) {
  return value == null ? null : JSON.parse(JSON.stringify(value));
}

function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 저장 파일·클라이언트에서 온 아무 모양이든 안전한 장부로 정리합니다. */
function normalize(raw) {
  const out = { active: {}, done: {} };
  const src = raw && typeof raw === 'object' ? raw : {};
  const active = src.active && typeof src.active === 'object' ? src.active : {};
  const done = src.done && typeof src.done === 'object' ? src.done : {};

  let n = 0;
  for (const [id, entry] of Object.entries(done)) {
    if (n >= MAX_ENTRIES) break;
    if (!ID_RE.test(id) || !QUESTS[id]) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    out.done[id] = { at: count(e.at) };
    n += 1;
  }
  n = 0;
  for (const [id, entry] of Object.entries(active)) {
    if (n >= MAX_ENTRIES) break;
    if (!ID_RE.test(id) || !QUESTS[id] || out.done[id]) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    const target = goalCount(QUESTS[id]);
    out.active[id] = {
      progress: Math.min(target, count(e.progress)),
      acceptedAt: count(e.acceptedAt)
    };
    n += 1;
  }
  return out;
}

function questOf(id) {
  return QUESTS[id] || null;
}

/** 이 퀘스트의 목표 수치 */
function goalCount(quest) {
  const q = quest || {};
  return Math.max(1, Math.floor(Number(q.goal && q.goal.count) || 1));
}

/** 선행 퀘스트를 모두 끝냈는가 */
function prerequisitesMet(state, quest, ctx) {
  const need = Array.isArray(quest && quest.require) ? quest.require : [];
  if (!need.every((id) => !!(state.done && state.done[id]))) return false;
  return storyPrerequisitesMet(quest, ctx);
}

/**
 * 2026-11-29 — 이야기(메인 장면)·레벨 조건.
 *   quest.storyRequire : 먼저 마쳐야 하는 메인 장면 id 목록
 *   quest.minLevel     : 이 레벨이 되어야 수락할 수 있음
 * ctx = { level, story } — 서버가 접속자 정보로 채워 넘깁니다(없으면 조건을 걸지 않습니다).
 */
function storyPrerequisitesMet(quest, ctx) {
  const need = Array.isArray(quest && quest.storyRequire) ? quest.storyRequire : [];
  if (need.length) {
    const done = (ctx && ctx.story && ctx.story.done) || {};
    if (!need.every((id) => !!done[id])) return false;
  }
  const min = Math.floor(Number(quest && quest.minLevel) || 0);
  if (min > 0) {
    const level = Math.floor(Number(ctx && ctx.level) || 0);
    if (level > 0 && level < min) return false;
  }
  return true;
}

/** 퀘스트 하나의 상태 — 'locked' | 'available' | 'active' | 'ready' | 'done' */
function stateOf(state, id, ctx) {
  const quest = questOf(id);
  if (!quest || !state) return 'locked';
  if (state.done && state.done[id]) return 'done';
  const entry = state.active && state.active[id];
  if (entry) {
    return entry.progress >= goalCount(quest) ? 'ready' : 'active';
  }
  return prerequisitesMet(state, quest, ctx) ? 'available' : 'locked';
}

/** 아직 못 받는 까닭 — 화면에 적어 줄 한 줄 (없으면 '') */
function lockedReason(quest, ctx) {
  const need = Array.isArray(quest && quest.require) ? quest.require : [];
  const missingQuest = need.filter((id) => !!(QUESTS[id])).length > 0;   // 선행 퀘스트가 남았는지
  const storyNeed = Array.isArray(quest && quest.storyRequire) ? quest.storyRequire : [];
  const doneStory = (ctx && ctx.story && ctx.story.done) || {};
  const missingStory = storyNeed.filter((id) => !doneStory[id]);
  const min = Math.floor(Number(quest && quest.minLevel) || 0);
  const level = Math.floor(Number(ctx && ctx.level) || 0);
  if (missingStory.length) {
    const scene = STORY ? STORY[missingStory[0]] : null;
    return scene ? '먼저 「' + scene.title + '」을(를) 마쳐야 합니다.' : '아직 때가 아닙니다.';
  }
  if (min > 0 && level > 0 && level < min) return 'Lv.' + min + '이(가) 되면 받을 수 있습니다.';
  if (missingQuest) return '먼저 앞의 부탁을 마쳐야 합니다.';
  return '';
}

function progressOf(state, id) {
  const entry = state && state.active ? state.active[id] : null;
  return entry ? count(entry.progress) : 0;
}

/* ─────────────────────── 수락 ─────────────────────── */

/**
 * 수락. 성공하면 { ok: true, quest, entry }.
 * 실패 사유: unknown-quest / already-active / already-done / locked
 */
function accept(state, id, now, ctx) {
  const quest = questOf(id);
  if (!quest) return { ok: false, reason: 'unknown-quest', id };
  const st = stateOf(state, id, ctx);
  if (st === 'active' || st === 'ready') return { ok: false, reason: 'already-active', id, state: st };
  if (st === 'done') return { ok: false, reason: 'already-done', id };
  if (st === 'locked') return { ok: false, reason: 'locked', id, require: quest.require || [] };

  const entry = { progress: 0, acceptedAt: now || Date.now() };
  state.active[id] = entry;
  return { ok: true, quest: clone(quest), entry: clone(entry) };
}

/* ─────────────────────── 진행 ─────────────────────── */

/**
 * 목표를 채우는 사건 하나를 반영합니다.
 *   { type: 'aura' }                    오러 선택
 *   { type: 'kill', map: 'plains' }     그 지역에서 전투 승리
 * 반환: { changed: [{id, title, progress, count, ready}], readyNow: [...] }
 * (이미 'ready'였던 퀘스트는 changed에 넣지 않습니다 — 카운트가 넘치지 않게.)
 */
function track(state, event) {
  const ev = event && typeof event === 'object' ? event : {};
  const changed = [];
  const readyNow = [];
  if (!state || !state.active) return { changed, readyNow };

  for (const [id, entry] of Object.entries(state.active)) {
    const quest = questOf(id);
    if (!quest) continue;
    const goal = quest.goal || {};
    if (!matchesEvent(quest, ev)) continue;

    const target = goalCount(quest);
    const before = count(entry.progress);
    if (before >= target) continue;                 // 이미 다 채움
    const next = Math.min(target, before + 1);
    entry.progress = next;
    changed.push({ id, title: quest.title, progress: next, count: target, ready: next >= target });
    if (next >= target) readyNow.push(id);
  }
  return { changed, readyNow };
}

function matchesEvent(quest, ev) {
  const goal = quest.goal || {};
  if (goal.kind === 'aura') return ev.type === 'aura';
  if (goal.kind === 'kill') {
    if (ev.type !== 'kill') return false;
    return !goal.map || goal.map === ev.map;
  }
  return false;
}

/* ─────────────────────── 완료 ─────────────────────── */

/**
 * 완료 보고. 목표를 채웠을 때만 보상을 줍니다.
 * 성공: { ok: true, quest, rewardExp, progress }
 * 실패: unknown-quest / not-active / not-done / already-done
 */
function complete(state, id, now, ctx) {
  const quest = questOf(id);
  if (!quest) return { ok: false, reason: 'unknown-quest', id };
  const st = stateOf(state, id, ctx);
  if (st === 'done') return { ok: false, reason: 'already-done', id };
  if (st === 'available' || st === 'locked') return { ok: false, reason: 'not-active', id, state: st };
  if (st === 'active') {
    return {
      ok: false, reason: 'not-done', id,
      progress: progressOf(state, id),
      count: goalCount(quest)
    };
  }

  delete state.active[id];
  state.done[id] = { at: now || Date.now() };
  return {
    ok: true,
    quest: clone(quest),
    rewardExp: Math.max(0, Math.floor(Number(quest.rewardExp) || 0)),
    title: quest.title
  };
}

/* ─────────────────────── 화면에 보여줄 장부 ─────────────────────── */

/** 진행 중 퀘스트 한 줄 */
function activeEntry(state, id, ctx) {
  const quest = questOf(id);
  if (!quest) return null;
  const target = goalCount(quest);
  const progress = Math.min(target, progressOf(state, id));
  const npc = npcOf(npcMapOf(quest), quest.npc);
  return {
    id,
    title: quest.title,
    summary: quest.summary,
    goalText: quest.goalText,
    progress,
    count: target,
    rewardExp: quest.rewardExp || 0,
    ready: progress >= target,
    state: stateOf(state, id, ctx),
    npcId: quest.npc,
    npcName: npc ? npc.name : ''
  };
}

/**
 * 퀘스트를 주는 NPC가 어느 지역에 있는지 (지금은 모두 마을).
 * 나중에 다른 지역 NPC가 퀘스트를 주면 NPCS에서 찾아 씁니다.
 */
function npcMapOf(quest) {
  return mapOfNpc(quest && quest.npc);
}

function mapOfNpc(npcId) {
  for (const mapId of Object.keys(NPCS)) {
    if (npcsForMap(mapId).some((n) => n.id === npcId)) return mapId;
  }
  return 'village';
}

/** HUD·대화창이 함께 쓰는 퀘스트 장부 (개인용 — 접속자에게만 보냅니다) */
function snapshot(state, ctx) {
  const active = [];
  for (const id of QUEST_ORDER) {
    if (!state || !state.active || !state.active[id]) continue;
    const row = activeEntry(state, id, ctx);
    if (row) active.push(row);
  }
  const done = [];
  for (const id of QUEST_ORDER) {
    if (!state || !state.done || !state.done[id]) continue;
    const quest = questOf(id);
    done.push({ id, title: quest.title, at: count(state.done[id].at), order: quest.order });
  }
  return {
    active,
    done,
    counts: { active: active.length, ready: active.filter((q) => q.ready).length, done: done.length },
    total: QUEST_ORDER.length
  };
}

/** NPC 머리 위 표시 — 사이 퀘스트(Step 6)와 메인 장면(Step 7)을 함께 봅니다.
 * level을 주면 minLevel이 안 된 퀘스트는 '!'를 달지 않습니다. */
function marksOf(state, mapId, storyState, level) {
  const ctx = { level, story: storyState };
  const questMarks = questMarksFor(mapId, (id) => stateOf(state, id, ctx));
  const storyMarks = storyState ? storyEngine.marksOf(storyState, mapId, level) : {};
  const rank = { ready: 3, accept: 2, progress: 1 };
  const out = Object.assign({}, questMarks);
  for (const [npcId, kind] of Object.entries(storyMarks)) {
    if (!out[npcId] || (rank[kind] || 0) > (rank[out[npcId]] || 0)) out[npcId] = kind;
  }
  return out;
}

/* ─────────────────────── 대화창 내용 ─────────────────────── */

function lineList(value) {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter((t) => typeof t === 'string' && t);
}

/**
 * NPC 한 명의 대화창 내용을 만듭니다. (서버가 문장을 만들어 보냅니다)
 * opts: { element }  — 내가 고른 오러(교관 대사에 씀)
 *       { story }    — 스토리 장부 (Step 7, 없으면 장면 줄을 넣지 않습니다)
 *       { level }    — 지금 레벨 (minLevel 조건에 씀)
 */
function dialogFor(state, npc, opts) {
  const o = opts || {};
  if (!npc) return null;
  const ctx = { level: o.level, story: o.story };

  const questRows = [];
  for (const id of (npc.quests || [])) {
    const quest = questOf(id);
    if (!quest) continue;
    const st = stateOf(state, id, ctx);
    /* 2026-12-01 — 피드백 14번: 선행 조건이 안 된 퀘스트는 목록에 아예 올리지 않습니다.
     * (받을 수 있게 될 때 NPC 머리 위 '!'와 함께 처음 나타납니다) */
    if (st === 'locked') continue;
    const target = goalCount(quest);
    const progress = Math.min(target, progressOf(state, id));
    questRows.push({
      id,
      title: quest.title,
      summary: quest.summary,
      goalText: quest.goalText,
      progress,
      count: target,
      rewardExp: quest.rewardExp || 0,
      state: st,
      hint: quest.hint,
      minLevel: quest.minLevel || 0,
      canAccept: st === 'available',
      canComplete: st === 'ready',
      lockedBy: st === 'locked' ? (quest.require || []) : [],
      lockedReason: st === 'locked' ? lockedReason(quest, ctx) : ''
    });
  }

  // Step 7 — 장면 줄은 퀘스트 줄 뒤에 붙습니다 (같은 버튼·같은 모양).
  const storyRows = [];
  for (const row of storyEngine.rowsFor(o.story, npc, ctx)) {
    /* 2026-12-01 — 피드백 14번: 앞 장면을 마치지 않은 장면 줄도 숨깁니다. */
    if (row.state === 'locked') continue;
    storyRows.push({
      id: row.id,
      story: true,
      num: row.num,
      title: row.title,
      summary: row.summary,
      goalText: row.goalText,
      progress: row.progress,
      count: row.count,
      rewardExp: row.rewardExp,
      state: row.state,
      hint: row.hint,
      canAccept: row.state === 'available',
      canComplete: row.state === 'ready',
      lockedBy: row.state === 'locked' ? (row.require || []) : [],
      lockedReason: row.state === 'locked' ? (row.lockedReason || '') : '',
      minLevel: row.minLevel || 0
    });
  }

  const rows = questRows.concat(storyRows);

  let pages = [];
  let tone = 'idle';

  if (npc.kind === 'instructor') {
    /* 2026-12-01 — 피드백 8번: 교관마다 성격에 맞는 말투 (NPCS의 voice).
     * 피드백 7번: 한 번 전직하면 다른 오러로 바꿀 수 없으므로 그 안내도 함께 합니다. */
    const voice = npc.voice || {};
    const mine = o.element && ELEMENTS[o.element] ? o.element : null;
    if (!mine) {
      pages = lineList(voice.greet);
      if (!pages.length) pages = ['검을 든 자여, 어서 오게.', '네 안의 오러를 깨우면 검에 네 가지 힘 중 하나가 깃드네. 불 · 물 · 대지 · 바람.'];
    } else if (npc.element && mine === npc.element) {
      pages = lineList(voice.mine);
      if (!pages.length) pages = ['네 검에는 ' + ELEMENTS[mine].aura + '가 깃들어 있군.'];
    } else {
      pages = lineList(voice.other);
      if (!pages.length) pages = ['이미 검에 ' + ELEMENTS[mine].aura + '가 깃들었군. 한 번 정한 오러는 바꿀 수 없다.'];
    }
  } else {
    // 대사는 퀘스트 줄만 보고 고릅니다 (장면 대사는 아래에서 따로 합칩니다).
    const ready = questRows.find((r) => r.state === 'ready');
    const available = questRows.find((r) => r.state === 'available');
    const active = questRows.find((r) => r.state === 'active');
    const done = questRows.filter((r) => r.state === 'done');

    if (ready) {
      const quest = questOf(ready.id);
      pages = lineList(quest.readyText);
      tone = 'ready';
    } else if (available) {
      pages = lineList(questOf(available.id).intro);
      tone = 'accept';
    } else if (active) {
      const quest = questOf(active.id);
      pages = [active.progress > 0 ? '아직이다. 진행은 ' + active.progress + '/' + active.count + '이네.' : quest.hint];
      pages.push(active.progress > 0 ? quest.hint : '다 채우고 다시 오게.');
      tone = 'progress';
    } else if (done.length) {
      // 마지막으로 끝낸 퀘스트의 마무리 대사
      const lastDone = done[done.length - 1];
      const lastQuest = questOf(lastDone.id);
      const lastText = lineList(lastQuest && lastQuest.doneText);
      pages = lastText.length ? lastText : ['자네 덕분에 마을이 좀 놓였네. 고맙네.'];
      tone = 'done';
    } else {
      pages = lineList(npc.idleLines);
      if (!pages.length) pages = ['...'];
    }
  }

  /* Step 7 — 이 NPC가 맡은 스토리 장면이 있으면, 더 급한 쪽의 대사를 씁니다.
   * (보고할 것 ready > 받을 것 accept > 진행 중 progress > 끝낸 이야기 done)
   * 같은 급이면 이야기(장면) 대사를 먼저 보여 줍니다. */
  const storyTalk = storyEngine.pagesFor(o.story, npc, ctx);
  const TONE_RANK = { ready: 4, accept: 3, progress: 2, done: 1, idle: 0 };
  if (storyTalk && (TONE_RANK[storyTalk.tone] || 0) >= (TONE_RANK[tone] || 0)) {
    pages = storyTalk.pages;
    tone = storyTalk.tone;
  }

  return {
    npcId: npc.id,
    name: npc.name,
    kind: npc.kind || 'quest',
    tone,
    pages: pages.length ? pages : ['...'],
    quests: rows,
    marks: marksOf(state, mapOfNpc(npc.id), o.story, o.level),
    openJob: npc.kind === 'instructor',
    openShop: npc.kind === 'shop',      // 2026-12-01 — 상점 열기 단추 (피드백 5번)
    portrait: npc.portrait || null,
    element: o.element && ELEMENTS[o.element] ? o.element : null
  };
}

module.exports = {
  normalize,
  stateOf,
  progressOf,
  goalCount,
  prerequisitesMet,
  storyPrerequisitesMet,
  lockedReason,
  accept,
  track,
  complete,
  snapshot,
  activeEntry,
  marksOf,
  npcMapOf,
  dialogFor
};
