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
    hp: 12, damage: [2, 4], exp: 12, tier: 1 },
  { id: 'fog-b', map: 'village', name: '흙먼지 늪지기', element: 'earth', x: 25.5, y: 52.6, r: 1.7, rx: 1.8, ry: 0.4, period: 61000, phase: 2.10, variant: 1,
    hp: 12, damage: [2, 4], exp: 12, tier: 1 },
  { id: 'fog-c', map: 'village', name: '서리 슬라임', element: 'water', x: 44.5, y: 52.6, r: 1.7, rx: 1.5, ry: 0.35, period: 47000, phase: 4.05, variant: 2,
    hp: 12, damage: [2, 4], exp: 12, tier: 1 },
  { id: 'fog-d', map: 'village', name: '갈대 그림자', element: 'wind', x: 7.5, y: 24.5, r: 1.7, rx: 0.9, ry: 0.9, period: 54000, phase: 1.40, variant: 0,
    hp: 13, damage: [2, 5], exp: 13, tier: 1 },
  { id: 'fog-e', map: 'village', name: '언덕 안개쥐', element: 'earth', x: 31.0, y: 5.5, r: 1.7, rx: 1.8, ry: 1.0, period: 50000, phase: 3.30, variant: 1,
    hp: 13, damage: [2, 5], exp: 13, tier: 1 },
  { id: 'fog-f', map: 'village', name: '강물 이무기 새끼', element: 'water', x: 55.5, y: 30.0, r: 1.75, rx: 1.4, ry: 0.9, period: 58000, phase: 5.10, variant: 2,
    hp: 14, damage: [3, 5], exp: 14, tier: 1 },

  /* ── 바람의 평원 (성문 밖 · 조금 더 센 사냥터) ── */
  { id: 'plain-a', map: 'plains', name: '바람갈기 늑대', element: 'wind', x: 14, y: 11, r: 1.85, rx: 2.3, ry: 1.5, period: 54000, phase: 1.10, variant: 0,
    hp: 16, damage: [3, 5], exp: 20, tier: 2 },
  { id: 'plain-b', map: 'plains', name: '돌등껍질 골렘', element: 'earth', x: 33, y: 9, r: 1.9, rx: 2.0, ry: 1.4, period: 66000, phase: 3.40, variant: 1,
    hp: 18, damage: [4, 6], exp: 26, tier: 2 },
  { id: 'plain-c', map: 'plains', name: '안개 습지괴물', element: 'water', x: 20, y: 25, r: 1.85, rx: 2.3, ry: 1.6, period: 49000, phase: 5.20, variant: 2,
    hp: 17, damage: [3, 6], exp: 22, tier: 2 },
  { id: 'plain-d', map: 'plains', name: '불씨 도마뱀', element: 'fire', x: 37, y: 30, r: 1.85, rx: 2.1, ry: 1.5, period: 57000, phase: 0.70, variant: 3,
    hp: 16, damage: [4, 6], exp: 24, tier: 2 },
  { id: 'plain-e', map: 'plains', name: '메마른 들개', element: 'earth', x: 9.5, y: 5.5, r: 1.85, rx: 2.2, ry: 1.5, period: 53000, phase: 2.50, variant: 1,
    hp: 18, damage: [4, 6], exp: 23, tier: 2 },
  { id: 'plain-f', map: 'plains', name: '회오리 솔개', element: 'wind', x: 24.5, y: 11.5, r: 1.85, rx: 2.2, ry: 1.5, period: 47000, phase: 4.60, variant: 0,
    hp: 17, damage: [3, 6], exp: 22, tier: 2 },

  /* ── 제국 아카데미 (Step 7) ──
   * 본관 앞 광장 서쪽 훈련장의 허수아비. 몬스터가 아니라 전투 감각을 익히는 상대라
   * HP·피해·경보상이 낮고, 그림도 구름이 아니라 허수아비입니다(look: 'dummy'). */
  { id: 'acad-dummy', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy', noRetaliate: true,
    x: 21, y: 34, r: 1.5, rx: 0.7, ry: 0.4, period: 90000, phase: 0, variant: 1,
    hp: 30, damage: [0, 0], exp: 8, tier: 1 },
  /* 2026-11-29 — 입학 시험(장면 4)과 오러 훈련(장면 7, 허수아비 두 번)을 위해 훈련장에
   * 허수아비 두 기를 더 세웠습니다. 아카데미 서쪽 훈련장 한자리에 나란히 섭니다. */
  { id: 'acad-dummy-b', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy', noRetaliate: true,
    x: 18.5, y: 32.5, r: 1.1, rx: 0.5, ry: 0.3, period: 96000, phase: 1.5, variant: 2,
    hp: 30, damage: [0, 0], exp: 8, tier: 1 },
  { id: 'acad-dummy-c', map: 'academy', name: '훈련용 허수아비', element: 'earth', look: 'dummy', noRetaliate: true,
    x: 24.0, y: 36.5, r: 1.1, rx: 0.5, ry: 0.3, period: 88000, phase: 3.2, variant: 0,
    hp: 30, damage: [0, 0], exp: 8, tier: 1 },

  /* ── 비밀의 숲 (Step 7 · 장면 5) — 야외 실습장의 야생 몬스터 ── */
  { id: 'forest-a', map: 'forest', name: '이끼 늑대', element: 'earth', x: 15.5, y: 16, r: 1.85, rx: 2.2, ry: 1.6, period: 58000, phase: 0.9, variant: 1,
    hp: 62, damage: [8, 12], exp: 26, tier: 2 },
  { id: 'forest-b', map: 'forest', name: '그림자 박쥐', element: 'wind', x: 26, y: 25.5, r: 1.8, rx: 2.2, ry: 1.6, period: 51000, phase: 3.1, variant: 0,
    hp: 56, damage: [7, 11], exp: 24, tier: 2 },
  { id: 'forest-c', map: 'forest', name: '수액 슬라임', element: 'water', x: 12.5, y: 21, r: 1.8, rx: 2.2, ry: 1.6, period: 47000, phase: 5.0, variant: 2,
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
    x: 12, y: 15.5, r: 1.9, rx: 2.3, ry: 1.6, period: 55000, phase: 1.2, variant: 1,
    hp: 78, damage: [10, 14], exp: 32, tier: 3 },
  { id: 'swamp-b', map: 'swamp', name: '맹독 슬라임', element: 'water', look: 'monster_water', tint: 0x9fd07a,
    x: 27, y: 20, r: 1.85, rx: 2.4, ry: 1.7, period: 49000, phase: 3.6, variant: 2,
    hp: 72, damage: [9, 13], exp: 30, tier: 3 },
  { id: 'swamp-c', map: 'swamp', name: '안개 망령', element: 'wind', look: 'monster_fairy', tint: 0xb8d8c8,
    x: 18.5, y: 26, r: 1.8, rx: 2.2, ry: 1.5, period: 61000, phase: 5.4, variant: 0,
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
    x: 18, y: 4.5, r: 1.9, rx: 2.2, ry: 1.5, period: 52000, phase: 2.10, variant: 0,
    hp: 146, damage: [16, 22], exp: 69, tier: 4 },
  { id: 'ruins-e', map: 'frozen_ruins', name: '제단 수호석', element: 'earth', look: 'monster_earth2', tint: 0xaec4d8,
    x: 28.5, y: 12.5, r: 1.95, rx: 2.2, ry: 1.5, period: 59000, phase: 4.40, variant: 1,
    hp: 148, damage: [17, 22], exp: 71, tier: 4 },

  /* ══════════ 2026-12-01 — 제국의 대륙 11개 지역의 몬스터 ══════════
   * 제국 아카데미를 중심으로 난이도가 올라갑니다.
   *   달의 숲·마법의 평원 Lv.13~17 → 태양의 사막 Lv.18~22 → 잊혀진 왕국 Lv.22~27
   *   → 드워프의 성채 Lv.24~29 → 빙하의 섬 Lv.27~33 → 용암의 산맥 Lv.30~37
   *   → 화산섬 Lv.33~40 → 마왕의 성채 Lv.36~44
   * look·tint는 시트 그림(monster_*)과 그 위에 곱하는 빛입니다. */

  /* ── 달의 숲 — 밤숲의 짐승들 ── */
  { id: 'moon-a', map: 'moon_forest', name: '달그늘 늑대', element: 'wind', look: 'monster_wind', tint: 0xb8d8c8,
    x: 14, y: 19.8, r: 1.9, rx: 2.2, ry: 1.6, period: 53000, phase: 1.10, variant: 0,
    hp: 168, damage: [20, 26], exp: 88, tier: 4 },
  { id: 'moon-b', map: 'moon_forest', name: '달빛 사슴', element: 'earth', look: 'monster_earth', tint: 0xcfe0d0,
    x: 17.4, y: 12, r: 1.9, rx: 2.2, ry: 1.5, period: 59000, phase: 3.40, variant: 1,
    hp: 180, damage: [21, 27], exp: 92, tier: 4 },
  { id: 'moon-c', map: 'moon_forest', name: '안개 올빼미', element: 'wind', look: 'monster_bird', tint: 0xb0c8c0,
    x: 31, y: 26, r: 1.85, rx: 2.0, ry: 1.4, period: 47000, phase: 5.20, variant: 0,
    hp: 172, damage: [20, 26], exp: 90, tier: 4 },
  { id: 'moon-d', map: 'moon_forest', name: '이끼 정령', element: 'earth', look: 'monster_earth2', tint: 0xa8c8b0,
    x: 10.2, y: 12.6, r: 1.9, rx: 2.1, ry: 1.5, period: 57000, phase: 2.30, variant: 1,
    hp: 188, damage: [21, 27], exp: 94, tier: 4 },
  { id: 'moon-e', map: 'moon_forest', name: '은빛 슬라임', element: 'water', look: 'monster_water', tint: 0xc8e0e8,
    x: 27.6, y: 19.4, r: 1.85, rx: 2.2, ry: 1.4, period: 51000, phase: 4.10, variant: 2,
    hp: 176, damage: [20, 25], exp: 89, tier: 4 },
  { id: 'moon-f', map: 'moon_forest', name: '달나방', element: 'wind', look: 'monster_fairy', tint: 0xd0e8f0,
    x: 30.4, y: 19.2, r: 1.8, rx: 1.9, ry: 1.4, period: 45000, phase: 0.60, variant: 2,
    hp: 165, damage: [19, 25], exp: 87, tier: 4 },

  /* ── 마법의 평원 — 마력이 떠도는 초원 ── */
  { id: 'mplain-a', map: 'magic_plains', name: '떠도는 마력덩이', element: 'wind', look: 'monster_fairy', tint: 0xe0f0b8,
    x: 18, y: 13, r: 1.85, rx: 2.2, ry: 1.5, period: 49000, phase: 1.80, variant: 0,
    hp: 178, damage: [21, 27], exp: 92, tier: 4 },
  { id: 'mplain-b', map: 'magic_plains', name: '풍차 골렘', element: 'earth', look: 'monster_earth', tint: 0xd8d0b0,
    x: 31.2, y: 11.6, r: 1.95, rx: 2.1, ry: 1.5, period: 63000, phase: 3.30, variant: 1,
    hp: 205, damage: [22, 28], exp: 100, tier: 4 },
  { id: 'mplain-c', map: 'magic_plains', name: '들꽃 정령', element: 'earth', look: 'monster_earth2', tint: 0xc8e8a8,
    x: 13.6, y: 28.2, r: 1.85, rx: 2.2, ry: 1.5, period: 47000, phase: 5.00, variant: 1,
    hp: 182, damage: [21, 26], exp: 93, tier: 4 },
  { id: 'mplain-d', map: 'magic_plains', name: '마법진 새끼용', element: 'fire', look: 'monster_fire', tint: 0xf0d8a0,
    x: 33, y: 17, r: 1.9, rx: 2.0, ry: 1.4, period: 55000, phase: 0.40, variant: 3,
    hp: 196, damage: [23, 29], exp: 98, tier: 4 },
  { id: 'mplain-e', map: 'magic_plains', name: '수정 사슴', element: 'water', look: 'monster_cat', tint: 0xc8e0f8,
    x: 11.2, y: 24, r: 1.85, rx: 2.2, ry: 1.4, period: 52000, phase: 2.60, variant: 2,
    hp: 186, damage: [21, 27], exp: 95, tier: 4 },
  { id: 'mplain-f', map: 'magic_plains', name: '바람 망아지', element: 'wind', look: 'monster_wind', tint: 0xe8f4c8,
    x: 38.8, y: 23.2, r: 1.85, rx: 1.9, ry: 1.4, period: 46000, phase: 4.40, variant: 0,
    hp: 175, damage: [21, 26], exp: 91, tier: 4 },

  /* ── 루미나 섬 — 섬을 지키는 마법 결정 ── */
  { id: 'lumina-a', map: 'lumina_island', name: '수정 골렘', element: 'earth', look: 'monster_earth2', tint: 0xb8b0f0,
    x: 14, y: 11, r: 1.9, rx: 2.1, ry: 1.5, period: 60000, phase: 1.40, variant: 1,
    hp: 205, damage: [22, 28], exp: 100, tier: 4 },
  { id: 'lumina-b', map: 'lumina_island', name: '마력 망령', element: 'wind', look: 'monster_fairy', tint: 0xc8b8ff,
    x: 20.2, y: 26.4, r: 1.85, rx: 2.2, ry: 1.5, period: 50000, phase: 3.70, variant: 0,
    hp: 188, damage: [22, 28], exp: 96, tier: 4 },
  { id: 'lumina-c', map: 'lumina_island', name: '별빛 정령', element: 'water', look: 'monster_fairy', tint: 0xa8c8ff,
    x: 28.2, y: 12, r: 1.8, rx: 1.9, ry: 1.4, period: 44000, phase: 5.50, variant: 2,
    hp: 192, damage: [21, 27], exp: 98, tier: 4 },

  /* ── 예일린 항구 — 부둣가의 것들 ── */
  { id: 'yailin-a', map: 'yailin_port', name: '부둣가 갈매기', element: 'wind', look: 'monster_bird', tint: 0xe8e8dc,
    x: 27.6, y: 12.4, r: 1.85, rx: 2.1, ry: 1.5, period: 47000, phase: 1.20, variant: 0,
    hp: 200, damage: [24, 30], exp: 102, tier: 4 },
  { id: 'yailin-b', map: 'yailin_port', name: '창고 쥐', element: 'earth', look: 'monster_cat', tint: 0xc0b098,
    x: 15.8, y: 30.6, r: 1.85, rx: 2.0, ry: 1.4, period: 52000, phase: 3.90, variant: 1,
    hp: 210, damage: [24, 31], exp: 106, tier: 4 },

  /* ── 태양의 사막 — 모래에 사는 것들 ── */
  { id: 'desert-a', map: 'sun_desert', name: '모래 도마뱀', element: 'earth', look: 'monster_earth', tint: 0xe8c890,
    x: 13.8, y: 22.4, r: 1.9, rx: 2.2, ry: 1.5, period: 54000, phase: 1.50, variant: 1,
    hp: 245, damage: [28, 35], exp: 120, tier: 4 },
  { id: 'desert-b', map: 'sun_desert', name: '열사 슬라임', element: 'fire', look: 'monster_fire', tint: 0xf8d090,
    x: 22.6, y: 9, r: 1.85, rx: 2.2, ry: 1.4, period: 48000, phase: 3.20, variant: 3,
    hp: 238, damage: [29, 36], exp: 121, tier: 4 },
  { id: 'desert-c', map: 'sun_desert', name: '사막 미라', element: 'earth', look: 'monster_earth2', tint: 0xe0ccA0,
    x: 32.8, y: 18, r: 1.95, rx: 2.0, ry: 1.5, period: 62000, phase: 5.30, variant: 1,
    hp: 280, damage: [27, 34], exp: 130, tier: 4 },
  { id: 'desert-d', map: 'sun_desert', name: '모래 독수리', element: 'wind', look: 'monster_bird', tint: 0xf0d8a8,
    x: 9, y: 14, r: 1.85, rx: 2.0, ry: 1.4, period: 46000, phase: 0.90, variant: 0,
    hp: 240, damage: [28, 35], exp: 119, tier: 4 },
  { id: 'desert-e', map: 'sun_desert', name: '모래벌레', element: 'earth', look: 'monster_earth', tint: 0xd8bc88,
    x: 21.6, y: 29.2, r: 1.9, rx: 2.1, ry: 1.5, period: 57000, phase: 2.70, variant: 1,
    hp: 268, damage: [27, 34], exp: 126, tier: 4 },
  { id: 'desert-f', map: 'sun_desert', name: '태양 정령', element: 'fire', look: 'monster_fairy', tint: 0xffd890,
    x: 19.4, y: 9.6, r: 1.8, rx: 1.9, ry: 1.4, period: 44000, phase: 4.60, variant: 2,
    hp: 250, damage: [29, 36], exp: 124, tier: 4 },

  /* ── 잊혀진 왕국 — 무너진 왕국의 파수꾼 ── */
  { id: 'lost-a', map: 'forgotten_kingdom', name: '왕국 망령', element: 'wind', look: 'monster_fairy', tint: 0xd8ccb0,
    x: 17, y: 12.8, r: 1.9, rx: 2.2, ry: 1.5, period: 51000, phase: 1.30, variant: 0,
    hp: 312, damage: [33, 41], exp: 152, tier: 4 },
  { id: 'lost-b', map: 'forgotten_kingdom', name: '무너진 기사', element: 'earth', look: 'monster_earth2', tint: 0xc8c0a8,
    x: 27.8, y: 24, r: 1.95, rx: 2.1, ry: 1.5, period: 61000, phase: 3.50, variant: 1,
    hp: 348, damage: [32, 40], exp: 165, tier: 4 },
  { id: 'lost-c', map: 'forgotten_kingdom', name: '석상 골렘', element: 'earth', look: 'monster_earth', tint: 0xccc4ac,
    x: 16.4, y: 17.2, r: 1.95, rx: 2.2, ry: 1.5, period: 64000, phase: 5.10, variant: 1,
    hp: 340, damage: [32, 40], exp: 162, tier: 4 },
  { id: 'lost-d', map: 'forgotten_kingdom', name: '유적 박쥐', element: 'wind', look: 'monster_bird', tint: 0xbab098,
    x: 24.8, y: 24, r: 1.85, rx: 2.1, ry: 1.4, period: 45000, phase: 2.20, variant: 0,
    hp: 300, damage: [33, 41], exp: 148, tier: 4 },
  { id: 'lost-e', map: 'forgotten_kingdom', name: '잊힌 사제', element: 'water', look: 'monster_fairy', tint: 0xc0c8d8,
    x: 21.6, y: 29.6, r: 1.9, rx: 2.1, ry: 1.5, period: 53000, phase: 4.30, variant: 2,
    hp: 318, damage: [34, 42], exp: 156, tier: 4 },
  { id: 'lost-f', map: 'forgotten_kingdom', name: '황금 사자', element: 'fire', look: 'monster_cat', tint: 0xe8d0a0,
    x: 33, y: 11, r: 1.9, rx: 2.0, ry: 1.4, period: 49000, phase: 0.70, variant: 3,
    hp: 330, damage: [34, 42], exp: 160, tier: 4 },

  /* ── 드워프의 성채 — 2026-12-01 피드백 4번: 몬스터를 모두 지워 안전 거점으로 ── */

  /* ── 빙하의 섬 — 얼음과 수정의 주민 ── */
  { id: 'glacier-a', map: 'glacier_island', name: '빙하 골렘', element: 'earth', look: 'monster_earth2', tint: 0xd0e8ff,
    x: 14.2, y: 8.4, r: 1.95, rx: 2.1, ry: 1.5, period: 64000, phase: 1.70, variant: 1,
    hp: 468, damage: [44, 54], exp: 212, tier: 4 },
  { id: 'glacier-b', map: 'glacier_island', name: '서릿발 늑대', element: 'wind', look: 'monster_wind', tint: 0xd8f0ff,
    x: 27.4, y: 18.4, r: 1.9, rx: 2.2, ry: 1.5, period: 50000, phase: 3.80, variant: 0,
    hp: 428, damage: [43, 52], exp: 202, tier: 4 },
  { id: 'glacier-c', map: 'glacier_island', name: '수정 박쥐', element: 'wind', look: 'monster_bird', tint: 0xc8e8ff,
    x: 9, y: 20, r: 1.85, rx: 2.0, ry: 1.4, period: 45000, phase: 5.60, variant: 0,
    hp: 420, damage: [42, 52], exp: 200, tier: 4 },
  { id: 'glacier-d', map: 'glacier_island', name: '얼음 정령', element: 'water', look: 'monster_fairy', tint: 0xe0f4ff,
    x: 30.2, y: 14, r: 1.85, rx: 2.0, ry: 1.4, period: 47000, phase: 0.30, variant: 2,
    hp: 440, damage: [44, 54], exp: 208, tier: 4 },
  { id: 'glacier-e', map: 'glacier_island', name: '설인', element: 'earth', look: 'monster_earth', tint: 0xe8f4ff,
    x: 14, y: 23.4, r: 1.95, rx: 2.1, ry: 1.5, period: 61000, phase: 2.40, variant: 1,
    hp: 480, damage: [44, 54], exp: 220, tier: 4 },

  /* ── 용암의 산맥 — 불의 땅 ── */
  { id: 'lava-a', map: 'lava_mountains', name: '용암 슬라임', element: 'fire', look: 'monster_fire', tint: 0xffb070,
    x: 14.8, y: 12.8, r: 1.9, rx: 2.2, ry: 1.5, period: 49000, phase: 1.40, variant: 3,
    hp: 520, damage: [50, 61], exp: 248, tier: 4 },
  { id: 'lava-b', map: 'lava_mountains', name: '화산 박쥐', element: 'wind', look: 'monster_bird', tint: 0xf0a080,
    x: 23.2, y: 12.6, r: 1.85, rx: 2.1, ry: 1.4, period: 44000, phase: 3.10, variant: 0,
    hp: 508, damage: [50, 60], exp: 244, tier: 4 },
  { id: 'lava-c', map: 'lava_mountains', name: '검은 골렘', element: 'earth', look: 'monster_earth2', tint: 0xa89088,
    x: 9.8, y: 19.8, r: 1.95, rx: 2.1, ry: 1.5, period: 65000, phase: 5.30, variant: 1,
    hp: 580, damage: [49, 60], exp: 268, tier: 4 },
  { id: 'lava-d', map: 'lava_mountains', name: '불꽃 도마뱀', element: 'fire', look: 'monster_cat', tint: 0xffc070,
    x: 22.2, y: 24.8, r: 1.85, rx: 2.0, ry: 1.4, period: 51000, phase: 0.80, variant: 3,
    hp: 540, damage: [51, 62], exp: 256, tier: 4 },
  { id: 'lava-e', map: 'lava_mountains', name: '재 정령', element: 'wind', look: 'monster_fairy', tint: 0xe0b090,
    x: 17.6, y: 28.6, r: 1.8, rx: 2.0, ry: 1.4, period: 46000, phase: 2.90, variant: 0,
    hp: 500, damage: [50, 61], exp: 242, tier: 4 },
  { id: 'lava-f', map: 'lava_mountains', name: '마그마 웜', element: 'earth', look: 'monster_earth', tint: 0xe0a080,
    x: 16.2, y: 31.8, r: 1.9, rx: 2.0, ry: 1.4, period: 58000, phase: 4.70, variant: 1,
    hp: 566, damage: [49, 60], exp: 262, tier: 4 },

  /* ── 화산섬 — 분화구를 지키는 것들 ── */
  { id: 'volcano-a', map: 'volcano_island', name: '분화구 골렘', element: 'earth', look: 'monster_earth2', tint: 0xd8a088,
    x: 15, y: 17, r: 1.95, rx: 2.1, ry: 1.5, period: 66000, phase: 1.90, variant: 1,
    hp: 680, damage: [58, 71], exp: 318, tier: 4 },
  { id: 'volcano-b', map: 'volcano_island', name: '재날개', element: 'wind', look: 'monster_bird', tint: 0xe0b0a0,
    x: 27, y: 16, r: 1.85, rx: 2.1, ry: 1.4, period: 44000, phase: 3.40, variant: 0,
    hp: 608, damage: [57, 70], exp: 294, tier: 4 },
  { id: 'volcano-c', map: 'volcano_island', name: '화염 정령', element: 'fire', look: 'monster_fire', tint: 0xffb060,
    x: 30, y: 23, r: 1.85, rx: 2.0, ry: 1.4, period: 47000, phase: 5.20, variant: 3,
    hp: 630, damage: [59, 72], exp: 302, tier: 4 },
  { id: 'volcano-d', map: 'volcano_island', name: '용암 이무기', element: 'water', look: 'monster_water', tint: 0xff9060,
    x: 10.8, y: 23.8, r: 1.9, rx: 2.1, ry: 1.5, period: 54000, phase: 0.50, variant: 2,
    hp: 660, damage: [58, 71], exp: 310, tier: 4 },
  { id: 'volcano-e', map: 'volcano_island', name: '흑요석 골렘', element: 'earth', look: 'monster_earth', tint: 0xb0a0a0,
    x: 26, y: 30, r: 1.95, rx: 2.0, ry: 1.4, period: 62000, phase: 2.80, variant: 1,
    hp: 690, damage: [58, 71], exp: 322, tier: 4 },
  { id: 'volcano-f', map: 'volcano_island', name: '재투성이 늑대', element: 'wind', look: 'monster_wind', tint: 0xd8b0a0,
    x: 8, y: 23.4, r: 1.85, rx: 2.0, ry: 1.4, period: 50000, phase: 4.90, variant: 0,
    hp: 620, damage: [57, 70], exp: 298, tier: 4 },

  /* ── 마왕의 성채 — 마왕군의 본거지 ── */
  { id: 'demon-a', map: 'demon_citadel', name: '마왕 친위대', element: 'fire', look: 'monster_fire', tint: 0xff8070,
    x: 17, y: 12, r: 1.95, rx: 2.1, ry: 1.5, period: 52000, phase: 1.20, variant: 3,
    hp: 780, damage: [66, 80], exp: 366, tier: 4 },
  { id: 'demon-b', map: 'demon_citadel', name: '흑기사', element: 'earth', look: 'monster_earth2', tint: 0x9a8a96,
    x: 26.8, y: 21.8, r: 1.95, rx: 2.1, ry: 1.5, period: 64000, phase: 3.30, variant: 1,
    hp: 820, damage: [65, 79], exp: 384, tier: 4 },
  { id: 'demon-c', map: 'demon_citadel', name: '심연 망령', element: 'wind', look: 'monster_fairy', tint: 0xb090c0,
    x: 11.8, y: 18.6, r: 1.85, rx: 2.0, ry: 1.4, period: 47000, phase: 5.10, variant: 0,
    hp: 740, damage: [67, 81], exp: 352, tier: 4 },
  { id: 'demon-d', map: 'demon_citadel', name: '검은 용 새끼', element: 'fire', look: 'monster_water', tint: 0xa08090,
    x: 28.6, y: 11.2, r: 1.9, rx: 2.1, ry: 1.5, period: 56000, phase: 0.60, variant: 2,
    hp: 800, damage: [66, 80], exp: 374, tier: 4 },
  { id: 'demon-e', map: 'demon_citadel', name: '저주받은 사자', element: 'earth', look: 'monster_cat', tint: 0xc09098,
    x: 33.4, y: 22.6, r: 1.9, rx: 2.0, ry: 1.4, period: 51000, phase: 2.40, variant: 1,
    hp: 760, damage: [66, 80], exp: 360, tier: 4 },
  { id: 'demon-f', map: 'demon_citadel', name: '마족 사제', element: 'water', look: 'monster_fairy', tint: 0xc8a0c8,
    x: 5.6, y: 28.6, r: 1.85, rx: 2.0, ry: 1.4, period: 49000, phase: 4.20, variant: 2,
    hp: 745, damage: [67, 81], exp: 356, tier: 4 },

];

