'use strict';

/* ------------------------------------------------------------------
 * Step 7 — 스토리 장면 규칙 (서버 판정)
 *
 * 전투(lib/battle-engine.js)·퀘스트(lib/quest-engine.js)와 같은 방식으로,
 * 장면의 수락·진행도·완료 판정은 전부 여기서 하고 server.js와 브라우저는
 * 결과만 주고받습니다.
 *
 * 캐릭터가 들고 다니는 이야기 장부(state)
 *   { active: { 's1': { goals: [1], acceptedAt } },
 *     done:   { 's1': { at } } }
 * goals 배열의 칸 하나가 STORY[id].goals 의 목표 하나입니다(진행 수).
 * 이 모양 그대로 lib/store/base.js가 캐릭터에 저장하고,
 * 새로고침·서버 재시작 뒤에도 그대로 이어집니다.
 *
 * 장면 하나의 상태
 *   'locked'    앞 장면을 아직 마치지 못함 (수락 불가)
 *   'available' 아직 받지 않음 → NPC에 '!' 표시
 *   'active'    진행 중          → NPC에 회색 '?' 표시
 *   'ready'     목표 달성, 보고만 하면 됨 → NPC에 '?' 표시
 *   'done'      장면을 마침
 *
 * 장면 2(늙은 기사)는 영무 님 결정(2026-11-26)으로 삭제되어
 * 1 → 3 → 4 → 5 로 이어집니다. (num 값이 시나리오의 장면 번호)
 * ------------------------------------------------------------------ */

const { STORY, STORY_ORDER, NPCS, npcsForMap, npcOf, chapterOfScene } = require('../public/config.js');

const MAX_ENTRIES = 20;

function clone(value) {
  return value == null ? null : JSON.parse(JSON.stringify(value));
}

function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sceneOf(id) {
  return STORY[id] || null;
}

/** 목표 하나의 목표 수치 */
function goalTarget(goal) {
  return Math.max(1, Math.floor(Number(goal && goal.count) || 1));
}

/** 장면의 목표 배열 */
function goalsOf(scene) {
  return Array.isArray(scene && scene.goals) && scene.goals.length
    ? scene.goals
    : [{ kind: 'none', count: 1, text: scene && scene.goalText ? scene.goalText : '진행' }];
}

/** 장면 하나의 총 목표 수치 (목표들을 더한 값) */
function totalOf(scene) {
  return goalsOf(scene).reduce((sum, g) => sum + goalTarget(g), 0);
}

/** 저장 파일·클라이언트에서 온 아무 모양이든 안전한 장부로 정리합니다. */
function normalize(raw) {
  const out = { active: {}, done: {} };
  const src = raw && typeof raw === 'object' ? raw : {};
  const active = src.active && typeof src.active === 'object' ? src.active : {};
  const done = src.done && typeof src.done === 'object' ? src.done : {};

  let n = 0;
  for (const id of STORY_ORDER) {
    const entry = done[id];
    if (!entry || n >= MAX_ENTRIES) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    out.done[id] = { at: count(e.at) };
    n += 1;
  }
  n = 0;
  for (const id of STORY_ORDER) {
    const entry = active[id];
    if (!entry || out.done[id] || n >= MAX_ENTRIES) continue;
    const scene = sceneOf(id);
    const e = entry && typeof entry === 'object' ? entry : {};
    const rawGoals = Array.isArray(e.goals) ? e.goals : [];
    const goals = goalsOf(scene).map((g, i) => Math.min(goalTarget(g), count(rawGoals[i])));
    out.active[id] = { goals, acceptedAt: count(e.acceptedAt) };
    n += 1;
  }
  return out;
}

/** 앞 장면을 모두 마쳤고 레벨 조건도 넘었는가 */
function prerequisitesMet(state, scene, ctx) {
  const need = Array.isArray(scene && scene.require) ? scene.require : [];
  if (!need.every((id) => !!(state.done && state.done[id]))) return false;
  const min = Math.floor(Number(scene && scene.minLevel) || 0);
  if (min > 0) {
    const lv = Math.floor(Number(ctx && ctx.level) || 0);
    if (lv > 0 && lv < min) return false;
  }
  return true;
}

