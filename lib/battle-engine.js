'use strict';

/* ------------------------------------------------------------------
 * 전투 엔진 (서버 전용, 순수 함수)
 * - 데미지·HP·게이지·상태이상은 전부 여기서만 바뀝니다. 클라이언트는 "무엇을 할지"만 보냅니다.
 * - 시간 계산은 바깥에서 넘겨주는 now(ms)를 씁니다(테스트하기 쉽게).
 * - 결과는 이벤트 배열로 돌려주고, server.js가 접속자에게 전달합니다.
 *
 * Step 3 추가
 *  · 오러 검기(불·물·대지·바람): 데미지 범위 + 상태이상 + 쿨다운(내 턴 기준)
 *  · 속성 상성: 내 검기 피해에만 배율 적용 (1.45배 / 0.75배)
 *  · 상태이상 틱: 화상은 몬스터 턴마다, 둔화는 몬스터 게이지 속도,
 *    방어 태세는 몬스터 공격 피해 감소, 신속은 내 게이지 즉시 충전
 *
 * Step 5 추가
 *  · 레벨 보너스: 때리기·검기 피해에 레벨만큼 더해짐 (config.LEVEL)
 *  · 몬스터별 수치: 구름 정의의 HP·공격 피해·승리 경험치를 씁니다
 * ------------------------------------------------------------------ */

const {
  BATTLE, ELEMENTS, SKILL, SKILLS, SKILL_SLOTS, levelStats, maxExpFor, elementMultiplier,
  knownSkills, equippedSkills, basicSkillId
} = require('../public/config.js');

