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
  BATTLE, ELEMENTS, SKILL, levelStats, maxExpFor, elementMultiplier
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
  return {
    cloudId: opts.cloudId,
    monsterName: opts.monsterName || '몬스터',
    variant: opts.variant || 0,
    element: ELEMENTS[opts.element] ? opts.element : null,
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
    skillCd: 0,              // 검기 쿨다운(내 턴 단위). 0이면 사용 가능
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

/** 내 오러 검기 정보 (없으면 null) */
function skillOf(s) {
  const el = s.element && ELEMENTS[s.element];
  if (!el) return null;
  return el.skill;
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

/** 오러 검기 — 게이지를 쓰고 피해·상태이상을 적용합니다. */
function castSkill(s, now, events) {
  const skill = skillOf(s);
  if (s.skillCd > 0) {
    return { error: 'skill-cooldown', cd: s.skillCd };
  }

  const base = randInt(s.rng, skill.damage) + (s.skillBonus || 0);
  const { mult, relation } = elementMultiplier(s.element, s.monsterElement);
  const damage = Math.max(1, Math.round(base * mult));

  s.monsterHp = Math.max(0, s.monsterHp - damage);
  s.skillCd = SKILL.cooldownTurns;
  s.turn += 1;

  // 신속: 다음 게이지를 40%까지 즉시 채움. 나머지는 게이지를 0으로 비움.
  s.playerGauge = skill.effect === 'haste' ? SKILL.haste.gauge : 0;

  let status = null;
  if (skill.effect === 'burn') {
    s.status.burnTurns = SKILL.burn.turns;
    status = 'burn';
  } else if (skill.effect === 'slow') {
    s.status.slowTurns = SKILL.slow.turns;
    status = 'slow';
  } else if (skill.effect === 'guard') {
    s.status.guardTurns = SKILL.guard.turns;
    status = 'guard';
  } else if (skill.effect === 'haste') {
    status = 'haste';
  }

  events.push({
    type: 'skillHit',
    element: s.element,
    skillName: skill.name,
    icon: skill.icon,
    base,
    damage,
    multiplier: mult,
    relation,
    status,
    monsterHp: s.monsterHp,
    skillCd: s.skillCd
  });

  if (s.monsterHp <= 0) {
    s.over = true;
    s.result = 'victory';
    events.push({ type: 'end', result: 'victory' });
  }
  return { events };
}

/**
 * 커맨드 실행. 게이지가 가득 차 있을 때만 통합니다.
 * 반환: { error, cd? } 또는 { events }
 */
function act(s, action, now) {
  if (s.over) return { error: 'over' };
  if (s.playerGauge < 1) return { error: 'not-ready' };

  s.lastTick = now;
  const events = [];

  if (action === 'attack') {
    const damage = randInt(s.rng, BATTLE.playerDamage) + (s.atkBonus || 0);
    s.monsterHp = Math.max(0, s.monsterHp - damage);
    s.playerGauge = 0;
    s.turn += 1;
    if (s.skillCd > 0) s.skillCd -= 1;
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
      events.push({ type: 'notice', text: '아직 익힌 검기가 없다. (광장의 전직 교관에게 가서 오러를 골라라)' });
      return { events };
    }
    return castSkill(s, now, events);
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
  return {
    cloudId: s.cloudId,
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
      name: skill.name,
      icon: skill.icon,
      damage: skill.damage,
      note: skill.note,
      cd: s.skillCd,
      ready: s.skillCd === 0
    } : null,
    monsterStatus: statusList(s).filter((x) => x.kind !== 'guard'),
    playerStatus: statusList(s).filter((x) => x.kind === 'guard')
  };
}

module.exports = {
  createBattle, tick, act, snapshot, isReady, randInt,
  skillOf, statusList, elementMultiplier, levelStats, maxExpFor
};