/** 아직 못 받는 까닭 — 화면에 적어 줄 한 줄 (없으면 '') */
function lockedReason(scene, ctx) {
  const need = Array.isArray(scene && scene.require) ? scene.require : [];
  const done = (ctx && ctx.story && ctx.story.done) || {};
  const missing = need.filter((id) => !done[id]);
  if (missing.length) {
    const prev = STORY[missing[0]];
    return prev ? '먼저 장면 ' + prev.num + ' 「' + prev.title + '」을(를) 마쳐야 합니다.' : '앞의 이야기를 먼저 마쳐야 합니다.';
  }
  const min = Math.floor(Number(scene && scene.minLevel) || 0);
  const lv = Math.floor(Number(ctx && ctx.level) || 0);
  if (min > 0 && lv > 0 && lv < min) return 'Lv.' + min + '이(가) 되면 이어집니다.';
  return '';
}

/** 이 장면의 지금 진행 수치 */
function progressOf(state, id) {
  const scene = sceneOf(id);
  if (!scene) return 0;
  const entry = state && state.active ? state.active[id] : null;
  if (!entry) return 0;
  return goalsOf(scene).reduce((sum, g, i) => {
    const p = count(entry.goals && entry.goals[i]);
    return sum + Math.min(goalTarget(g), p);
  }, 0);
}

/** 장면 하나의 상태 — 'locked' | 'available' | 'active' | 'ready' | 'done' */
function stateOf(state, id, ctx) {
  const scene = sceneOf(id);
  if (!scene || !state) return 'locked';
  if (state.done && state.done[id]) return 'done';
  const entry = state.active && state.active[id];
  if (entry) return progressOf(state, id) >= totalOf(scene) ? 'ready' : 'active';
  return prerequisitesMet(state, scene, ctx) ? 'available' : 'locked';
}

/**
 * 다음에 할 장면 — 아직 마치지 않은 첫 장면.
 * 전부 마쳤으면 null. ctx.level로 minLevel 조건을 봅니다.
 */
function currentScene(state, ctx) {
  for (const id of STORY_ORDER) {
    if (state && state.done && state.done[id]) continue;
    return sceneOf(id);
  }
  return null;
}

/* ─────────────────────── 수락 ─────────────────────── */

/**
 * 수락. 성공하면 { ok: true, scene, entry }.
 * 실패 사유: unknown-scene / already-active / already-done / locked
 * 'attend'(입학식 참석) 같은 목표는 그 자리에서 참석한 것으로 채웁니다.
 */
function accept(state, id, now, ctx) {
  const scene = sceneOf(id);
  if (!scene) return { ok: false, reason: 'unknown-scene', id };
  const st = stateOf(state, id, ctx);
  if (st === 'active' || st === 'ready') return { ok: false, reason: 'already-active', id, state: st };
  if (st === 'done') return { ok: false, reason: 'already-done', id };
  if (st === 'locked') return { ok: false, reason: 'locked', id, require: scene.require || [] };

  const level = Math.floor(Number(ctx && ctx.level) || 0);
  /* 'attend'(입학식 참석)·이미 넘긴 'level'·이미 와 있는 'visit' 목표는 받는 순간 채워집니다. */
  const here = ctx && ctx.map ? ctx.map : null;
  const goals = goalsOf(scene).map((g) => {
    if (g.kind === 'attend') return goalTarget(g);
    if (g.kind === 'level' && level > 0 && level >= Math.floor(Number(g.level) || 1)) return goalTarget(g);
    if (g.kind === 'visit' && here && (!g.map || g.map === here)) return goalTarget(g);
    return 0;
  });
  const entry = { goals, acceptedAt: now || Date.now() };
  state.active[id] = entry;
  return {
    ok: true,
    scene: clone(scene),
    entry: clone(entry),
    autoFilled: goalsOf(scene).some((g) => g.kind === 'attend')
  };
}

/* ─────────────────────── 진행 ─────────────────────── */

