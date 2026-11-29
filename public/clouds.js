'use strict';

/* ------------------------------------------------------------------
 * 몬스터 구름 — 서버와 클라이언트가 같은 식으로 위치를 계산합니다.
 * 위치는 "닻(anchor) 주변을 아주 느리게 도는" 결정적 함수입니다.
 * 같은 시각이면 서버·클라이언트·모든 브라우저가 같은 타일 좌표를 얻으므로
 * 위치를 매번 주고받을 필요가 없고, 접촉 판정도 서버가 그대로 검증할 수 있습니다.
 *
 * Step 5 — 구름마다 사는 지역(map)과 전투 수치를 붙였습니다.
 *   map      'village' | 'plains'  (없으면 village)
 *   hp       몬스터 최대 HP
 *   damage   [최소, 최대] 몬스터가 나를 때리는 피해
 *   exp      이기면 얻는 경험치
 * 바람의 평원 구름은 마을 구름보다 HP·피해·경험치가 모두 높습니다.
 *
 * 2026-11-28 — 몬스터를 지역마다 2~3마리 더 늘리고, 강함 단계(tier)를 붙였습니다.
 *   tier 1 약함   연한 회색 안개      초보자의 마을
 *   tier 2 중간   청록/파랑 안개      바람의 평원 · 비밀의 숲
 *   tier 3 강함   주황/진붉은 안개    그림자 늪지 · 용굴 협곡
 *   tier 4 최상위 보라/검붉은 안개    서리 봉우리 · 얼어붙은 고대 유적
 * ------------------------------------------------------------------ */