/* ------------------------------------------------------------------
 * 2026-12-01 — 몬스터 레벨 (영무 님 피드백 13번)
 *
 * 필드 이름표와 전투 화면 이름 옆에 `Lv.N`을 붙입니다.
 * 지역마다 권장 레벨 폭(MOB_LEVEL)을 정해 두고, 그 지역 몬스터를 HP 순으로
 * 늘어놓아 아래끝~위끝에 고르게 나눕니다. (HP가 높을수록 높은 레벨)
 *   · 마을·평원은 초보자 사냥터라 Lv.1~4로 낮게,
 *   · 대륙 동선을 따라 달의 숲 13~16 → 마왕의 성채 36~44로 올라갑니다.
 * 숫자를 바꾸려면 이 표만 고치면 됩니다.
 * ------------------------------------------------------------------ */
const MOB_LEVEL = {
  village: [1, 2],
  plains: [3, 4],
  academy: [1, 2],
  forest: [4, 5],
  swamp: [5, 6],
  canyon: [7, 8],
  frost_peak: [9, 10],
  frozen_ruins: [11, 12],
  moon_forest: [13, 16],
  magic_plains: [14, 17],
  lumina_island: [15, 18],
  yailin_port: [16, 19],
  sun_desert: [18, 22],
  forgotten_kingdom: [22, 27],
  dwarf_citadel: [24, 29],
  glacier_island: [27, 33],
  lava_mountains: [30, 37],
  volcano_island: [33, 40],
  demon_citadel: [36, 44]
};