function goalMatches(goal, ev) {
  if (goal.kind === 'aura') return ev.type === 'aura';
  if (goal.kind === 'attend') return ev.type === 'attend';
  if (goal.kind === 'kill') {
    if (ev.type !== 'kill') return false;
    return !goal.map || goal.map === ev.map;
  }
  if (goal.kind === 'relic') {
    if (ev.type !== 'relic') return false;
    return !goal.relic || goal.relic === ev.relic;
  }
  /* 2026-11-29 — 새 목표 종류: 그 사람에게 말 걸기 · 그 지역에 들어가기 · 레벨 도달 */
  if (goal.kind === 'talk') {
    if (ev.type !== 'talk') return false;
    return !goal.npc || goal.npc === ev.npc;
  }
  if (goal.kind === 'visit') {
    if (ev.type !== 'visit') return false;
    return !goal.map || goal.map === ev.map;
  }
  if (goal.kind === 'level') {
    if (ev.type !== 'level') return false;
    return Math.floor(Number(ev.level) || 0) >= Math.floor(Number(goal.level) || 1);
  }
  return false;
}

/**
 * 목표를 채우는 사건 하나를 반영합니다.
 *   { type: 'kill', map: 'village' }      그 지역에서 전투 승리
 *   { type: 'aura' }                      오러 고르기
 *   { type: 'attend' }                    입학식 참석
 *   { type: 'relic', relic: 'dragon-mural' } 유물 조사
 * 반환: { changed: [{id, num, title, progress, count, ready}], readyNow: [...] }
 * (이미 'ready'였던 장면은 changed에 넣지 않습니다.)
 */
function track(state, event) {
  const ev = event && typeof event === 'object' ? event : {};
  const changed = [];
  const readyNow = [];
  if (!state || !state.active) return { changed, readyNow };

  for (const id of STORY_ORDER) {
    const entry = state.active[id];
    if (!entry) continue;
    const scene = sceneOf(id);
    const goals = goalsOf(scene);
    const target = totalOf(scene);
    const before = progressOf(state, id);
    if (before >= target) continue;                       // 이미 다 채움

    let touched = false;
    goals.forEach((goal, i) => {
      if (!goalMatches(goal, ev)) return;
      const cap = goalTarget(goal);
      const cur = count(entry.goals[i]);
      if (cur >= cap) return;
      entry.goals[i] = Math.min(cap, cur + 1);
      touched = true;
    });
    if (!touched) continue;

    const next = progressOf(state, id);
    changed.push({
      id, num: scene.num, title: scene.title, scene: scene.scene,
      progress: next, count: target, ready: next >= target
    });
    if (next >= target) readyNow.push(id);
  }
  return { changed, readyNow };
}

/* ─────────────────────── 완료 ─────────────────────── */

/**
 * 장면 마침. 목표를 다 채웠을 때만 보상을 줍니다.
 * 성공: { ok: true, scene, rewardExp, title }
 * 실패: unknown-scene / not-active / not-done / already-done
 */
function complete(state, id, now, ctx) {
  const scene = sceneOf(id);
  if (!scene) return { ok: false, reason: 'unknown-scene', id };
  const st = stateOf(state, id, ctx);
  if (st === 'done') return { ok: false, reason: 'already-done', id };
  if (st === 'available' || st === 'locked') return { ok: false, reason: 'not-active', id, state: st };
  if (st === 'active') {
    return {
      ok: false, reason: 'not-done', id,
      progress: progressOf(state, id),
      count: totalOf(scene)
    };
  }

  delete state.active[id];
  state.done[id] = { at: now || Date.now() };
  return {
    ok: true,
    scene: clone(scene),
    title: scene.title,
    num: scene.num,
    rewardExp: Math.max(0, Math.floor(Number(scene.rewardExp) || 0))
  };
}

/* ─────────────────────── 화면에 보여줄 장부 ─────────────────────── */

function npcMapOf(scene) {
  for (const mapId of Object.keys(NPCS)) {
    if (npcsForMap(mapId).some((n) => n.id === (scene && scene.npc))) return mapId;
  }
  return 'village';
}