const MONSTER_CLOUDS = [
  /* ── 초보자의 마을 (Lv.1 사냥터) ──
   * 2026-11-28 — 62×56으로 줄인 성곽 마을. 사냥터는 성벽 밖 네 곳 +
   *   북문 밖 숲 · 동쪽 성벽 밖 오솔길입니다.
   *   남문 밖 강가 · 성벽 남서 바깥 · 다리를 건넌 강 건너 숲 두 곳. */
  { id: 'fog-a', map: 'village', name: '돌풍의 그림자', element: 'wind', x: 41.5, y: 45.7, r: 1.7, rx: 1.3, ry: 0.4, period: 52000, phase: 0.35, variant: 0,
    hp: 40, damage: [5, 8], exp: 12, tier: 1 },
  { id: 'fog-b', map: 'village', name: '흙먼지 늪지기', element: 'earth', x: 25.5, y: 52.6, r: 1.7, rx: 1.8, ry: 0.4, period: 61000, phase: 2.10, variant: 1,
    hp: 40, damage: [5, 8], exp: 12, tier: 1 },
  { id: 'fog-c', map: 'village', name: '서리 슬라임', element: 'water', x: 44.5, y: 52.6, r: 1.7, rx: 1.5, ry: 0.35, period: 47000, phase: 4.05, variant: 2,
    hp: 40, damage: [5, 8], exp: 12, tier: 1 },
  { id: 'fog-d', map: 'village', name: '갈대 그림자', element: 'wind', x: 7.5, y: 24.5, r: 1.7, rx: 0.9, ry: 0.9, period: 54000, phase: 1.40, variant: 0,
    hp: 42, damage: [5, 9], exp: 13, tier: 1 },
  { id: 'fog-e', map: 'village', name: '언덕 안개쥐', element: 'earth', x: 31.0, y: 5.5, r: 1.7, rx: 1.8, ry: 1.0, period: 50000, phase: 3.30, variant: 1,
    hp: 44, damage: [5, 9], exp: 13, tier: 1 },
  { id: 'fog-f', map: 'village', name: '강물 이무기 새끼', element: 'water', x: 55.5, y: 30.0, r: 1.75, rx: 1.4, ry: 0.9, period: 58000, phase: 5.10, variant: 2,
    hp: 46, damage: [6, 9], exp: 14, tier: 1 },

  /* ── 바람의 평원 (성문 밖 · 조금 더 센 사냥터) ── */
  { id: 'plain-a', map: 'plains', name: '바람갈기 늑대', element: 'wind', x: 14, y: 11, r: 1.85, rx: 2.3, ry: 1.5, period: 54000, phase: 1.10, variant: 0,
    hp: 54, damage: [7, 10], exp: 20, tier: 2 },
  { id: 'plain-b', map: 'plains', name: '돌등껍질 골렘', element: 'earth', x: 33, y: 9, r: 1.9, rx: 2.0, ry: 1.4, period: 66000, phase: 3.40, variant: 1,
    hp: 68, damage: [8, 12], exp: 26, tier: 2 },
  { id: 'plain-c', map: 'plains', name: '안개 습지괴물', element: 'water', x: 20, y: 25, r: 1.85, rx: 2.3, ry: 1.6, period: 49000, phase: 5.20, variant: 2,
    hp: 58, damage: [7, 11], exp: 22, tier: 2 },
  { id: 'plain-d', map: 'plains', name: '불씨 도마뱀', element: 'fire', x: 37, y: 30, r: 1.85, rx: 2.1, ry: 1.5, period: 57000, phase: 0.70, variant: 3,
    hp: 50, damage: [9, 13], exp: 24, tier: 2 },
  { id: 'plain-e', map: 'plains', name: '메마른 들개', element: 'earth', x: 9.5, y: 5.5, r: 1.85, rx: 2.2, ry: 1.5, period: 53000, phase: 2.50, variant: 1,
    hp: 62, damage: [8, 12], exp: 23, tier: 2 },
  { id: 'plain-f', map: 'plains', name: '회오리 솔개', element: 'wind', x: 24.5, y: 11.5, r: 1.85, rx: 2.2, ry: 1.5, period: 47000, phase: 4.60, variant: 0,
    hp: 56, damage: [7, 11], exp: 22, tier: 2 },

  /* ── 제국 아카데미 (Step 7) ──
   * 본관 앞 광장 서쪽 훈련장의 허수아비. 몬스터가 아니라 전투 감각을 익히는 상대라
   * HP·피해·경보상이 낮고, 그림도 구름이 아니라 허수아비입니다(look: 'dummy'). */
  { id: 'acad-dummy', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy',
    x: 21, y: 34, r: 1.5, rx: 0.7, ry: 0.4, period: 90000, phase: 0, variant: 1,
    hp: 30, damage: [3, 5], exp: 8, tier: 1 },
  /* 2026-11-29 — 입학 시험(장면 4)과 오러 훈련(장면 7, 허수아비 두 번)을 위해 훈련장에
   * 허수아비 두 기를 더 세웠습니다. 아카데미 서쪽 훈련장 한자리에 나란히 섭니다. */
  { id: 'acad-dummy-b', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy',
    x: 18.5, y: 32.5, r: 1.1, rx: 0.5, ry: 0.3, period: 96000, phase: 1.5, variant: 2,
    hp: 30, damage: [3, 5], exp: 8, tier: 1 },
  { id: 'acad-dummy-c', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy',
    x: 24.0, y: 36.5, r: 1.1, rx: 0.5, ry: 0.3, period: 88000, phase: 3.2, variant: 0,
    hp: 30, damage: [3, 5], exp: 8, tier: 1 },

  /* ── 비밀의 숲 (Step 7 · 장면 5) — 야외 실습장의 야생 몬스터 ── */
  { id: 'forest-a', map: 'forest', name: '이끼 늑대', element: 'earth', x: 17, y: 14, r: 1.85, rx: 2.2, ry: 1.6, period: 58000, phase: 0.9, variant: 1,
    hp: 62, damage: [8, 12], exp: 26, tier: 2 },
  { id: 'forest-b', map: 'forest', name: '그림자 박쥐', element: 'wind', x: 24, y: 24, r: 1.8, rx: 2.4, ry: 1.8, period: 51000, phase: 3.1, variant: 0,
    hp: 56, damage: [7, 11], exp: 24, tier: 2 },
  { id: 'forest-c', map: 'forest', name: '수액 슬라임', element: 'water', x: 14, y: 26, r: 1.8, rx: 2.0, ry: 1.5, period: 47000, phase: 5.0, variant: 2,
    hp: 60, damage: [7, 10], exp: 25, tier: 2 },
  /* 2026-11-28 — 숲 두 곳 더 (북서쪽 폐허 가는 길목 · 남서쪽 숲속) */
  { id: 'forest-d', map: 'forest', name: '덩굴 뱀', element: 'earth', look: 'monster_cat', tint: 0x9cc07a,
    x: 27.5, y: 10.5, r: 1.85, rx: 2.2, ry: 1.5, period: 55000, phase: 2.20, variant: 1,
    hp: 58, damage: [8, 12], exp: 25, tier: 2 },
  { id: 'forest-e', map: 'forest', name: '숲속 도깨불', element: 'fire', look: 'monster_fire', tint: 0xe8a878,
    x: 10.5, y: 20.5, r: 1.8, rx: 2.2, ry: 1.5, period: 49000, phase: 4.20, variant: 3,
    hp: 64, damage: [9, 13], exp: 27, tier: 2 },

  /* ══════════ Step 9 — 2막 네 지역의 몬스터 ══════════
   * look   : 필드·전투 그림 (시트 그림 이름 — 없으면 element 그림)
   * tint   : 그림에 곱할 색 (늪기운·서리빛)
   * 난이도: 마을(HP 40) → 평원(54~68) → 숲(56~62) → 늪지(68~78)
   *         → 협곡(86~104) → 서리(112~132) → 유적(140~152) 순으로 올라갑니다. */

  /* ── 그림자 늪지 (권장 Lv.4~6) — 진흙·독·안개 ── */
  { id: 'swamp-a', map: 'swamp', name: '진흙 뿔짐승', element: 'earth', look: 'monster_earth2', tint: 0xa8987a,
    x: 13, y: 13, r: 1.9, rx: 2.3, ry: 1.6, period: 55000, phase: 1.2, variant: 1,
    hp: 78, damage: [10, 14], exp: 32, tier: 3 },
  { id: 'swamp-b', map: 'swamp', name: '맹독 슬라임', element: 'water', look: 'monster_water', tint: 0x9fd07a,
    x: 27, y: 20, r: 1.85, rx: 2.4, ry: 1.7, period: 49000, phase: 3.6, variant: 2,
    hp: 72, damage: [9, 13], exp: 30, tier: 3 },
  { id: 'swamp-c', map: 'swamp', name: '안개 망령', element: 'wind', look: 'monster_fairy', tint: 0xb8d8c8,
    x: 18, y: 27, r: 1.8, rx: 2.2, ry: 1.5, period: 61000, phase: 5.4, variant: 0,
    hp: 68, damage: [11, 15], exp: 31, tier: 3 },
  /* 2026-11-28 — 늪지 두 곳 더 (북쪽 수렁 · 서쪽 썩은 버들) */
  { id: 'swamp-d', map: 'swamp', name: '수렁 악어', element: 'water', look: 'monster_water', tint: 0x8fb060,
    x: 34.5, y: 5.5, r: 1.9, rx: 2.2, ry: 1.5, period: 53000, phase: 2.70, variant: 2,
    hp: 74, damage: [10, 14], exp: 31, tier: 3 },
  { id: 'swamp-e', map: 'swamp', name: '썩은버들 정령', element: 'earth', look: 'monster_earth', tint: 0xb0c090,
    x: 15.5, y: 17.5, r: 1.85, rx: 2.2, ry: 1.5, period: 57000, phase: 4.80, variant: 1,
    hp: 76, damage: [10, 15], exp: 33, tier: 3 },

  /* ── 용굴 협곡 (권장 Lv.6~9) — 절벽을 오가는 짐승들 ──
   * 부하(35, 24) 곁으로는 구름이 돌지 않게 비워 둡니다(대화 중 전투 방지). */
  { id: 'canyon-a', map: 'canyon', name: '협곡 늑대', element: 'wind', look: 'monster_wind', tint: 0xd8bfa0,
    x: 12, y: 17, r: 1.9, rx: 2.4, ry: 1.7, period: 52000, phase: 0.6, variant: 0,
    hp: 92, damage: [12, 17], exp: 40, tier: 3 },
  { id: 'canyon-b', map: 'canyon', name: '뿔짐승 전사', element: 'earth', look: 'monster_earth2', tint: 0xc9a08a,
    x: 24, y: 17, r: 1.95, rx: 2.3, ry: 1.6, period: 59000, phase: 3.2, variant: 1,
    hp: 104, damage: [13, 18], exp: 44, tier: 3 },
  { id: 'canyon-c', map: 'canyon', name: '절벽 독수리', element: 'wind', look: 'monster_bird', tint: 0xe8e0d0,
    x: 30, y: 22, r: 1.8, rx: 2.0, ry: 1.4, period: 47000, phase: 5.0, variant: 2,
    hp: 86, damage: [12, 16], exp: 38, tier: 3 },
  /* 2026-11-28 — 협곡 두 곳 더 (동쪽 바위 벽 아래 · 서쪽 협곡 입구) */
  { id: 'canyon-d', map: 'canyon', name: '바위뿔 산양', element: 'earth', look: 'monster_earth', tint: 0xd0b090,
    x: 28.5, y: 13.5, r: 1.9, rx: 2.2, ry: 1.5, period: 56000, phase: 1.90, variant: 1,
    hp: 96, damage: [12, 17], exp: 41, tier: 3 },
  { id: 'canyon-e', map: 'canyon', name: '열기 독수리', element: 'fire', look: 'monster_bird', tint: 0xf0b088,
    x: 14.5, y: 21.5, r: 1.85, rx: 2.2, ry: 1.5, period: 48000, phase: 3.90, variant: 0,
    hp: 98, damage: [13, 17], exp: 42, tier: 3 },

  /* ── 서리 봉우리 (권장 Lv.8~11) — 눈보라의 주민 ── */
  { id: 'frost-a', map: 'frost_peak', name: '서리 늑대', element: 'wind', look: 'monster_wind', tint: 0xa8d8ff,
    x: 12, y: 18, r: 1.9, rx: 2.4, ry: 1.7, period: 51000, phase: 1.8, variant: 0,
    hp: 112, damage: [14, 19], exp: 50, tier: 4 },
  { id: 'frost-b', map: 'frost_peak', name: '얼음 슬라임', element: 'water', look: 'monster_water', tint: 0xc8ecff,
    x: 24, y: 20, r: 1.9, rx: 2.3, ry: 1.6, period: 48000, phase: 4.2, variant: 2,
    hp: 120, damage: [13, 18], exp: 52, tier: 4 },
  { id: 'frost-c', map: 'frost_peak', name: '서리 바위골렘', element: 'earth', look: 'monster_earth', tint: 0xcfe0f0,
    x: 31, y: 24, r: 2.0, rx: 2.1, ry: 1.5, period: 63000, phase: 2.6, variant: 1,
    hp: 132, damage: [14, 20], exp: 54, tier: 4 },
  /* 2026-11-28 — 봉우리 두 곳 더 (북쪽 눈밭 · 동쪽 빙벽) */
  { id: 'frost-d', map: 'frost_peak', name: '눈보라 여우', element: 'water', look: 'monster_cat', tint: 0xd8f0ff,
    x: 23.5, y: 10.5, r: 1.9, rx: 2.2, ry: 1.5, period: 50000, phase: 1.30, variant: 2,
    hp: 118, damage: [14, 19], exp: 51, tier: 4 },
  { id: 'frost-e', map: 'frost_peak', name: '빙벽 골렘', element: 'earth', look: 'monster_earth2', tint: 0xbfd8ec,
    x: 29.5, y: 13.5, r: 2.0, rx: 2.2, ry: 1.5, period: 61000, phase: 3.50, variant: 1,
    hp: 124, damage: [14, 20], exp: 53, tier: 4 },

  /* ── 얼어붙은 고대 유적 (권장 Lv.10~13) — 유적을 지키는 것들 ──
   * 마왕(19, 14)과 제단(19, 17) 앞은 비워 두고 광장 바깥쪽에만 돕니다. */
  { id: 'ruins-a', map: 'frozen_ruins', name: '유적 수호자', element: 'earth', look: 'monster_earth', tint: 0xb8ccdd,
    x: 19, y: 25, r: 1.95, rx: 2.4, ry: 1.6, period: 57000, phase: 1.4, variant: 1,
    hp: 152, damage: [17, 23], exp: 72, tier: 4 },
  { id: 'ruins-b', map: 'frozen_ruins', name: '서리 기사', element: 'wind', look: 'monster_cat', tint: 0xc0d8ee,
    x: 11, y: 24, r: 1.9, rx: 2.2, ry: 1.5, period: 53000, phase: 3.8, variant: 0,
    hp: 140, damage: [16, 22], exp: 68, tier: 4 },
  { id: 'ruins-c', map: 'frozen_ruins', name: '유적 파수꾼', element: 'water', look: 'monster_water', tint: 0xd0e8ff,
    x: 28, y: 23, r: 1.9, rx: 2.3, ry: 1.6, period: 50000, phase: 5.6, variant: 2,
    hp: 145, damage: [16, 21], exp: 70, tier: 4 },
  /* 2026-11-28 — 유적 두 곳 더 (북쪽 무너진 회랑 · 동쪽 제단 뒤편) */
  { id: 'ruins-d', map: 'frozen_ruins', name: '서리 망령', element: 'wind', look: 'monster_fairy', tint: 0xc8dcf0,
    x: 17.5, y: 4.5, r: 1.9, rx: 2.2, ry: 1.5, period: 52000, phase: 2.10, variant: 0,
    hp: 146, damage: [16, 22], exp: 69, tier: 4 },
  { id: 'ruins-e', map: 'frozen_ruins', name: '제단 수호석', element: 'earth', look: 'monster_earth2', tint: 0xaec4d8,
    x: 28.5, y: 12.5, r: 1.95, rx: 2.2, ry: 1.5, period: 59000, phase: 4.40, variant: 1,
    hp: 148, damage: [17, 22], exp: 71, tier: 4 }
];