const MOB_LEVEL_CACHE = new Map();

/** 한 지역 몬스터의 레벨 표 (HP 순위 → 지역 권장 폭) */
function mobLevelTable(mapId) {
  const key = mapId || 'village';
  if (MOB_LEVEL_CACHE.has(key)) return MOB_LEVEL_CACHE.get(key);
  const list = cloudsForMapRaw(key).slice().sort((a, b) => (a.hp || 0) - (b.hp || 0));
  const range = MOB_LEVEL[key] || MOB_LEVEL.village;
  const table = new Map();
  const n = list.length;
  list.forEach((c, i) => {
    const t = n <= 1 ? 0 : i / (n - 1);
    table.set(c.id, Math.round(range[0] + t * (range[1] - range[0])));
  });
  MOB_LEVEL_CACHE.set(key, table);
  return table;
}

/** 몬스터 하나의 레벨 (Lv.N) */
function monsterLevelOf(c) {
  if (!c) return 1;
  if (Number.isFinite(c.lv) && c.lv > 0) return Math.round(c.lv);
  const table = mobLevelTable(cloudMapOf(c));
  return table.get(c.id) || 1;
}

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

/* 레벨 표를 만들 때만 쓰는 내부 함수 (cloudsForMap과 같은 값을 돌려줍니다) */
function cloudsForMapRaw(mapId) {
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
      level: monsterLevelOf(c),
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
  module.exports = {
    MONSTER_CLOUDS, cloudMapOf, cloudTierOf, cloudsForMap, cloudPosAt, cloudsAt,
    MOB_LEVEL, monsterLevelOf, mobLevelTable
  };
}