/** 대화창·HUD가 함께 쓰는 장면 한 줄 */
function rowOf(state, id, ctx) {
  const scene = sceneOf(id);
  if (!scene) return null;
  const total = totalOf(scene);
  const progress = Math.min(total, progressOf(state, id));
  const npc = npcOf(npcMapOf(scene), scene.npc);
  const st = stateOf(state, id, ctx);
  const chapter = chapterOfScene(id);
  return {
    id,
    story: true,
    num: scene.num,
    scene: scene.scene,
    title: scene.title,
    summary: scene.summary,
    goalText: scene.goalText,
    hint: scene.hint,
    require: Array.isArray(scene.require) ? scene.require.slice() : [],
    minLevel: scene.minLevel || 0,
    chapter: scene.chapter || null,
    chapterName: chapter ? chapter.name : '',
    goals: goalsOf(scene).map((g, i) => ({
      kind: g.kind, text: g.text || '',
      progress: Math.min(goalTarget(g), count(state && state.active && state.active[id] && state.active[id].goals[i])),
      count: goalTarget(g)
    })),
    progress,
    count: total,
    rewardExp: scene.rewardExp || 0,
    ready: progress >= total,
    state: st,
    lockedReason: st === 'locked' ? lockedReason(scene, ctx) : '',
    npcId: scene.npc,
    npcName: npc ? npc.name : '',
    where: scene.where,
    next: scene.next
  };
}

/** NPC가 맡은 장면 줄 (대화창에서 퀘스트 줄 뒤에 붙습니다) */
function rowsFor(state, npc, ctx) {
  const ids = Array.isArray(npc && npc.story) ? npc.story : [];
  const out = [];
  for (const id of ids) {
    const row = rowOf(state, id, ctx);
    if (row) out.push(row);
  }
  return out;
}

/** 장면 진행 상태(HUD·welcome). current는 지금 할 장면 하나. */
function snapshot(state, ctx) {
  const st = normalize(state);
  const c = Object.assign({}, ctx, { story: st });
  const scene = currentScene(st, c);
  const active = [];
  for (const id of STORY_ORDER) {
    if (st.active[id]) {
      const row = rowOf(st, id, c);
      if (row) active.push(row);
    }
  }
  const done = [];
  for (const id of STORY_ORDER) {
    if (!st.done[id]) continue;
    const s = sceneOf(id);
    done.push({ id, num: s.num, title: s.title, scene: s.scene, at: count(st.done[id].at) });
  }
  return {
    step: scene ? STORY_ORDER.indexOf(scene.id) + 1 : STORY_ORDER.length + 1,
    total: STORY_ORDER.length,
    allDone: !scene,
    current: scene ? rowOf(st, scene.id, c) : null,
    active,
    done
  };
}

/** NPC 머리 위 표시 — 지역별로 { npcId: 'ready'|'accept'|'progress' } */
function marksOf(state, mapId, level) {
  const ctx = { level, story: state };
  const out = {};
  for (const npc of npcsForMap(mapId)) {
    const states = rowsFor(state, npc, ctx).map((r) => r.state);
    if (!states.length) continue;
    if (states.includes('ready')) out[npc.id] = 'ready';
    else if (states.includes('available')) out[npc.id] = 'accept';
    else if (states.includes('active')) out[npc.id] = 'progress';
  }
  return out;
}

/** 대화창 문장 — 지금 다룰 장면이 있으면 그 장면의 대사, 없으면 null */
function pagesFor(state, npc, ctx) {
  const rows = rowsFor(state, npc, ctx);
  if (!rows.length) return null;
  const ready = rows.find((r) => r.state === 'ready');
  if (ready) return { pages: lineList(sceneOf(ready.id).readyText), tone: 'ready' };
  const available = rows.find((r) => r.state === 'available');
  if (available) return { pages: lineList(sceneOf(available.id).intro), tone: 'accept' };
  const active = rows.find((r) => r.state === 'active');
  if (active) {
    const scene = sceneOf(active.id);
    const first = active.progress > 0
      ? '아직이다. ' + active.progress + '/' + active.count + '이네.'
      : scene.hint;
    return { pages: [first, active.progress > 0 ? scene.hint : '다 채우고 다시 오게.'], tone: 'progress' };
  }
  const done = rows.filter((r) => r.state === 'done');
  if (done.length) {
    const last = sceneOf(done[done.length - 1].id);
    return { pages: lineList(last.doneText), tone: 'done' };
  }
  return null;
}

function lineList(value) {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter((t) => typeof t === 'string' && t);
}

module.exports = {
  normalize,
  stateOf,
  progressOf,
  totalOf,
  goalTarget,
  goalsOf,
  currentScene,
  lockedReason,
  accept,
  track,
  complete,
  snapshot,
  rowOf,
  rowsFor,
  marksOf,
  pagesFor,
  npcMapOf
};