/** 구름이 사는 지역 (옛 데이터는 마을) */
function cloudMapOf(c) {
  return c && c.map ? c.map : 'village';
}

/** 구름의 강함 단계 (1 약함 ~ 4 최상위) — 안개 색이 이 값으로 갈립니다. */
function cloudTierOf(c) {
  if (c && c.tier) return Math.max(1, Math.min(4, c.tier | 0));
  const hp = c && c.hp ? c.hp : 40;
  if (hp >= 140) return 4;
  if (hp >= 90) return 3;
  if (hp >= 50) return 2;
  return 1;
}

/** 한 지역의 구름만 골라 돌려줍니다. */
function cloudsForMap(mapId) {
  const key = mapId || 'village';
  return MONSTER_CLOUDS.filter((c) => cloudMapOf(c) === key);
}

/** 구름 하나의 t(ms) 시각 타일 좌표 */
function cloudPosAt(c, tMs) {
  const a = ((tMs % c.period) / c.period) * Math.PI * 2 + c.phase;
  return { x: c.x + Math.cos(a) * c.rx, y: c.y + Math.sin(a) * c.ry };
}

/** 시각 t에서 살아 있는 구름 목록에 좌표를 붙여 돌려줍니다. */
function cloudsAt(tMs, states, mapId) {
  const alive = states || {};
  return cloudsForMap(mapId).map((c) => {
    const pos = cloudPosAt(c, tMs);
    const st = alive[c.id] || {};
    return {
      id: c.id,
      name: c.name,
      element: c.element,
      variant: c.variant,
      tier: cloudTierOf(c),
      r: c.r,
      x: pos.x,
      y: pos.y,
      alive: st.alive !== false
    };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MONSTER_CLOUDS, cloudMapOf, cloudTierOf, cloudsForMap, cloudPosAt, cloudsAt };
}