function randInt(rng, range) {
  const lo = range[0];
  const hi = range[1];
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/** 전투 시작 상태. hp는 필드에서 이어지는 현재 HP. */
function createBattle(opts) {
  const now = opts.now;
  const st = levelStats(opts.level || 1);
  const monsterHp = Math.max(1, Math.round(Number(opts.monsterHp) || BATTLE.monsterHp));
  const element = ELEMENTS[opts.element] ? opts.element : null;
  /* 2026-12-01 — 장착한 스킬(최대 15칸) 가운데 지금 레벨로 쓸 수 있는 것만.
   * equipped가 없으면(옛 호출·시험) 기본 검기 + 공통 검술을 자동으로 장착합니다. */
  const auto = knownSkills(element, st.level).map((x) => x.id).slice(0, SKILL_SLOTS);
  const equipped = equippedSkills(element, st.level, Array.isArray(opts.equipped) ? opts.equipped : auto);
  return {
    cloudId: opts.cloudId,
    monsterName: opts.monsterName || '몬스터',
    monsterLevel: Math.max(1, Math.floor(Number(opts.monsterLevel) || 1)),
    variant: opts.variant || 0,
    noRetaliate: !!opts.noRetaliate,       // 허수아비는 때리지 않습니다 (피드백 10번)
    element,
    monsterElement: ELEMENTS[opts.monsterElement] ? opts.monsterElement : null,
    level: st.level,
    atkBonus: st.atkBonus,
    skillBonus: st.skillBonus,
    exp: Math.max(0, Math.floor(Number(opts.exp) || 0)),
    hp: Math.max(1, Math.round(opts.hp)),
    maxHp: opts.maxHp || st.maxHp,
    monsterHp,
    monsterMaxHp: monsterHp,
    monsterDamage: Array.isArray(opts.monsterDamage) && opts.monsterDamage.length === 2
      ? opts.monsterDamage
      : BATTLE.monsterDamage,
    playerGauge: 0,
    monsterGauge: 0,
    turn: 0,                 // 내가 커맨드를 쓴 횟수 (쿨다운 계산 기준)
    skillCd: 0,              // 기본 검기 쿨다운(내 턴 단위). 0이면 사용 가능
    equipped,                // 장착한 스킬 id 목록 (최대 15)
    cds: {},                 // 스킬 id → 남은 쿨다운(내 턴)
    status: {
      burnTurns: 0,          // 화상 남은 턴
      slowTurns: 0,          // 둔화 남은 턴
      guardTurns: 0          // 방어 태세 남은 턴
    },
    lastTick: now,
    startedAt: now,
    over: false,
    result: null,
    rng: opts.rng || Math.random
  };
}

function isReady(s) {
  return !s.over && s.playerGauge >= 1;
}

/** 내 오러의 기본 검기 정보 (없으면 null) — 전투의 `마법` 단추가 씁니다. */
function skillOf(s) {
  const el = s.element && ELEMENTS[s.element];
  if (!el) return null;
  return el.skill;
}

/** 기본 검기 id (오러 없으면 null) */
function basicIdOf(s) {
  return basicSkillId(s.element);
}

/** 지금 장착한 스킬 목록을 화면·판정용으로 (쿨다운 포함) */
function equippedList(s) {
  const out = [];
  for (const id of (s.equipped || [])) {
    const def = SKILLS[id];
    if (!def) continue;
    out.push({
      id,
      name: def.name,
      icon: def.icon,
      element: def.element || null,
      damage: def.damage,
      note: def.note,
      effect: def.effect || null,
      effectText: def.effectText || '',
      cd: Math.max(0, s.cds[id] || 0),
      cdMax: def.cd || 0,
      ready: Math.max(0, s.cds[id] || 0) === 0
    });
  }
  return out;
}

/** 상태이상이 붙어 있는지 (클라이언트 뱃지용) */
function statusList(s) {
  const out = [];
  if (s.status.burnTurns > 0) out.push({ kind: 'burn', label: '화상', turns: s.status.burnTurns });
  if (s.status.slowTurns > 0) out.push({ kind: 'slow', label: '둔화', turns: s.status.slowTurns });
  if (s.status.guardTurns > 0) out.push({ kind: 'guard', label: '방어', turns: s.status.guardTurns });
  return out;
}

/**
 * 경과 시간만큼 게이지를 채우고, 몬스터 게이지가 가득 차면
 * 화상 틱 → 몬스터 공격 순서로 처리합니다.
 * 이벤트: { type:'statusTick', status:'burn', damage, monsterHp, turns }
 *         { type:'monsterHit', damage, hp, guarded }
 *         { type:'end', result:'fallen' | 'victory' }
 */
function tick(s, now) {
  if (s.over) return [];
  const events = [];
  const dtMs = Math.max(0, Math.min(now - s.lastTick, 1000));
  s.lastTick = now;
  if (dtMs <= 0) return events;

  s.playerGauge = Math.min(1, s.playerGauge + dtMs / BATTLE.playerGaugeMs);

  /* 2026-12-01 — 훈련장 허수아비(noRetaliate)는 게이지도 공격도 없습니다.
   * 때리면 때리는 대로 맞기만 합니다 (피드백 10번). */
  if (s.noRetaliate) return events;

  if (s.monsterGauge < 1) {
    // 둔화 중에는 몬스터 게이지가 느리게 찹니다.
    const rate = s.status.slowTurns > 0 ? SKILL.slow.rate : 1;
    s.monsterGauge = Math.min(1, s.monsterGauge + (dtMs * rate) / BATTLE.monsterGaugeMs);

    if (s.monsterGauge >= 1) {
      s.monsterGauge = 0;
      if (s.status.slowTurns > 0) s.status.slowTurns -= 1;

      // 화상: 몬스터 턴마다 추가 피해
      if (s.status.burnTurns > 0) {
        const burnDamage = SKILL.burn.damage;
        s.monsterHp = Math.max(0, s.monsterHp - burnDamage);
        s.status.burnTurns -= 1;
        events.push({
          type: 'statusTick',
          status: 'burn',
          damage: burnDamage,
          monsterHp: s.monsterHp,
          turns: s.status.burnTurns
        });
        if (s.monsterHp <= 0) {
          s.over = true;
          s.result = 'victory';
          events.push({ type: 'end', result: 'victory' });
          return events;
        }
      }

      // 몬스터 공격 (방어 태세 중이면 피해 40% 감소)
      let damage = randInt(s.rng, s.monsterDamage);
      const guarded = s.status.guardTurns > 0;
      if (guarded) {
        damage = Math.max(1, Math.round(damage * (1 - SKILL.guard.reduction)));
        s.status.guardTurns -= 1;
      }
      s.hp = Math.max(0, s.hp - damage);
      events.push({ type: 'monsterHit', damage, hp: s.hp, guarded });
      if (s.hp <= 0) {
        s.over = true;
        s.result = 'fallen';
        events.push({ type: 'end', result: 'fallen' });
      }
    }
  }
  return events;
}

/** 오러 검기 — 게이지를 쓰고 피해·상태이상을 적용합니다.
 * 2026-12-01 — skillId를 주면 장착한 그 스킬을 씁니다(최대 15칸).
 *   skillId가 없으면 기본 검기(전투의 `마법` 단추와 같은 스킬)입니다.
 */
function castSkill(s, now, events, skillId) {
  const id = skillId || basicIdOf(s);
  const def = id ? SKILLS[id] : null;
  if (!def) return { error: 'no-skill' };
  if (Array.isArray(s.equipped) && !s.equipped.includes(id)) {
    return { error: 'not-equipped', skillId: id };
  }
  const cd = Math.max(0, s.cds[id] || 0);
  if (cd > 0) {
    return { error: 'skill-cooldown', cd, skillId: id };
  }

  const hits = Math.max(1, Math.min(4, def.hits || 1));
  const { mult, relation } = elementMultiplier(def.element, s.monsterElement);
  let total = 0;
  let last = null;

  for (let i = 0; i < hits; i++) {
    const base = Math.max(0, randInt(s.rng, def.damage) + (s.skillBonus || 0));
    const damage = Math.max(0, Math.round(base * mult));
    s.monsterHp = Math.max(0, s.monsterHp - damage);
    total += damage;

    let status = null;
    if (i === 0) {
      if (def.effect === 'burn') {
        s.status.burnTurns = SKILL.burn.turns;
        status = 'burn';
      } else if (def.effect === 'slow') {
        s.status.slowTurns = SKILL.slow.turns;
        status = 'slow';
      } else if (def.effect === 'guard') {
        s.status.guardTurns = SKILL.guard.turns;
        status = 'guard';
      } else if (def.effect === 'haste') {
        status = 'haste';
      }
    }

    last = {
      type: 'skillHit',
      element: def.element || s.element,
      skillId: id,
      skillName: def.name,
      icon: def.icon,
      base,
      damage,
      hit: i + 1,
      hits,
      total,
      multiplier: mult,
      relation,
      status,
      monsterHp: s.monsterHp,
      skillCd: 0
    };
    events.push(last);
    if (s.monsterHp <= 0) break;
  }

  s.cds[id] = def.cd || SKILL.cooldownTurns;
  if (id === basicIdOf(s)) s.skillCd = s.cds[id];
  s.turn += 1;

  /* 신속: 다음 게이지를 40%까지 즉시 채움. 나머지는 게이지를 0으로 비움. */
  s.playerGauge = def.effect === 'haste' ? SKILL.haste.gauge : 0;

  /* 회복 스킬 — 나를 치료합니다 (공격 피해 없음) */
  if (def.effect === 'heal') {
    const amount = Math.max(1, Math.round(s.maxHp * (def.healPct || 0.3)));
    s.hp = Math.min(s.maxHp, s.hp + amount);
    events.push({ type: 'heal', skillId: id, amount, hp: s.hp, maxHp: s.maxHp });
  }

  if (last) last.skillCd = s.cds[id];

  if (s.monsterHp <= 0) {
    s.over = true;
    s.result = 'victory';
    events.push({ type: 'end', result: 'victory' });
  }
  return { events };
}

/** 회복 아이템 사용 — 전투 중 `아이템` 단추가 부릅니다.
 *  인벤토리 확인·차감은 server.js가 하고, 여기서는 HP만 올립니다. */
function useItem(s, item, now) {
  if (s.over) return { error: 'over' };
  if (!item) return { error: 'unknown-item' };
  if (s.playerGauge < 1) return { error: 'not-ready' };
  s.lastTick = now;
  const before = s.hp;
  const heal = Math.max(0, Math.round(Number(item.heal) || 0));
  s.hp = Math.min(s.maxHp, s.hp + heal);
  s.playerGauge = 0;
  s.turn += 1;
  if (s.skillCd > 0) s.skillCd -= 1;
  for (const k of Object.keys(s.cds)) s.cds[k] = Math.max(0, (s.cds[k] || 0) - 1);
  return {
    events: [{
      type: 'itemUsed',
      itemId: item.id,
      name: item.name,
      heal: Math.round(s.hp - before),
      hp: s.hp,
      maxHp: s.maxHp
    }]
  };
}

/**
 * 커맨드 실행. 게이지가 가득 차 있을 때만 통합니다.
 *   attack            때리기
 *   magic             기본 검기 (전직 전에는 안내만)
 *   skill + skillId   장착한 스킬 하나
 *   item  + item      회복 아이템 (server가 인벤토리를 확인해 넘깁니다)
 *   flee              도망
 * 반환: { error, cd?, skillId? } 또는 { events }
 */
function act(s, action, now, extra) {
  if (s.over) return { error: 'over' };
  if (s.playerGauge < 1) return { error: 'not-ready' };

  s.lastTick = now;
  const events = [];
  const opts = extra && typeof extra === 'object' ? extra : {};

  if (action === 'attack') {
    const damage = randInt(s.rng, BATTLE.playerDamage) + (s.atkBonus || 0);
    s.monsterHp = Math.max(0, s.monsterHp - damage);
    s.playerGauge = 0;
    s.turn += 1;
    if (s.skillCd > 0) s.skillCd -= 1;
    for (const k of Object.keys(s.cds)) s.cds[k] = Math.max(0, (s.cds[k] || 0) - 1);
    events.push({ type: 'playerHit', damage, monsterHp: s.monsterHp, skillCd: s.skillCd });
    if (s.monsterHp <= 0) {
      s.over = true;
      s.result = 'victory';
      events.push({ type: 'end', result: 'victory' });
    }
    return { events };
  }

  if (action === 'magic') {
    if (!skillOf(s)) {
      // 전직 전에는 기존과 같이 안내만 하고 턴을 씁니다.
      s.playerGauge = 0;
      s.turn += 1;
      if (s.skillCd > 0) s.skillCd -= 1;
      for (const k of Object.keys(s.cds)) s.cds[k] = Math.max(0, (s.cds[k] || 0) - 1);
      events.push({ type: 'notice', text: '아직 익힌 검기가 없다. (아카데미의 전직 교관에게 가서 오러를 골라라)' });
      return { events };
    }
    return castSkill(s, now, events, basicIdOf(s));
  }

  if (action === 'skill') {
    const id = typeof opts.skillId === 'string' ? opts.skillId : '';
    if (!id) return { error: 'bad-skill' };
    if (!skillOf(s)) return { error: 'no-skill' };
    return castSkill(s, now, events, id);
  }

  if (action === 'item') {
    return useItem(s, opts.item, now);
  }

  if (action === 'flee') {
    s.over = true;
    s.result = 'flee';
    events.push({ type: 'end', result: 'flee' });
    return { events };
  }

  return { error: 'bad-action' };
}

/** 클라이언트에 보내는 상태 스냅샷 (HP·게이지·쿨다운은 서버 값 그대로) */
function snapshot(s) {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const skill = skillOf(s);
  const basic = basicIdOf(s);
  return {
    cloudId: s.cloudId,
    monsterName: s.monsterName,
    monsterLevel: s.monsterLevel || 1,
    level: s.level,
    exp: s.exp,
    atk: { min: BATTLE.playerDamage[0] + (s.atkBonus || 0), max: BATTLE.playerDamage[1] + (s.atkBonus || 0) },
    hp: s.hp,
    maxHp: s.maxHp,
    monsterHp: s.monsterHp,
    monsterMaxHp: s.monsterMaxHp,
    playerGauge: r3(s.playerGauge),
    monsterGauge: r3(s.monsterGauge),
    ready: isReady(s),
    element: s.element,
    monsterElement: s.monsterElement,
    turn: s.turn,
    skill: skill ? {
      id: basic,
      name: skill.name,
      icon: skill.icon,
      damage: skill.damage,
      note: skill.note,
      cd: s.skillCd,
      ready: s.skillCd === 0
    } : null,
    skills: equippedList(s),
    equipped: (s.equipped || []).slice(),
    monsterStatus: statusList(s).filter((x) => x.kind !== 'guard'),
    playerStatus: statusList(s).filter((x) => x.kind === 'guard')
  };
}

module.exports = {
  createBattle, tick, act, snapshot, isReady, randInt, useItem,
  skillOf, basicIdOf, equippedList, statusList, elementMultiplier, levelStats, maxExpFor
};
