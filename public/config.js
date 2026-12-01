'use strict';

/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — 세계/지역 설정
 * 소드리아 대륙. 허브는 '초보자의 마을' → '제국' 두 단계.
 * 지역(Scene)을 추가하려면 REGIONS에 항목을 하나 더 넣고
 * main.js에서 createRegionScene(region)을 같은 방식으로 등록하면 됩니다.
 *
 * 지금 들어 있는 지역 8곳:
 *   1막 — 초보자의 마을(village) → 바람의 평원(plains) → 제국 아카데미(academy) → 비밀의 숲(forest)
 *   2막 — 그림자 늪지(swamp) → 용굴 협곡(canyon) → 서리 봉우리(frost_peak) → 얼어붙은 고대 유적(frozen_ruins)
 * 성문(portals)으로 이어져 있고, 지도 팝업의 대륙 지도는 CONTINENT_NODES·CONTINENT_ROUTE를 봅니다.
 * ------------------------------------------------------------------ */

const CONTINENT = {
  name: '소드리아',
  hubs: ['초보자의 마을', '제국']
};

/** Step 10 — 성곽 도시의 성벽 둘레 점 (타원을 n각형으로 잘라 만든 폴리라인) */
function ringPts(cx, cy, rx, ry, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.round((cx + Math.cos(a) * rx) * 100) / 100, Math.round((cy + Math.sin(a) * ry) * 100) / 100]);
  }
  return pts;
}

/** Step 12 — 밭 한 칸에 깔 밀 그림 줄 — 2.4×1.9타일 간격으로 빈틈없이 깝니다. */
function wheatField(x0, y0, x1, y1) {
  const out = [];
  let row = 0;
  for (let y = y0; y <= y1; y += 1.9, row++) {
    for (let x = x0 + (row % 2) * 1.2; x <= x1; x += 2.4) {
      out.push({ look: 'v-crops', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, s: 1.0, flat: true });
    }
  }
  return out;
}

/* ------------------------------------------------------------------
 * Step 5 — 지역(맵) 두 곳: 초보자의 마을 ↔ 바람의 평원
 *
 * 두 지역은 성문(포탈)으로 이어집니다. 포탈의 좌표·반경·도착 지점을
 * 여기 한 곳에 두어 서버(이동 검증)와 브라우저(성문 앞 자동 진입)가
 * 같은 값을 봅니다.
 *   portals[].x, y   포탈 중심 (타일 좌표)
 *   portals[].r      들어가면 이동하는 반경
 *   portals[].arrive 상대 지역에 도착하는 자리
 *   portals[].to     이동할 지역 key
 *   gate             성문 그림(기둥·이정표 글자)을 그릴 자리
 * ------------------------------------------------------------------ */

const REGIONS = {
  /* ── 1. 초보자의 마을 (2026-11-28 — 아담하고 밀도 있는 성곽 마을로 다시 지음) ──
   * 94×84로 넓혔던 성곽 도시를 62×56으로 줄여, 성문에서 광장까지·광장에서
   * 시장과 별 광장까지 걷는 거리를 쾌적하게 줄였습니다. 구도와 동선은 그대로입니다.
   *   · 돌 성벽이 마을을 둘러싸고, 가운데 원형 분수 광장 + 사방으로 뻗는 돌길
   *   · 북쪽 성문(바람의 평원으로 나가는 성문) · 남동쪽 작은 성문(남문 · 강가)
   *   · 북서쪽 풍차 · 밀밭 · 울타리 · 수레 / 북동쪽 푸른 지붕 대저택(성당풍)
   *   · 동쪽 줄무늬 천막 시장 · 남동쪽 별 문양 수련 광장 / 남쪽 강과 나무 다리
   * 지도 기능(world.js): pavings · plots · streams · bridges · walls · wallGaps ·
   *   blockers · starPaving — 자세한 설명은 world.js 머리말.
   */
  village: {
    key: 'village',
    sceneKey: 'region-village',
    name: '초보자의 마을',
    label: '초보자의 마을',
    stage: 1,
    festival: true,          // Step 7 — 장면 1의 축제날 등불
    world: {
      seed: 20261207,
      w: 62,
      h: 56,
      // Step 12 — 고품질 타일셋(1~5단계): 바닥·건물·나무·소품을 시트 그림으로
      art: 'hd',
      // 따뜻한 돌바닥과 짙은 풀빛 — 그림의 톤
      palette: {
        grass: [88, 140, 70], grassL: [104, 156, 80], grassD: [74, 122, 58],
        tuft: [62, 104, 52], flower: [238, 224, 140],
        path: [176, 146, 100], pathL: [190, 160, 112], pathD: [156, 126, 86],
        stoneA: [168, 164, 152], stoneB: [160, 156, 144], stoneD: [148, 144, 132],
        stoneL: [182, 178, 165], stoneRim: [126, 122, 112], grout: [110, 106, 98],
        waterM: [62, 124, 176], waterL: [84, 148, 196], waterHi: [126, 190, 224], foam: [192, 228, 244],
        sand: [206, 190, 146], sandD: [180, 164, 124],
        rock: [104, 100, 92], rockL: [124, 118, 108], rockD: [84, 80, 72]
      },
      mini: { 0: '#31502f', 1: '#7c6a44', 2: '#8a8578', 3: '#2b5a80', 4: '#5a3a26', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      // 2026-11-28 — 62×56 아담한 성곽 마을. 성벽 안 지름 43×34타일(예전 68×56의 약 0.63)
      plaza: { x: 31, y: 27.6, r: 6.2 },
      plazaCross: false,
      // 남동쪽 별 문양 수련 광장
      starPaving: [{ x: 43.5, y: 33.0, r: 3.9 }],
      // 광장에서 사방으로 뻗는 돌길
      pavings: [
        { pts: [[31.0, 27.6], [31.0, 11.2]], w: 3.5 },                 // 북쪽 큰길 → 북문
        { pts: [[31.0, 27.6], [35.4, 36.4], [40.1, 43.2]], w: 3.2 },   // 남쪽 큰길 → 남문
        { pts: [[31.0, 27.6], [41.5, 27.6]], w: 3.1 },                 // 동쪽 큰길
        { pts: [[41.5, 27.6], [41.5, 22.5], [40.8, 19.7]], w: 2.7 },   // 대저택 앞길
        { pts: [[41.5, 27.6], [43.5, 30.4], [43.5, 33.0]], w: 2.9 },   // 시장길 → 별 광장
        { pts: [[31.0, 27.6], [22.6, 27.9], [18.2, 28.5]], w: 2.9 },   // 서쪽 길
        { pts: [[31.0, 27.6], [24.9, 32.8], [20.5, 36.7]], w: 2.6 },   // 남서쪽 길
        { x: 43.5, y: 33.0, r: 3.9 }                                   // 별 광장 바닥
      ],
      // 북서쪽 풍차 밭 — 울타리 안 이랑 세 블록 (2026-11-28 — 농가 앞마당을 덮던 네 번째 이랑은 걷어냄)
      plots: [
        { x0: 16.1, y0: 17.2, x1: 20.6, y1: 20.6 },
        { x0: 15.5, y0: 21.9, x1: 20.0, y1: 25.2 },
        { x0: 21.0, y0: 17.4, x1: 25.1, y1: 20.6 }
      ],
      // 성벽 밖으로 크게 휘어 흐르는 강
      streams: [{ pts: [[1.0, 21.9], [2.9, 24.4], [4.8, 27.4], [6.4, 31.0], [7.9, 34.7], [9.9, 38.3], [12.4, 41.4], [15.6, 43.8], [19.3, 45.9], [23.1, 47.4], [26.9, 48.6], [30.7, 49.3], [34.5, 49.6], [38.3, 49.7], [42.1, 49.5], [45.9, 49.0], [49.6, 48.0], [53.4, 46.5], [57.2, 45.0], [62.0, 43.8]], w: 3.8 }],
      // 강을 건너는 나무 다리 (판자면 4타일)
      bridges: [{ x0: 39.6, y0: 46.2, x1: 42.2, y1: 52.6 }],
      // 성벽 링 — 안쪽 지름 43×34타일
      walls: [{ pts: ringPts(31, 28, 21.5, 17, 88), w: 1.5 }],
      // 성문 자리(성벽을 비웁니다): 북문 · 남문
      wallGaps: [{ x: 31, y: 11.0, r: 2.2 }, { x: 40.1, y: 43.3, r: 1.9 }],
      // 분수대 자리 (그림만 있고 발은 못 디딤)
      blockers: [{ x: 30, y: 26, w: 3, h: 3 }],
      buildings: [
        { x: 34, y: 14, w: 8, h: 5, kind: 'manor', roof: 'navy' },   // 북동쪽 대저택(성당풍)
        { x: 44, y: 17, w: 3, h: 2, kind: 'side', roof: 'navy' },     // 대저택 곁채(동쪽 지붕)
        { x: 34, y: 19, w: 3, h: 2, kind: 'side', roof: 'blue' },     // 대저택 앞 상점
        { x: 25, y: 15, w: 4, h: 3, kind: 'side', roof: 'red' },      // 북쪽 큰길 서편 집
        { x: 20, y: 25, w: 4, h: 3, kind: 'side', roof: 'blue' },     // 북서쪽 집(농가)
        { x: 45, y: 21, w: 4, h: 3, kind: 'side', roof: 'red' },      // 대저택 동편 집
        { x: 33, y: 22, w: 4, h: 3, kind: 'side', roof: 'blue' },     // 광장 북동쪽 집
        { x: 17, y: 30, w: 4, h: 3, kind: 'side', roof: 'blue' },     // 서쪽 집
        { x: 25, y: 34, w: 4, h: 3, kind: 'side', roof: 'red' },      // 남서쪽 집
        { x: 28, y: 38, w: 4, h: 3, kind: 'side', roof: 'blue' },     // 남쪽 집
        { x: 20, y: 39, w: 4, h: 3, kind: 'side', roof: 'red' },      // 남서쪽 외곽 집
        { x: 47, y: 29, w: 4, h: 3, kind: 'side', roof: 'red' },      // 별 광장 북동쪽 집
        { x: 22, y: 22, w: 3, h: 2, kind: 'side', roof: 'red' }       // 밭 곁 농가 (밀밭 밖 앞마당)
      ],
      // 성벽 밖 길 · 강가 길 · 숲길 (흙길)
      lanes: [
        { pts: [[31, 10.8], [31, 7.4], [31.6, 4.4]], w: 2.2 },                                     // 북문 밖
        { pts: [[40.1, 43.1], [40.4, 45.3], [40.6, 47.1]], w: 2.2 },                               // 남문 밖 → 다리
        { pts: [[40.6, 52.0], [37.6, 52.4], [32.6, 52.8], [27.6, 52.6], [22.5, 52.2], [17.4, 51.6]], w: 2.0 }, // 다리 건너 숲길
        { pts: [[13.0, 38.9], [16.1, 41.0], [19.9, 42.6]], w: 1.9 },                               // 강가 길
        { pts: [[52.8, 26.8], [55.3, 23.8], [56.6, 20.7]], w: 1.7 },                               // 동쪽 성벽 밖 오솔길
        { pts: [[8.1, 25.6], [5.5, 26.8], [3.0, 28.0]], w: 1.9 }                                   // 서쪽 성벽 밖 오솔길
      ],
      trees: {
        border: true,
        variants: [0, 0, 1, 2],
        // 성 안(성벽 링 안)은 나무를 심지 않습니다 — 마당 나무는 소품으로 따로 세웁니다
        clear: [
          { x0: 10, y0: 12, x1: 53, y1: 44 },
          [31, 11.0, 2.4], [31, 7.4, 2.2], [31.6, 4.4, 2.2],
          [40.1, 43.3, 2.4], [40.4, 45.3, 2.2], [40.6, 47.1, 2.2], [40.6, 52.0, 2.2],
          [37.6, 52.4, 2.2], [32.6, 52.8, 2.2], [27.6, 52.6, 2.2], [22.5, 52.2, 2.2], [17.4, 51.6, 2.2],
          [13.0, 38.9, 2.0], [16.1, 41.0, 2.0], [19.9, 42.6, 2.0],
          [52.8, 26.8, 1.8], [55.3, 23.8, 1.8], [56.6, 20.7, 1.8],
          [8.1, 25.6, 1.8], [5.5, 26.8, 1.8], [3.0, 28.0, 1.8],
          // 사냥터 자리 — 몬스터 구름이 나무에 끼지 않게 비워 둡니다
          [41.5, 45.7, 3.0], [7.5, 24.5, 3.0], [25.5, 52.6, 2.8], [44.5, 52.6, 2.8],
          [31, 5.5, 3.0], [55.5, 30.0, 3.0]
        ],
        clusters: [
          [5, 8], [11, 5], [17, 4], [23, 4], [29, 3], [36, 4], [42, 5], [48, 8], [54, 10], [58, 14],
          [58, 20], [57, 34], [55, 40], [51, 45], [47, 48], [43, 50], [36, 54], [30, 54], [24, 54],
          [18, 53], [12, 50], [7, 46], [5, 42], [4, 36], [4, 30], [6, 18], [4, 13], [9, 54], [15, 48],
          [21, 48], [26, 46], [50, 52], [56, 46], [60, 24], [60, 34], [34, 2], [46, 14], [34, 51],
          [16, 44], [8, 38], [54, 18], [50, 40], [12, 22], [10, 34], [42, 46], [38, 47]
        ]
      },
      // 그림에 있는 건물 · 소품 (그림은 textures.js의 코드 픽셀)
      props: [
        /* 중앙 분수 광장 — 2단 분수대 + 깃발 10 + 화단 6
         * 2026-11-28 — 분수대는 받침 타원 중심(ay 0.769)이 광장 원의 중심에 오도록 세웁니다.
         * (예전에는 그림 아랫변을 타일 좌표에 맞춰 분수가 광장 한가운데에서 1.5타일 위로 떠 보였습니다) */
        { look: 'v-fountain', x: 31, y: 27.6, s: 1.4, ay: 0.769 },
        { look: 'v-banner', x: 37.4, y: 29.4 },
        { look: 'v-banner', x: 34.6, y: 31.4 },
        { look: 'v-banner', x: 31.1, y: 32.4 },
        { look: 'v-banner', x: 27.3, y: 31.5 },
        { look: 'v-banner', x: 24.9, y: 29.3 },
        { look: 'v-banner', x: 24.9, y: 26.2 },
        { look: 'v-banner', x: 27.2, y: 24.0 },
        { look: 'v-banner', x: 30.9, y: 23.0 },
        { look: 'v-banner', x: 35.4, y: 25.0 },
        { look: 'v-banner', x: 37.3, y: 26.0 },
        { look: 'v-flowerbed', x: 34.4, y: 29.2, s: 0.95, flat: true },
        { look: 'v-flowerbed', x: 31.0, y: 30.7, s: 0.95, flat: true },
        { look: 'v-flowerbed', x: 27.5, y: 29.2, s: 0.95, flat: true },
        { look: 'v-flowerbed', x: 27.5, y: 26.0, s: 0.95, flat: true },
        { look: 'v-flowerbed', x: 31.0, y: 24.5, s: 0.95, flat: true },
        { look: 'v-flowerbed', x: 34.4, y: 26.0, s: 0.95, flat: true },
        /* 광장 둘레 마당 나무 */
        { look: 'tree_broad', x: 23.3, y: 24.6, s: 0.95 },
        { look: 'tree_small', x: 38.5, y: 24.6, s: 0.9 },
        { look: 'tree_broad', x: 38.6, y: 31.4, s: 0.95 },
        { look: 'tree_small', x: 23.4, y: 31.4, s: 0.9 },
        /* 북서쪽 풍차 · 밭 · 울타리 · 수레
         * 2026-11-28 — 밀밭은 울타리 안 세 이랑으로 정리. 농가 앞마당(밀밭 남쪽)에는
         * 이랑·밀을 깔지 않고, 밭에 섞여 있던 나무 상자는 수레·건초 곁으로 옮겼습니다. */
        { look: 'v-windmill', x: 14.6, y: 21.8, s: 1.05 },
        ...wheatField(16.8, 18.0, 19.9, 19.6),
        ...wheatField(16.1, 22.4, 19.5, 24.6),
        ...wheatField(21.4, 17.9, 24.8, 20.3),
        { look: 'v-hay', x: 15.3, y: 26.4, s: 0.85 },
        { look: 'v-hay', x: 17.2, y: 26.9, s: 0.78, flip: true },
        { look: 'v-cart', x: 14.0, y: 29.0, s: 1.0 },
        { look: 'v-barrel', x: 12.2, y: 26.6, s: 0.95 },
        { look: 'v-crate', x: 12.0, y: 27.8, s: 0.72 },
        { look: 'fence_long', x: 15.8, y: 21.2, s: 0.8 },
        { look: 'fence_long', x: 17.6, y: 21.2, s: 0.8 },
        { look: 'fence_long', x: 15.4, y: 25.6, s: 0.8 },
        { look: 'fence_long', x: 17.2, y: 25.6, s: 0.8 },
        { look: 'fence_long', x: 20.9, y: 21.7, s: 0.72, flip: true },
        { look: 'fence_long', x: 20.4, y: 17.0, s: 0.72, flip: true },
        { look: 'fence_long', x: 25.6, y: 19.2, s: 0.72, flip: true },
        /* 북동쪽 대저택 앞마당 · 첨탑 */
        { look: 'v-stairs', x: 41.7, y: 19.9, s: 0.95 },
        { look: 'v-banner', x: 37.4, y: 20.4, s: 0.95 },
        { look: 'v-banner', x: 43.6, y: 20.4, s: 0.95 },
        { look: 'v-flowerbed', x: 39.2, y: 20.7, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 42.0, y: 20.7, s: 0.9, flat: true },
        { look: 'tree_broad', x: 33.2, y: 17.6, s: 0.9 },
        /* 동쪽 시장 거리 — 줄무늬 천막 두 줄 */
        { look: 'v-stall', x: 38.6, y: 22.6, s: 0.9 },
        { look: 'v-stall-red', x: 40.2, y: 24.2, s: 0.9 },
        { look: 'v-stall', x: 43.4, y: 24.0, s: 0.9, flip: true },
        { look: 'v-stall', x: 44.6, y: 27.4, s: 0.9 },
        { look: 'v-stall-red', x: 45.8, y: 28.8, s: 0.9 },
        { look: 'v-stall', x: 42.0, y: 27.5, s: 0.9, flip: true },
        { look: 'v-stall-red', x: 43.2, y: 29.0, s: 0.9, flip: true },
        { look: 'v-barrel', x: 41.4, y: 25.8, s: 0.95 },
        { look: 'v-crate', x: 44.2, y: 26.0, s: 0.7 },
        { look: 'v-barrel', x: 37.4, y: 21.0, s: 0.9 },
        { look: 'v-crate', x: 44.6, y: 24.6, s: 0.7 },
        { look: 'tree_small', x: 47.0, y: 34.6, s: 0.85 },
        /* 남동쪽 별 문양 수련 광장 */
        { look: 'v-pillar-banner', x: 43.5, y: 28.7, s: 1.35 },
        { look: 'v-pillar-banner', x: 39.2, y: 33.0, s: 1.35 },
        { look: 'v-pillar-banner', x: 47.8, y: 33.0, s: 1.35 },
        { look: 'v-pillar-banner', x: 43.5, y: 37.3, s: 1.35 },
        { look: 'v-flowerbed', x: 43.5, y: 28.6, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 43.5, y: 37.4, s: 0.9, flat: true },
        { look: 'tree_broad', x: 49.6, y: 33.8, s: 0.95 },
        { look: 'tree_broad', x: 47.8, y: 19.2, s: 0.9 },
        /* 성문 · 망루 */
        { look: 'v-gate', x: 31.0, y: 10.9, s: 1.45 },
        { look: 'v-gate', x: 40.0, y: 43.0, s: 1.15 },
        { look: 'v-stairs', x: 39.9, y: 44.6, s: 0.85 },
        { look: 'v-tower', x: 52.1, y: 28.2, s: 1.15 },
        { look: 'v-tower', x: 49.3, y: 36.6, s: 1.1 },
        { look: 'v-tower', x: 31.0, y: 45.0, s: 1.15 },
        { look: 'v-tower', x: 20.4, y: 42.7, s: 1.1 },
        { look: 'v-tower', x: 12.7, y: 36.6, s: 1.1 },
        { look: 'v-tower', x: 9.9, y: 28.2, s: 1.1 },
        { look: 'v-tower', x: 12.7, y: 19.6, s: 1.1 },
        { look: 'v-tower', x: 20.4, y: 13.4, s: 1.1 },
        { look: 'v-tower', x: 41.6, y: 13.4, s: 1.1 },
        { look: 'v-tower', x: 49.3, y: 19.6, s: 1.1 },
        { look: 'v-tower', x: 24.6, y: 11.6, s: 1.05 },
        { look: 'v-tower', x: 37.4, y: 11.6, s: 1.05 },
        /* 2026-11-28 — 건물 문 앞 발판(들어가는 자리 표시) */
        { look: 'in-mat', x: 23.5, y: 28.5, s: 0.95, flat: true },
        { look: 'in-mat', x: 36.5, y: 25.5, s: 0.95, flat: true },
        /* 강 · 다리 */
        { look: 'v-bridge-long', x: 40.9, y: 50.4, s: 0.95, flat: true, z: -4 },
        /* 길가 화초 · 덤불 */
        { look: 'bush_a', x: 21.6, y: 29.4, s: 0.9 },
        { look: 'bush_b', x: 32.6, y: 22.0, s: 0.85 },
        { look: 'plant_a', x: 39.6, y: 27.0, s: 0.85 },
        { look: 'plant_b', x: 28.4, y: 26.2, s: 0.85 },
        { look: 'bush_a', x: 34.0, y: 36.0, s: 0.9 },
        { look: 'plant_c', x: 24.2, y: 38.4, s: 0.85 },
        { look: 'bush_b', x: 21.6, y: 23.6, s: 0.85 },
        { look: 'plant_a', x: 46.4, y: 26.6, s: 0.85 },
        { look: 'bush_a', x: 32.6, y: 39.4, s: 0.9 },
        { look: 'plant_b', x: 41.6, y: 38.8, s: 0.85 },
        /* 성벽 안 빈 마당 — 나무와 화단 */
        { look: 'tree_broad', x: 12.2, y: 24.6, s: 0.95 },
        { look: 'tree_small', x: 11.6, y: 29.6, s: 0.9 },
        { look: 'tree_broad', x: 13.8, y: 33.6, s: 0.95 },
        { look: 'tree_small', x: 16.4, y: 36.4, s: 0.9 },
        { look: 'tree_broad', x: 23.4, y: 42.2, s: 0.95 },
        { look: 'tree_small', x: 28.4, y: 41.0, s: 0.9 },
        { look: 'tree_broad', x: 33.0, y: 40.4, s: 0.95 },
        { look: 'tree_small', x: 19.6, y: 15.2, s: 0.9 },
        { look: 'tree_broad', x: 11.4, y: 18.6, s: 0.9 },
        { look: 'tree_small', x: 48.6, y: 24.6, s: 0.85 },
        { look: 'tree_broad', x: 23.6, y: 13.6, s: 0.9 },
        { look: 'v-flowerbed', x: 14.4, y: 35.6, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 26.2, y: 41.4, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 15.4, y: 23.4, s: 0.85, flat: true },
        /* 마당 나무 (성 안) */
        { look: 'tree_broad', x: 26.6, y: 19.0, s: 0.9 },
        { look: 'tree_small', x: 28.8, y: 21.0, s: 0.85 },
        { look: 'tree_broad', x: 21.2, y: 33.0, s: 0.9 },
        { look: 'tree_small', x: 19.4, y: 28.2, s: 0.85 },
        { look: 'tree_broad', x: 29.4, y: 34.6, s: 0.9 },
        { look: 'tree_small', x: 32.4, y: 39.0, s: 0.85 },
        { look: 'tree_broad', x: 24.6, y: 39.6, s: 0.9 },
        { look: 'tree_small', x: 17.6, y: 33.6, s: 0.85 },
        { look: 'tree_broad', x: 32.0, y: 17.6, s: 0.9 },
        { look: 'tree_small', x: 34.6, y: 12.4, s: 0.85 },
        { look: 'tree_broad', x: 36.6, y: 12.4, s: 0.85 },
        { look: 'tree_small', x: 30.4, y: 14.6, s: 0.85 },
        { look: 'tree_broad', x: 50.4, y: 24.2, s: 0.9 },
        { look: 'tree_small', x: 41.6, y: 39.6, s: 0.85 },
        { look: 'tree_broad', x: 19.6, y: 16.6, s: 0.9 }
      ],
      gates: [
        // 북문은 아치 성문 그림(v-gate)을 따로 세우므로 기둥을 세우지 않습니다
        { x: 31.0, y: 10.8, label: '바람의 평원 →', noPosts: true },
        { x: 40.0, y: 42.8, label: '남문 · 강가', noPosts: true }
      ]
    },
    spawn: [
      [29.9, 30.6], [32.1, 30.6], [29.1, 29.6], [32.8, 29.6],
      [31.0, 31.4], [28.6, 31.0], [33.5, 31.0], [30.4, 31.0],
      [31.6, 31.0], [29.5, 32.2]
    ],
    // 쓰러졌을 때 안전하게 돌아오는 자리 (분수 광장 남쪽)
    safe: { x: 31, y: 31.7 },
    portals: [
      { id: 'village-north', to: 'plains', label: '바람의 평원', x: 31.0, y: 12.2, r: 2.0, arrive: { x: 7.4, y: 19.5 } },
      /* 2026-11-28 — 작은 건물 문 앞 → 실내. 문 앞 발판에서 묻고, 들어가면 방 안으로. */
      { id: 'village-house', to: 'village_house', label: '민가', ask: '들어가시겠습니까?', action: '들어가기', x: 23.5, y: 28.5, r: 1.0, arrive: { x: 9.8, y: 7.8 } },
      { id: 'village-inn', to: 'village_inn', label: '여관', ask: '들어가시겠습니까?', action: '들어가기', x: 36.5, y: 25.5, r: 1.0, arrive: { x: 11.4, y: 8.4 } }
    ]
  },

  plains: {
    key: 'plains',
    sceneKey: 'region-plains',
    name: '바람의 평원',
    label: '바람의 평원',
    stage: 2,
    world: {
      seed: 20261127,
      w: 44,
      h: 38,
      // Step 12 — 고품질 타일셋
      art: 'hd',
      // 마을보다 볕에 바랜 풀빛 — 바람길은 밝은 흙빛
      palette: {
        grass: [108, 146, 78], grassL: [126, 164, 90], grassD: [92, 128, 66],
        tuft: [78, 112, 56], flower: [232, 216, 142],
        path: [190, 176, 138], pathL: [206, 194, 156], pathD: [170, 156, 122],
        rock: [104, 98, 88], rockL: [124, 117, 105], rockD: [82, 77, 70]
      },
      // 바람이 지나간 길 — 굽이치는 흙길 세 줄
      lanes: [
        { pts: [[4, 19.5], [12, 16], [20, 18.5], [28, 13.5], [36, 15.5], [44, 12.5]], w: 2.6 },
        { pts: [[6, 9], [15, 12.5], [24, 8.5], [33, 11], [43, 8]], w: 1.9 },
        { pts: [[7, 31], [16, 26.5], [25, 30], [34, 26.5], [43, 29]], w: 1.9 }
      ],
      // 성문 앞 넓은 마당 (서쪽 = 마을, 동쪽 = 제국 아카데미)
      roads: [
        { x0: 0, y0: 18, x1: 8, y1: 21 },
        { x0: 36, y0: 11, x1: 44, y1: 14 }
      ],
      // 바위 — 길을 막는 지형 (쿼터뷰 바위 그림)
      rocks: [
        { x: 12, y: 22, r: 2.1 }, { x: 20, y: 14, r: 1.7 }, { x: 28, y: 26, r: 2.3 },
        { x: 36, y: 20, r: 1.8 }, { x: 31, y: 33, r: 1.9 }, { x: 6, y: 6, r: 1.5 }
      ],
      trees: {
        border: true,
        clusters: [[10, 32], [26, 33], [40, 26], [8, 13], [42, 10], [3, 29]]
      },
      gate: { x: 3.4, y: 19.5, label: '← 초보자의 마을' },
      // Step 7 — 성문이 둘이 되어 목록으로 그립니다 (gates). gate는 옛 설정과의 호환용.
      gates: [
        { x: 3.4, y: 19.5, label: '← 초보자의 마을' },
        { x: 40.6, y: 12.5, label: '제국 아카데미 →' }
      ]
    },
    spawn: [
      [7.4, 19.5], [7.8, 20.7], [6.8, 18.4], [8.6, 19.2],
      [7.6, 17.6], [8.6, 20.9], [6.4, 20.2], [9.2, 18.6]
    ],
    safe: { x: 7.4, y: 19.5 },
    portals: [
      // Step 10 — 마을의 북문 안쪽으로 도착합니다
      { id: 'plains-west', to: 'village', label: '초보자의 마을', x: 1.9, y: 19.5, r: 1.6, arrive: { x: 31.0, y: 15.8 } },
      // Step 7 — 평원 동쪽 성문 → 제국 아카데미 (시나리오 장면 3)
      { id: 'plains-east', to: 'academy', label: '제국 아카데미', x: 42.0, y: 12.5, r: 1.6, arrive: { x: 5.8, y: 40.5 } }
    ]
  },

  /* ── Step 7 · 2026-11-29 — 제국 아카데미: 성곽 도시 (참고 그림 구도로 다시 지음) ──
   * 성벽이 도시를 두르고, 가운데 원형 분수 광장에서 사방으로 길이 뻗습니다.
   *   · 북쪽(화면 위)   본관 — 파란 별 깃발의 제국 아카데미. 정문 앞 포탈로 4층 계단식 홀에 들어갑니다
   *   · 광장 사방       기사 석상 4기 · 계단식 원형 광장
   *   · 왼쪽/오른쪽     금빛 마법진 광장 · 파란빛 마법진 광장(마법 기둥·계단 진입로)
   *   · 동쪽            콜로세움 / 북동 도서관 / 남서 상점가 / 남쪽 주택가
   *   · 남쪽            정문 문루(파란 별 깃발) · 성벽 망루 · 성벽 밖 강물과 폭포
   * 88×76 — 다이아몬드 지도의 오른쪽 위(작은 x+y)가 화면 위쪽입니다.
   */
  academy: {
    key: 'academy',
    sceneKey: 'region-academy',
    name: '제국 아카데미',
    label: '제국 아카데미',
    stage: 3,
    world: {
      seed: 20261129,
      w: 88,
      h: 76,
      art: 'hd',
      plaza: { x: 44, y: 38, r: 9.2 },
      plazaCross: false,
      /* 돌길·광장 (pavings) — 중앙 광장 · 본관 마당 · 마법진 광장 두 곳 · 콜로세움 · 상점가 · 주택가 */
      pavings: [
        { pts: [[2, 40], [14, 40], [30, 39.4], [40, 38.6], [44, 38]], w: 5.4 },       // 서쪽 대로
        { pts: [[44, 38], [58, 38.8], [72, 39.4], [86, 40]], w: 5.4 },                  // 동쪽 대로
        { pts: [[44, 38], [38, 33], [32, 28.8], [30, 26.6]], w: 5.0 },                  // 본관 진입로
        { x: 30, y: 29.0, r: 5.4 },                                                     // 본관 앞 대리석 마당
        { pts: [[44, 38], [39, 42], [33, 48], [28, 56]], w: 3.6 },                      // 금빛 마법진 길
        { x: 28, y: 56, r: 5.8 },                                                       // 금빛 마법진 광장
        { pts: [[44, 38], [48, 36], [51, 34], [54, 32]], w: 3.6 },                      // 파란빛 마법진 길
        { x: 54, y: 32, r: 5.8 },                                                       // 파란빛 마법진 광장
        { pts: [[44, 38], [52, 34], [58, 30], [61, 27]], w: 4.8 },                      // 콜로세움 길
        { x: 61, y: 23.5, r: 8.6 },                                                     // 콜로세움 둘레 돌마당
        { pts: [[44, 38], [40, 42.5], [34, 47], [30, 50.5]], w: 4.2 },                  // 상점가 거리
        { pts: [[44, 38], [48, 44], [50, 50], [48, 56]], w: 4.2 },                      // 주택가 거리
        { pts: [[30, 50.5], [27, 55], [24, 60]], w: 3.2 },                              // 남서 골목
        { pts: [[44, 38], [53, 47], [63, 55], [71, 60.5]], w: 3.6 },                    // 남쪽 정문 길
        { x: 4.2, y: 40, r: 3.2 }, { x: 83.8, y: 40, r: 3.2 },                         // 성문 앞 마당
        /* 2026-12-01 — 제국의 대륙 성문 네 곳으로 이어지는 길 (북·북동·남서) */
        { pts: [[44, 8.4], [44, 19], [40.6, 22.6], [39.2, 28.6], [40.6, 33], [43, 36.4], [44, 38]], w: 3.2 },  // 북문 길 (달의 숲)
        { pts: [[69.4, 15.6], [67, 18], [66, 22], [63, 27], [59, 31], [54, 34], [48, 36.6], [44, 38]], w: 3.2 }, // 북동문 길 (빙하의 섬)
        { pts: [[23.6, 60.4], [20.4, 61.6], [17.8, 63.2]], w: 2.8 }                    // 남서문 길 (마법의 평원)
      ],
      // 분수대 자리 · 기사 석상 네 기 자리(발 디딤 막힘)
      blockers: [
        { x: 43, y: 37, w: 3, h: 3 },
        { x: 36, y: 30, w: 1, h: 1 }, { x: 51, y: 30, w: 1, h: 1 },
        { x: 36, y: 45, w: 1, h: 1 }, { x: 51, y: 45, w: 1, h: 1 }
      ],
      buildings: [
        /* 본관(교무관) — 파란 별 깃발이 걸린 웅장한 아카데미 건물. 정문 앞 계단 위가 4층 계단식 홀입니다 */
        { x: 22, y: 19, w: 16, h: 7, kind: 'hall', art: 'academy', artScale: 0.99 },
        /* 콜로세움 — tileset-hd의 원형 투기장 그림(발자국 전체가 막힘) */
        { x: 56, y: 16, w: 10, h: 10, kind: 'hall', art: 'colosseum', artScale: 0.98, flip: false },
        { x: 42, y: 25, w: 5, h: 4, kind: 'side', roof: 'navy' },   // 도서관
        { x: 14, y: 27, w: 5, h: 4, kind: 'side', roof: 'red' },    // 기숙사(서북)
        { x: 16, y: 46, w: 5, h: 4, kind: 'side', roof: 'red' },    // 서쪽 별관 — 붉은 카펫
        { x: 50, y: 22, w: 5, h: 4, kind: 'side', roof: 'navy' },   // 동쪽 별관 — 붉은 카펫
        { x: 28, y: 41, w: 4, h: 3, kind: 'side', roof: 'blue' },   // 상점가 1
        { x: 25, y: 45, w: 4, h: 3, kind: 'side', roof: 'red' },    // 상점가 2(아카데미 상점)
        { x: 34, y: 49, w: 4, h: 3, kind: 'side', roof: 'blue' },   // 상점가 3
        { x: 52, y: 42, w: 4, h: 3, kind: 'side', roof: 'red' },    // 주택가 1
        { x: 52, y: 48, w: 4, h: 3, kind: 'side', roof: 'blue' },   // 주택가 2
        { x: 44, y: 52, w: 4, h: 3, kind: 'side', roof: 'red' },    // 주택가 3
        { x: 50, y: 56, w: 4, h: 3, kind: 'side', roof: 'blue' },   // 주택가 4
        { x: 56, y: 54, w: 4, h: 3, kind: 'side', roof: 'red' }     // 주택가 5
      ],
      // 본관 앞 계단 자리
      steps: { x0: 27, x1: 33, y: 26 },
      /* 도시를 두르는 성벽 — 성문·정문 자리는 비웁니다 */
      walls: [{ pts: ringPts(44, 38, 41, 34, 140), w: 2.4 }],
      wallGaps: [
        { x: 3.1, y: 40, r: 3.9 },      // 서쪽 성문
        { x: 84.9, y: 40, r: 3.9 },     // 동쪽 성문
        { x: 73.0, y: 62.0, r: 4.6 },   // 남쪽 정문 (드워프의 성채)
        /* 2026-12-01 — 제국의 대륙으로 열린 성문 셋 */
        { x: 44.0, y: 4.4, r: 4.0 },    // 북문 — 달의 숲
        { x: 71.0, y: 12.2, r: 3.6 },   // 북동문 — 빙하의 섬
        { x: 17.8, y: 63.2, r: 3.0 }    // 남서문 — 마법의 평원
      ],
      /* 성벽 밖 강물 — 왼쪽 아래와 오른쪽 위로 크게 휘어 흐릅니다 */
      streams: [
        { pts: [[0, 48], [5, 54], [9, 60], [14, 66], [21, 71], [29, 74], [38, 75]], w: 4.4 },
        { pts: [[88, 24], [83, 19], [78, 14], [72, 8], [66, 2]], w: 4.4 }
      ],
      /* 성곽 탑 · 남쪽 정문 문루 · 마법 기둥 · 기사 석상 · 마법진 · 붉은 카펫 */
      props: [
        /* ── 중앙 분수 광장 — 분수대 · 계단 고리 · 기사 석상 4기 · 깃발 기둥 · 등불 ── */
        { look: 'v-fountain', x: 44, y: 38, s: 1.7, ay: 0.769 },
        { look: 'v-plaza-ring', x: 44, y: 38, s: 1.0, flat: true },
        { look: 'v-statue', x: 36.5, y: 30.5, s: 1.0 },
        { look: 'v-statue', x: 51.5, y: 30.5, s: 1.0, flip: true },
        { look: 'v-statue', x: 36.5, y: 45.5, s: 1.0, flip: true },
        { look: 'v-statue', x: 51.5, y: 45.5, s: 1.0 },
        { look: 'v-pillar-banner', x: 37.6, y: 26.6, s: 1.8 },
        { look: 'v-pillar-banner', x: 50.4, y: 26.6, s: 1.8, flip: true },
        { look: 'v-pillar-banner', x: 35.4, y: 47.4, s: 1.8, flip: true },
        { look: 'v-pillar-banner', x: 50.4, y: 49.4, s: 1.8 },
        { look: 'hd_lantern_b', x: 41.4, y: 31.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 46.6, y: 44.6, s: 1.0, post: 34 },
        { look: 'hd_lantern_a', x: 36.4, y: 39.2, s: 1.0, post: 34 },
        { look: 'hd_lantern_a', x: 51.6, y: 36.8, s: 1.0, post: 34 },
        { look: 'hd_flowers', x: 41.0, y: 34.2, s: 0.85, flat: true },
        { look: 'hd_flowers', x: 47.0, y: 34.2, s: 0.85, flat: true },
        { look: 'hd_flowers', x: 41.0, y: 41.8, s: 0.85, flat: true },
        { look: 'hd_flowers', x: 47.0, y: 41.8, s: 0.85, flat: true },
        { look: 'hd_brazier', x: 40.6, y: 35.4, s: 1.05 },
        { look: 'hd_brazier', x: 47.4, y: 40.6, s: 1.05 },

        /* ── 본관 앞 대리석 마당 — 계단 · 깃발 기둥 · 붉은 카펫 · 무기 거치대 · 화로 ── */
        { look: 'v-stairs', x: 30.0, y: 26.4, s: 1.12 },
        { look: 'hd_marble_tile', x: 30.0, y: 28.4, s: 0.62, flat: true },
        { look: 'v-pillar-banner', x: 25.4, y: 27.4, s: 1.9 },
        { look: 'v-pillar-banner', x: 34.6, y: 27.4, s: 1.9, flip: true },
        { look: 'v-pillar-banner', x: 25.4, y: 33.0, s: 1.8 },
        { look: 'v-pillar-banner', x: 34.6, y: 33.0, s: 1.8, flip: true },
        { look: 'v-banner', x: 26.6, y: 26.8, s: 1.15 },
        { look: 'v-banner', x: 33.4, y: 26.8, s: 1.15, flip: true },
        { look: 'v-carpet', x: 30.0, y: 28.0, s: 1.0, flat: true },
        { look: 'hd_lantern_b', x: 23.6, y: 30.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 36.4, y: 30.4, s: 1.0, post: 34 },
        { look: 'hd_weapon_rack', x: 27.0, y: 31.6, s: 1.2 },
        { look: 'hd_weapon_rack', x: 33.0, y: 31.6, s: 1.2, flip: true },
        { look: 'hd_brazier', x: 26.3, y: 27.9, s: 1.1 },
        { look: 'hd_brazier', x: 33.7, y: 27.9, s: 1.1 },
        { look: 'hd_flowers', x: 27.6, y: 29.7, s: 0.8, flat: true },
        { look: 'hd_flowers', x: 32.4, y: 29.7, s: 0.8, flat: true },

        /* ── 금빛 마법진 광장 (왼쪽) — 마법진 · 마법 기둥 · 계단 진입로 ── */
        { look: 'v-magic-gold', x: 28, y: 56, s: 1.0, flat: true },
        { look: 'fx-glow', glow: true, x: 28, y: 56, s: 3.4, alpha: 0.20, color: 0xffcf6a },
        { look: 'v-magic-pillar', x: 23.4, y: 56, s: 1.15 },
        { look: 'v-magic-pillar', x: 32.6, y: 56, s: 1.15, flip: true },
        { look: 'v-magic-pillar', x: 28, y: 51.4, s: 1.15 },
        { look: 'v-magic-pillar', x: 28, y: 60.6, s: 1.15, flip: true },
        { look: 'hd_lantern_b', x: 21.4, y: 60.6, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 33.2, y: 47.6, s: 1.0, post: 34 },
        { look: 'hd_flowers', x: 24.4, y: 60.0, s: 0.8, flat: true },
        { look: 'hd_flowers', x: 31.6, y: 52.0, s: 0.8, flat: true },

        /* ── 파란빛 마법진 광장 (오른쪽) ── */
        { look: 'v-magic-blue', x: 54, y: 32, s: 1.0, flat: true },
        { look: 'fx-glow', glow: true, x: 54, y: 32, s: 3.4, alpha: 0.20, color: 0x6fb6ff },
        { look: 'v-magic-pillar', x: 49.4, y: 32, s: 1.15, tint: 0x9fc6ff },
        { look: 'v-magic-pillar', x: 58.6, y: 32, s: 1.15, flip: true, tint: 0x9fc6ff },
        { look: 'v-magic-pillar', x: 54, y: 27.4, s: 1.15, tint: 0x9fc6ff },
        { look: 'v-magic-pillar', x: 54, y: 36.6, s: 1.15, flip: true, tint: 0x9fc6ff },
        { look: 'hd_lantern_b', x: 47.4, y: 36.6, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 60.6, y: 27.4, s: 1.0, post: 34 },
        { look: 'hd_flowers', x: 50.4, y: 36.0, s: 0.8, flat: true },
        { look: 'hd_flowers', x: 57.6, y: 28.0, s: 0.8, flat: true },

        /* ── 성곽 망루 8기 · 남쪽 정문 문루 ── */
        { look: 'hd_watchtower', x: 81.9, y: 51.0, s: 1.15 },
        { look: 'hd_watchtower', x: 59.7, y: 69.4, s: 1.15 },
        { look: 'hd_watchtower', x: 28.3, y: 69.4, s: 1.15 },
        { look: 'hd_watchtower', x: 2.1, y: 51.0, s: 1.15 },
        { look: 'hd_watchtower', x: 3.4, y: 25.8, s: 1.15 },
        { look: 'hd_watchtower', x: 28.3, y: 6.6, s: 1.15 },
        { look: 'hd_watchtower', x: 59.7, y: 6.6, s: 1.15 },
        { look: 'hd_watchtower', x: 81.9, y: 25.0, s: 1.15 },
        { look: 'v-gatehouse', x: 73.0, y: 62.6, s: 1.45 },
        { look: 'v-banner', x: 68.8, y: 60.2, s: 1.4 },
        { look: 'v-banner', x: 77.2, y: 60.2, s: 1.4, flip: true },

        /* ── 붉은 카펫 — 별관 두 곳과 상점 문 앞 ── */
        { look: 'v-carpet', x: 18.5, y: 50.4, s: 0.85, flat: true },
        { look: 'v-carpet', x: 52.5, y: 26.4, s: 0.85, flat: true },
        { look: 'v-carpet', x: 46.6, y: 29.4, s: 0.75, flat: true },
        { look: 'v-carpet', x: 28.5, y: 48.6, s: 0.75, flat: true },

        /* ── 상점가 — 천막 노점 두 줄 · 상자 · 수레 · 가로등 ── */
        { look: 'v-stall', x: 42.6, y: 43.4, s: 1.0 },
        { look: 'v-stall-red', x: 39.1, y: 45.9, s: 1.0 },
        { look: 'v-stall', x: 35.6, y: 48.4, s: 1.0 },
        { look: 'v-stall-red', x: 38.4, y: 37.6, s: 1.0, flip: true },
        { look: 'v-stall', x: 34.9, y: 40.1, s: 1.0, flip: true },
        { look: 'v-stall-red', x: 32.0, y: 43.6, s: 1.0, flip: true },
        { look: 'v-cart', x: 44.8, y: 41.8, s: 1.0 },
        { look: 'hd_crates', x: 40.4, y: 45.8, s: 0.75 },
        { look: 'hd_barrel', x: 37.4, y: 47.6, s: 1.0 },
        { look: 'hd_barrel_small', x: 36.0, y: 46.8, s: 0.95 },
        { look: 'hd_signpost', x: 45.6, y: 40.6, s: 1.1 },
        { look: 'hd_lantern_a', x: 40.0, y: 43.2, s: 1.0, post: 34 },
        { look: 'hd_lantern_a', x: 35.4, y: 46.6, s: 1.0, post: 34 },

        /* ── 주택가 — 울타리 · 우물 · 꽃밭 · 정원 나무 ── */
        { look: 'hd_well', x: 49.4, y: 46.6, s: 1.05 },
        { look: 'hd_well', x: 54.6, y: 52.8, s: 0.95 },
        { look: 'fence_long', x: 46.4, y: 50.6, s: 0.75 },
        { look: 'fence_long', x: 48.4, y: 50.6, s: 0.75 },
        { look: 'fence_long', x: 56.4, y: 48.6, s: 0.7, flip: true },
        { look: 'v-flowerbed', x: 47.4, y: 44.4, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 55.6, y: 51.4, s: 0.9, flat: true },
        { look: 'v-flowerbed', x: 55.4, y: 58.6, s: 0.9, flat: true },
        { look: 'hd_flowers', x: 45.6, y: 48.6, s: 0.8, flat: true },
        { look: 'tree_small', x: 53.8, y: 45.6, s: 0.95 },
        { look: 'tree_small', x: 45.4, y: 55.4, s: 0.95 },
        { look: 'tree_broad', x: 57.6, y: 50.6, s: 0.95 },
        { look: 'hd_bush_flower', x: 51.2, y: 45.2, s: 0.9 },
        { look: 'hd_bush_flower', x: 46.2, y: 57.8, s: 0.9 },
        { look: 'hd_lantern_a', x: 47.2, y: 46.8, s: 1.0, post: 34 },
        { look: 'hd_lantern_a', x: 52.8, y: 51.8, s: 1.0, post: 34 },

        /* ── 콜로세움 앞 — 깃발 기둥 · 화로 · 무기 거치대 ── */
        { look: 'v-pillar-banner', x: 58.4, y: 29.6, s: 1.9 },
        { look: 'v-pillar-banner', x: 66.8, y: 28.2, s: 1.9 },
        { look: 'hd_brazier', x: 61.0, y: 29.2, s: 1.15 },
        { look: 'hd_brazier', x: 65.0, y: 27.8, s: 1.15 },
        { look: 'hd_weapon_rack', x: 63.0, y: 28.6, s: 1.2 },
        { look: 'hd_lantern_b', x: 56.4, y: 30.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 68.4, y: 27.4, s: 1.0, post: 34 },

        /* ── 대로 가로등 — 성문에서 광장까지 길 양옆 ── */
        { look: 'hd_lantern_c', x: 10.0, y: 37.2, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 18.0, y: 37.4, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 26.0, y: 37.6, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 34.0, y: 37.8, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 18.0, y: 41.6, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 26.0, y: 41.8, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 52.0, y: 36.4, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 60.0, y: 36.8, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 68.0, y: 37.0, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 76.0, y: 37.4, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 60.0, y: 41.2, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 68.0, y: 41.4, s: 1.0, post: 30 },
        { look: 'hd_lantern_c', x: 76.0, y: 41.8, s: 1.0, post: 30 },

        /* ── 성문 앞 ── */
        { look: 'v-gate', x: 2.8, y: 39.5, s: 1.6 },
        { look: 'v-gate', x: 85.2, y: 39.5, s: 1.6, flip: true },
        { look: 'hd_lantern_b', x: 5.6, y: 38.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 82.4, y: 38.4, s: 1.0, post: 34 },
        { look: 'hd_signpost', x: 5.8, y: 41.8, s: 1.15 },
        { look: 'hd_signpost', x: 82.2, y: 41.8, s: 1.15 },

        /* ── 2026-12-01 — 제국의 대륙 성문 셋 (북·북동·남서) ── */
        { look: 'v-gate', x: 44.0, y: 5.8, s: 1.5 },
        { look: 'v-gate', x: 71.2, y: 13.6, s: 1.5, flip: true },
        { look: 'v-gate', x: 18.6, y: 63.4, s: 1.4 },
        { look: 'hd_lantern_b', x: 46.4, y: 7.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 41.6, y: 7.4, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 67.8, y: 15.0, s: 1.0, post: 34 },
        { look: 'hd_lantern_b', x: 21.2, y: 60.8, s: 1.0, post: 34 },
        { look: 'hd_signpost', x: 42.4, y: 10.4, s: 1.15 },
        { look: 'hd_signpost', x: 67.2, y: 17.0, s: 1.15 },
        { look: 'hd_signpost', x: 22.6, y: 57.6, s: 1.15 }
      ],
      trees: {
        border: true,
        /* 2026-12-01 — 제국의 대륙으로 열린 성문 셋 앞은 나무를 비웁니다 */
        clear: [[44, 7.0, 4.6], [71, 15.0, 4.4], [20, 60.6, 4.0]],
        /* 성벽 밖은 숲, 성벽 안은 길과 마당으로 비워 둡니다 */
        clusters: [
          [8, 8], [14, 6], [20, 5], [26, 6], [32, 5], [38, 6], [44, 5], [50, 6], [56, 5], [62, 6],
          [68, 5], [74, 8], [80, 12], [84, 18], [86, 34], [84, 45], [80, 56], [76, 64],
          [8, 16], [6, 24], [5, 32], [6, 44], [8, 52], [10, 62], [14, 68], [20, 70], [26, 68],
          [32, 68], [38, 66], [44, 66], [50, 62], [56, 66], [62, 68], [68, 66], [22, 63],
          [12, 34], [10, 50], [18, 62], [64, 60], [70, 70], [4, 20],
          [20, 22], [26, 18], [34, 30], [40, 24], [46, 34], [52, 24],
          [60, 34], [66, 40], [72, 46], [64, 50], [58, 40], [30, 56],
          [38, 54], [44, 58], [22, 48], [16, 38], [36, 40], [40, 30]
        ]
      },
      gates: [
        { x: 3.4, y: 39.6, label: '← 바람의 평원' },
        { x: 84.6, y: 39.6, label: '비밀의 숲 →' },
        /* 2026-12-01 — 제국의 대륙으로 열린 성문 셋 + 남쪽 정문 */
        { x: 44.0, y: 8.0, label: '↑ 달의 숲', noPosts: true },
        { x: 71.0, y: 16.4, label: '빙하의 섬 →', noPosts: true },
        { x: 23.6, y: 57.4, label: '← 마법의 평원', noPosts: true },
        { x: 73.0, y: 61.0, label: '드워프의 성채 →', noPosts: true }
      ]
    },
    spawn: [
      [42.0, 41.0], [44.0, 41.0], [46.0, 41.0], [42.0, 43.0],
      [44.0, 43.0], [46.0, 43.0], [43.0, 45.0], [45.0, 45.0]
    ],
    safe: { x: 44, y: 41 },
    portals: [
      { id: 'academy-west', to: 'plains', label: '바람의 평원', x: 2.0, y: 40.0, r: 1.6, arrive: { x: 38.8, y: 12.5 } },
      { id: 'academy-east', to: 'forest', label: '비밀의 숲', x: 86.0, y: 40.0, r: 1.6, arrive: { x: 5.4, y: 20.0 } },
      /* 2026-11-29 — 본관 정문 → 4층 계단식 홀 */
      { id: 'academy-hall', to: 'academy_hall', label: '제국 아카데미 본관', ask: '들어가시겠습니까?', action: '들어가기', x: 30.0, y: 26.9, r: 1.1, arrive: { x: 41.5, y: 41.5 } },
      /* 2026-11-28 — 도서관·상점 문 앞 → 실내 */
      { id: 'academy-library', to: 'academy_library', label: '도서관', ask: '들어가시겠습니까?', action: '들어가기', x: 46.5, y: 29.5, r: 1.0, arrive: { x: 13.0, y: 9.6 } },
      { id: 'academy-shop', to: 'academy_shop', label: '상점', ask: '들어가시겠습니까?', action: '들어가기', x: 28.5, y: 48.5, r: 1.0, arrive: { x: 9.8, y: 7.6 } },
      /* 2026-12-01 — 제국의 대륙: 성문 넷이 새 지역으로 열립니다.
       * 도착지는 그 지역 성문 안쪽(8타일)이고, 그 지역에서 돌아올 때는 위 성문 앞으로 섭니다. */
      { id: 'academy-moon-forest', to: 'moon_forest', label: '달의 숲', x: 44.0, y: 8.6, r: 2.0, arrive: { x: 21.0, y: 26.0 } },
      { id: 'academy-glacier', to: 'glacier_island', label: '빙하의 섬', x: 69.4, y: 15.5, r: 2.0, arrive: { x: 19.0, y: 26.0 } },
      { id: 'academy-dwarf', to: 'dwarf_citadel', label: '드워프의 성채', x: 70.0, y: 59.4, r: 2.0, arrive: { x: 8.0, y: 15.0 } },
      { id: 'academy-magic-plains', to: 'magic_plains', label: '마법의 평원', x: 23.6, y: 60.4, r: 2.0, arrive: { x: 38.0, y: 14.0 } }
    ]
  },

  /* ── 2026-11-29 — 제국 아카데미 본관 안: 4층 계단식 홀 ──
   * 참고 그림(웅장한 4층 계단식 대강당) 그대로, 한 공간에서 층층이 이어집니다.
   *   s = x + y  — 작을수록 화면 위(건물 안쪽), 클수록 화면 아래(입구 쪽)
   *   d = x − y  — 작을수록 화면 왼쪽 (계단이 있는 쪽)
   *   1층 로비(s 69~84) → 계단 → 2층(s 53~64) → 계단 → 3층(s 37~48) → 계단 → 4층(s 21~32)
   *   층마다 앞쪽 난간(막힘)과 뒤쪽 벽(아치 문·책장·초상화·깃발)이 있고,
   *   왼쪽 계단이 지그재그로 이어집니다. world.js의 hall 설정을 봅니다.
   */
  academy_hall: {
    key: 'academy_hall',
    sceneKey: 'region-academy-hall',
    name: '제국 아카데미 본관',
    label: '본관 4층 홀',
    stage: 3,
    world: {
      seed: 20261201,
      w: 54,
      h: 54,
      art: 'hd',
      indoor: { wallH: 200, frontH: 0, style: 'academy' },
      hall: {
        half: 21,
        elev: 128,
        wallH: 200,
        floors: [
          { k: 4, s0: 21, s1: 33, rail: 32, open: [-13.8] },
          { k: 3, s0: 37, s1: 49, rail: 48, open: [-13.8] },
          { k: 2, s0: 53, s1: 65, rail: 64, open: [-13.8] },
          { k: 1, s0: 69, s1: 85, rail: -1, open: [] }
        ],
        /* 2026-11-30 (3) — 계단을 '한 장 그림'이 아니라 모듈형 건축 구조로 다시 세웁니다.
         *   오름판 A(x− 로 오름) → 층계참 → 오름판 B(y− 로 오름) → 위층 어귀 참.
         *   오름판 하나가 층 높이(128)의 절반 64를 오르므로 시트 그림의 비율이 그대로 살고,
         *   꼭대기는 위층 앞자락(sTop)에, 발치는 아래층 바닥(sTop + 2L + W)에 닿습니다.
         *   d = 계단실 왼쪽 끝(홀 왼쪽 벽 d −21 그대로), stairL·stairW = 오름판 달리기·폭(칸).
         *   위층 난간은 계단이 올라오는 어귀(open = dTop)만 틈을 냅니다. */
        stairs: [
          { kLow: 1, kHigh: 2, sTop: 65, d: -21 },
          { kLow: 2, kHigh: 3, sTop: 49, d: -21 },
          { kLow: 3, kHigh: 4, sTop: 33, d: -21 }
        ],
        stairL: 3.6,
        stairW: 2.4,
        /* 2026-11-30 — 4대 오러 교관실 문. 층마다 아치 문 하나씩, 홀 오른쪽 벽에 있습니다.
         *   k = 층, d = 문의 자리(홀 안 x−y), name = 표찰 이름, glow = 속성 빛깔
         * portals 의 같은 방 포탈은 (x−y=d, x+y=k층 s0+2) 자리에 놓입니다. */
        rooms: [
          { id: 'academy_room_fire', k: 4, d: 10.0, element: 'fire', name: '불의 오러 교관실', glow: '#ff8a3d' },
          { id: 'academy_room_wind', k: 3, d: 8.5, element: 'wind', name: '바람의 오러 교관실', glow: '#7fe0c0' },
          { id: 'academy_room_earth', k: 2, d: 8.0, element: 'earth', name: '대지의 오러 교관실', glow: '#b8e05a' },
          { id: 'academy_room_water', k: 1, d: 10.0, element: 'water', name: '물의 오러 교관실', glow: '#6fc6ff' }
        ]
      },
      palette: {
        stoneA: [214, 208, 192], stoneB: [190, 184, 168], stoneRim: [150, 144, 130], grout: [120, 114, 102]
      },
      trees: { border: false, clusters: [] },
      props: [
        /* 1층 로비 — 화분 · 기사 석상 · 촛대 */
        { look: 'hd_in_stand_lamp', x: 33.5, y: 42.5, w: 26 },
        { look: 'hd_in_stand_lamp', x: 42.5, y: 33.5, w: 26 },
        { look: 'v-statue', x: 30.0, y: 42.0, s: 0.85 },
        { look: 'v-statue', x: 42.0, y: 30.0, s: 0.85, flip: true },
        { look: 'hd_in_crystal', x: 36.0, y: 46.0, w: 34 },
        /* 2층 복도 — 책상 · 의자 */
        { look: 'hd_in_desk', x: 27.0, y: 31.0, w: 76 },
        { look: 'hd_in_chair', x: 29.0, y: 30.4, w: 30 },
        { look: 'hd_in_candle_stand', x: 34.0, y: 30.0, w: 26 },
        /* 3층 복도 — 탁자 · 걸상 (교관실 문 앞을 비켜 왼쪽으로) */
        { look: 'hd_in_table', x: 21.0, y: 17.0, w: 74 },
        { look: 'hd_in_stool', x: 19.6, y: 18.0, w: 26 },
        { look: 'hd_in_stool', x: 22.4, y: 18.0, w: 26, flip: true },
        /* 4층 — 촛대 */
        { look: 'hd_in_candle_triple', x: 14.0, y: 9.0, w: 38 }
      ],
      mini: { 0: '#6b5a3e', 1: '#3a2a1c', 2: '#cfc8b4', 3: '#2b5a80', 4: '#4a3a2c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' }
    },
    spawn: [[41.5, 41.5], [42.5, 41.5], [41.5, 42.5], [42.5, 42.5]],
    safe: { x: 41.5, y: 41.5 },
    portals: [
      { id: 'academy-hall-exit', to: 'academy', label: '제국 아카데미', ask: '밖으로 나가시겠습니까?', action: '나가기', x: 42.4, y: 41.6, r: 1.0, arrive: { x: 30.0, y: 28.2 } },
      /* 2026-11-30 — 층마다 교관실 아치 문 앞 포탈 (홀 world.hall.rooms 의 k·d 와 같은 자리)
       *   문 자리 (d = x−y, s = 층 s0 + 2) → 4층 (16.5, 6.5) · 3층 (23.75, 15.25)
       *                                            2층 (31.5, 23.5) · 1층 (40.5, 30.5) */
      { id: 'hall-room-fire', to: 'academy_room_fire', label: '불의 오러 교관실', ask: '불의 오러 교관실에 들어가시겠습니까?', action: '들어가기', x: 16.5, y: 6.5, r: 1.1, arrive: { x: 11.6, y: 8.6 } },
      { id: 'hall-room-wind', to: 'academy_room_wind', label: '바람의 오러 교관실', ask: '바람의 오러 교관실에 들어가시겠습니까?', action: '들어가기', x: 23.75, y: 15.25, r: 1.1, arrive: { x: 11.6, y: 8.6 } },
      { id: 'hall-room-earth', to: 'academy_room_earth', label: '대지의 오러 교관실', ask: '대지의 오러 교관실에 들어가시겠습니까?', action: '들어가기', x: 31.5, y: 23.5, r: 1.1, arrive: { x: 11.6, y: 8.6 } },
      { id: 'hall-room-water', to: 'academy_room_water', label: '물의 오러 교관실', ask: '물의 오러 교관실에 들어가시겠습니까?', action: '들어가기', x: 40.5, y: 30.5, r: 1.1, arrive: { x: 11.6, y: 8.6 } }
    ]
  },


  /* ── 2026-11-28 — 작은 건물 안(실내) 네 곳 ──
   * 초보자의 마을 민가·여관, 제국 아카데미 도서관·상점의 문 앞에서 '들어가기'를 고르면
   * 들어가는 아담한 방입니다(14×12 ~ 18×14). 몬스터가 없는 안전 구역이고, 현관 발판에서
   * 다시 문 앞으로 나옵니다.
   *   world.indoor   벽 그림 높이·앞벽 높이·분위기("house"·"inn"·"library"·"shop")
   *   world.stones   현관 돌바닥 자리
   *   world.blockers 가구 막힘 (가구 그림은 props)
   *   world.trees    border:false — 방 안에는 나무를 심지 않습니다
   * 바닥은 textures.js의 bakeIndoorGround가 나무 마루로 굽습니다.
   */
  village_house: {
    key: 'village_house',
    sceneKey: 'region-village-house',
    name: '민가',
    label: '마을 민가',
    stage: 1,
    world: {
      seed: 20261301,
      w: 14,
      h: 12,
      indoor: { wallH: 122, frontH: 24, style: 'house' },
      palette: {
        wood: [150, 106, 68], woodL: [170, 124, 82], woodD: [126, 88, 54],
        seam: [86, 58, 34], grain: [112, 78, 46],
        stoneA: [154, 148, 136], stoneB: [143, 137, 125], stoneRim: [116, 110, 100], grout: [99, 93, 85]
      },
      mini: { 0: '#8a6238', 1: '#7a5430', 2: '#9a9384', 3: '#2b5a80', 4: '#4a3524', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 11.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 2, y: 2, w: 2, h: 3 },      // 침대
        { x: 6, y: 1, w: 1, h: 1 },      // 책장
        { x: 10, y: 1, w: 1, h: 1 },     // 벽난로
        { x: 4, y: 5, w: 2, h: 1 },      // 책상
        { x: 6, y: 6, w: 1, h: 1 },      // 의자
        { x: 9, y: 5, w: 1, h: 1 },      // 탁자
        { x: 9, y: 6, w: 1, h: 1 },      // 걸상
        { x: 11, y: 7, w: 1, h: 1 },     // 안락의자
        { x: 3, y: 7, w: 1, h: 1 },      // 촛대
        { x: 2, y: 9, w: 1, h: 1 },      // 상자
        { x: 4, y: 10, w: 1, h: 1 }      // 화분
      ],
      /* 2026-11-28 — 실내 가구도 영무 님이 뽑은 고품질 그림(hd_in_*)으로.
       * w: 화면에서의 그림 폭(px). 그림 원본이 커서 크기를 이 값으로 맞춥니다. */
      props: [
        { look: 'in-rug', x: 7.4, y: 8.4, s: 0.92, flat: true },
        { look: 'in-mat', x: 11.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_bed', x: 2.6, y: 3.4, w: 96 },
        { look: 'hd_in_bookcase', x: 6.4, y: 1.5, w: 54 },
        { look: 'hd_in_fireplace_tall', x: 10.3, y: 1.6, w: 74 },
        { look: 'hd_in_desk', x: 5.0, y: 5.0, w: 86 },
        { look: 'hd_in_chair', x: 6.9, y: 5.9, w: 34, flip: true },
        { look: 'hd_in_table', x: 9.2, y: 5.0, w: 76 },
        { look: 'hd_in_stool', x: 9.2, y: 6.3, w: 28 },
        { look: 'hd_in_armchair', x: 11.3, y: 7.4, w: 46 },
        { look: 'hd_in_candle_stand', x: 3.4, y: 7.4, w: 24 },
        { look: 'hd_in_oil_lamp', x: 8.2, y: 9.5, w: 30 },
        { look: 'hd_crates', x: 2.2, y: 9.5, w: 42 },
        { look: 'plant_a', x: 4.2, y: 10.2, s: 0.8 },
        { look: 'fx-glow', glow: true, x: 10.3, y: 3.2, s: 1.1, alpha: 0.24, color: 0xffa85c },
        { look: 'fx-glow', glow: true, x: 3.4, y: 7.8, s: 0.8, alpha: 0.18, color: 0xffc46a }
      ]
    },
    spawn: [[9.8, 7.8], [8.8, 8.6], [10.6, 7.2], [9.2, 9.0]],
    safe: { x: 9.8, y: 7.8 },
    portals: [
      { id: 'house-exit', to: 'village', label: '초보자의 마을', ask: '밖으로 나가시겠습니까?', action: '나가기', x: 11.6, y: 10.3, r: 0.8, arrive: { x: 22.0, y: 30.8 } }
    ]
  },

  village_inn: {
    key: 'village_inn',
    sceneKey: 'region-village-inn',
    name: '여관',
    label: '마을 여관',
    stage: 1,
    world: {
      seed: 20261302,
      w: 16,
      h: 13,
      indoor: { wallH: 128, frontH: 24, style: 'inn' },
      palette: {
        wood: [146, 100, 62], woodL: [166, 118, 76], woodD: [122, 84, 50],
        seam: [82, 54, 32], grain: [108, 74, 44],
        stoneA: [150, 144, 132], stoneB: [139, 133, 121], stoneRim: [112, 106, 96], grout: [96, 90, 82]
      },
      mini: { 0: '#8a6238', 1: '#7a5430', 2: '#9a9384', 3: '#2b5a80', 4: '#4a3524', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 13.6, y: 11.3, r: 1.8 }],
      blockers: [
        { x: 9, y: 2, w: 2, h: 1 },     // 카운터(긴 탁자)
        { x: 11, y: 2, w: 2, h: 1 },
        { x: 13, y: 2, w: 1, h: 1 },    // 책장
        { x: 4, y: 4, w: 1, h: 1 },     // 탁자 1
        { x: 3, y: 5, w: 1, h: 1 },
        { x: 5, y: 5, w: 1, h: 1 },
        { x: 4, y: 7, w: 1, h: 1 },     // 탁자 2
        { x: 3, y: 8, w: 1, h: 1 },
        { x: 5, y: 8, w: 1, h: 1 },
        { x: 7, y: 9, w: 1, h: 1 },     // 탁자 3
        { x: 6, y: 10, w: 1, h: 1 },
        { x: 8, y: 10, w: 1, h: 1 },
        { x: 14, y: 6, w: 1, h: 1 },    // 통
        { x: 14, y: 7, w: 1, h: 1 },
        { x: 14, y: 8, w: 1, h: 1 },
        { x: 1, y: 9, w: 1, h: 1 },     // 벽난로
        { x: 12, y: 9, w: 1, h: 1 },    // 상자
        { x: 15, y: 5, w: 1, h: 1 }     // 등잔
      ],
      /* 2026-11-28 — 카운터·탁자·걸상·통을 고품질 그림(hd_in_* · hd_barrel)으로 */
      props: [
        { look: 'in-rug', x: 11.6, y: 8.6, s: 0.95, flat: true },
        { look: 'in-mat', x: 13.6, y: 11.3, s: 1.0, flat: true },
        { look: 'hd_in_table', x: 9.9, y: 2.4, w: 92 },
        { look: 'hd_in_table', x: 12.1, y: 2.4, w: 92 },
        { look: 'hd_in_bookcase', x: 13.9, y: 1.6, w: 52 },
        { look: 'hd_in_table', x: 4.0, y: 4.0, w: 74 },
        { look: 'hd_in_stool', x: 3.0, y: 5.0, w: 26 },
        { look: 'hd_in_stool', x: 5.0, y: 5.0, w: 26, flip: true },
        { look: 'hd_in_table', x: 4.0, y: 7.0, w: 74 },
        { look: 'hd_in_stool', x: 3.0, y: 8.0, w: 26 },
        { look: 'hd_in_stool', x: 5.0, y: 8.0, w: 26, flip: true },
        { look: 'hd_in_table', x: 7.0, y: 9.0, w: 74 },
        { look: 'hd_in_stool', x: 6.0, y: 10.0, w: 26 },
        { look: 'hd_in_stool', x: 8.0, y: 10.0, w: 26, flip: true },
        { look: 'hd_barrel', x: 14.4, y: 6.3, w: 26 },
        { look: 'hd_barrel', x: 14.4, y: 7.3, w: 26 },
        { look: 'hd_barrel_small', x: 14.4, y: 8.3, w: 22 },
        { look: 'hd_in_fireplace_small', x: 1.6, y: 9.9, w: 66 },
        { look: 'hd_crates', x: 12.4, y: 10.0, w: 40 },
        { look: 'hd_in_stand_lamp', x: 15.0, y: 5.2, w: 24 },
        { look: 'hd_in_candle_triple', x: 10.2, y: 6.4, w: 40 },
        { look: 'fx-glow', glow: true, x: 1.9, y: 9.2, s: 1.05, alpha: 0.22, color: 0xffa85c },
        { look: 'fx-glow', glow: true, x: 15.0, y: 4.6, s: 0.8, alpha: 0.18, color: 0xffc46a }
      ]
    },
    spawn: [[11.4, 8.4], [10.2, 9.2], [12.2, 8.0], [9.6, 10.0]],
    safe: { x: 11.4, y: 8.4 },
    portals: [
      { id: 'inn-exit', to: 'village', label: '초보자의 마을', ask: '밖으로 나가시겠습니까?', action: '나가기', x: 13.6, y: 11.3, r: 0.8, arrive: { x: 36.5, y: 27.9 } }
    ]
  },

  academy_library: {
    key: 'academy_library',
    sceneKey: 'region-academy-library',
    name: '도서관 서재',
    label: '도서관 서재',
    stage: 3,
    world: {
      seed: 20261303,
      w: 18,
      h: 14,
      indoor: { wallH: 136, frontH: 26, style: 'library' },
      palette: {
        wood: [128, 88, 54], woodL: [148, 104, 66], woodD: [104, 70, 42],
        seam: [70, 46, 28], grain: [92, 62, 36],
        stoneA: [148, 142, 130], stoneB: [137, 131, 119], stoneRim: [110, 104, 94], grout: [94, 88, 80]
      },
      mini: { 0: '#7a5230', 1: '#6b4526', 2: '#9a9384', 3: '#2b5a80', 4: '#3a2a1c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 15.6, y: 12.3, r: 1.9 }],
      blockers: [
        { x: 1, y: 2, w: 1, h: 3 },     // 책장(왼벽)
        { x: 1, y: 6, w: 1, h: 3 },
        { x: 5, y: 1, w: 1, h: 1 },     // 책장(뒷벽)
        { x: 7, y: 1, w: 1, h: 1 },
        { x: 9, y: 1, w: 1, h: 1 },
        { x: 11, y: 1, w: 1, h: 1 },
        { x: 13, y: 1, w: 1, h: 1 },
        { x: 15, y: 1, w: 1, h: 1 },
        { x: 6, y: 6, w: 2, h: 1 },     // 열람탁자 1
        { x: 5, y: 6, w: 1, h: 1 },
        { x: 8, y: 6, w: 1, h: 1 },
        { x: 10, y: 8, w: 2, h: 1 },    // 열람탁자 2
        { x: 9, y: 8, w: 1, h: 1 },
        { x: 14, y: 11, w: 1, h: 1 },   // 안락의자
        { x: 3, y: 11, w: 1, h: 1 },    // 촛대
        { x: 16, y: 6, w: 1, h: 1 },    // 스탠드 램프
        { x: 4, y: 12, w: 1, h: 1 },    // 화분
        { x: 15, y: 5, w: 1, h: 1 }     // 궤짝
      ],
      /* 2026-11-28 — 책장·책상·의자·안락의자·촛대를 고품질 그림(hd_in_*)으로 */
      props: [
        { look: 'in-rug', x: 9.0, y: 10.6, s: 1.0, flat: true },
        { look: 'in-mat', x: 15.6, y: 12.3, s: 1.0, flat: true },
        { look: 'hd_in_bookcase', x: 1.7, y: 3.2, w: 56 },
        { look: 'hd_in_bookcase', x: 1.7, y: 6.2, w: 56 },
        { look: 'hd_in_bookcase', x: 1.7, y: 9.2, w: 56 },
        { look: 'hd_in_bookcase', x: 5.2, y: 1.5, w: 56 },
        { look: 'hd_in_bookcase', x: 7.2, y: 1.5, w: 56 },
        { look: 'hd_in_bookcase', x: 9.2, y: 1.5, w: 56 },
        { look: 'hd_in_bookcase', x: 11.2, y: 1.5, w: 56 },
        { look: 'hd_in_bookcase', x: 13.2, y: 1.5, w: 56 },
        { look: 'hd_in_bookcase', x: 15.2, y: 1.5, w: 56 },
        { look: 'hd_in_desk', x: 6.8, y: 6.4, w: 86 },
        { look: 'hd_in_chair', x: 5.2, y: 6.6, w: 32, flip: true },
        { look: 'hd_in_chair', x: 8.4, y: 6.6, w: 32 },
        { look: 'hd_in_desk', x: 11.2, y: 8.4, w: 86 },
        { look: 'hd_in_chair', x: 9.8, y: 8.6, w: 32, flip: true },
        { look: 'hd_in_armchair', x: 14.2, y: 10.8, w: 46 },
        { look: 'hd_in_candle_stand', x: 3.4, y: 10.8, w: 24 },
        { look: 'hd_in_stand_lamp', x: 16.4, y: 6.2, w: 24 },
        { look: 'in-ladder', x: 3.2, y: 2.4, s: 0.95 },
        { look: 'in-globe', x: 3.5, y: 12.1, s: 1.0 },
        { look: 'hd_in_oil_lamp', x: 9.0, y: 9.4, w: 28 },
        { look: 'plant_a', x: 4.4, y: 13.1, s: 0.9 },
        { look: 'hd_crates', x: 15.4, y: 5.2, w: 40 },
        { look: 'fx-glow', glow: true, x: 16.4, y: 5.4, s: 0.9, alpha: 0.2, color: 0xffc46a }
      ]
    },
    spawn: [[13.0, 9.6], [12.0, 10.4], [14.0, 9.2], [13.6, 11.0]],
    safe: { x: 13.0, y: 9.6 },
    portals: [
      { id: 'library-exit', to: 'academy', label: '제국 아카데미', ask: '밖으로 나가시겠습니까?', action: '나가기', x: 15.6, y: 12.3, r: 0.8, arrive: { x: 44.5, y: 31.8 } }
    ]
  },

  academy_shop: {
    key: 'academy_shop',
    sceneKey: 'region-academy-shop',
    name: '아카데미 상점',
    label: '아카데미 상점',
    stage: 3,
    world: {
      seed: 20261304,
      w: 15,
      h: 12,
      indoor: { wallH: 120, frontH: 22, style: 'shop' },
      palette: {
        wood: [144, 100, 62], woodL: [164, 118, 76], woodD: [120, 82, 50],
        seam: [80, 52, 30], grain: [106, 72, 42],
        stoneA: [152, 146, 134], stoneB: [141, 135, 123], stoneRim: [113, 107, 97], grout: [97, 91, 83]
      },
      mini: { 0: '#865f36', 1: '#75502e', 2: '#9a9384', 3: '#2b5a80', 4: '#463222', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 12.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 8, y: 2, w: 2, h: 1 },     // 카운터(긴 탁자)
        { x: 10, y: 2, w: 2, h: 1 },
        { x: 12, y: 1, w: 1, h: 1 },    // 진열 책장
        { x: 3, y: 1, w: 1, h: 1 },     // 검 거치대
        { x: 5, y: 1, w: 1, h: 1 },
        { x: 1, y: 3, w: 1, h: 1 },     // 방패·배너 거치대
        { x: 2, y: 5, w: 1, h: 2 },     // 갑옷 스탠드
        { x: 5, y: 4, w: 1, h: 1 },     // 허수아비
        { x: 13, y: 4, w: 1, h: 1 },    // 마법 수정
        { x: 1, y: 6, w: 1, h: 1 },     // 상자
        { x: 1, y: 7, w: 1, h: 1 },
        { x: 6, y: 6, w: 2, h: 1 },     // 탁자
        { x: 5, y: 7, w: 1, h: 1 },     // 의자
        { x: 13, y: 8, w: 1, h: 1 },    // 스탠드 램프
        { x: 4, y: 9, w: 1, h: 1 }      // 통
      ],
      /* 2026-11-28 — 무기·갑옷 거치대와 마법 수정까지 고품질 그림(hd_in_*)으로 */
      props: [
        { look: 'in-rug', x: 8.5, y: 9.0, s: 0.9, flat: true },
        { look: 'in-mat', x: 12.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_table', x: 8.6, y: 2.4, w: 92 },
        { look: 'hd_in_table', x: 10.8, y: 2.4, w: 92 },
        { look: 'hd_in_bookcase', x: 12.9, y: 1.5, w: 54 },
        { look: 'hd_in_sword_rack', x: 3.0, y: 1.8, w: 62 },
        { look: 'hd_in_sword_rack', x: 5.2, y: 1.8, w: 62 },
        { look: 'hd_in_shield_stand', x: 1.6, y: 3.6, w: 54 },
        { look: 'hd_in_armor', x: 2.2, y: 5.6, w: 48 },
        { look: 'hd_in_dummy', x: 5.2, y: 4.4, w: 48 },
        { look: 'hd_in_crystal', x: 13.2, y: 4.4, w: 38 },
        { look: 'hd_crates', x: 1.5, y: 6.4, w: 40 },
        { look: 'hd_crates', x: 1.5, y: 7.4, w: 40 },
        { look: 'hd_in_table', x: 6.8, y: 6.4, w: 74 },
        { look: 'hd_in_stool', x: 5.6, y: 7.2, w: 26 },
        { look: 'hd_in_stand_lamp', x: 13.4, y: 8.6, w: 24 },
        { look: 'hd_barrel', x: 4.4, y: 9.4, w: 26 },
        { look: 'hd_in_candle_triple', x: 10.6, y: 6.6, w: 38 },
        { look: 'fx-glow', glow: true, x: 13.2, y: 5.2, s: 0.9, alpha: 0.2, color: 0x7fd8ff },
        { look: 'fx-glow', glow: true, x: 13.4, y: 7.8, s: 0.85, alpha: 0.18, color: 0xffc46a }
      ]
    },
    spawn: [[9.8, 7.6], [8.8, 8.4], [10.6, 7.0], [9.0, 8.8]],
    safe: { x: 9.8, y: 7.6 },
    portals: [
      { id: 'shop-exit', to: 'academy', label: '제국 아카데미', ask: '밖으로 나가시겠습니까?', action: '나가기', x: 12.6, y: 10.3, r: 0.8, arrive: { x: 27.0, y: 50.8 } }
    ]
  },

  /* ── 2026-11-30 — 4대 오러 교관실 (본관 홀 각 층의 아치 문 안) ──
   * 영무 님: "교관들은 각자의 방이 있고 그곳에서 만날 수 있게 해주고"
   * 본관 홀 문 앞 포탈로 들어가고, 방 안 현관 발판에서 다시 홀로 나옵니다.
   * 방마다 속성 분위기(불·대지·바람·물)를 벽·바닥·가구·빛으로 나눴고,
   * 교관 NPC는 그 방 한가운데에서 대화·오러 선택·퀘스트를 그대로 맡습니다.
   */
  academy_room_fire: {
    key: 'academy_room_fire',
    sceneKey: 'region-academy-room-fire',
    name: '불의 오러 교관실',
    label: '불의 오러 교관실',
    stage: 3,
    world: {
      seed: 20261401,
      w: 15,
      h: 12,
      indoor: { wallH: 134, frontH: 24, style: 'fire_room' },
      palette: {
        wood: [128, 84, 50], woodL: [150, 102, 64], woodD: [104, 66, 38],
        seam: [64, 40, 22], grain: [86, 56, 32],
        stoneA: [156, 142, 126], stoneB: [145, 131, 115], stoneRim: [118, 105, 90], grout: [100, 88, 74]
      },
      mini: { 0: '#7a4a2a', 1: '#6b3f24', 2: '#9a9384', 3: '#2b5a80', 4: '#3a2a1c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 11.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 1, y: 2, w: 1, h: 3 },     // 벽난로(왼벽)
        { x: 5, y: 1, w: 1, h: 1 },     // 책장(뒷벽)
        { x: 7, y: 1, w: 1, h: 1 },
        { x: 9, y: 1, w: 1, h: 1 },
        { x: 12, y: 1, w: 1, h: 1 },    // 무기 거치대
        { x: 13, y: 3, w: 1, h: 1 },    // 갑옷 거치대
        { x: 6, y: 5, w: 2, h: 1 },     // 책상
        { x: 8, y: 6, w: 1, h: 1 },     // 의자
        { x: 3, y: 7, w: 1, h: 1 },     // 촛대
        { x: 13, y: 7, w: 1, h: 1 },    // 허수아비
        { x: 3, y: 9, w: 1, h: 1 },     // 수정구
        { x: 2, y: 9, w: 1, h: 1 }      // 상자
      ],
      props: [
        { look: 'in-rug', x: 7.4, y: 6.6, s: 1.0, flat: true },
        { look: 'in-mat', x: 11.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_fireplace_tall', x: 1.7, y: 3.4, w: 78 },
        { look: 'hd_in_bookcase', x: 5.2, y: 1.5, w: 54 },
        { look: 'hd_in_bookcase', x: 7.2, y: 1.5, w: 54 },
        { look: 'hd_in_bookcase', x: 9.2, y: 1.5, w: 54 },
        { look: 'hd_in_sword_rack', x: 12.3, y: 1.7, w: 62 },
        { look: 'hd_in_armor', x: 13.3, y: 3.4, w: 50 },
        { look: 'hd_in_desk', x: 6.8, y: 5.4, w: 88 },
        { look: 'hd_in_chair', x: 8.4, y: 6.0, w: 32, flip: true },
        { look: 'hd_in_candle_triple', x: 3.4, y: 7.4, w: 38 },
        { look: 'hd_in_dummy', x: 13.4, y: 7.4, w: 46 },
        { look: 'hd_in_crystal', x: 3.4, y: 9.4, w: 36 },
        { look: 'hd_crates', x: 2.2, y: 9.4, w: 40 },
        { look: 'fx-glow', glow: true, x: 1.9, y: 3.2, s: 1.15, alpha: 0.26, color: 0xff8a3d },
        { look: 'fx-glow', glow: true, x: 3.4, y: 8.8, s: 0.85, alpha: 0.16, color: 0xff9a50 },
        { look: 'fx-glow', glow: true, x: 12.2, y: 1.9, s: 0.9, alpha: 0.14, color: 0xffb060 }
      ]
    },
    spawn: [[11.4, 8.4], [10.2, 9.2], [12.2, 8.0], [9.6, 10.0]],
    safe: { x: 11.4, y: 8.4 },
    portals: [
      { id: 'room-fire-exit', to: 'academy_hall', label: '제국 아카데미 본관', ask: '본관 홀로 나가시겠습니까?', action: '나가기', x: 11.6, y: 10.3, r: 0.9, arrive: { x: 17.75, y: 7.75 } }
    ]
  },

  academy_room_earth: {
    key: 'academy_room_earth',
    sceneKey: 'region-academy-room-earth',
    name: '대지의 오러 교관실',
    label: '대지의 오러 교관실',
    stage: 3,
    world: {
      seed: 20261402,
      w: 15,
      h: 12,
      indoor: { wallH: 132, frontH: 24, style: 'earth_room' },
      palette: {
        wood: [146, 108, 66], woodL: [166, 126, 80], woodD: [120, 86, 50],
        seam: [78, 54, 30], grain: [104, 74, 42],
        stoneA: [150, 146, 132], stoneB: [139, 135, 121], stoneRim: [112, 108, 96], grout: [96, 92, 82]
      },
      mini: { 0: '#6b5a3e', 1: '#5a4a30', 2: '#9a9384', 3: '#2b5a80', 4: '#3a2a1c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 11.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 1, y: 2, w: 1, h: 2 },     // 책장(왼벽)
        { x: 5, y: 1, w: 1, h: 1 },     // 책장(뒷벽)
        { x: 7, y: 1, w: 1, h: 1 },
        { x: 12, y: 1, w: 1, h: 1 },    // 방패 거치대
        { x: 6, y: 5, w: 2, h: 1 },     // 책상
        { x: 8, y: 6, w: 1, h: 1 },     // 의자
        { x: 10, y: 7, w: 2, h: 1 },    // 탁자
        { x: 10, y: 8, w: 1, h: 1 },    // 걸상
        { x: 3, y: 7, w: 1, h: 1 },     // 화분
        { x: 13, y: 6, w: 1, h: 1 },    // 안락의자
        { x: 3, y: 9, w: 1, h: 1 },     // 수정구
        { x: 2, y: 9, w: 1, h: 1 }      // 궤짝
      ],
      props: [
        { look: 'in-rug', x: 7.4, y: 6.6, s: 1.0, flat: true },
        { look: 'in-mat', x: 11.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_bookcase', x: 1.7, y: 2.3, w: 56 },
        { look: 'hd_in_bookcase', x: 1.7, y: 5.3, w: 56 },
        { look: 'hd_in_bookcase', x: 5.2, y: 1.5, w: 54 },
        { look: 'hd_in_bookcase', x: 7.2, y: 1.5, w: 54 },
        { look: 'hd_in_shield_stand', x: 12.3, y: 1.8, w: 54 },
        { look: 'hd_in_desk', x: 6.8, y: 5.4, w: 88 },
        { look: 'hd_in_chair', x: 8.4, y: 6.0, w: 32, flip: true },
        { look: 'hd_in_table', x: 10.8, y: 7.2, w: 74 },
        { look: 'hd_in_stool', x: 10.9, y: 8.2, w: 26 },
        { look: 'hd_in_stand_lamp', x: 3.2, y: 7.4, w: 24 },
        { look: 'hd_in_armchair', x: 13.2, y: 6.4, w: 46 },
        { look: 'hd_in_crystal', x: 3.4, y: 9.4, w: 36 },
        { look: 'hd_crates', x: 2.2, y: 9.4, w: 40 },
        { look: 'plant_a', x: 12.4, y: 9.6, s: 0.85 },
        { look: 'fx-glow', glow: true, x: 3.4, y: 8.8, s: 0.9, alpha: 0.18, color: 0xb8e05a },
        { look: 'fx-glow', glow: true, x: 3.2, y: 6.8, s: 0.85, alpha: 0.16, color: 0xffc46a }
      ]
    },
    /* 2026-12-01 — 가구·석판 위로 떨어지던 스폰 두 곳을 빈 바닥으로 옮겼습니다 (map_check 통과) */
    spawn: [[11.4, 8.4], [8.4, 9.6], [13.2, 10.2], [9.6, 10.0]],
    safe: { x: 11.4, y: 8.4 },
    portals: [
      { id: 'room-earth-exit', to: 'academy_hall', label: '제국 아카데미 본관', ask: '본관 홀로 나가시겠습니까?', action: '나가기', x: 11.6, y: 10.3, r: 0.9, arrive: { x: 32.75, y: 24.75 } }
    ]
  },

  academy_room_wind: {
    key: 'academy_room_wind',
    sceneKey: 'region-academy-room-wind',
    name: '바람의 오러 교관실',
    label: '바람의 오러 교관실',
    stage: 3,
    world: {
      seed: 20261403,
      w: 15,
      h: 12,
      indoor: { wallH: 130, frontH: 22, style: 'wind_room' },
      palette: {
        wood: [164, 126, 88], woodL: [184, 144, 104], woodD: [138, 102, 70],
        seam: [92, 64, 40], grain: [118, 84, 54],
        stoneA: [158, 154, 144], stoneB: [147, 143, 133], stoneRim: [120, 116, 106], grout: [104, 100, 92]
      },
      mini: { 0: '#8a7050', 1: '#7a6244', 2: '#9a9384', 3: '#2b5a80', 4: '#3a2a1c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 11.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 1, y: 2, w: 1, h: 2 },     // 책장(왼벽)
        { x: 5, y: 1, w: 1, h: 1 },     // 책장(뒷벽)
        { x: 9, y: 1, w: 1, h: 1 },
        { x: 7, y: 5, w: 2, h: 1 },     // 탁자
        { x: 7, y: 6, w: 1, h: 1 },     // 걸상
        { x: 11, y: 4, w: 1, h: 1 },    // 안락의자
        { x: 3, y: 6, w: 1, h: 1 },     // 촛대
        { x: 13, y: 8, w: 1, h: 1 },    // 스탠드 램프
        { x: 3, y: 9, w: 1, h: 1 },     // 수정구
        { x: 2, y: 9, w: 1, h: 1 }      // 통
      ],
      props: [
        { look: 'in-rug', x: 7.4, y: 8.2, s: 1.0, flat: true },
        { look: 'in-mat', x: 11.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_bookcase', x: 1.7, y: 2.3, w: 56 },
        { look: 'hd_in_bookcase', x: 1.7, y: 5.3, w: 56 },
        { look: 'hd_in_bookcase', x: 5.2, y: 1.5, w: 54 },
        { look: 'hd_in_bookcase', x: 9.2, y: 1.5, w: 54 },
        { look: 'hd_in_table', x: 7.6, y: 5.4, w: 78 },
        { look: 'hd_in_stool', x: 7.2, y: 6.2, w: 26 },
        { look: 'hd_in_armchair', x: 11.2, y: 4.4, w: 46 },
        { look: 'hd_in_candle_stand', x: 3.4, y: 6.4, w: 24 },
        { look: 'hd_in_stand_lamp', x: 13.2, y: 8.4, w: 24 },
        { look: 'hd_in_crystal', x: 3.4, y: 9.4, w: 36 },
        { look: 'hd_barrel', x: 2.4, y: 9.4, w: 26 },
        { look: 'in-ladder', x: 12.6, y: 2.6, s: 0.95 },
        { look: 'fx-glow', glow: true, x: 3.4, y: 8.8, s: 0.9, alpha: 0.18, color: 0x7fe0c0 },
        { look: 'fx-glow', glow: true, x: 13.2, y: 7.8, s: 0.85, alpha: 0.16, color: 0xffc46a }
      ]
    },
    spawn: [[11.4, 8.4], [10.2, 9.2], [12.2, 8.0], [9.6, 10.0]],
    safe: { x: 11.4, y: 8.4 },
    portals: [
      { id: 'room-wind-exit', to: 'academy_hall', label: '제국 아카데미 본관', ask: '본관 홀로 나가시겠습니까?', action: '나가기', x: 11.6, y: 10.3, r: 0.9, arrive: { x: 25.0, y: 16.5 } }
    ]
  },

  academy_room_water: {
    key: 'academy_room_water',
    sceneKey: 'region-academy-room-water',
    name: '물의 오러 교관실',
    label: '물의 오러 교관실',
    stage: 3,
    world: {
      seed: 20261404,
      w: 15,
      h: 12,
      indoor: { wallH: 132, frontH: 24, style: 'water_room' },
      palette: {
        wood: [122, 100, 88], woodL: [142, 118, 104], woodD: [100, 80, 70],
        seam: [62, 50, 44], grain: [86, 70, 60],
        stoneA: [140, 148, 158], stoneB: [129, 137, 147], stoneRim: [104, 112, 122], grout: [88, 96, 106]
      },
      mini: { 0: '#4a5a66', 1: '#3a4854', 2: '#9a9384', 3: '#2b5a80', 4: '#3a2a1c', 5: '#16280f', 6: '#4a4a44', 7: '#a09a8a' },
      trees: { border: false, clusters: [] },
      stones: [{ x: 11.6, y: 10.3, r: 1.7 }],
      blockers: [
        { x: 1, y: 2, w: 1, h: 2 },     // 책장(왼벽)
        { x: 5, y: 1, w: 1, h: 1 },     // 책장(뒷벽)
        { x: 9, y: 1, w: 1, h: 1 },
        { x: 12, y: 1, w: 1, h: 1 },    // 촛대
        { x: 6, y: 5, w: 2, h: 1 },     // 책상
        { x: 8, y: 6, w: 1, h: 1 },     // 의자
        { x: 3, y: 7, w: 1, h: 1 },     // 등잔
        { x: 13, y: 7, w: 1, h: 1 },    // 안락의자
        { x: 3, y: 9, w: 1, h: 1 },     // 수정구
        { x: 2, y: 9, w: 1, h: 1 }      // 통
      ],
      props: [
        { look: 'in-rug', x: 7.4, y: 6.6, s: 1.0, flat: true },
        { look: 'in-mat', x: 11.6, y: 10.3, s: 1.0, flat: true },
        { look: 'hd_in_bookcase', x: 1.7, y: 2.3, w: 56 },
        { look: 'hd_in_bookcase', x: 1.7, y: 5.3, w: 56 },
        { look: 'hd_in_bookcase', x: 5.2, y: 1.5, w: 54 },
        { look: 'hd_in_bookcase', x: 9.2, y: 1.5, w: 54 },
        { look: 'hd_in_candle_triple', x: 12.2, y: 2.0, w: 40 },
        { look: 'hd_in_desk', x: 6.8, y: 5.4, w: 88 },
        { look: 'hd_in_chair', x: 8.4, y: 6.0, w: 32, flip: true },
        { look: 'hd_in_oil_lamp', x: 3.4, y: 7.4, w: 28 },
        { look: 'hd_in_armchair', x: 13.2, y: 7.4, w: 46 },
        { look: 'hd_in_crystal', x: 3.4, y: 9.4, w: 36 },
        { look: 'hd_barrel', x: 2.4, y: 9.4, w: 26 },
        { look: 'in-globe', x: 12.6, y: 9.2, s: 1.0 },
        { look: 'fx-glow', glow: true, x: 3.4, y: 8.8, s: 0.95, alpha: 0.2, color: 0x6fc6ff },
        { look: 'fx-glow', glow: true, x: 12.2, y: 1.9, s: 0.85, alpha: 0.16, color: 0xffc46a }
      ]
    },
    spawn: [[11.4, 8.4], [10.2, 9.2], [12.2, 8.0], [9.6, 10.0]],
    safe: { x: 11.4, y: 8.4 },
    portals: [
      { id: 'room-water-exit', to: 'academy_hall', label: '제국 아카데미 본관', ask: '본관 홀로 나가시겠습니까?', action: '나가기', x: 11.6, y: 10.3, r: 0.9, arrive: { x: 41.75, y: 31.75 } }
    ]
  },

  /* ── Step 7 · 장면 5 — 비밀의 숲 ──
   * 아카데미 동쪽 성문 너머의 야외 실습장. 안쪽 폐허에 낡은 벽화(RELICS)가 있습니다. */
  forest: {
    key: 'forest',
    sceneKey: 'region-forest',
    name: '비밀의 숲',
    label: '비밀의 숲',
    stage: 4,
    world: {
      seed: 20261129,
      w: 40,
      h: 34,
      // Step 12 — 고품질 타일셋
      art: 'hd',
      // 마을보다 짙은 숲빛 — 다만 길·풀·나무가 또렷하게 보이도록 너무 어둡지 않게
      palette: {
        grass: [80, 120, 78], grassL: [94, 136, 88], grassD: [64, 100, 64],
        tuft: [52, 88, 56], flower: [210, 224, 152],
        path: [140, 122, 88], pathL: [156, 136, 98], pathD: [116, 100, 72],
        rock: [96, 94, 88], rockL: [116, 113, 106], rockD: [78, 76, 72]
      },
      // 숲길 — 서쪽 성문에서 폐허까지 굽이쳐 올라가고, 다시 동쪽 늪지 성문으로 이어집니다
      lanes: [
        { pts: [[3, 20], [11, 18], [19, 21], [26, 18], [30, 14]], w: 2.5 },
        { pts: [[26, 18], [31, 19], [36, 20]], w: 2.3 }
      ],
      roads: [
        { x0: 0, y0: 18, x1: 9, y1: 22 }
      ],
      // 폐허 — 무너진 담장 안쪽에 벽화(RELICS)가 남아 있습니다
      ruins: { x: 26.0, y: 15.2, w: 5.6, h: 2.6 },
      /* Step 12 — 고품질 소품: 이끼 낀 돌기둥·들꽃·이정표 */
      props: [
        { look: 'hd_stone_pillar', x: 23.4, y: 13.8, s: 1.25 },
        { look: 'hd_stone_pillar', x: 28.8, y: 16.6, s: 1.05, flip: true },
        { look: 'hd_stone_pillar', x: 24.6, y: 17.4, s: 0.8 },
        { look: 'hd_flowers', x: 21.0, y: 20.4, s: 0.85, flat: true },
        { look: 'hd_flowers', x: 30.4, y: 20.8, s: 0.8, flat: true },
        { look: 'hd_flowers', x: 12.6, y: 22.4, s: 0.75, flat: true },
        { look: 'hd_bush_flower', x: 18.0, y: 24.2, s: 0.95 },
        { look: 'hd_bush_flower', x: 32.4, y: 23.0, s: 0.9 },
        { look: 'hd_rocks', x: 15.0, y: 16.4, s: 0.75 },
        { look: 'hd_rocks', x: 34.2, y: 17.2, s: 0.65 },
        { look: 'hd_signpost', x: 7.6, y: 21.6, s: 1.15 },
        { look: 'hd_lantern_a', x: 8.4, y: 18.4, s: 1.0, post: 34 }
      ],
      trees: {
        border: true,
        // 폐허·NPC·성문 앞은 비워 둡니다
        clear: [[26, 15.4, 4.2], [5.4, 20, 2.4], [9.5, 19.2, 2.2], [26, 18.4, 2.2], [36.6, 20, 2.8]],
        clusters: [
          [8, 8], [13, 7], [18, 6], [24, 6], [30, 6], [35, 8],
          [7, 13], [12, 12], [18, 12], [33, 13], [37, 15],
          [6, 23], [10, 25], [14, 27], [19, 26], [23, 29], [28, 30],
          [33, 28], [36, 25], [30, 22], [35, 20],
          [9, 30], [5, 32], [15, 31], [20, 32], [26, 32], [31, 32],
          [21, 15], [30, 17], [22, 22], [16, 22]
        ]
      },
      gates: [
        { x: 3.4, y: 20.0, label: '← 제국 아카데미' },
        { x: 36.6, y: 20.0, label: '그림자 늪지 →' }
      ]
    },
    spawn: [
      [5.4, 20.0], [6.0, 21.0], [4.8, 19.0], [6.6, 20.4],
      [5.4, 21.4], [7.0, 19.6]
    ],
    safe: { x: 5.4, y: 20.0 },
    portals: [
      { id: 'forest-west', to: 'academy', label: '제국 아카데미', x: 1.9, y: 20.0, r: 1.6, arrive: { x: 82.2, y: 40.5 } },
      // Step 9 — 2막 동선: 숲 동쪽 성문 → 그림자 늪지
      { id: 'forest-east', to: 'swamp', label: '그림자 늪지', x: 38.2, y: 20.0, r: 1.6, arrive: { x: 5.4, y: 20.0 } }
    ]
  },

  /* ══════════ Step 9 — 2막 육지 지역 4곳 (MAP-MAPPING.md 6·7·10번) ══════════
   * 비밀의 숲 → 그림자 늪지 → 용굴 협곡 → 서리 봉우리 → 얼어붙은 고대 유적.
   * 네 지역 모두 2막이므로 recommend(권장 레벨)만 다르고 규칙은 1막과 같습니다. */

  /* ── 6. 그림자 늪지 — 늪지 웅덩이·이끼 낀 돌담·쓰러진 유적 기둥 ──
   * 진흙 속에 반쯤 잠긴 오래된 갑옷(RELICS)이 숨어 있습니다. 설명은 담백하게. */
  swamp: {
    key: 'swamp',
    sceneKey: 'region-swamp',
    name: '그림자 늪지',
    label: '그림자 늪지',
    stage: 5,
    recommend: [4, 6],
    world: {
      seed: 20261130,
      w: 40,
      h: 36,
      // Step 12 — 고품질 타일셋(밤빛 틴트가 그림 위에 곱해집니다)
      art: 'hd',
      // 늪지 — 밤/안개의 은은한 보랏빛·남색 톤 (레퍼런스: CONCEPT.md @dev_in_airforce)
      palette: {
        grass: [62, 70, 96], grassL: [76, 84, 112], grassD: [48, 55, 78],
        tuft: [44, 50, 72], flower: [156, 142, 196],
        path: [84, 76, 94], pathL: [98, 90, 110], pathD: [66, 60, 76],
        waterM: [40, 44, 74], waterL: [54, 60, 98], waterHi: [88, 96, 142], foam: [78, 84, 128],
        sand: [86, 80, 96], sandD: [70, 64, 78],
        rock: [74, 78, 100], rockL: [92, 96, 120], rockD: [58, 60, 80],
        woods: [26, 28, 46], woodsL: [36, 38, 60], woodsD: [17, 19, 33]
      },
      /* 2026-12-01 (2) — 영무 님 늪지 시트: 진흙 결 바닥 + 보라 독 늪지 */
      ground: {
        grass: 'hd_swamp_mud_a_patch', grassBright: 'hd_swamp_mud_b_patch', path: 'hd_swamp_mud_c_patch',
        stone: 'hd_swamp_mud_b_patch', rock: 'hd_canyon_dirt_b_patch', water: 'hd_swamp_poison_b_patch',
        patWeight: 0.92, mul: [0.8, 0.74, 0.98], wash: [72, 58, 118, 0.26]
      },
      // 밤·안개의 은은한 보랏빛 막
      veil: { color: 0x5a4a92, alpha: 0.2 },
      // Step 9 — 나무·바위·장식에 곱하는 밤빛 (새 그림은 이미 어두워 밝게 곱합니다)
      treeTint: 0xb4aee0, rockTint: 0xc0bce8, propTint: 0xd8d4f4,
      /* 2026-12-01 (2) — 뒤틀린 고목이 늪지 숲이 됩니다. */
      treeArt: ['swamp_tree_a', 'swamp_tree_b', 'swamp_tree_c'],
      treeScale: 0.42,
      rockArt: ['canyon_butte_e', 'lava_rock_b'],
      rockScale: 0.26,
      // 미니맵 색 (지역 분위기에 맞춰)
      mini: { 0: '#3a405e', 1: '#5c5070', 2: '#6e6a84', 3: '#2c3560', 4: '#4a3a56', 5: '#20243a', 6: '#55506e' },
      ponds: [
        { x: 12, y: 10.5, r: 2.6 }, { x: 24, y: 10.0, r: 2.6 },
        { x: 33, y: 26.0, r: 3.2 }, { x: 10, y: 29.0, r: 2.6 },
        { x: 17, y: 29.5, r: 1.9 }, { x: 28, y: 29.5, r: 2.0 }
      ],
      // 늪길 — 서쪽 숲 성문에서 동쪽 협곡 성문까지 물웅덩이 사이로 굽이칩니다
      lanes: [
        { pts: [[3, 20], [9, 18], [14, 21], [20, 18], [26, 21], [31, 18], [36, 19]], w: 2.8 }
      ],
      roads: [{ x0: 0, y0: 18, x1: 4, y1: 21 }],
      rocks: [
        { x: 16, y: 14, r: 1.5, v: 1 }, { x: 27, y: 15, r: 1.7, v: 1 },
        { x: 8, y: 15, r: 1.3, v: 1 }, { x: 34, y: 14, r: 1.5, v: 2 },
        { x: 22, y: 25, r: 1.4, v: 1 }, { x: 6, y: 24, r: 1.2, v: 1 },
        { x: 36, y: 30, r: 1.6, v: 1 }
      ],
      trees: {
        border: true,
        variants: [1, 1, 2],
        clear: [
          [5.4, 20, 2.6], [36.6, 19, 2.8],
          [25.0, 24.0, 3.0],           // 갑옷이 잠긴 진흙터
          [13.0, 13.0, 2.0], [18.0, 27.0, 1.8],   // 몬스터 궤도(수렁) — 나무를 비웠습니다
          [9, 18, 1.8], [20, 18, 1.8], [31, 18, 1.8]
        ],
        clusters: [
          [6, 8], [11, 6], [17, 7], [23, 6], [29, 7], [35, 9],
          [7, 13], [18, 13], [25, 13], [33, 13],
          [5, 26], [13, 25], [20, 33], [27, 33], [33, 33], [36, 24],
          [8, 32], [15, 34], [24, 31]
        ]
      },
      // 2026-12-01 (2) — 영무 님 늪지 시트의 용 두개골·갈비뼈 화석과 뒤틀린 고목
      props: [
        /* 늪 한가운데, 진흙에 반쯤 잠긴 용의 두개골 — 오래된 갑옷이 기대어 있습니다 */
        { look: 'hd_swamp_skull_a', x: 25.4, y: 24.6, w: 196 },
        { look: 'hd_swamp_skull_b', x: 18.8, y: 29.2, w: 168, flip: true },
        { look: 'hd_swamp_skull_side', x: 31.6, y: 12.6, w: 236 },
        { look: 'hd_swamp_ribs', x: 13.0, y: 29.6, w: 132 },
        { look: 'hd_swamp_ribs', x: 34.6, y: 24.4, w: 118, flip: true },
        /* 큰 고목 — 숲 테두리 안쪽에 우뚝 선 늪의 주인들 */
        { look: 'hd_swamp_tree_big', x: 8.4, y: 13.6, h: 196 },
        { look: 'hd_swamp_tree_a', x: 20.6, y: 12.8, h: 148 },
        { look: 'hd_swamp_tree_b', x: 33.2, y: 14.4, h: 150, flip: true },
        { look: 'hd_swamp_tree_c', x: 6.6, y: 26.4, h: 140 },
        { look: 'hd_swamp_tree_a', x: 36.4, y: 28.4, h: 150, flip: true },
        { look: 'hd_swamp_tree_b', x: 15.6, y: 20.6, h: 128, flip: true },
        /* 독 늪지의 보랏빛 빛무리 */
        { glow: true, x: 12, y: 10.5, s: 1.3, color: 0x9a4ae0, alpha: 0.26 },
        { glow: true, x: 24, y: 10.0, s: 1.2, color: 0x9a4ae0, alpha: 0.22 },
        { glow: true, x: 33, y: 26.0, s: 1.3, color: 0x8a3ad0, alpha: 0.22 },
        { glow: true, x: 10, y: 29.0, s: 1.2, color: 0x9a4ae0, alpha: 0.2 },
        { glow: true, x: 25.4, y: 24.0, s: 0.9, color: 0x7ad0c0, alpha: 0.16 }
      ],
      gates: [
        { x: 3.4, y: 20.0, label: '← 비밀의 숲' },
        { x: 36.6, y: 19.0, label: '용굴 협곡 →' }
      ]
    },
    spawn: [
      [5.4, 20.0], [6.2, 20.8], [4.8, 19.2], [6.0, 18.8],
      [5.0, 21.2], [6.8, 19.8]
    ],
    safe: { x: 5.4, y: 20.0 },
    portals: [
      { id: 'swamp-west', to: 'forest', label: '비밀의 숲', x: 1.9, y: 20.0, r: 1.6, arrive: { x: 34.6, y: 20.0 } },
      { id: 'swamp-east', to: 'canyon', label: '용굴 협곡', x: 38.2, y: 19.0, r: 1.6, arrive: { x: 5.4, y: 19.0 } }
    ]
  },

  /* ── 7. 용굴 협곡 — 깎아지른 바위 벽 사이로 난 돌계단 길 ──
   * 깊숙한 곳에 마왕의 부하(NPCS)가 서 있습니다. 덤비지 않고 한마디만 남깁니다. */
  canyon: {
    key: 'canyon',
    sceneKey: 'region-canyon',
    name: '용굴 협곡',
    label: '용굴 협곡',
    stage: 6,
    recommend: [6, 9],
    world: {
      seed: 20261201,
      w: 42,
      h: 36,
      // 마른 바위 협곡 — 어두운 돌바닥에 붉은·주황빛이 비치는 톤
      palette: {
        grass: [84, 76, 70], grassL: [98, 90, 82], grassD: [68, 62, 58],
        tuft: [60, 54, 50], flower: [214, 138, 88],
        path: [104, 96, 90], pathL: [118, 110, 104], pathD: [86, 80, 74],
        stoneA: [118, 110, 104], stoneB: [108, 100, 94], stoneD: [90, 84, 78],
        stoneRim: [74, 68, 62], grout: [64, 58, 54],
        rock: [98, 82, 72], rockL: [120, 100, 88], rockD: [72, 58, 50],
        woods: [48, 36, 28], woodsL: [64, 48, 36], woodsD: [32, 24, 18]
      },
      /* 2026-12-01 (2) — 영무 님 협곡 시트: 마른 낙엽·자갈 바닥 + 붉은 협곡 바위 */
      ground: {
        grass: 'hd_canyon_dirt_a_patch', grassBright: 'hd_canyon_dirt_b_patch', path: 'hd_canyon_dirt_b_patch',
        stone: 'hd_canyon_dirt_a_patch', rock: 'hd_swamp_mud_c_patch', water: 'hd_canyon_poison_patch',
        patWeight: 0.92, mul: [0.94, 0.8, 0.72], wash: [86, 48, 36, 0.22]
      },
      // 바닥에서 올라오는 열기
      veil: { color: 0x7a3018, alpha: 0.15 },
      // Step 9 — 어두운 바위에 붉은 기운 (횃불·용의 열기)
      treeTint: 0xc0a088, rockTint: 0xd8b098, propTint: 0xe8c0a4,
      /* 2026-12-01 (2) — 협곡의 붉은 바위탑과 마른 고목 */
      treeArt: ['lava_deadtree_b', 'lava_deadtree_a', 'swamp_tree_c'],
      treeScale: 0.4,
      rockArt: ['canyon_butte_a', 'canyon_butte_b', 'canyon_butte_c', 'canyon_spires'],
      rockScale: 0.34,
      mini: { 0: '#6a4c3c', 1: '#5e5048', 2: '#50463e', 3: '#3f5460', 4: '#4a3a30', 5: '#2e241c', 6: '#7a624e' },
      // 협곡 통로 — 돌계단이 놓인 길 (바위는 길 위로 올라오지 않습니다)
      rockKeepsPath: true,
      lanes: [
        { pts: [[2, 19], [9, 15], [15, 19], [21, 15], [27, 18], [33, 14], [39, 18]], w: 3.2 }
      ],
      roads: [{ x0: 0, y0: 17, x1: 5, y1: 21 }, { x0: 37, y0: 16, x1: 42, y1: 20 }],
      // 깎아지른 바위 벽 — 통로 위·아래를 크게 덮고, 그림은 가장자리 위주로 솎아 냅니다
      rocks: [
        { x: 8, y: 6, r: 6.0, sparse: 0.07 }, { x: 21, y: 7, r: 6.5, sparse: 0.07 },
        { x: 34, y: 6, r: 6.5, sparse: 0.07 }, { x: 40, y: 10, r: 4.5, sparse: 0.07 },
        { x: 4, y: 11, r: 4.5, sparse: 0.07 },
        { x: 9, y: 29, r: 6.0, sparse: 0.07 }, { x: 22, y: 30, r: 6.8, sparse: 0.07 },
        { x: 33, y: 30, r: 5.4, sparse: 0.07 }, { x: 40, y: 27, r: 3.2, sparse: 0.07 },
        { x: 3, y: 30, r: 4.5, sparse: 0.07 }
      ],
      trees: {
        border: true,
        variants: [1, 1, 2],
        clear: [[5.4, 19, 2.6], [36.6, 18, 2.8], [35.0, 24.5, 3.4]],
        clusters: [[2, 18], [1, 26], [40, 18], [41, 25]]
      },
      // 2026-12-01 (2) — 영무 님 협곡 시트: 용의 두개골·갈비뼈 화석과 붉은 바위탑
      props: [
        /* 협곡 길목에 쓰러진 용의 화석 — 이 협곡의 이름이 된 자리 */
        { look: 'hd_swamp_skull_side', x: 21.2, y: 16.2, w: 300 },
        { look: 'hd_swamp_skull_b', x: 9.4, y: 18.8, w: 168 },
        { look: 'hd_swamp_ribs', x: 30.8, y: 16.6, w: 148, flip: true },
        /* 붉은 바위탑·골짜기 벽 — 걷는 길을 따라 깎아지른 협곡 */
        { look: 'hd_canyon_butte_a', x: 13.6, y: 22.6, h: 150 },
        { look: 'hd_canyon_butte_b', x: 27.0, y: 22.8, h: 150, flip: true },
        { look: 'hd_canyon_butte_c', x: 6.8, y: 13.4, h: 140 },
        { look: 'hd_canyon_butte_d', x: 35.2, y: 23.4, h: 140, flip: true },
        { look: 'hd_canyon_butte_e', x: 33.0, y: 12.0, h: 132 },
        { look: 'hd_canyon_spires', x: 16.4, y: 24.6, w: 210 },
        { look: 'hd_canyon_spires', x: 24.6, y: 12.2, w: 200, flip: true },
        /* 마른 고목 */
        { look: 'hd_swamp_tree_c', x: 30.0, y: 21.4, h: 140 },
        { look: 'hd_lava_deadtree_d', x: 7.6, y: 21.0, h: 128, flip: true },
        /* 용의 열기 — 바위 벽 아래에서 붉게 비치는 빛 (가산 발광) */
        { glow: true, x: 16.6, y: 21.0, s: 1.0, color: 0xff7a3a, alpha: 0.42 },
        { glow: true, x: 30.6, y: 12.2, s: 0.8, color: 0xff8a4a, alpha: 0.34 },
        { glow: true, x: 6.4, y: 15.4, s: 0.7, color: 0xff6a30, alpha: 0.3 },
        { glow: true, x: 37.0, y: 25.0, s: 0.9, color: 0xff9a56, alpha: 0.36 }
      ],
      gates: [
        { x: 3.4, y: 19.0, label: '← 그림자 늪지' },
        { x: 36.6, y: 18.0, label: '서리 봉우리 →' }
      ]
    },
    spawn: [
      [5.4, 19.0], [6.0, 19.8], [4.8, 18.2], [6.4, 18.6],
      [5.4, 20.2], [7.0, 19.4]
    ],
    safe: { x: 5.4, y: 19.0 },
    portals: [
      { id: 'canyon-west', to: 'swamp', label: '그림자 늪지', x: 1.9, y: 19.0, r: 1.6, arrive: { x: 34.6, y: 19.0 } },
      { id: 'canyon-east', to: 'frost_peak', label: '서리 봉우리', x: 39.4, y: 18.0, r: 1.6, arrive: { x: 5.4, y: 20.0 } }
    ]
  },

  /* ── 서리 봉우리 — 설원·얼어붙은 물·전나무 ── */
  frost_peak: {
    key: 'frost_peak',
    sceneKey: 'region-frost-peak',
    name: '서리 봉우리',
    label: '서리 봉우리',
    stage: 7,
    recommend: [8, 11],
    world: {
      seed: 20261202,
      w: 40,
      h: 38,
      palette: {
        grass: [201, 214, 233], grassL: [203, 216, 235], grassD: [199, 212, 231],
        tuft: [158, 174, 200], flower: [208, 222, 244],
        path: [168, 174, 190], pathL: [188, 192, 206], pathD: [150, 156, 172],
        waterM: [124, 158, 200], waterL: [156, 190, 220], waterHi: [208, 232, 250], foam: [234, 246, 254],
        sand: [204, 210, 222], sandD: [184, 190, 204],
        rock: [124, 132, 152], rockL: [150, 158, 176], rockD: [102, 110, 128],
        woods: [56, 66, 88], woodsL: [72, 84, 108], woodsD: [40, 48, 66]
      },
      /* 2026-12-01 (2) — 영무 님 설원 시트: 눈·얼음 바닥 결 */
      ground: {
        grass: 'hd_glacier_snow_a_patch', grassBright: 'hd_glacier_snow_c_patch', path: 'hd_glacier_snow_b_patch',
        stone: 'hd_glacier_snow_rock_b_patch', rock: 'hd_glacier_snow_rock_a_patch', water: 'hd_glacier_ice_c_patch',
        patWeight: 0.42, mul: [1.0, 1.02, 1.08], wash: [226, 238, 252, 0.3]
      },
      // 차가운 파스텔 블루 안개
      veil: { color: 0x9ec4e8, alpha: 0.14 },
      // Step 9 — 서리빛 (전나무와 바위에 찬 기운)
      treeTint: 0xa8bcd8, rockTint: 0xd6e8fa, propTint: 0xe8f4ff,
      /* 2026-12-01 (2) — 눈 덮인 소나무·설원 바위 */
      treeArt: ['glacier_pine_a', 'glacier_pine_b'],
      treeScale: 0.4,
      rockArt: ['glacier_rock_b', 'glacier_rock_c', 'glacier_rock_a'],
      rockScale: 0.32,
      mini: { 0: '#bccbdd', 1: '#a9b4c4', 2: '#98a4b6', 3: '#7ea8cf', 4: '#5c6a7a', 5: '#31404f', 6: '#8e9cae' },
      ponds: [{ x: 32, y: 7.5, r: 3.6 }, { x: 11, y: 28.5, r: 3.0 }, { x: 24, y: 29.5, r: 2.4 }],
      lanes: [{ pts: [[3, 20], [9, 17], [15, 20], [21, 16], [27, 19], [31, 15], [36, 12]], w: 2.6 }],
      roads: [{ x0: 0, y0: 18, x1: 4, y1: 22 }, { x0: 34, y0: 10, x1: 40, y1: 14 }],
      rocks: [
        { x: 8, y: 9, r: 1.7 }, { x: 18, y: 10, r: 1.4, v: 2 }, { x: 28, y: 8, r: 1.6 },
        { x: 17, y: 27, r: 1.5, v: 2 }, { x: 33, y: 30, r: 1.7 }, { x: 5, y: 32, r: 1.4 },
        { x: 36, y: 22, r: 1.5, v: 2 }, { x: 14, y: 33, r: 1.3 }
      ],
      trees: {
        border: true,
        variants: [0, 1, 0, 1],       // 전나무 숲
        clear: [[5.4, 20, 2.6], [36.6, 12, 2.8], [30, 22, 2.4], [31, 24, 3.4]],
        clusters: [
          [6, 12], [10, 8], [14, 6], [20, 6], [26, 6], [33, 12],
          [7, 24], [13, 22], [20, 24], [26, 25], [31, 27],
          [5, 34], [10, 34], [18, 35], [24, 33], [30, 34], [36, 33]
        ]
      },
      /* 2026-12-01 (2) — 영무 님 설원 시트: 빙하 절벽·거대 얼음 수정·눈 덮인 아치 */
      props: [
        /* 설원 한가운데의 거대 얼음 수정 — 서리 봉우리의 표적 */
        { look: 'hd_glacier_crystal_a', x: 19.6, y: 12.6, h: 232 },
        { look: 'hd_glacier_crystal_b', x: 27.4, y: 24.6, h: 122, flip: true },
        { look: 'hd_glacier_crystal_b', x: 12.0, y: 21.4, h: 96 },
        /* 빙하 절벽 — 설원을 두른 얼음 벽 */
        { look: 'hd_glacier_cliff_a', x: 5.6, y: 13.4, h: 300 },
        { look: 'hd_glacier_cliff_b', x: 34.6, y: 20.4, h: 190, flip: true },
        { look: 'hd_glacier_cliff_b', x: 8.4, y: 26.4, h: 170 },
        { look: 'hd_glacier_cliff_a', x: 30.4, y: 8.6, h: 250, flip: true },
        /* 눈 덮인 아치·바위 */
        { look: 'hd_glacier_arch_b', x: 19.6, y: 30.6, h: 190 },
        { look: 'hd_glacier_arch_a', x: 33.4, y: 13.4, h: 156, flip: true },
        { look: 'hd_glacier_rock_c', x: 15.6, y: 17.8, h: 118 },
        { look: 'hd_glacier_rock_a', x: 20.8, y: 21.0, h: 72 },
        { look: 'hd_glacier_pine_a', x: 24.6, y: 13.6, h: 168 },
        { look: 'hd_glacier_pine_b', x: 13.4, y: 25.6, h: 150, flip: true },
        /* 얼음 수정의 푸른 빛 */
        { glow: true, x: 19.6, y: 12.0, s: 1.2, color: 0x9fdcff, alpha: 0.3 },
        { glow: true, x: 27.4, y: 24.2, s: 0.8, color: 0xb8ecff, alpha: 0.22 },
        { glow: true, x: 12.0, y: 21.0, s: 0.7, color: 0xb8ecff, alpha: 0.2 }
      ],
      gates: [
        { x: 3.4, y: 20.0, label: '← 용굴 협곡' },
        { x: 36.6, y: 12.0, label: '얼어붙은 고대 유적 →' }
      ]
    },
    spawn: [
      [5.4, 20.0], [6.0, 20.8], [4.8, 19.2], [6.4, 19.6],
      [5.4, 21.2], [7.0, 20.4]
    ],
    safe: { x: 5.4, y: 20.0 },
    portals: [
      { id: 'frost-west', to: 'canyon', label: '용굴 협곡', x: 1.9, y: 20.0, r: 1.6, arrive: { x: 37.4, y: 18.0 } },
      { id: 'frost-east', to: 'frozen_ruins', label: '얼어붙은 고대 유적', x: 38.2, y: 12.0, r: 1.6, arrive: { x: 5.4, y: 17.0 } }
    ]
  },

  /* ── 10. 얼어붙은 고대 유적 — 아치 폐허·돌기둥·중앙의 얼어붙은 제단 ──
   * 제단 앞에 마왕(NPCS)이 서 있습니다. 싸우지 않고 명분만 말합니다. */
  frozen_ruins: {
    key: 'frozen_ruins',
    sceneKey: 'region-frozen-ruins',
    name: '얼어붙은 고대 유적',
    label: '얼어붙은 고대 유적',
    stage: 8,
    recommend: [10, 13],
    world: {
      seed: 20261203,
      w: 38,
      h: 34,
      palette: {
        grass: [180, 194, 216], grassL: [200, 212, 232], grassD: [160, 174, 200],
        tuft: [148, 162, 190], flower: [206, 220, 244],
        path: [172, 178, 196], pathL: [190, 196, 212], pathD: [154, 160, 178],
        stoneA: [176, 186, 204], stoneB: [166, 176, 196], stoneD: [150, 160, 180],
        stoneRim: [130, 140, 162], grout: [116, 126, 148],
        waterM: [126, 160, 200], waterL: [156, 188, 218],
        rock: [118, 126, 148], rockL: [142, 150, 172], rockD: [98, 106, 128],
        woods: [48, 58, 80], woodsL: [64, 76, 100], woodsD: [36, 44, 62]
      },
      /* 2026-12-01 (2) — 영무 님 고대 유적 시트: 이끼 낀 석조 바닥에 서리를 덮었습니다 */
      ground: {
        grass: 'hd_ruins_floor_a_patch', grassBright: 'hd_ruins_floor_d_patch', path: 'hd_ruins_floor_i_patch',
        stone: 'hd_ruins_floor_b_patch', rock: 'hd_ruins_floor_k_patch', water: 'hd_glacier_ice_c_patch',
        patWeight: 0.94, mul: [0.94, 1.0, 1.12], wash: [204, 222, 248, 0.3]
      },
      // 얼어붙은 유적의 푸른 기운
      veil: { color: 0x8fb4e0, alpha: 0.18 },
      // Step 9 — 얼어붙은 유적의 푸른 기운
      treeTint: 0xa8c0dc, rockTint: 0xd8e8fc, propTint: 0xe8f4ff,
      /* 2026-12-01 (2) — 얼어붙은 대리석 기둥과 눈 덮인 소나무 */
      treeArt: ['glacier_pine_a', 'glacier_pine_b'],
      treeScale: 0.38,
      rockArt: ['glacier_rock_b', 'glacier_rock_a', 'ruins_column_stub'],
      rockScale: 0.3,
      mini: { 0: '#a8bbd0', 1: '#adbccf', 2: '#b4c3d6', 3: '#7fa8d0', 4: '#6c7c92', 5: '#324054', 6: '#8fa0b4' },
      // 중앙의 폐허 광장 (얼어붙은 제단이 서는 자리)
      plaza: { x: 19, y: 17, r: 6.0 },
      lanes: [{ pts: [[2, 17], [9, 15], [14, 17], [19, 17]], w: 2.6 }],
      roads: [{ x0: 0, y0: 15, x1: 5, y1: 19 }],
      rocks: [
        { x: 7, y: 8, r: 1.5 }, { x: 30, y: 8, r: 1.6 }, { x: 6, y: 27, r: 1.4 },
        { x: 31, y: 27, r: 1.5 }, { x: 8.4, y: 26.6, r: 1.0, v: 2 }
      ],
      trees: {
        border: true,
        variants: [0, 1, 0],
        clear: [[5.4, 17, 2.6], [19, 17, 9.0], [19, 11, 3.0]],
        clusters: [[5, 6], [12, 5], [26, 5], [33, 7], [4, 15], [34, 15], [6, 31], [15, 32], [24, 32], [32, 31]]
      },
      // 웅장한 아치 · 돌기둥 · 기사 석상 · 중앙의 얼어붙은 제단 (2026-12-01 (2) 영무 님 유적 시트)
      props: [
        { look: 'hd_ruins_arch_c', x: 19, y: 11.2, h: 232 },
        { look: 'hd_ruins_arch_a', x: 11.0, y: 20.6, h: 176 },
        { look: 'hd_ruins_arch_b', x: 27.0, y: 21.4, h: 168, flip: true },
        { look: 'hd_ruins_wall_a', x: 7.4, y: 10.4, w: 150 },
        { look: 'hd_ruins_wall_b', x: 30.6, y: 10.2, w: 158, flip: true },
        { look: 'hd_ruins_tower', x: 4.8, y: 14.6, h: 138 },
        { look: 'hd_ruins_column_a', x: 13.4, y: 13.8, h: 148 },
        { look: 'hd_ruins_column_a', x: 24.6, y: 13.8, h: 148, flip: true },
        { look: 'hd_ruins_column_b', x: 12.8, y: 20.8, h: 136 },
        { look: 'hd_ruins_column_c', x: 25.2, y: 20.8, h: 142, flip: true },
        { look: 'hd_ruins_column_short', x: 16.6, y: 15.6, h: 88 },
        { look: 'hd_ruins_column_short', x: 21.4, y: 15.6, h: 88, flip: true },
        /* 중앙의 얼어붙은 왕좌 — 용 비석이 서 있던 자리 */
        { look: 'hd_ruins_throne_grand', x: 19, y: 17.8, h: 150 },
        { look: 'hd_ruins_statue_a', x: 16.4, y: 22.6, h: 132 },
        { look: 'hd_ruins_statue_a', x: 21.6, y: 22.6, h: 132, flip: true },
        { look: 'hd_ruins_statue_b', x: 5.4, y: 23.8, h: 120 },
        { look: 'hd_ruins_statue_c', x: 32.0, y: 23.4, h: 96, flip: true },
        /* 얼음에 갈힌 수정·눈 덮인 아치 */
        { look: 'hd_glacier_crystal_b', x: 33.0, y: 16.6, h: 92 },
        { look: 'hd_glacier_arch_b', x: 24.0, y: 31.0, h: 150, flip: true },
        { look: 'hd_glacier_rock_a', x: 8.0, y: 30.0, h: 62 },
        { glow: true, x: 19, y: 17.2, s: 1.1, color: 0x9fd8ff, alpha: 0.26 },
        { glow: true, x: 33.0, y: 16.2, s: 0.7, color: 0xb8ecff, alpha: 0.2 }
      ],
      gates: [{ x: 3.4, y: 17.0, label: '← 서리 봉우리' }]
    },
    spawn: [
      [5.4, 17.0], [6.2, 17.6], [4.8, 16.4], [6.4, 16.6], [5.4, 18.2]
    ],
    safe: { x: 5.4, y: 17.0 },
    portals: [
      { id: 'frozen-west', to: 'frost_peak', label: '서리 봉우리', x: 1.9, y: 17.0, r: 1.6, arrive: { x: 34.6, y: 12.0 } }
    ]
  }
};
/* <<CONTINENT-REGIONS-BEGIN>> */
/* ══════════════════════════════════════════════════════════════════════
 * 2026-12-01 — 제국의 대륙: 신규 11개 지역
 *
 * 영무 님이 보내 준 새 대륙 지도(「제국의 대륙 — 다시, 빛이 닿는 곳까지」)의 12개 거점 중
 * 이미 있던 제국 아카데미를 빼고 11곳을 실제로 걸어 다닐 수 있는 지역(Scene)으로 만듭니다.
 *
 *   달의 숲(moon_forest)        마법의 평원(magic_plains)   루미나 섬(lumina_island)
 *   예일린 항구(yailin_port)    태양의 사막(sun_desert)     잊혀진 왕국(forgotten_kingdom)
 *   드워프의 성채(dwarf_citadel) 빙하의 섬(glacier_island)   마왕의 성채(demon_citadel)
 *   용암의 산맥(lava_mountains)  화산섬(volcano_island)
 *
 * 기존 1~2막 여덟 지역(마을·평원·아카데미·숲·늪지·협곡·서리 봉우리·유적)은 그대로 두고,
 * 제국 아카데미에서 새 네 곳(달의 숲·마법의 평원·드워프의 성채·빙하의 섬)으로 성문이 열립니다.
 *
 * 지형은 world.js의 기존 설정(palette · ground · lanes · pavings · streams · walls · props …)을
 * 그대로 씁니다. 지역마다 되풀이되는 뼈대(가장자리 성문 · 성문에서 중심까지 길 · 나무 비우기 ·
 * 포탈 왕복 도착지)는 buildContinentRegion이 한 번에 만들고, 그 지역만의 색·지형·소품만
 * CONTINENT_SPECS에 적습니다. 그래서 포탈의 '가는 곳'과 '도착지'가 언제나 정확히 맞물립니다.
 * ------------------------------------------------------------------ */

/** 성문 안쪽 도착 자리 — 지역 key → { 상대 지역 key → {x,y} } (buildContinentRegion이 채웁니다) */
const CONTINENT_GATE_INNER = {};

/** 제국 아카데미 쪽 성문 안쪽 자리 — 아카데미는 손으로 지은 도시라 새 성문 자리를 여기에 적습니다. */
const CONTINENT_ACADEMY_INNER = {
  moon_forest: { x: 44.0, y: 12.0 },
  glacier_island: { x: 65.5, y: 13.0 },
  dwarf_citadel: { x: 67.0, y: 56.0 },
  magic_plains: { x: 24.0, y: 57.0 }
};

/**
 * 가장자리 성문 하나의 자리.
 *   W(서)  portal(2.6, y)  gate(4.2, y)  안쪽(8.0, y)
 *   E(동)  portal(W-2.6, y) gate(W-4.2, y) 안쪽(W-8.0, y)
 *   N(북)  portal(x, 2.6)  gate(x, 4.2)  안쪽(x, 8.0)
 *   S(남)  portal(x, H-2.6) gate(x, H-4.2) 안쪽(x, H-8.0)
 * 성문→안쪽은 길(roads)로 이어 붙여, 포탈 자리와 도착지가 모두 흙길 위에 놓입니다.
 */
function continentGateGeo(W, H, g) {
  const at = g.at != null ? g.at : (g.side === 'W' || g.side === 'E' ? Math.round(H / 2) : Math.round(W / 2));
  if (g.side === 'W') {
    return {
      portal: { x: 2.6, y: at }, gate: { x: 4.2, y: at }, inner: { x: 8.0, y: at },
      road: { x0: 0, y0: at - 2, x1: 9, y1: at + 2 },
      arrow: '← ', label: '← '
    };
  }
  if (g.side === 'E') {
    return {
      portal: { x: W - 2.6, y: at }, gate: { x: W - 4.2, y: at }, inner: { x: W - 8.0, y: at },
      road: { x0: W - 9, y0: at - 2, x1: W, y1: at + 2 },
      arrow: ' →', label: ' →'
    };
  }
  if (g.side === 'N') {
    return {
      portal: { x: at, y: 2.6 }, gate: { x: at, y: 4.4 }, inner: { x: at, y: 8.0 },
      road: { x0: at - 2, y0: 0, x1: at + 2, y1: 9 },
      arrow: '↑ ', label: '↑ '
    };
  }
  return {
    portal: { x: at, y: H - 2.6 }, gate: { x: at, y: H - 4.4 }, inner: { x: at, y: H - 8.0 },
    road: { x0: at - 2, y0: H - 9, x1: at + 2, y1: H },
    arrow: '↓ ', label: '↓ '
  };
}

/**
 * 가장자리에 붙이지 않는 문(루미나 섬의 마법진처럼 섬 안에 선 포탈).
 * 포탈 자리에서 중심 쪽으로 4.2타일 들어온 곳을 도착지로 잡습니다.
 */
function continentPointGateGeo(g, hub) {
  const dx = hub.x - g.x;
  const dy = hub.y - g.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    portal: { x: g.x, y: g.y },
    gate: { x: g.x, y: g.y - 2.0 },
    inner: { x: g.x + (dx / len) * 4.2, y: g.y + (dy / len) * 4.2 },
    road: null,
    arrow: '· ', label: ''
  };
}

/** 성문에서 중심(hub)까지 굽이치는 길 — 성문마다 조금씩 휘어 같은 별 모양이 되지 않게 합니다. */
function continentLane(inner, hub, wiggle, straight) {
  if (straight) return { pts: [[inner.x, inner.y], [hub.x, hub.y]], w: 2.8 };
  const dx = hub.x - inner.x;
  const dy = hub.y - inner.y;
  const len = Math.hypot(dx, dy) || 1;
  const off = wiggle || 0;
  const px = (-dy / len) * off;
  const py = (dx / len) * off;
  const m1 = { x: inner.x + dx * 0.38 + px, y: inner.y + dy * 0.38 + py };
  const m2 = { x: inner.x + dx * 0.72 + px * 0.6, y: inner.y + dy * 0.72 + py * 0.6 };
  return { pts: [[inner.x, inner.y], [m1.x, m1.y], [m2.x, m2.y], [hub.x, hub.y]], w: 2.8 };
}

/**
 * 지역 하나를 만듭니다.
 * spec의 뼈대 설정 + 그 지역만의 지형·소품으로 REGIONS에 들어갈 항목을 완성합니다.
 */
function buildContinentRegion(spec) {
  const W = spec.w;
  const H = spec.h;
  const hub = spec.hub;
  const gates = (spec.gates || []).map((g) => {
    const geo = g.x != null ? continentPointGateGeo(g, hub) : continentGateGeo(W, H, g);
    const name = REGIONS[g.to] ? REGIONS[g.to].name : (CONTINENT_SPEC_NAME[g.to] || g.to);
    return { def: g, geo, name };
  });

  /* 성문 → 중심 길 */
  const roads = gates.map((g) => g.geo.road).filter(Boolean);
  const lanes = [];
  gates.forEach((g, i) => {
    lanes.push(continentLane(g.geo.inner, hub, ((i * 7) % 5 - 2) * 1.15, spec.straightLanes));
  });

  /* 성문 자리 · 길 끝 · 중심은 나무를 심지 않습니다 */
  const clears = [];
  for (const g of gates) clears.push([g.geo.inner.x, g.geo.inner.y, 3.0]);
  clears.push([hub.x, hub.y, (spec.hubR || 3.0) + 2.0]);

  const treeCfg = Object.assign({ border: true }, spec.trees || {});
  treeCfg.clear = (treeCfg.clear || []).concat(clears);

  const pavings = [];
  if (spec.hubPaved !== false) pavings.push({ x: hub.x, y: hub.y, r: spec.hubR || 3.0 });
  for (const p of spec.pavings || []) pavings.push(p);

  const portals = gates.map((g) => ({
    id: spec.key + '-' + g.def.to,
    to: g.def.to,
    label: g.name,
    x: g.geo.portal.x,
    y: g.geo.portal.y,
    r: 1.6,
    auto: true
  }));

  const gateList = gates.map((g) => ({
    x: g.geo.gate.x,
    y: g.geo.gate.y,
    label: (g.def.label || (g.geo.label + g.name)),
    noPosts: g.def.noPosts === true
  }));

  CONTINENT_GATE_INNER[spec.key] = {};
  for (const g of gates) CONTINENT_GATE_INNER[spec.key][g.def.to] = g.geo.inner;

  const spawn = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    spawn.push([
      Math.round((hub.x + Math.cos(a) * 1.5) * 10) / 10,
      Math.round((hub.y + Math.sin(a) * 1.3) * 10) / 10
    ]);
  }

  const world = {
    seed: spec.seed,
    w: W,
    h: H,
    art: 'hd',
    palette: spec.palette,
    ground: spec.ground,
    mini: spec.mini,
    plaza: spec.plaza || { x: hub.x, y: hub.y, r: spec.hubR || 3.0 },
    plazaCross: false,
    rockKeepsPath: true,
    pavings,
    roads,
    lanes,
    trees: treeCfg,
    props: spec.props || [],
    gates: gateList
  };
  if (spec.veil) world.veil = spec.veil;
  if (spec.treeTint != null) world.treeTint = spec.treeTint;
  if (spec.rockTint != null) world.rockTint = spec.rockTint;
  if (spec.propTint != null) world.propTint = spec.propTint;
  if (spec.plaza) world.plaza = spec.plaza;
  for (const k of ['ponds', 'streams', 'bridges', 'rocks', 'buildings', 'walls', 'wallGaps', 'blockers', 'starPaving', 'plots', 'stones',
    'treeArt', 'treeScale', 'rockArt', 'rockScale', 'rockLook', 'wallTint', 'wallStyle']) {
    if (spec[k]) world[k] = spec[k];
  }

  return {
    key: spec.key,
    sceneKey: 'region-' + spec.key.replace(/_/g, '-'),
    name: spec.name,
    label: spec.name,
    stage: spec.stage,
    recommend: spec.recommend,
    kind: spec.kind || 'field',
    world,
    spawn,
    safe: { x: hub.x, y: hub.y },
    portals
  };
}

/** 성문 이름을 만들 때 상대 지역 이름을 알아야 해서, 스펙을 먼저 이름표로 모읍니다. */
const CONTINENT_SPEC_NAME = {};

/* ──────────────────────────────────────────────────────────────────────
 * 1. 달의 숲 — 짙은 초록의 밤숲, 달 문양이 새겨진 돌 제단
 *    북: 루미나 섬 · 서: 마법의 평원 · 남: 제국 아카데미
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_MOON_FOREST = {
  key: 'moon_forest', name: '달의 숲', stage: 9, recommend: [13, 16],
  w: 40, h: 34, seed: 20261210,
  hub: { x: 20, y: 17 }, hubR: 3.0,
  palette: {
    grass: [54, 86, 74], grassL: [66, 102, 86], grassD: [42, 70, 62], tuft: [38, 64, 58], flower: [176, 208, 192],
    path: [86, 84, 66], pathL: [102, 98, 78], pathD: [68, 66, 52],
    waterM: [28, 58, 72], waterL: [38, 72, 88], waterHi: [64, 104, 118], foam: [96, 140, 150],
    stoneA: [104, 112, 104], stoneB: [96, 104, 96], stoneD: [84, 92, 86], stoneL: [118, 126, 116],
    stoneRim: [70, 78, 72], grout: [60, 68, 64],
    sand: [126, 132, 118], sandD: [110, 116, 104],
    rock: [74, 80, 80], rockL: [92, 98, 96], rockD: [58, 62, 64],
    woods: [18, 34, 30], woodsL: [26, 46, 40], woodsD: [12, 24, 22]
  },
  ground: { grass: 'grassD', path: 'dirt', patWeight: 0.34, mul: [0.52, 0.74, 0.86], wash: [16, 40, 62, 0.46] },
  veil: { color: 0x0a1630, alpha: 0.3 },
  treeTint: 0x3f5668, rockTint: 0x7c94a0, propTint: 0x9cb4c0,
  mini: { 0: '#2c4a40', 1: '#4a4636', 2: '#5c665e', 3: '#22424e', 4: '#33402f', 5: '#14261e', 6: '#4a5250', 7: '#6a7268' },
  ponds: [{ x: 30, y: 8.5, r: 2.4 }, { x: 10, y: 26.5, r: 2.6 }],
  rocks: [{ x: 33, y: 22, r: 1.5 }, { x: 6.5, y: 9, r: 1.4 }, { x: 17, y: 29.5, r: 1.2, v: 2 }],
  starPaving: [{ x: 12, y: 12, r: 3.4 }],
  gates: [
    { to: 'lumina_island', side: 'N', at: 21 },
    { to: 'magic_plains', side: 'W', at: 17 },
    { to: 'academy', side: 'S', at: 21 }
  ],
  trees: {
    clusters: [
      [6, 6], [12, 5], [19, 4], [26, 5], [33, 7], [36, 13], [34, 19], [36, 26],
      [31, 31], [24, 30], [17, 30], [10, 30], [5, 27], [4, 21], [6, 14],
      [9, 20], [14, 23], [25, 23], [28, 15], [32, 13], [19, 14], [24, 9], [9, 13], [15, 8]
    ],
    clear: [[30, 8.5, 3.4], [10, 26.5, 3.6], [12, 12, 5.4], [19, 17, 5.0], [21, 8, 2.8], [8, 17, 2.6], [21, 26, 2.6]]
  },
  props: [
    /* 달 제단 — 여덟 갈래 별 바닥 위에 선 돌기둥 고리와 아치 */
    { look: 'hd_stone_pillar', x: 12, y: 9.4, s: 1.2 },
    { look: 'hd_stone_pillar', x: 9.4, y: 12, s: 1.15, flip: true },
    { look: 'hd_stone_pillar', x: 14.6, y: 12, s: 1.15 },
    { look: 'hd_stone_pillar', x: 12, y: 14.6, s: 1.2, flip: true },
    { look: 'ruin_arch', x: 12, y: 10.8, s: 1.0 },
    { look: 'relic_stele', x: 12, y: 12.6, s: 0.85 },
    { glow: true, x: 12, y: 12, s: 1.1, color: 0x9fd8ff, alpha: 0.32 },
    { glow: true, x: 16.4, y: 20.6, s: 0.6, color: 0xb8f0d0, alpha: 0.34 },
    { glow: true, x: 24, y: 20.4, s: 0.5, color: 0xb8f0d0, alpha: 0.3 },
    { glow: true, x: 22.6, y: 13.4, s: 0.55, color: 0xb8f0d0, alpha: 0.28 },
    { glow: true, x: 15.6, y: 13.6, s: 0.5, color: 0xb8f0d0, alpha: 0.26 },
    { look: 'hd_flowers', x: 17.6, y: 18.4, s: 0.8, flat: true },
    { look: 'hd_flowers', x: 22.4, y: 18.4, s: 0.8, flat: true },
    { look: 'hd_bush_flower', x: 27.4, y: 17.4, s: 0.95 },
    { look: 'hd_bush_flower', x: 12.6, y: 21.4, s: 0.9, flip: true },
    { look: 'hd_rocks', x: 33, y: 22, s: 0.7 },
    { look: 'hd_rocks', x: 6.5, y: 9, s: 0.65 },
    { look: 'hd_lantern_a', x: 17.4, y: 15.4, s: 1.0, post: 30 },
    { look: 'hd_lantern_a', x: 22.6, y: 15.4, s: 1.0, post: 30 },
    { look: 'hd_signpost', x: 17.4, y: 24.0, s: 1.1 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 2. 루미나 섬 — 바다 한가운데 보랏빛 마법 섬. 마법진 두 곳이 성문 노릇을 합니다
 *    마법진: 달의 숲 · 예일린 항구
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_LUMINA_ISLAND = {
  key: 'lumina_island', name: '루미나 섬', stage: 11, recommend: [15, 18], kind: 'safe',
  w: 38, h: 34, seed: 20261211,
  hub: { x: 19, y: 17 }, hubR: 4.0,
  palette: {
    grass: [86, 96, 148], grassL: [104, 114, 168], grassD: [70, 80, 128], tuft: [66, 72, 120], flower: [206, 190, 250],
    path: [120, 110, 156], pathL: [138, 128, 174], pathD: [100, 92, 134],
    waterM: [36, 52, 108], waterL: [48, 66, 126], waterHi: [86, 112, 172], foam: [150, 174, 226],
    stoneA: [146, 142, 172], stoneB: [136, 132, 162], stoneD: [120, 116, 148], stoneL: [162, 158, 188],
    stoneRim: [100, 96, 130], grout: [86, 82, 116],
    sand: [138, 132, 168], sandD: [120, 114, 150],
    rock: [96, 92, 124], rockL: [116, 112, 146], rockD: [76, 72, 102],
    woods: [34, 32, 62], woodsL: [46, 44, 80], woodsD: [22, 20, 44]
  },
  ground: { grass: 'grassD', path: 'stone', patWeight: 0.46, mul: [0.86, 0.84, 1.24], wash: [86, 88, 156, 0.34] },
  veil: { color: 0x5a4ab8, alpha: 0.16 },
  treeTint: 0x8a8ac0, rockTint: 0xb8b4e8, propTint: 0xd0ccf4,
  mini: { 0: '#4c5296', 1: '#6a62a0', 2: '#8a86ac', 3: '#2c3c84', 4: '#463a72', 5: '#232a56', 6: '#6a6a92', 7: '#8f8fba' },
  ponds: [
    { x: 1, y: 1, r: 5.4 }, { x: 37, y: 1, r: 5.4 }, { x: 1, y: 33, r: 5.4 }, { x: 37, y: 33, r: 5.4 },
    { x: 19, y: 0.5, r: 3.4 }, { x: 0.5, y: 17, r: 3.4 }, { x: 37.5, y: 17, r: 3.4 }, { x: 19, y: 33.5, r: 3.4 }
  ],
  rocks: [{ x: 28, y: 9, r: 1.4 }, { x: 9, y: 25, r: 1.3, v: 2 }],
  starPaving: [{ x: 19, y: 17, r: 5.2 }],
  gates: [
    { to: 'moon_forest', x: 11.5, y: 20.5, label: '마법진 · 달의 숲', noPosts: true },
    { to: 'yailin_port', x: 26.5, y: 20.5, label: '마법진 · 예일린 항구', noPosts: true }
  ],
  /* 2026-12-01 (2) — 루미나 섬은 보랏빛 고목이 둘러싼 마법 섬입니다. */
  treeArt: ['swamp_tree_a', 'swamp_tree_c', 'swamp_tree_b'],
  treeScale: 0.34,
  trees: {
    variants: [0, 1, 2],
    clusters: [
      [5, 5], [10, 4], [15, 3], [23, 4], [29, 5], [33, 9], [34, 15], [33, 22],
      [30, 28], [24, 30], [17, 31], [10, 30], [5, 27], [4, 21], [5, 12],
      [13, 15], [25, 15], [16, 23], [23, 23]
    ],
    clear: [[19, 17, 6.6], [11.5, 20.5, 3.4], [26.5, 20.5, 3.4], [28, 9, 2.6], [9, 25, 2.6]]
  },
  props: [
    /* 2026-12-01 (2) — 영무 님 루미나 시트: 거대 마법 수정과 룬스톤 차원문 */
    { look: 'hd_lumina_gate_b', x: 11.5, y: 20.5, h: 208 },
    { look: 'hd_lumina_gate_c', x: 26.5, y: 20.5, h: 208, flip: true },
    { look: 'hd_lumina_crystal_a', x: 19, y: 13.4, h: 210 },
    { look: 'hd_lumina_crystal_c', x: 23.6, y: 18.8, h: 150 },
    { look: 'hd_lumina_crystal_b', x: 14.2, y: 18.6, h: 132, flip: true },
    { look: 'hd_lumina_gate_a', x: 6.4, y: 25.8, h: 148 },
    { look: 'hd_lumina_oasis', x: 30.8, y: 24.4, w: 152 },
    { look: 'hd_harbor_wall_rail', x: 31.6, y: 16.4, w: 200 },
    { look: 'hd_harbor_wall_c', x: 19, y: 24.6, w: 150 },
    { look: 'hd_harbor_pillar_b', x: 28.0, y: 20.4, h: 86 },
    { look: 'hd_harbor_pillar_a', x: 10.2, y: 16.0, h: 70 },
    { look: 'hd_swamp_tree_c', x: 33.2, y: 12.4, h: 130 },
    { look: 'hd_swamp_tree_a', x: 7.0, y: 11.4, h: 124, flip: true },
    { look: 'hd_harbor_jungle', x: 24.6, y: 28.6, w: 104 },
    { look: 'v-magic-blue', x: 19, y: 17, s: 1.25, flat: true, alpha: 0.55 },
    { look: 'v-plaza-ring', x: 19, y: 17, s: 1.1, flat: true },
    { glow: true, x: 19, y: 17, s: 1.6, color: 0xb08cff, alpha: 0.3 },
    { glow: true, x: 11.5, y: 20.5, s: 1.0, color: 0x8fc0ff, alpha: 0.36 },
    { glow: true, x: 26.5, y: 20.5, s: 1.0, color: 0x8fc0ff, alpha: 0.36 },
    { glow: true, x: 19, y: 13.0, s: 1.2, color: 0xa88cff, alpha: 0.28 },
    { glow: true, x: 30.8, y: 24.0, s: 0.8, color: 0xa8e0ff, alpha: 0.22 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 3. 예일린 항구 — 서쪽 바다로 열린 항구 도시. 부두·등대·창고·노점
 *    북: 루미나 섬 · 동: 마법의 평원 · 남: 태양의 사막
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_YAILIN_PORT = {
  key: 'yailin_port', name: '예일린 항구', stage: 12, recommend: [16, 19], kind: 'safe',
  w: 44, h: 38, seed: 20261212,
  hub: { x: 25, y: 20 }, hubR: 5.0,
  palette: {
    grass: [96, 132, 88], grassL: [112, 148, 100], grassD: [82, 116, 76], tuft: [74, 104, 66], flower: [226, 214, 150],
    path: [168, 150, 118], pathL: [184, 166, 132], pathD: [148, 132, 104],
    waterM: [42, 96, 148], waterL: [58, 118, 168], waterHi: [98, 158, 198], foam: [172, 216, 236],
    stoneA: [156, 152, 140], stoneB: [146, 142, 132], stoneD: [132, 128, 118], stoneL: [172, 168, 154],
    stoneRim: [112, 108, 100], grout: [98, 94, 88],
    sand: [206, 190, 150], sandD: [182, 166, 128],
    rock: [104, 100, 92], rockL: [124, 118, 108], rockD: [84, 80, 74],
    woods: [40, 58, 42], woodsL: [52, 72, 52], woodsD: [30, 44, 32]
  },
  ground: { grass: 'grass', path: 'dirt', patWeight: 0.56, mul: [1.0, 1.0, 0.98], wash: [196, 214, 208, 0.16] },
  veil: { color: 0x4a7a9a, alpha: 0.1 },
  treeTint: 0xb8ccb0, rockTint: 0xd0c8b8, propTint: 0xf0e8d4,
  mini: { 0: '#5c7a4e', 1: '#8a7a5c', 2: '#8a857a', 3: '#2b6298', 4: '#5a4030', 5: '#24381f', 6: '#5a564c', 7: '#a09a8a' },
  ponds: [
    { x: 0.5, y: 8, r: 6.5 }, { x: 0.5, y: 24, r: 7.5 }, { x: 4, y: 2, r: 5.0 },
    { x: 3, y: 34, r: 6.0 }, { x: 10, y: 0.5, r: 4.0 }
  ],
  bridges: [{ x0: 3, y0: 17, x1: 11, y1: 20 }, { x0: 4, y0: 27, x1: 10, y1: 30 }],
  rocks: [{ x: 34, y: 8, r: 1.4 }, { x: 38, y: 28, r: 1.3 }],
  buildings: [
    { x: 30, y: 12, w: 5, h: 4, kind: 'side', art: 'house_red' },
    { x: 36, y: 18, w: 5, h: 4, kind: 'side', art: 'house_blue' },
    { x: 33, y: 24, w: 5, h: 4, kind: 'side', art: 'house_blue' },
    { x: 19, y: 28, w: 5, h: 4, kind: 'side', art: 'house_red' },
    { x: 34, y: 33, w: 4, h: 3, kind: 'side', art: 'house_red' },
    { x: 14, y: 12, w: 5, h: 4, kind: 'manor', art: 'manor' }
  ],
  gates: [
    { to: 'lumina_island', side: 'N', at: 26 },
    { to: 'magic_plains', side: 'E', at: 16 },
    { to: 'sun_desert', side: 'S', at: 32 }
  ],
  trees: {
    variants: [0, 1],
    clusters: [
      [12, 6], [18, 4], [24, 5], [31, 4], [38, 6], [40, 12], [41, 22], [40, 32],
      [34, 20], [26, 32], [18, 34], [12, 33], [7, 22], [8, 14]
    ],
    clear: [[25, 20, 7.0], [26, 8, 3.0], [40, 16, 3.0], [32, 30, 3.0], [6, 18, 4.0], [7, 28, 4.0]]
  },
  props: [
    /* 2026-12-01 (2) — 영무 님 항구 시트: 범선·부두·기중기·등대·푸른 난간 */
    /* 서쪽 바다에 정박한 대형 범선 두 착 */
    { look: 'hd_harbor_ship_a', x: 4.6, y: 12.4, w: 290 },
    { look: 'hd_harbor_ship_c', x: 3.0, y: 28.6, w: 220, flip: true },
    /* 부두 — 바다로 뻗은 나무 다리와 기중기 */
    { look: 'hd_harbor_pier_a', x: 7.6, y: 18.8, w: 250, z: 1 },
    { look: 'hd_harbor_dock_small', x: 10.0, y: 24.6, w: 136, z: 1 },
    { look: 'hd_harbor_dock', x: 6.4, y: 30.6, w: 190, z: 1, flip: true },
    { look: 'hd_harbor_crane_a', x: 12.8, y: 22.6, w: 116 },
    { look: 'hd_harbor_rowboat_a', x: 8.2, y: 15.2, w: 92 },
    { look: 'hd_harbor_rowboat_b', x: 8.2, y: 22.8, w: 86, flip: true },
    { look: 'hd_harbor_cargo', x: 14.4, y: 20.8, w: 100 },
    { look: 'hd_harbor_crate', x: 16.0, y: 22.2, w: 46 },
    { look: 'hd_harbor_cart', x: 17.6, y: 24.4, w: 96, flip: true },
    { look: 'hd_harbor_wagon', x: 20.6, y: 27.2, w: 112 },
    /* 등대 · 부두 등불 · 깃발 */
    { look: 'hd_harbor_lighthouse', x: 14.4, y: 9.0, h: 176 },
    { glow: true, x: 14.4, y: 8.0, s: 0.9, color: 0xffd27a, alpha: 0.3 },
    { look: 'hd_harbor_lamp', x: 21.0, y: 21.8, h: 104 },
    { look: 'hd_harbor_lamp', x: 28.6, y: 22.6, h: 96, flip: true },
    { look: 'hd_harbor_banner', x: 28.8, y: 16.6, h: 132 },
    { look: 'hd_harbor_banner', x: 18.4, y: 17.4, h: 120, flip: true },
    /* 푸른 성밽·난간 — 항구 광장을 두루는 돌 난간 */
    { look: 'hd_harbor_wall_rail', x: 30.4, y: 26.6, w: 230 },
    { look: 'hd_harbor_wall_b', x: 33.6, y: 11.6, w: 176 },
    { look: 'hd_harbor_wall_a', x: 37.0, y: 24.0, w: 120, flip: true },
    { look: 'hd_harbor_wall_c', x: 23.4, y: 12.4, w: 132 },
    { look: 'hd_harbor_pillar_b', x: 29.0, y: 28.8, h: 84 },
    { look: 'hd_harbor_pillar_a', x: 37.8, y: 25.8, h: 70 },
    { look: 'hd_harbor_steps', x: 32.0, y: 30.4, w: 128 },
    /* 야자수·열대 풀숲 */
    { look: 'hd_harbor_palm', x: 19.2, y: 14.6, h: 118 },
    { look: 'hd_harbor_palm', x: 34.4, y: 30.6, h: 104, flip: true },
    { look: 'hd_harbor_jungle', x: 39.6, y: 20.6, w: 112 },
    { look: 'hd_harbor_beach', x: 8.6, y: 33.4, w: 138, flat: true },
    { look: 'hd_harbor_island_b', x: 40.4, y: 30.6, w: 96 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 4. 마법의 평원 — 풍차와 밀밭, 떠도는 마력의 평원
 *    동: 제국 아카데미 · 북: 달의 숲 · 서: 예일린 항구 · 남: 태양의 사막 · 동남: 잊혀진 왕국
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_MAGIC_PLAINS = {
  key: 'magic_plains', name: '마법의 평원', stage: 10, recommend: [14, 17],
  w: 46, h: 38, seed: 20261213,
  hub: { x: 23, y: 19 }, hubR: 3.6,
  palette: {
    grass: [112, 158, 84], grassL: [130, 176, 98], grassD: [96, 140, 72], tuft: [80, 120, 60], flower: [244, 228, 150],
    path: [188, 172, 132], pathL: [204, 190, 150], pathD: [168, 152, 116],
    waterM: [62, 132, 168], waterL: [80, 152, 188], waterHi: [140, 196, 220], foam: [204, 232, 244],
    stoneA: [162, 158, 146], stoneB: [152, 148, 138], stoneD: [138, 134, 124], stoneL: [178, 174, 160],
    stoneRim: [118, 114, 104], grout: [104, 100, 92],
    sand: [206, 190, 146], sandD: [182, 166, 124],
    rock: [108, 104, 94], rockL: [128, 122, 110], rockD: [88, 84, 76],
    woods: [44, 66, 40], woodsL: [58, 82, 50], woodsD: [32, 50, 30]
  },
  ground: { grass: 'grass', path: 'dirt', patWeight: 0.6, mul: [1.02, 1.0, 0.94], wash: [206, 226, 196, 0.12] },
  veil: { color: 0x88c070, alpha: 0.07 },
  treeTint: 0xb4d49a, rockTint: 0xd8d0b8, propTint: 0xf0e8cc,
  mini: { 0: '#6a964e', 1: '#a08c62', 2: '#8a8678', 3: '#3f7aa0', 4: '#6a4a32', 5: '#2c4222', 6: '#6a6458', 7: '#a09a8a' },
  ponds: [{ x: 7, y: 7, r: 2.2 }, { x: 34, y: 34, r: 2.4 }],
  plots: [
    { x0: 7.4, y0: 22.4, x1: 13.4, y1: 26.4 },
    { x0: 30.6, y0: 9.4, x1: 37.0, y1: 13.4 }
  ],
  rocks: [{ x: 18, y: 30, r: 1.5 }, { x: 39, y: 20, r: 1.4, v: 2 }, { x: 5, y: 15, r: 1.3 }],
  starPaving: [{ x: 34, y: 22, r: 3.0 }],
  gates: [
    { to: 'academy', side: 'E', at: 14 },
    { to: 'forgotten_kingdom', side: 'E', at: 29 },
    { to: 'moon_forest', side: 'N', at: 13 },
    { to: 'yailin_port', side: 'W', at: 20 },
    { to: 'sun_desert', side: 'S', at: 24 }
  ],
  trees: {
    variants: [0, 0, 1],
    clusters: [
      [5, 6], [11, 4], [18, 5], [25, 4], [32, 5], [39, 7], [42, 13], [42, 24],
      [41, 33], [34, 34], [26, 33], [18, 34], [11, 33], [5, 30], [4, 23], [6, 18],
      [15, 14], [28, 15], [21, 25], [29, 26], [16, 24]
    ],
    clear: [[23, 19, 6.4], [13, 8, 3.0], [42, 14, 2.8], [42, 29, 2.8], [13, 20, 3.0], [24, 30, 2.8],
      [10, 24, 4.4], [34, 11, 4.4], [34, 22, 4.2], [10, 9, 3.2], [36, 29, 3.0]]
  },
  props: [
    { look: 'hd_windmill', x: 10, y: 24, s: 1.35, h: 168 },
    { look: 'hd_windmill', x: 34, y: 11, s: 1.2, h: 150, flip: true },
    { look: 'v-crops', x: 8.4, y: 23.4, s: 1.0, flat: true },
    { look: 'v-crops', x: 10.8, y: 24.4, s: 1.0, flat: true },
    { look: 'v-crops', x: 12.8, y: 25.2, s: 1.0, flat: true },
    { look: 'v-crops', x: 31.6, y: 10.4, s: 1.0, flat: true },
    { look: 'v-crops', x: 34.0, y: 11.4, s: 1.0, flat: true },
    { look: 'v-crops', x: 36.2, y: 12.2, s: 1.0, flat: true },
    { look: 'hd_fence', x: 7.0, y: 21.6, s: 1.0, flat: true },
    { look: 'hd_fence', x: 13.8, y: 22.2, s: 1.0, flat: true },
    { look: 'hd_fence', x: 30.2, y: 8.6, s: 1.0, flat: true },
    { look: 'hd_fence', x: 37.4, y: 9.4, s: 1.0, flat: true },
    /* 마법진 — 평원 한가운데의 옛 마법사들의 표식 */
    { look: 'v-magic-gold', x: 34, y: 22, s: 1.5, flat: true },
    { look: 'v-magic-pillar', x: 31.6, y: 22, s: 0.95 },
    { look: 'v-magic-pillar', x: 36.4, y: 22, s: 0.95, flip: true },
    { glow: true, x: 34, y: 22, s: 1.3, color: 0xffd88a, alpha: 0.28 },
    { glow: true, x: 18.0, y: 16.4, s: 0.6, color: 0xd8f0a0, alpha: 0.26 },
    { glow: true, x: 28.6, y: 23.4, s: 0.55, color: 0xd8f0a0, alpha: 0.24 },
    { look: 'v-fountain', x: 23, y: 19, s: 1.1, ay: 0.769 },
    { look: 'hd_flowers', x: 20.4, y: 21.4, s: 0.85, flat: true },
    { look: 'hd_flowers', x: 25.6, y: 21.4, s: 0.85, flat: true },
    { look: 'hd_flowers', x: 20.4, y: 16.6, s: 0.85, flat: true },
    { look: 'hd_flowers', x: 25.6, y: 16.6, s: 0.85, flat: true },
    { look: 'hd_bush_flower', x: 15.0, y: 20.4, s: 0.9 },
    { look: 'hd_bush_flower', x: 31.0, y: 17.4, s: 0.85, flip: true },
    { look: 'hd_signpost', x: 19.4, y: 23.4, s: 1.1 },
    { look: 'hd_lantern_a', x: 21.0, y: 15.4, s: 1.0, post: 30 },
    { look: 'hd_lantern_a', x: 25.0, y: 22.6, s: 1.0, post: 30 },
    { look: 'v-cart', x: 15.6, y: 26.4, s: 1.0 },
    { look: 'v-hay', x: 17.4, y: 27.6, s: 1.0 },
    { look: 'hd_rocks', x: 18, y: 30, s: 0.7 },
    { look: 'hd_rocks', x: 5, y: 15, s: 0.65 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 5. 태양의 사막 — 모래에 반쯤 묻힌 황금빛 신전과 오아시스
 *    북: 예일린 항구 · 동: 마법의 평원 · 동남: 잊혀진 왕국
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_SUN_DESERT = {
  key: 'sun_desert', name: '태양의 사막', stage: 13, recommend: [18, 22],
  w: 42, h: 36, seed: 20261214,
  hub: { x: 21, y: 18 }, hubR: 3.4,
  palette: {
    grass: [228, 206, 162], grassL: [240, 220, 178], grassD: [208, 184, 140], tuft: [190, 166, 124], flower: [242, 216, 142],
    path: [214, 188, 146], pathL: [228, 204, 162], pathD: [192, 164, 124],
    waterM: [34, 96, 106], waterL: [46, 118, 126], waterHi: [86, 158, 162], foam: [162, 208, 200],
    stoneA: [226, 202, 158], stoneB: [214, 190, 146], stoneD: [198, 172, 130], stoneL: [238, 216, 174],
    stoneRim: [182, 154, 112], grout: [166, 138, 98],
    sand: [238, 216, 168], sandD: [218, 194, 146],
    rock: [206, 164, 116], rockL: [224, 184, 136], rockD: [176, 136, 92],
    woods: [126, 96, 52], woodsL: [150, 118, 66], woodsD: [100, 76, 40]
  },
  /* 바닥 — 새 시트의 모래·갈라진 땅·자갈을 그대로 깝니다(이음매 없이 번지게 섞음). */
  ground: {
    grass: 'hd_desert_sand_a_patch', grassBright: 'hd_desert_sand_b_patch', path: 'hd_desert_crack_a_patch',
    stone: 'hd_desert_sand_c_patch', rock: 'hd_desert_pebble_patch', water: 'none',
    patWeight: 0.92, mul: [0.99, 0.97, 0.93], wash: [238, 214, 170, 0.06]
  },
  veil: { color: 0xffcf7a, alpha: 0.1 },
  /* 숲 테두리는 잎 넓은 나무 대신 야자수 — 오아시스가 사막을 두르고 있습니다. */
  treeArt: ['desert_palm_big', 'desert_palm_mid', 'desert_palm_small'],
  treeScale: 0.5,
  rockArt: ['desert_rock_a', 'desert_rock_b', 'desert_rock_d'],
  rockScale: 0.42,
  mini: { 0: '#e2c894', 1: '#d6bc88', 2: '#c9ac78', 3: '#3f8a92', 4: '#b08a52', 5: '#4e7a38', 6: '#b8864a', 7: '#d2b886' },
  ponds: [{ x: 31, y: 8.5, r: 2.8 }, { x: 10, y: 27, r: 2.2 }],
  rocks: [
    { x: 36, y: 15, r: 2.0, v: 1 }, { x: 5, y: 12, r: 1.8, v: 1 },
    { x: 15, y: 31, r: 1.6, v: 1 }, { x: 27, y: 30, r: 1.4 }, { x: 38, y: 27, r: 1.5, v: 1 }
  ],
  buildings: [
    { x: 26, y: 17, w: 3, h: 3, kind: 'side', art: 'desert_house_a', artScale: 1.0 },
    { x: 29, y: 20, w: 3, h: 3, kind: 'side', art: 'desert_house_c', artScale: 1.0, flip: true },
    { x: 17, y: 20, w: 3, h: 3, kind: 'side', art: 'desert_house_e', artScale: 1.0 }
  ],
  starPaving: [{ x: 21, y: 18, r: 4.0 }],
  gates: [
    { to: 'yailin_port', side: 'N', at: 13, noPosts: true },
    { to: 'magic_plains', side: 'E', at: 12, noPosts: true },
    { to: 'forgotten_kingdom', side: 'E', at: 27, noPosts: true }
  ],
  trees: {
    variants: [0, 1, 2],
    clusters: [
      [30, 6], [33, 10], [28, 9], [8, 25], [12, 26],
      [17, 5], [25, 4], [37, 6], [39, 18], [36, 30], [24, 33], [8, 33], [4, 20]
    ],
    clear: [
      [21, 18, 6.0], [13, 8, 2.8], [40, 12, 2.8], [40, 27, 2.8], [31, 8.5, 4.6], [10, 27, 4.2],
      [14, 16, 4.6], [29, 19, 4.6], [18, 21, 4.0], [34, 15, 3.4], [5, 12, 3.0], [15, 31, 2.8], [27, 30, 2.6],
      [38, 27, 2.8], [36, 15, 3.0]
    ]
  },
  props: [
    /* ── 중앙 광장 — 태양의 오벨리스크와 사암 문주 ── */
    { look: 'hd_desert_obelisk', x: 21, y: 15.4, h: 186 },
    { look: 'hd_desert_arch_c', x: 18.3, y: 16.7, w: 128 },
    { look: 'hd_desert_arch_c', x: 23.7, y: 16.7, w: 128, flip: true },
    { look: 'v-magic-gold', x: 21, y: 18, s: 1.2, flat: true },
    { glow: true, x: 21, y: 17.2, s: 1.15, color: 0xffc46a, alpha: 0.26 },
    { look: 'hd_desert_wellpost', x: 19.1, y: 18.6, h: 84 },
    { look: 'hd_flowers', x: 24.4, y: 16.2, s: 0.7, flat: true },

    /* ── 오아시스 상인의 교역소 (천막 두 채 + 짐) ── */
    { look: 'hd_desert_tent', x: 22.9, y: 13.9, w: 196 },
    { look: 'hd_desert_tent_small', x: 25.9, y: 13.4, w: 128 },
    { look: 'hd_desert_house_b', x: 19.0, y: 13.6, w: 148 },
    { look: 'hd_desert_cactus_small', x: 26.5, y: 15.2, h: 52 },
    { look: 'hd_desert_arch_e', x: 17.2, y: 15.4, w: 126 },

    /* ── 모래에 반쯤 잠긴 태양 신전 ── */
    { look: 'hd_desert_colonnade', x: 12.2, y: 15.6, w: 224 },
    { look: 'hd_desert_arch_a', x: 15.8, y: 17.2, w: 232 },
    { look: 'hd_desert_arch_b', x: 10.6, y: 18.4, w: 150, flip: true },
    { look: 'hd_desert_arch_d', x: 17.6, y: 19.2, w: 138 },
    { look: 'hd_desert_rock_c', x: 9.6, y: 16.6, w: 62 },
    { look: 'hd_desert_rock_e', x: 14.2, y: 19.4, w: 66 },
    { look: 'hd_desert_rock_b', x: 18.4, y: 17.4, w: 84 },
    { look: 'hd_desert_rock_c', x: 12.4, y: 20.0, w: 58, flip: true },
    { glow: true, x: 14, y: 16.4, s: 1.0, color: 0xffc46a, alpha: 0.22 },
    { look: 'hd_flowers', x: 16.4, y: 20.4, s: 0.7, flat: true },

    /* ── 오아시스 ① (북동) ── */
    { look: 'hd_desert_palm_pair', x: 32.8, y: 6.4, h: 150 },
    { look: 'hd_desert_palm_big', x: 29.2, y: 6.8, h: 152 },
    { look: 'hd_desert_palm_mid', x: 33.8, y: 9.6, h: 118 },
    { look: 'hd_desert_cactus_pair', x: 34.4, y: 5.2, h: 84 },
    { look: 'hd_desert_cactus_small', x: 28.8, y: 10.6, h: 52 },
    { look: 'hd_desert_rock_f', x: 28.2, y: 11.7, w: 94 },

    /* ── 오아시스 ② (남서) ── */
    { look: 'hd_desert_palm_big', x: 8.4, y: 25.2, h: 148 },
    { look: 'hd_desert_palm_small', x: 11.9, y: 25.6, h: 112 },
    { look: 'hd_desert_cactus_tall', x: 13.0, y: 27.6, h: 96 },
    { look: 'hd_desert_rock_b', x: 7.4, y: 28.8, w: 86 },

    /* ── 사암 절벽 (바위 지대) ── */
    { look: 'hd_desert_cliff_a', x: 34.9, y: 17.5, w: 176 },
    { look: 'hd_desert_cliff_c', x: 37.6, y: 16.9, w: 168, flip: true },
    { look: 'hd_desert_cliff_b', x: 5.2, y: 13.8, w: 178 },
    { look: 'hd_desert_cliff_c', x: 15.4, y: 32.6, w: 168 },
    { look: 'hd_desert_cliff_a', x: 27.2, y: 31.4, w: 160, flip: true },
    { look: 'hd_desert_cliff_b', x: 38.4, y: 28.6, w: 162, flip: true },

    /* ── 길목의 선인장·바위 (넓은 모래를 채우는 작은 것들) ── */
    { look: 'hd_desert_cactus_wide', x: 24.8, y: 22.6, h: 96 },
    { look: 'hd_desert_cactus_group', x: 12.6, y: 22.4, h: 92 },
    { look: 'hd_desert_cactus_tall', x: 31.4, y: 24.4, h: 92 },
    { look: 'hd_desert_cactus_pair', x: 19.4, y: 27.6, h: 78 },
    { look: 'hd_desert_rock_a', x: 23.4, y: 28.6, w: 92, flip: true },
    { look: 'hd_desert_rock_d', x: 33.4, y: 13.4, w: 96 },
    { look: 'hd_desert_rock_a', x: 7.2, y: 19.4, w: 90 },
    { look: 'hd_desert_rock_e', x: 29.4, y: 28.4, w: 64, flip: true },
    { look: 'hd_desert_rock_f', x: 3.2, y: 24.6, w: 92 },

    /* ── 성문 앞 아치 (포탈 자리) ── */
    { look: 'hd_desert_arch_b', x: 13, y: 5.2, w: 168 },
    { look: 'hd_desert_arch_c', x: 39.2, y: 12, w: 140, flip: true },
    { look: 'hd_desert_arch_c', x: 39.2, y: 27, w: 140 },
    { look: 'hd_desert_cactus_small', x: 15.2, y: 6.4, h: 50 },
    { look: 'hd_desert_cactus_small', x: 10.8, y: 6.6, h: 46, flip: true }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 6. 잊혀진 왕국 — 성벽이 무너진 고대 왕국의 폐허
 *    북: 마법의 평원 · 서: 태양의 사막 · 동: 드워프의 성채 · 남: 화산섬
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_FORGOTTEN_KINGDOM = {
  key: 'forgotten_kingdom', name: '잊혀진 왕국', stage: 14, recommend: [22, 27],
  w: 46, h: 38, seed: 20261215,
  hub: { x: 23, y: 19 }, hubR: 4.2,
  wallRing: { cx: 23, cy: 19, rx: 17.5, ry: 14.0, n: 120, w: 1.3 },
  straightLanes: true,
  palette: {
    grass: [138, 132, 108], grassL: [152, 146, 122], grassD: [122, 116, 94], tuft: [110, 104, 84], flower: [206, 194, 150],
    path: [158, 146, 118], pathL: [172, 160, 132], pathD: [138, 128, 102],
    waterM: [54, 76, 92], waterL: [68, 92, 108], waterHi: [104, 128, 142], foam: [140, 160, 172],
    stoneA: [150, 146, 132], stoneB: [140, 136, 122], stoneD: [124, 120, 108], stoneL: [166, 162, 148],
    stoneRim: [108, 104, 92], grout: [92, 88, 78],
    sand: [186, 172, 130], sandD: [166, 152, 112],
    rock: [112, 108, 100], rockL: [132, 128, 118], rockD: [92, 88, 82],
    woods: [48, 52, 44], woodsL: [62, 66, 56], woodsD: [36, 40, 34]
  },
  /* 2026-12-01 (2) — 영무 님 잊혀진 왕국 시트: 이끼 낀 고대 석조 바닥 결 */
  ground: {
    grass: 'hd_ruins_floor_a_patch', grassBright: 'hd_ruins_floor_e_patch', path: 'hd_ruins_floor_i_patch',
    stone: 'hd_ruins_floor_b_patch', rock: 'hd_ruins_floor_k_patch', water: 'hd_ruins_floor_c_patch',
    patWeight: 0.94, mul: [1.0, 0.98, 0.92], wash: [186, 178, 148, 0.2]
  },
  veil: { color: 0xb8a878, alpha: 0.12 },
  treeTint: 0xb8b490, rockTint: 0xd8d0b8, propTint: 0xece4c8,
  /* 2026-12-01 (2) — 왕국을 덮은 마른 고목과 이끼 낀 돌무더기 */
  treeArt: ['lava_deadtree_a', 'lava_deadtree_c', 'swamp_tree_c'],
  treeScale: 0.4,
  rockArt: ['ruins_column_stub', 'canyon_butte_e', 'lava_rock_a'],
  rockScale: 0.28,
  mini: { 0: '#8a8468', 1: '#9a8a68', 2: '#8a8474', 3: '#3c5468', 4: '#6a5a44', 5: '#3a4030', 6: '#6a6458', 7: '#a09a84' },
  ponds: [{ x: 12, y: 9, r: 2.4 }, { x: 34, y: 30, r: 2.2 }],
  rocks: [{ x: 39, y: 12, r: 1.6, v: 1 }, { x: 7, y: 29, r: 1.5, v: 1 }, { x: 27, y: 32, r: 1.3 }],
  /* 2026-12-01 (2) — 잊혀진 왕국은 온전한 집이 남아 있지 않은 폐허입니다.
   * 예전 민가 두 채를 걷어 내고, 그 자리에 무너진 성벽·탑 그림을 세웁니다(props). */
  buildings: [],
  gates: [
    { to: 'magic_plains', side: 'N', at: 16 },
    { to: 'sun_desert', side: 'W', at: 23 },
    { to: 'dwarf_citadel', side: 'E', at: 14 },
    { to: 'volcano_island', side: 'S', at: 30 }
  ],
  trees: {
    variants: [1, 2, 0],
    clusters: [
      [4, 6], [10, 5], [17, 4], [24, 4], [31, 5], [38, 7], [41, 13], [42, 26],
      [40, 33], [33, 34], [25, 34], [17, 34], [10, 33], [5, 29], [4, 20],
      [12, 14], [20, 12], [30, 20], [16, 26], [26, 26], [33, 24]
    ],
    clear: [[23, 19, 7.2], [16, 8, 2.8], [8, 23, 2.8], [38, 14, 2.8], [30, 30, 2.8],
      [15, 22, 4.0], [28, 13, 4.0], [12, 9, 3.2], [34, 30, 3.2], [39, 12, 2.6], [7, 29, 2.6]]
  },
  props: [
    /* 무너진 왕좌 홀 — 계단 위 대왕좌와 덩굴 낀 대아치 (2026-12-01 (2) 영무 님 왕국 시트) */
    { look: 'hd_ruins_arch_c', x: 23, y: 14.0, h: 250 },
    { look: 'hd_ruins_throne_grand', x: 23, y: 17.2, h: 168 },
    { look: 'hd_ruins_column_a', x: 19.2, y: 17.6, h: 152 },
    { look: 'hd_ruins_column_a', x: 26.8, y: 17.6, h: 152, flip: true },
    { look: 'hd_ruins_column_b', x: 17.8, y: 21.4, h: 146 },
    { look: 'hd_ruins_column_c', x: 28.2, y: 21.4, h: 150, flip: true },
    { look: 'hd_ruins_column_short', x: 21.0, y: 22.8, h: 92 },
    { look: 'hd_ruins_column_stub', x: 25.0, y: 22.8, h: 86, flip: true },
    /* 무너진 성벽·성문 */
    { look: 'hd_ruins_wall_a', x: 15.2, y: 19.0, w: 166 },
    { look: 'hd_ruins_wall_b', x: 30.8, y: 19.0, w: 168, flip: true },
    { look: 'hd_ruins_wall_window', x: 12.6, y: 15.6, w: 150 },
    { look: 'hd_ruins_tower', x: 15.6, y: 23.4, h: 156 },
    { look: 'hd_ruins_wall_b', x: 27.6, y: 13.2, w: 160, flip: true },
    { look: 'hd_ruins_tower', x: 33.6, y: 15.2, h: 150, flip: true },
    { look: 'hd_ruins_gate', x: 23, y: 24.6, h: 150 },
    { look: 'hd_ruins_arch_a', x: 10.0, y: 24.4, h: 168 },
    { look: 'hd_ruins_arch_b', x: 36.0, y: 24.0, h: 152, flip: true },
    /* 기사 석상 — 왕국을 지키던 자들 */
    { look: 'hd_ruins_statue_a', x: 12.4, y: 26.4, h: 148 },
    { look: 'hd_ruins_statue_a', x: 34.0, y: 22.6, h: 148, flip: true },
    { look: 'hd_ruins_statue_b', x: 20.2, y: 20.4, h: 126 },
    { look: 'hd_ruins_statue_c', x: 26.4, y: 20.4, h: 104, flip: true },
    /* 이끼 낀 대아치 아래 황금빛 */
    { glow: true, x: 23, y: 19.4, s: 1.0, color: 0xd8c88a, alpha: 0.22 },
    { look: 'hd_swamp_ribs', x: 8.6, y: 29.6, w: 120, flip: true },
    { look: 'hd_lava_deadtree_a', x: 38.6, y: 28.6, h: 140 },
    { look: 'hd_lava_deadtree_c', x: 6.4, y: 20.6, h: 132, flip: true }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 7. 드워프의 성채 — 성벽과 망루로 둘러싼 석조 도시. 대장간과 광부
 *    서: 제국 아카데미 · 남: 잊혀진 왕국 · 동: 마왕의 성채 · 북동: 용암의 산맥 · 남동: 화산섬
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_DWARF_CITADEL = {
  key: 'dwarf_citadel', name: '드워프의 성채', stage: 15, recommend: [24, 29], kind: 'safe',
  w: 46, h: 38, seed: 20261216,
  hub: { x: 23, y: 19 }, hubR: 5.0,
  wallRing: { cx: 23, cy: 19, rx: 18.0, ry: 14.5, n: 130, w: 1.5 },
  straightLanes: true,
  palette: {
    grass: [118, 114, 104], grassL: [134, 130, 118], grassD: [102, 98, 90], tuft: [92, 88, 80], flower: [186, 176, 148],
    path: [150, 144, 132], pathL: [166, 160, 146], pathD: [130, 124, 114],
    waterM: [58, 82, 96], waterL: [72, 98, 112], waterHi: [110, 136, 148], foam: [150, 172, 182],
    stoneA: [148, 146, 140], stoneB: [136, 134, 128], stoneD: [118, 116, 112], stoneL: [164, 162, 154],
    stoneRim: [100, 98, 94], grout: [86, 84, 80],
    sand: [168, 158, 140], sandD: [148, 138, 120],
    rock: [110, 108, 104], rockL: [132, 130, 124], rockD: [90, 88, 84],
    woods: [52, 52, 48], woodsL: [66, 66, 60], woodsD: [38, 38, 36]
  },
  ground: { grass: 'stone', path: 'stone', patWeight: 0.5, mul: [0.92, 0.92, 0.94], wash: [180, 176, 168, 0.18] },
  veil: { color: 0x8a7a68, alpha: 0.08 },
  treeTint: 0x8a9288, rockTint: 0xc0bcb4, propTint: 0xd8d4cc,
  mini: { 0: '#7a7a72', 1: '#8a8478', 2: '#847f78', 3: '#3c5468', 4: '#5a5048', 5: '#3a3a34', 6: '#6a6660', 7: '#9a968e' },
  ponds: [{ x: 8, y: 8, r: 2.6 }, { x: 38, y: 32, r: 2.4 }],
  rocks: [{ x: 40, y: 10, r: 1.8, v: 1 }, { x: 6, y: 30, r: 1.7, v: 1 }, { x: 14, y: 33, r: 1.5 }],
  buildings: [
    { x: 12, y: 25, w: 5, h: 4, kind: 'side', art: 'house_blue' },
    { x: 31, y: 11, w: 5, h: 4, kind: 'side', art: 'house_red' }
  ],
  gates: [
    { to: 'academy', side: 'W', at: 15 },
    { to: 'forgotten_kingdom', side: 'S', at: 15 },
    { to: 'demon_citadel', side: 'E', at: 13 },
    { to: 'lava_mountains', side: 'E', at: 27 },
    { to: 'volcano_island', side: 'S', at: 33 }
  ],
  trees: {
    variants: [1, 1, 0],
    clusters: [
      [4, 5], [10, 4], [17, 4], [24, 4], [31, 4], [38, 5], [42, 12], [43, 24],
      [41, 33], [34, 35], [26, 34], [18, 35], [10, 34], [5, 30], [4, 20],
      [11, 13], [32, 13], [13, 25], [31, 26], [21, 10]
    ],
    clear: [[23, 19, 8.2], [8, 15, 2.8], [15, 30, 2.8], [38, 13, 2.8], [38, 27, 2.8], [33, 30, 2.8],
      [17, 14, 4.2], [27, 23, 4.2], [8, 8, 3.2], [38, 32, 3.2], [40, 10, 2.8], [6, 30, 2.8]]
  },
  props: [
    /* 성문 — 네 방향의 아치와 망루 */
    { look: 'v-gate', x: 6.6, y: 14.6, s: 1.25 },
    { look: 'v-gate', x: 39.4, y: 12.6, s: 1.25, flip: true },
    { look: 'hd_watchtower', x: 15, y: 8.2, s: 1.3, h: 112 },
    { look: 'hd_watchtower', x: 33, y: 8.2, s: 1.3, h: 112, flip: true },
    { look: 'hd_watchtower', x: 12, y: 26.4, s: 1.2, h: 104, flip: true },
    { look: 'hd_watchtower', x: 35, y: 25.4, s: 1.2, h: 104 },
    /* 중심 광장 — 대장간 화로와 모루, 석조 분수 */
    { look: 'v-fountain', x: 23, y: 19, s: 1.25, ay: 0.769 },
    { look: 'v-brazier', x: 19.6, y: 17.0, s: 1.15 },
    { look: 'v-brazier', x: 26.4, y: 17.0, s: 1.15 },
    { look: 'hd_brazier', x: 19.6, y: 21.2, s: 1.1 },
    { look: 'hd_brazier', x: 26.4, y: 21.2, s: 1.1 },
    { glow: true, x: 19.6, y: 16.4, s: 0.9, color: 0xff9a4a, alpha: 0.34 },
    { glow: true, x: 26.4, y: 20.6, s: 0.9, color: 0xff9a4a, alpha: 0.3 },
    { look: 'v-crate', x: 30.4, y: 19.6, s: 1.0 },
    { look: 'v-barrel', x: 31.6, y: 18.6, s: 0.95 },
    { look: 'v-barrel', x: 15.4, y: 20.6, s: 0.95 },
    { look: 'v-hay', x: 14.6, y: 18.8, s: 0.9 },
    { look: 'hd_weapon_rack', x: 29.0, y: 21.0, s: 1.1 },
    { look: 'hd_lantern_b', x: 20.6, y: 15.6, s: 1.0, post: 32 },
    { look: 'hd_lantern_b', x: 25.4, y: 22.4, s: 1.0, post: 32 },
    { look: 'hd_signpost', x: 21.0, y: 22.4, s: 1.1 },
    { look: 'hd_rocks', x: 40, y: 10, s: 0.8 },
    { look: 'hd_rocks', x: 6, y: 30, s: 0.75 },
    { look: 'hd_rocks', x: 14, y: 33, s: 0.7 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 8. 빙하의 섬 — 얼음과 수정으로 덮인 북쪽 섬. 얼어붙은 수정 신전
 *    남: 제국 아카데미 (돌아오는 성문 하나)
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_GLACIER_ISLAND = {
  key: 'glacier_island', name: '빙하의 섬', stage: 16, recommend: [27, 33],
  w: 38, h: 34, seed: 20261217,
  hub: { x: 19, y: 17 }, hubR: 3.2,
  palette: {
    grass: [199, 213, 232], grassL: [201, 215, 234], grassD: [197, 211, 230], tuft: [160, 178, 206], flower: [226, 240, 252],
    path: [176, 186, 204], pathL: [194, 202, 218], pathD: [158, 168, 186],
    waterM: [112, 152, 196], waterL: [136, 176, 214], waterHi: [188, 220, 244], foam: [226, 242, 252],
    stoneA: [176, 190, 212], stoneB: [166, 180, 202], stoneD: [148, 162, 186], stoneL: [194, 206, 226],
    stoneRim: [124, 138, 164], grout: [108, 122, 148],
    sand: [206, 218, 234], sandD: [186, 198, 218],
    rock: [126, 140, 164], rockL: [150, 164, 188], rockD: [104, 118, 142],
    woods: [56, 68, 90], woodsL: [72, 86, 110], woodsD: [42, 52, 72]
  },
  /* 2026-12-01 (2) — 영무 님 빙하 시트: 눈·얼음 바닥 결과 빙하 절벽 */
  ground: {
    grass: 'hd_glacier_snow_a_patch', grassBright: 'hd_glacier_snow_c_patch', path: 'hd_glacier_ice_brick_a_patch',
    stone: 'hd_glacier_snow_rock_b_patch', rock: 'hd_glacier_crack_a_patch', water: 'hd_glacier_ice_a_patch',
    patWeight: 0.42, mul: [0.96, 1.0, 1.08], wash: [220, 234, 252, 0.3]
  },
  veil: { color: 0x9ecdf2, alpha: 0.16 },
  treeTint: 0xa4b8d0, rockTint: 0xd8ecff, propTint: 0xe8f4ff,
  /* 2026-12-01 (2) — 눈 덮인 소나무와 설원 바위 */
  treeArt: ['glacier_pine_a', 'glacier_pine_b'],
  treeScale: 0.4,
  rockArt: ['glacier_rock_c', 'glacier_rock_b', 'glacier_rock_a'],
  rockScale: 0.32,
  mini: { 0: '#c2d2e4', 1: '#b0bccc', 2: '#a2aec0', 3: '#7fa8d0', 4: '#5e6c80', 5: '#334254', 6: '#8e9cb0', 7: '#c8d6e6' },
  ponds: [
    { x: 1, y: 1, r: 5.0 }, { x: 37, y: 1, r: 5.0 }, { x: 1, y: 33, r: 5.0 }, { x: 37, y: 33, r: 5.0 },
    { x: 19, y: 0.5, r: 3.2 }, { x: 0.5, y: 17, r: 3.2 }, { x: 37.5, y: 17, r: 3.2 }
  ],
  rocks: [{ x: 8, y: 8, r: 1.8, v: 2 }, { x: 30, y: 9, r: 1.6, v: 2 }, { x: 29, y: 27, r: 1.7, v: 2 }, { x: 8, y: 27, r: 1.5, v: 2 }],
  starPaving: [{ x: 19, y: 17, r: 3.6 }],
  gates: [{ to: 'academy', side: 'S', at: 19 }],
  trees: {
    variants: [0, 1, 0],
    clusters: [
      [5, 5], [11, 4], [17, 3], [24, 4], [31, 5], [34, 11], [34, 19], [33, 25],
      [28, 30], [21, 31], [14, 30], [8, 31], [4, 24], [4, 14]
    ],
    clear: [[19, 17, 6.0], [19, 26, 2.8], [8, 8, 3.0], [30, 9, 3.0], [29, 27, 3.0], [8, 27, 3.0]]
  },
  props: [
    /* 얼어붙은 수정 신전 — 섬 한가운데의 거대 얼음 수정과 눈 덮인 아치 */
    { look: 'hd_glacier_crystal_a', x: 19, y: 13.2, h: 240 },
    { look: 'hd_glacier_crystal_b', x: 15.0, y: 17.8, h: 110, flip: true },
    { look: 'hd_glacier_crystal_b', x: 23.0, y: 17.6, h: 118 },
    { look: 'hd_glacier_crystal_b', x: 22.2, y: 21.6, h: 88, flip: true },
    { look: 'hd_glacier_arch_b', x: 19, y: 15.4, h: 190 },
    { look: 'hd_ruins_column_a', x: 15.8, y: 21.2, h: 142 },
    { look: 'hd_ruins_column_a', x: 22.2, y: 21.2, h: 142, flip: true },
    /* 얼음 절벽 — 섬을 두른 빙하 벽 */
    { look: 'hd_glacier_cliff_a', x: 6.4, y: 11.2, h: 280 },
    { look: 'hd_glacier_cliff_a', x: 31.8, y: 12.6, h: 250, flip: true },
    { look: 'hd_glacier_cliff_b', x: 6.2, y: 24.4, h: 176 },
    { look: 'hd_glacier_cliff_b', x: 31.4, y: 25.6, h: 176, flip: true },
    { look: 'hd_glacier_arch_a', x: 12.6, y: 27.6, h: 150 },
    { look: 'hd_glacier_rock_c', x: 26.6, y: 12.6, h: 108 },
    { look: 'hd_glacier_pine_a', x: 24.4, y: 24.6, h: 156 },
    { look: 'hd_glacier_pine_b', x: 13.4, y: 12.4, h: 146, flip: true },
    { glow: true, x: 19, y: 16.6, s: 1.3, color: 0x9fdcff, alpha: 0.34 },
    { glow: true, x: 15.0, y: 16.6, s: 0.7, color: 0xb8ecff, alpha: 0.26 },
    { glow: true, x: 23.0, y: 16.4, s: 0.7, color: 0xc8c0ff, alpha: 0.24 },
    { look: 'v-magic-blue', x: 19, y: 17, s: 1.2, flat: true }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 9. 마왕의 성채 — 검붉은 첨탑과 용암 해자. 마왕군의 본거지
 *    서: 드워프의 성채 · 남서: 용암의 산맥
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_DEMON_CITADEL = {
  key: 'demon_citadel', name: '마왕의 성채', stage: 19, recommend: [36, 44],
  w: 44, h: 38, seed: 20261218,
  hub: { x: 22, y: 19 }, hubR: 4.6,
  wallRing: { cx: 22, cy: 19, rx: 15.5, ry: 13.0, n: 110, w: 1.6 },
  straightLanes: true,
  palette: {
    grass: [64, 52, 62], grassL: [80, 64, 74], grassD: [50, 40, 50], tuft: [46, 36, 46], flower: [176, 96, 110],
    path: [82, 70, 82], pathL: [98, 84, 96], pathD: [64, 54, 66],
    waterM: [104, 26, 16], waterL: [176, 54, 22], waterHi: [255, 140, 48], foam: [255, 152, 62],
    stoneA: [74, 70, 84], stoneB: [66, 62, 76], stoneD: [54, 50, 64], stoneL: [92, 86, 102],
    stoneRim: [42, 38, 50], grout: [32, 28, 40],
    sand: [88, 74, 66], sandD: [74, 62, 56],
    rock: [64, 56, 70], rockL: [84, 74, 90], rockD: [46, 40, 54],
    woods: [26, 18, 26], woodsL: [38, 28, 38], woodsD: [16, 10, 16]
  },
  /* 바닥 — 새 시트의 흑요석 바닥 네 가지를 그대로 깝니다. */
  ground: {
    grass: 'hd_demon_floor_c_patch', grassBright: 'hd_demon_floor_d_patch', path: 'hd_demon_floor_b_patch',
    stone: 'hd_demon_floor_a_patch', rock: 'hd_demon_floor_d_patch', water: 'hd_demon_floor_d_patch',
    patWeight: 0.92, mul: [1.06, 0.98, 1.08], wash: [56, 20, 44, 0.12]
  },
  veil: { color: 0x5a1030, alpha: 0.28 },
  /* 성벽을 흑요석 돌빛으로 그립니다(베이지 돌 성벽이 뜨지 않게). */
  wallStyle: 'obsidian',
  /* 성채 뜰에는 나무가 없습니다 — 흑요석 바닥과 수정·화로가 테두리를 이룹니다. */
  rockArt: ['demon_rubble', 'demon_rubble_b', 'demon_crystal_red_a'],
  rockScale: 0.44,
  mini: { 0: '#3e3440', 1: '#4a3e4c', 2: '#3a3038', 3: '#8c3624', 4: '#2c2432', 5: '#1a121a', 6: '#4a3a44', 7: '#5c4a58' },
  ponds: [{ x: 8, y: 8, r: 2.4 }, { x: 36, y: 31, r: 2.2 }, { x: 10, y: 29, r: 2.3 }, { x: 11.4, y: 28.2, r: 1.4 }, { x: 33, y: 29, r: 1.9 }],
  rocks: [{ x: 38, y: 10, r: 1.6, v: 1 }, { x: 6, y: 32, r: 1.5, v: 1 }],
  blockers: [{ x: 20, y: 9, w: 5, h: 3 }],
  gates: [
    { to: 'dwarf_citadel', side: 'W', at: 16, noPosts: true },
    { to: 'lava_mountains', side: 'S', at: 14, noPosts: true }
  ],
  trees: {
    border: false,
    variants: [0, 1, 2],
    clusters: [],
    clear: [[22, 19, 9.0], [8, 16, 3.0], [14, 30, 3.0], [8, 8, 3.2], [36, 31, 3.2]]
  },
  props: [
    /* ── 고딕 마왕성 — 뜰 북쪽에 우뚝 선 성. 그림이 커서 소품으로 세우고 발치를 막습니다 ── */
    { look: 'hd_demon_castle', x: 20.5, y: 11.0, w: 280, z: -3 },
    { glow: true, x: 24.0, y: 10.6, s: 2.4, color: 0x8a2aff, alpha: 0.16 },

    /* ── 계단 위 마왕의 왕좌 (성 앞) ── */
    { look: 'hd_demon_plate_e', x: 23.0, y: 15.7, w: 214, flat: true },
    { look: 'hd_demon_plate_e', x: 27.2, y: 13.7, w: 214, flat: true, flip: true },
    { look: 'hd_demon_plate_a', x: 25.0, y: 15.0, w: 200, flat: true },
    { look: 'hd_demon_throne_steps', x: 25.0, y: 14.0, h: 250 },
    { look: 'hd_demon_gargoyle_d', x: 23.7, y: 15.3, h: 136 },
    { look: 'hd_demon_gargoyle_c', x: 26.3, y: 12.7, h: 130, flip: true },
    { look: 'hd_demon_banner_a', x: 22.0, y: 14.5, h: 196 },
    { look: 'hd_demon_banner_b', x: 25.5, y: 11.0, h: 178, flip: true },
    { glow: true, x: 25.0, y: 13.0, s: 1.2, color: 0xc04aff, alpha: 0.22 },
    { look: 'hd_demon_brazier', x: 24.5, y: 18.5, h: 74 },
    { look: 'hd_demon_brazier', x: 29.5, y: 13.5, h: 74 },
    { glow: true, x: 24.5, y: 17.7, s: 0.95, color: 0xff5a3a, alpha: 0.3 },
    { glow: true, x: 29.5, y: 12.7, s: 0.95, color: 0xff5a3a, alpha: 0.3 },

    /* ── 보라 저주 수정 ── */
    { look: 'hd_demon_crystal_purple_a', x: 20.0, y: 13.0, h: 120 },
    { look: 'hd_demon_crystal_purple_d', x: 30.0, y: 10.6, h: 110 },
    { look: 'hd_demon_crystal_purple_b', x: 17.6, y: 16.4, h: 118 },
    { look: 'hd_demon_crystal_purple_c', x: 31.0, y: 17.4, h: 80 },
    { glow: true, x: 20.0, y: 12.2, s: 1.0, color: 0xa04aff, alpha: 0.2 },
    { glow: true, x: 30.0, y: 9.8, s: 1.0, color: 0xa04aff, alpha: 0.2 },

    /* ── 서쪽 성문 (드워프의 성채로) ── */
    { look: 'hd_demon_gate_lava', x: 2.9, y: 16.0, h: 196 },
    { look: 'hd_demon_wall_long', x: 5.4, y: 14.0, h: 188 },
    { look: 'hd_demon_wall_long', x: 5.4, y: 18.0, h: 188, flip: true },
    { look: 'hd_demon_gargoyle_e', x: 3.0, y: 19.2, h: 104 },
    { look: 'hd_demon_brazier_b', x: 6.8, y: 16.0, h: 58 },
    { glow: true, x: 6.8, y: 15.4, s: 0.8, color: 0xff7a4a, alpha: 0.3 },

    /* ── 남쪽 성문 (용암의 산맥으로) — 성벽 대문 ── */
    { look: 'hd_demon_wall_gate', x: 14, y: 32.8, w: 226 },
    { look: 'hd_demon_gargoyle_b', x: 10.6, y: 31.8, h: 126 },
    { look: 'hd_demon_gargoyle_a', x: 17.6, y: 31.8, h: 126, flip: true },
    { look: 'hd_demon_banner_b', x: 11.6, y: 34.2, h: 168 },
    { look: 'hd_demon_banner_a', x: 16.4, y: 34.2, h: 176, flip: true },

    /* ── 용암 웅덩이 빛 · 붉은 수정 ── */
    { glow: true, x: 8, y: 8, s: 2.2, color: 0xff5a20, alpha: 0.3 },
    { glow: true, x: 10, y: 29, s: 2.2, color: 0xff5a20, alpha: 0.32 },
    { glow: true, x: 36, y: 31, s: 2.0, color: 0xff5a20, alpha: 0.28 },
    { glow: true, x: 33, y: 29, s: 1.7, color: 0xff5a20, alpha: 0.26 },
    { look: 'hd_demon_crystal_red_a', x: 12.6, y: 26.8, h: 92 },
    { look: 'hd_demon_crystal_red_b', x: 34.6, y: 28.0, h: 106 },
    { look: 'hd_demon_crystal_red_c', x: 6.8, y: 10.6, h: 98 },
    { glow: true, x: 12.6, y: 26.2, s: 0.9, color: 0xff3a2a, alpha: 0.26 },
    { glow: true, x: 34.6, y: 27.4, s: 0.9, color: 0xff3a2a, alpha: 0.24 },

    /* ── 성채 뜰의 잔해와 부서진 기둥 ── */
    { look: 'hd_demon_rubble', x: 11.6, y: 23.8, w: 96 },
    { look: 'hd_demon_rubble_b', x: 31.8, y: 22.4, w: 96 },
    { look: 'hd_demon_wall_steps', x: 16.6, y: 26.0, h: 150 },
    { look: 'hd_demon_rubble', x: 27.6, y: 27.6, w: 84, flip: true },
    { look: 'hd_demon_brazier_b', x: 22.0, y: 24.4, h: 56 },
    { glow: true, x: 22.0, y: 23.8, s: 0.8, color: 0xff7a4a, alpha: 0.26 },
    { look: 'hd_demon_brazier_b', x: 30.6, y: 18.6, h: 54 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 10. 용암의 산맥 — 검은 현무암 능선 사이로 흐르는 용암
 *     서: 드워프의 성채 · 북: 마왕의 성채 · 남: 화산섬
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_LAVA_MOUNTAINS = {
  key: 'lava_mountains', name: '용암의 산맥', stage: 18, recommend: [30, 37],
  w: 44, h: 38, seed: 20261219,
  hub: { x: 22, y: 19 }, hubR: 3.4,
  palette: {
    grass: [68, 58, 56], grassL: [86, 72, 66], grassD: [54, 46, 46], tuft: [48, 40, 40], flower: [214, 120, 70],
    path: [96, 82, 76], pathL: [112, 96, 88], pathD: [78, 66, 62],
    waterM: [118, 26, 16], waterL: [196, 64, 24], waterHi: [255, 172, 64], foam: [255, 214, 122],
    stoneA: [92, 82, 80], stoneB: [82, 72, 72], stoneD: [68, 60, 60], stoneL: [108, 96, 92],
    stoneRim: [52, 46, 46], grout: [42, 37, 38],
    sand: [104, 86, 76], sandD: [88, 72, 64],
    rock: [72, 62, 62], rockL: [94, 80, 78], rockD: [52, 44, 44],
    woods: [30, 24, 24], woodsL: [44, 34, 34], woodsD: [20, 15, 15]
  },
  /* 2026-12-01 (2) — 영무 님 용암 시트: 현무암 바닥 결 + 용암 강·웅덩이 */
  ground: {
    grass: 'hd_lava_floor_a_patch', grassBright: 'hd_lava_floor_c_patch', path: 'hd_lava_floor_ember_patch',
    stone: 'hd_lava_floor_big_patch', rock: 'hd_lava_floor_ash_patch', water: 'hd_lava_floor_flow_patch',
    patWeight: 0.95, mul: [1.0, 0.94, 0.92], wash: [96, 40, 26, 0.16]
  },
  veil: { color: 0x7a2414, alpha: 0.2 },
  treeTint: 0x9c8c86, rockTint: 0xb09a90, propTint: 0xc4a89c,
  /* 2026-12-01 (2) — 불탄 고목과 현무암 절벽 */
  treeArt: ['lava_deadtree_a', 'lava_deadtree_b', 'lava_deadtree_f'],
  treeScale: 0.4,
  rockArt: ['lava_cliff_b', 'lava_rock_a', 'lava_spike_f', 'lava_cliff_c'],
  rockScale: 0.3,
  mini: { 0: '#54463f', 1: '#5c4b44', 2: '#4a403c', 3: '#b03c18', 4: '#3a3030', 5: '#1c1616', 6: '#4a403c', 7: '#6a5a54' },
  ponds: [
    { x: 12, y: 27, r: 2.4 }, { x: 13.4, y: 26.2, r: 1.5 },
    { x: 30, y: 11, r: 2.4 }, { x: 28.8, y: 12.0, r: 1.4 },
    { x: 29, y: 26, r: 1.9 }, { x: 30.2, y: 27.0, r: 1.3 },
    { x: 35, y: 24, r: 1.8 }, { x: 8, y: 33, r: 2.0 }, { x: 9.2, y: 32.0, r: 1.3 }
  ],
  rocks: [
    { x: 6, y: 26, r: 4.2, sparse: 0.16 }, { x: 16, y: 4, r: 3.6, sparse: 0.16 },
    { x: 38, y: 30, r: 4.0, sparse: 0.16 }, { x: 30, y: 35, r: 3.2, sparse: 0.16 }
  ],
  gates: [
    { to: 'dwarf_citadel', side: 'W', at: 12 },
    { to: 'demon_citadel', side: 'N', at: 22 },
    { to: 'volcano_island', side: 'S', at: 22 }
  ],
  trees: {
    variants: [0, 1, 2],
    clusters: [
      [4, 5], [10, 4], [17, 4], [24, 4], [31, 5], [38, 6], [41, 15], [41, 26],
      [37, 33], [28, 34], [19, 34], [11, 33], [5, 30], [4, 18],
      [13, 17], [30, 16], [16, 24], [27, 25]
    ],
    clear: [[22, 19, 6.0], [8, 12, 2.8], [22, 8, 2.8], [22, 30, 2.8], [8, 9, 3.0], [30, 9, 3.0],
      [6, 26, 4.4], [16, 4, 4.0], [38, 30, 4.2], [30, 35, 3.6]]
  },
  props: [
    /* 불타는 화산 — 산맥의 끝에서 연기를 뿔는 주봉 (2026-12-01 (2) 영무 님 용암 시트) */
    { look: 'hd_lava_volcano', x: 16.4, y: 8.4, w: 300 },
    { look: 'hd_lava_crater', x: 30.0, y: 10.6, h: 150 },
    { look: 'hd_lava_pool', x: 35.0, y: 24.4, h: 130 },
    /* 용암 강 — 현무암 단을 따라 흐르는 줄기 */
    { look: 'hd_lava_river_a', x: 22.0, y: 15.4, h: 210, z: -1 },
    { look: 'hd_lava_river_c', x: 22.2, y: 20.0, h: 160, flip: true, z: -1 },
    { look: 'hd_lava_river_b', x: 38.4, y: 16.0, h: 180, flip: true },
    /* 현무암 절벽·바위 단 */
    { look: 'hd_lava_cliff_a', x: 6.0, y: 15.4, w: 190 },
    { look: 'hd_lava_cliff_c', x: 36.4, y: 8.6, w: 190, flip: true },
    { look: 'hd_lava_cliff_b', x: 7.4, y: 26.6, w: 200 },
    { look: 'hd_lava_ledge', x: 29.4, y: 30.6, w: 150 },
    { look: 'hd_lava_plateau', x: 13.0, y: 30.4, w: 170, flip: true },
    /* 흑요석 가시·불꽃 수정 */
    { look: 'hd_lava_spike_a', x: 12.6, y: 19.6, h: 120 },
    { look: 'hd_lava_spike_b', x: 31.4, y: 18.6, h: 118, flip: true },
    { look: 'hd_lava_spike_e', x: 25.6, y: 26.6, h: 108 },
    { look: 'hd_lava_crystal_h', x: 26.6, y: 13.4, h: 108 },
    { look: 'hd_lava_crystal_c', x: 8.4, y: 21.4, h: 62 },
    { look: 'hd_lava_crystal_e', x: 33.4, y: 29.4, h: 56, flip: true },
    { look: 'hd_lava_crystal_d', x: 18.4, y: 27.4, h: 50 },
    /* 불탄 고목 */
    { look: 'hd_lava_deadtree_f', x: 20.0, y: 24.6, h: 150 },
    { look: 'hd_lava_deadtree_a', x: 10.4, y: 12.4, h: 140, flip: true },
    { look: 'hd_lava_deadtree_b', x: 33.0, y: 21.4, h: 138 },
    /* 열기 */
    { glow: true, x: 19.6, y: 17.4, s: 1.1, color: 0xff8a3a, alpha: 0.3 },
    { glow: true, x: 22.0, y: 17.6, s: 1.5, color: 0xff6a20, alpha: 0.26 },
    { glow: true, x: 9.6, y: 10.6, s: 1.2, color: 0xff6a20, alpha: 0.3 },
    { glow: true, x: 30.0, y: 10.2, s: 1.2, color: 0xff6a20, alpha: 0.28 },
    { glow: true, x: 21.0, y: 30.6, s: 1.0, color: 0xff8a3a, alpha: 0.26 },
    { glow: true, x: 35.0, y: 24.0, s: 1.0, color: 0xff8a3a, alpha: 0.24 }
  ]
};

/* ──────────────────────────────────────────────────────────────────────
 * 11. 화산섬 — 검은 재와 용암이 흐르는 남쪽 화산섬
 *     서: 잊혀진 왕국 · 북: 용암의 산맥 · 북동: 드워프의 성채
 * ────────────────────────────────────────────────────────────────────── */
const SPEC_VOLCANO_ISLAND = {
  key: 'volcano_island', name: '화산섬', stage: 17, recommend: [33, 40],
  w: 42, h: 36, seed: 20261220,
  hub: { x: 21, y: 24 }, hubR: 3.4,
  palette: {
    grass: [74, 64, 62], grassL: [90, 78, 74], grassD: [58, 50, 50], tuft: [52, 44, 44], flower: [206, 112, 68],
    path: [100, 84, 78], pathL: [116, 98, 90], pathD: [82, 68, 64],
    waterM: [112, 24, 14], waterL: [190, 60, 22], waterHi: [255, 168, 60], foam: [255, 210, 118],
    stoneA: [88, 80, 78], stoneB: [78, 70, 70], stoneD: [64, 58, 58], stoneL: [104, 94, 90],
    stoneRim: [48, 44, 44], grout: [38, 35, 36],
    sand: [110, 96, 86], sandD: [92, 80, 72],
    rock: [68, 60, 60], rockL: [90, 78, 76], rockD: [48, 42, 42],
    woods: [28, 22, 22], woodsL: [42, 32, 32], woodsD: [18, 14, 14]
  },
  /* 2026-12-01 (2) — 영무 님 용암 시트: 재를 덮은 현무암 바닥 + 분화구 */
  ground: {
    grass: 'hd_lava_floor_g_patch', grassBright: 'hd_lava_floor_a_patch', path: 'hd_lava_floor_c_patch',
    stone: 'hd_lava_floor_big_patch', rock: 'hd_lava_floor_d_patch', water: 'hd_lava_floor_flow_patch',
    patWeight: 0.9, mul: [0.96, 0.9, 0.88], wash: [96, 46, 34, 0.16]
  },
  veil: { color: 0x6a1c10, alpha: 0.2 },
  treeTint: 0x9c8a84, rockTint: 0xae968c, propTint: 0xc0a094,
  /* 2026-12-01 (2) — 불탄 고목과 현무암 바위 */
  treeArt: ['lava_deadtree_b', 'lava_deadtree_d', 'lava_deadtree_g'],
  treeScale: 0.4,
  rockArt: ['lava_cliff_b', 'lava_rock_a', 'lava_spike_a', 'lava_cliff_c'],
  rockScale: 0.3,
  mini: { 0: '#5a4c46', 1: '#5c4a42', 2: '#4a403c', 3: '#b4401a', 4: '#3a2e2c', 5: '#1e1818', 6: '#4a403c', 7: '#6a5a54' },
  ponds: [
    { x: 1, y: 1, r: 4.6 }, { x: 41, y: 1, r: 4.6 }, { x: 1, y: 35, r: 4.6 }, { x: 41, y: 35, r: 4.6 },
    { x: 20, y: 11, r: 2.8 }, { x: 21.4, y: 12.2, r: 1.6 }, { x: 18.8, y: 12.4, r: 1.4 },
    { x: 10, y: 19, r: 1.9 }, { x: 32, y: 27, r: 1.8 }
  ],
  rocks: [
    { x: 20, y: 9, r: 4.8, sparse: 0.24 }, { x: 8, y: 13, r: 3.0, sparse: 0.18 },
    { x: 34, y: 30, r: 3.0, sparse: 0.18 }, { x: 11, y: 29, r: 2.6, sparse: 0.18 }
  ],
  gates: [
    { to: 'forgotten_kingdom', side: 'W', at: 15 },
    { to: 'lava_mountains', side: 'N', at: 33 },
    { to: 'dwarf_citadel', side: 'E', at: 14 }
  ],
  trees: {
    variants: [0, 1, 2],
    clusters: [
      [5, 5], [11, 4], [17, 4], [25, 4], [31, 5], [37, 6], [39, 24], [37, 32],
      [30, 33], [15, 33], [8, 32], [4, 26], [4, 12]
    ],
    clear: [[21, 24, 6.0], [8, 15, 2.8], [33, 8, 2.8], [34, 14, 2.8], [20, 9, 5.6],
      [8, 13, 4.0], [34, 30, 4.0], [11, 29, 3.4], [20, 11, 3.6]]
  },
  props: [
    /* 화산 분화구 — 검은 바위 고리와 용암 호수 (2026-12-01 (2) 영무 님 용암 시트) */
    { look: 'hd_lava_crater', x: 20.0, y: 10.4, h: 210 },
    { look: 'hd_lava_pool', x: 10.0, y: 19.2, h: 96 },
    { look: 'hd_lava_pool', x: 32.0, y: 27.2, h: 88, flip: true },
    { look: 'hd_lava_volcano', x: 33.0, y: 8.6, w: 230, flip: true },
    /* 용암이 흐르는 줄기 */
    { look: 'hd_lava_river_c', x: 15.4, y: 16.0, h: 170, z: -1, flip: true },
    { look: 'hd_lava_river_a', x: 28.6, y: 22.0, h: 190, z: -1 },
    /* 현무암 절벽·바위 단 */
    { look: 'hd_lava_cliff_b', x: 8.2, y: 12.6, w: 180 },
    { look: 'hd_lava_cliff_a', x: 34.0, y: 20.6, w: 170, flip: true },
    { look: 'hd_lava_ledge', x: 11.2, y: 29.6, w: 140 },
    { look: 'hd_lava_cliff_c', x: 38.4, y: 33.4, w: 150, flip: true },
    /* 흑요석 가시·불꽃 수정 */
    { look: 'hd_lava_spike_a', x: 14.0, y: 22.4, h: 118 },
    { look: 'hd_lava_spike_b', x: 26.4, y: 20.0, h: 116, flip: true },
    { look: 'hd_lava_spike_f', x: 30.4, y: 14.4, h: 108 },
    { look: 'hd_lava_crystal_h', x: 24.0, y: 30.4, h: 100 },
    { look: 'hd_lava_crystal_c', x: 8.4, y: 24.4, h: 58 },
    { look: 'hd_lava_crystal_b', x: 35.2, y: 25.0, h: 50, flip: true },
    /* 불탄 고목 */
    { look: 'hd_lava_deadtree_a', x: 17.0, y: 26.6, h: 142 },
    { look: 'hd_lava_deadtree_f', x: 30.0, y: 33.4, h: 132, flip: true },
    /* 열기 */
    { glow: true, x: 20, y: 10.4, s: 1.6, color: 0xff7a2a, alpha: 0.4 },
    { glow: true, x: 20, y: 16.0, s: 1.0, color: 0xff6a20, alpha: 0.3 },
    { glow: true, x: 10, y: 19.2, s: 0.9, color: 0xff8a3a, alpha: 0.28 },
    { glow: true, x: 32, y: 27.2, s: 0.9, color: 0xff8a3a, alpha: 0.26 }
  ]
};

/**
 * 스펙 목록 → REGIONS 채우기.
 * CONTINENT_SPEC_NAME을 먼저 채워 성문 이름표가 상대 지역 이름을 쓸 수 있게 합니다.
 */
(function buildContinentRegions() {
  const specs = [
    SPEC_MOON_FOREST, SPEC_LUMINA_ISLAND, SPEC_YAILIN_PORT, SPEC_MAGIC_PLAINS,
    SPEC_SUN_DESERT, SPEC_FORGOTTEN_KINGDOM, SPEC_DWARF_CITADEL, SPEC_GLACIER_ISLAND,
    SPEC_DEMON_CITADEL, SPEC_LAVA_MOUNTAINS, SPEC_VOLCANO_ISLAND
  ];
  for (const s of specs) CONTINENT_SPEC_NAME[s.key] = s.name;
  CONTINENT_SPEC_NAME.academy = '제국 아카데미';

  const built = {};
  for (const s of specs) built[s.key] = buildContinentRegion(s);

  /* 성벽을 두른 지역(잊혀진 왕국·드워프의 성채·마왕의 성채)은 성문 길이 성벽을 지나는 자리를 비웁니다. */
  for (const s of specs) {
    const r = built[s.key];
    if (!s.wallRing) continue;
    const ring = s.wallRing;
    const gaps = r.world.wallGaps || (r.world.wallGaps = []);
    const pts = [];
    for (let i = 0; i <= ring.n; i++) {
      const a = (i / ring.n) * Math.PI * 2;
      pts.push([Math.round((ring.cx + Math.cos(a) * ring.rx) * 100) / 100,
        Math.round((ring.cy + Math.sin(a) * ring.ry) * 100) / 100]);
    }
    r.world.walls = [{ pts, w: ring.w }];
    for (const pt of r.portals) {
      /* 성문 안쪽 자리에서 중심까지 곧은 길이 성벽과 만나는 곳 */
      const inner = CONTINENT_GATE_INNER[s.key][pt.to];
      const hub = s.hub;
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i <= 400; i++) {
        const t = i / 400;
        const x = inner.x + (hub.x - inner.x) * t;
        const y = inner.y + (hub.y - inner.y) * t;
        const q = Math.pow((x - ring.cx) / ring.rx, 2) + Math.pow((y - ring.cy) / ring.ry, 2);
        const d = Math.abs(q - 1);
        if (d < bestD) { bestD = d; best = { x, y }; }
      }
      if (best) gaps.push({ x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10, r: 2.6 });
    }
  }

  /* 포탈 왕복 — 각 포탈의 도착지를 '상대 지역 성문 안쪽'으로 채웁니다. */
  for (const key of Object.keys(built)) {
    for (const pt of built[key].portals) {
      const inner = pt.to === 'academy'
        ? CONTINENT_ACADEMY_INNER[key]
        : (CONTINENT_GATE_INNER[pt.to] || {})[key];
      if (inner) pt.arrive = { x: inner.x, y: inner.y };
      delete pt.auto;
    }
  }

  Object.assign(REGIONS, built);
})();
/* <<CONTINENT-REGIONS-END>> */
/* ------------------------------------------------------------------
 * Step 6 — 마을 NPC · 퀘스트
 *
 * ⚠ 2026-11-27 — 이 NPC들은 지금 맵에 세우지 않습니다(영무 님이 맵을 직접 디자인한 뒤
 *    다시 넣기로 함). 아래 정의는 보관용으로 그대로 두었고, npcsForMap()이 빈 배열을 돌려줍니다.
 *    되살리는 법·배치 백업: BACKUP-NPCS-AND-STORY.md · public/config.js의 NPC_SPAWN 스위치
 *
 * NPC는 지역별로 여기에 둡니다(그림은 textures.js의 코드 픽셀 — look 이름으로 고릅니다).
 *   kind: 'instructor'  전직 교관 — 대화창에서 '오러 고르기'로 전직 화면을 엽니다
 *   kind: 'quest'       퀘스트를 주는 마을 사람
 *   quests: 이 NPC가 다루는 퀘스트 id (순서대로 대화에 나옵니다)
 *
 * 퀘스트는 서버(lib/quest-engine.js)가 수락·진행·완료를 판정하고,
 * 클라이언트는 받은 상태만 그립니다. 목표 종류는 두 가지입니다.
 *   { kind: 'aura', count: 1 }              오러 선택(job:select)으로 채워짐
 *   { kind: 'kill', map: 'plains', count }  그 지역에서 전투 승리로 채워짐
 * require: 먼저 끝내야 수락할 수 있는 퀘스트 id 목록
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * NPC 정의 — 2026-11-29 (영무 님 확정).
 *
 * 영무 님이 뽑아 보내준 도트 시트에서 뽑은 21명입니다.
 *   4대 오러 교관 4명  (불 가론 · 대지 세라피나 · 바람 진 · 물 레온)
 *   일반 NPC 17명      (교장 + 마을·제국·아카데미 사람들 16명)
 * 그림: public/assets/tileset-hd/npcs/*.png (tools/npc_extract.py가 흰 배경을 지워 만든 것)
 *      look 이름이 hdset.js의 npc_* 항목과 같습니다.
 *      textures.js makeNpcTexture가 그 그림을 그대로 쓰고, 대화창 초상화도 그 그림입니다.
 *      교관 넷은 대화창에 4분할 일러스트 초상화(portrait)를 따로 씁니다.
 *
 *   kind: 'instructor' 오러 교관 — 대화창의 '오러 고르기' 단추로 전직 화면을 엽니다
 *         'story'      메인 이야기(장면)를 맡은 사람 — story: [장면 id]
 *         'quest'      사이 퀘스트를 주는 사람 — quests: [퀘스트 id]
 *         'talk'       이야기만 나누는 사람 — idleLines
 *   idleLines: 할 말이 없을 때 건네는 대사(2~3줄)
 *
 * 배치 원칙
 *   · 성문·문(포탈)을 막지 않게, 걸을 수 있는 자리(돌길·마루)에 섭니다.
 *   · 배치는 tools/npc_place.js로 확인합니다(걸을 수 있는가 · 서로 겹치지 않는가 · 포탈을 막지 않는가).
 * 주의 — 좌표를 옮기면 대화 거리(서버 판정)도 함께 옮겨집니다. 반드시 npc_place.js로 확인하세요.
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * NPC 정의 — 2026-11-29 (영무 님 확정).
 *
 * 영무 님이 뽑아 보내준 도트 시트에서 뽑은 21명입니다.
 *   4대 오러 교관 4명  (불 가론 · 대지 세라피나 · 바람 진 · 물 레온)
 *   일반 NPC 17명      (교장 + 마을·제국·아카데미 사람들 16명)
 * 그림: public/assets/tileset-hd/npcs/*.png (tools/npc_extract.py가 흰 배경을 지워 만든 것)
 *      look 이름이 hdset.js의 npc_* 항목과 같습니다.
 *      textures.js makeNpcTexture가 그 그림을 그대로 쓰고, 대화창 초상화도 그 그림입니다.
 *      교관 넷은 대화창에 4분할 일러스트 초상화(portrait)를 따로 씁니다.
 *
 *   kind: 'instructor' 오러 교관 — 대화창의 '오러 고르기' 단추로 전직 화면을 엽니다
 *         'story'      메인 이야기(장면)를 맡은 사람 — story: [장면 id]
 *         'quest'      사이 퀘스트를 주는 사람 — quests: [퀘스트 id]
 *         'talk'       이야기만 나누는 사람 — idleLines
 *   idleLines: 할 말이 없을 때 건네는 대사(2~3줄)
 *
 * 배치 원칙
 *   · 성문·문(포탈)을 막지 않게, 걸을 수 있는 자리(돌길·마루)에 섭니다.
 *   · 배치는 tools/npc_place.js로 확인합니다(걸을 수 있는가 · 서로 겹치지 않는가 · 포탈을 막지 않는가).
 * 주의 — 좌표를 옮기면 대화 거리(서버 판정)도 함께 옮겨집니다. 반드시 npc_place.js로 확인하세요.
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * NPC 정의 — 2026-11-29 (영무 님 확정).
 *
 * 영무 님이 뽑아 보내준 도트 시트에서 뽑은 21명입니다.
 *   4대 오러 교관 4명  (불 가론 · 대지 세라피나 · 바람 진 · 물 레온)
 *   일반 NPC 17명      (교장 + 마을·제국·아카데미 사람들 16명)
 * 그림: public/assets/tileset-hd/npcs/*.png (tools/npc_extract.py가 흰 배경을 지워 만든 것)
 *      look 이름이 hdset.js의 npc_* 항목과 같습니다.
 *      textures.js makeNpcTexture가 그 그림을 그대로 쓰고, 대화창 초상화도 그 그림입니다.
 *      교관 넷은 대화창에 4분할 일러스트 초상화(portrait)를 따로 씁니다.
 *
 *   kind: 'instructor' 오러 교관 — 대화창의 '오러 고르기' 단추로 전직 화면을 엽니다
 *         'story'      메인 이야기(장면)를 맡은 사람 — story: [장면 id]
 *         'quest'      사이 퀘스트를 주는 사람 — quests: [퀘스트 id]
 *         'talk'       이야기만 나누는 사람 — idleLines
 *   idleLines: 할 말이 없을 때 건네는 대사(2~3줄)
 *
 * 배치 원칙
 *   · 성문·문(포탈)을 막지 않게, 걸을 수 있는 자리(돌길·마루)에 섭니다.
 *   · 배치는 tools/npc_place.js로 확인합니다(걸을 수 있는가 · 서로 겹치지 않는가 · 포탈을 막지 않는가).
 * 주의 — 좌표를 옮기면 대화 거리(서버 판정)도 함께 옮겨집니다. 반드시 npc_place.js로 확인하세요.
 * ------------------------------------------------------------------ */

const NPCS = {
  /* ── 초보자의 마을 ── 축제날 광장과 시장, 북문 */
  village: [
    { id: 'elder', name: '마을 촌장', look: 'npc_elder', kind: 'story', x: 28.2, y: 30.4,
      story: ['s1', 's2'], quests: ['q-plains-cull'],
      idleLines: ['축제 등불은 광장에 다 걸렸네. 밤이 오면 더 곱지.', '바람의 평원을 지나면 제국이라네. 성문지기가 길을 알려 줄 걸세.'] },
    { id: 'guard', name: '성문 경비병', look: 'npc_gatekeeper', kind: 'story', x: 29.6, y: 16.2,
      story: ['s3'],
      idleLines: ['성문 밖은 요즘 시끄럽다. 혼자 나갈 땐 검을 놓지 말게.', '평원 동쪽 성문으로 나가면 제국 아카데미가 나온다네.'] },
    /* 2026-12-01 — 피드백 5번: 시장길 곁의 잡화상 (포션·빵 판매) */
    { id: 'shopkeeper', name: '잡화상', look: 'npc_merchant', kind: 'shop', x: 36.8, y: 29.6,
      shop: ['bread', 'potion-s', 'potion-m'],
      idleLines: ['어서 오게. 작은 회복 물약부터 빵까지 있네.', '평원에 나가기 전에 물약 하나쯤 챙겨 두게.'] },
    { id: 'villager_woman', name: '마을 아낙', look: 'npc_villager_woman', kind: 'talk', x: 34.6, y: 28.8,
      idleLines: ['빵 굽는 냄새가 광장까지 퍼지네요. 오늘은 축제니까요.', '여관에도 들러 보세요. 주인분이 마을 이야기를 잘 하신답니다.'] },
    { id: 'youngman', name: '마을 청년', look: 'npc_youngman', kind: 'talk', x: 42.2, y: 22.4,
      idleLines: ['저도 아카데미에 가 보고 싶어요. 저도 검을 들 수 있을까요?', '시장 구경해 보세요. 천막마다 물건이 다 달라요.'] },
    { id: 'boy', name: '남자아이', look: 'npc_boy', kind: 'talk', x: 29.4, y: 24.2,
      idleLines: ['나는 커서 검성이 될 거야!', '분수대에 동전을 던지면 소원이 이루어진대!'] },
    { id: 'girl', name: '여자아이', look: 'npc_girl', kind: 'talk', x: 33.2, y: 31.0,
      idleLines: ['꽃다발 만들었어요. 축제 때 광장에 놓을 거예요.', '검사님도 축제에 오래 있을 거예요?'] }
  ],
  plains: [],

  /* ── 제국 아카데미 광장 · 훈련장 · 상점가 (성문 안) ── */
  academy: [
    { id: 'admission', name: '입학 교관', look: 'npc_knight', kind: 'story', x: 38.6, y: 34.6,
      story: ['s4'],
      idleLines: ['신입생은 광장에서 기다리게. 입학식이 곧 시작되네.', '본관 4층에는 교장님이 계시네. 인사를 올리고 오게.'] },
    { id: 'priest', name: '사제', look: 'npc_priest', kind: 'talk', x: 47.8, y: 41.6,
      idleLines: ['빛이 자네의 검과 함께하기를.', '이 시대의 검성은 교장님이시지. 나도 자주 뵙지는 못하네.'] },
    { id: 'beast_wolf', name: '회색 늑대 수인', look: 'npc_beast_wolf', kind: 'talk', x: 44.6, y: 43.4,
      idleLines: ['냄새로 알겠다. 성벽 밖에서 막 들어왔군.', '훈련장 허수아비는 아무리 때려도 불평하지 않는다. 좋은 상대지.'] },
    { id: 'beast_lion', name: '갈기 사자 수인', look: 'npc_beast_lion', kind: 'talk', x: 41.4, y: 46.4,
      idleLines: ['상점가 물건은 값이 세다. 그래도 구경은 재밌지.', '바람의 교관님과 겨뤄 보면 팔이 저릴 걸세.'] },
    { id: 'beast_rabbit', name: '토끼 수인', look: 'npc_beast_rabbit', kind: 'talk', x: 45.4, y: 31.8,
      idleLines: ['도서관에서는 조용히 해야 해. 나는 책 빌리러 가는 길이야.', '네 가지 오러 중에 뭐가 좋을까? 나는 아직 못 정했어.'] },
    /* 2026-12-01 — 피드백 5번: 상점가의 약초상 */
    { id: 'academy_merchant', name: '상점가 약초상', look: 'npc_merchant', kind: 'shop', x: 36.0, y: 43.0,
      shop: ['bread', 'potion-s', 'potion-m', 'potion-l'],
      idleLines: ['아카데미 학생은 값을 조금 깎아 주겠네.', '회복 물약은 미리 사 두게. 평원에서는 못 사니까.'] },
    { id: 'blacksmith', name: '대장장이', look: 'npc_blacksmith', kind: 'quest', x: 33.2, y: 44.0,
      quests: ['q-iron-scraps'],
      idleLines: ['검을 맡기게. 아니면 그냥 구경만 해도 좋네.', '불은 정직해. 쇠도 정직하고.'] }
  ],

  /* ── 제국 아카데미 본관 · 4층 계단식 홀 ──
   * 1층 로비(s 69~85) → 2층 → 3층 → 4층(s 21~33)으로 계단이 이어집니다.
   * 2026-11-30 — 교관 네 분은 각자 자신의 방으로 옮겼습니다(아래 교관실 네 곳).
   * 홀에는 교장님만 남아 맨 위 4층에 계십니다. */
  academy_hall: [
    { id: 'principal', name: '교장', look: 'npc_principal', kind: 'story', x: 12.5, y: 12.5,
      story: ['s5', 's6', 's7', 's10'],
      idleLines: ['이 홀은 아카데미가 세워질 때부터 있었네.', '검성이라는 이름은 실력으로만 얻는 것일세. 혈통이 아니라.'] }
  ],

  /* ── 4대 오러 교관실 — 각 방의 주인 한 분씩 ── */
  academy_room_fire: [
    { id: 'garon', name: '불의 오러 교관 가론', look: 'npc_garon', portrait: 'assets/tileset-hd/npcs/portrait_garon.png',
      kind: 'instructor', x: 8.8, y: 4.4, element: 'fire', story: ['s8'],
      /* 2026-12-01 — 피드백 8번: 호쾌한 열혈 반말 */
      voice: {
        greet: ['불의 오러 교관, 가론이다. 왔으면 말부터 해라!', '검 들고 왔나? 좋아, 오러를 정하러 왔으면 지금 정해!'],
        mine: ['네 검엔 불이 붙어 있군. 한 번 붙은 불은 쉽게 안 꺼진다!', '잘 써라. 불은 성급하지만 정직하니까.'],
        other: ['왔나. 이미 깃든 오러는 못 바꾼다. 그걸로 끝까지 가 봐!', '검은 한 번 고른 길을 배신하지 않는다.']
      },
      idleLines: ['불은 성급하지만 정직해! 검도 그렇게 휘둘러라.', '오늘 훈련을 받고 싶으면 말을 걸어라!'] }
  ],
  academy_room_earth: [
    { id: 'seraphina', name: '대지의 오러 교관 세라피나', look: 'npc_seraphina', portrait: 'assets/tileset-hd/npcs/portrait_seraphina.png',
      kind: 'instructor', x: 7.6, y: 4.4, element: 'earth',
      /* 2026-12-01 — 피드백 8번: 단호하고 품위 있는 기사 말투 */
      voice: {
        greet: ['대지의 오러 교관, 세라피나이오.', '검을 들었으면 먼저 마음부터 세우시오. 땅은 서두르는 자를 기다리지 않소이다.'],
        mine: ['그대의 검에는 대지의 무게가 깃들었소. 흔들리지 않는 자세, 그것이 기사이오.', '서두르지 마시오. 지키는 힘은 천천히 자라오.'],
        other: ['이미 검에 오러가 깃들었소. 한 번 정한 길은 바꾸지 않소이다.', '그대의 오러를 끝까지 지켜 보시오. 그것이 기사의 도리이오.']
      },
      idleLines: ['땅은 서두르는 자를 기다려 주지 않소이다.', '대지는 지키는 힘이오. 검을 세우는 것도 지키는 일이지.'] }
  ],
  academy_room_wind: [
    { id: 'jin', name: '바람의 오러 교관 진', look: 'npc_jin', portrait: 'assets/tileset-hd/npcs/portrait_jin.png',
      kind: 'instructor', x: 8.2, y: 4.6, element: 'wind', story: ['s9'],
      /* 2026-12-01 — 피드백 8번: 가볍고 유쾌한, 바람처럼 자유로운 말투 */
      voice: {
        greet: ['어이, 바람 타고 왔어? 나는 바람의 오러 교관, 진이야.', '딱딱하게 굴지 마. 검은 즐겁게 휘둘러야 느는 거야.'],
        mine: ['오, 네 발이 가볍네. 바람이 붙었구나? 그렇다면 잘 달려 봐.', '바람은 붙잡으려 하면 도망가. 그냥 같이 가면 돼.'],
        other: ['왔네. 이미 다른 바람이 불었구나. 그 바람 타고 쭉 가 봐!', '검은 하나, 길은 하나. 후회 없이 가면 돼.']
      },
      idleLines: ['숲은 조용하지. 폐허 쪽은 이끼가 미끄러우니까 조심하고.', '바람은 발을 가볍게 해. 도망칠 때도, 나아갈 때도.'] }
  ],
  academy_room_water: [
    { id: 'leon', name: '물의 오러 교관 레온', look: 'npc_leon', portrait: 'assets/tileset-hd/npcs/portrait_leon.png',
      kind: 'instructor', x: 7.8, y: 4.4, element: 'water',
      /* 2026-12-01 — 피드백 8번: 차분하고 냉철한 존댓말 */
      voice: {
        greet: ['물의 오러 교관, 레온입니다.', '차분히 오셨군요. 좋습니다. 물은 서두르지 않으니까요.'],
        mine: ['검에 물이 흐르고 있군요. 냉정하게, 그러나 흐트러짐 없이 쓰십시오.', '물은 막아도 돌아옵니다. 그처럼 검을 쓰십시오.'],
        other: ['이미 검에 오러가 깃들었습니다. 한 번 깃든 힘은 바꾸지 않습니다.', '당신의 오러를 끝까지 밀고 나가십시오. 그것이 검사의 길입니다.']
      },
      idleLines: ['물은 서두르지 않습니다. 검도 그래야 하지요.', '오러를 아직 정하지 않으셨다면, 여기서 정하셔도 됩니다.'] }
  ],

  /* ── 비밀의 숲 — 바람의 교관 진은 이제 자기 방에 있고, 숲은 야외 실습장입니다 ── */
  forest: [],

  /* ── 안(실내) ── 민가 · 여관 · 아카데미 상점 · 도서관 */
  village_house: [
    { id: 'granny', name: '마을 노파', look: 'npc_granny', kind: 'talk', x: 6.4, y: 9.2,
      idleLines: ['불 좀 쬐고 가게나. 축제날은 밤이 길어.', '여행자라면 여관에서 하룻밤 묵어 가게. 주인은 내가 아는 사람일세.'] }
  ],
  village_inn: [
    { id: 'innkeeper', name: '여관 주인', look: 'npc_innkeeper', kind: 'talk', x: 7.6, y: 4.2,
      idleLines: ['어서 오게. 오늘은 축제라 방이 거의 찼다네.', '제국 아카데미까지는 하루는 걸릴 걸세. 여기서 자고 가게.'] }
  ],
  academy_shop: [
    { id: 'merchant', name: '상점 주인', look: 'npc_merchant', kind: 'shop', x: 7.4, y: 8.4,
      shop: ['bread', 'potion-s', 'potion-m', 'potion-l'],
      idleLines: ['아카데미 상점일세. 회복 물약과 말린 빵은 늘 있지.', '오늘은 물건이 들어오는 날이라 안이 어수선하네.'] }
  ],
  academy_library: [
    { id: 'scholar', name: '학자 · 사서', look: 'npc_scholar', kind: 'talk', x: 12.4, y: 6.4,
      idleLines: ['여기 기록에는 입학생들의 실습 기록도 남겨 둡니다.', '폐허의 벽화 이야기는 백 년 전 기록에서 끊겨 있어요. 이상한 일이죠.'] }
  ],

  /* ── Step 9 — 2막 조우: 덤비지 않고 한마디만 남기는 두 사람 (퀘스트·스토리 없음) ── */
  canyon: [
    { id: 'envoy', name: '마왕의 부하', look: 'envoy', kind: 'lore', x: 35.0, y: 24.0,
      idleLines: ['너희 왕이 먼저 물었다.'] }
  ],
  /* 2026-12-01 — 피드백 12번: 빙하 지역(서리 봉우리·얼어붙은 유적·빙하의 섬)의
   * 마왕과 마왕의 부하는 지웠습니다. 마왕의 성채의 「마왕의 사자」만 남깁니다. */
  frozen_ruins: [],

  /* ══════════ 2026-12-01 — 제국의 대륙 신규 11개 지역의 사람들 ══════════
   * 안전 거점(달의 숲·루미나 섬·예일린 항구·마법의 평원·드워프의 성채·태양의 사막)에
   * 이야기를 건네는 사람을 두고, 마왕의 성채에는 마왕의 사자를 세웁니다(싸우지 않음).
   * 사냥터(빙하의 섬·잊혀진 왕국·용암의 산맥·화산섬)는 사람 없이 짐승만 있습니다. */

  /* ── 달의 숲 — 제단을 지키는 수호자 ── */
  moon_forest: [
    { id: 'moon_keeper', name: '달의 숲 수호자', look: 'npc_beast_wolf', kind: 'talk', x: 17.6, y: 18.4,
      idleLines: ['이 숲은 달이 가장 밝은 밤에만 길을 열어 준다.', '제단의 별은 아카데미가 세워지기 전부터 여기 있었다.'] }
  ],

  /* ── 루미나 섬 — 마법사와 섬지기 ── */
  lumina_island: [
    { id: 'lumina_mage', name: '루미나의 마법사', look: 'npc_scholar', kind: 'talk', x: 16.6, y: 18.6,
      idleLines: ['이 섬의 공기는 마력으로 가득하네. 검을 여기 두면 스스로 빛난다네.', '마법진 두 곳이 달의 숲과 예일린 항구로 이어져 있지.'] },
    { id: 'lumina_warden', name: '섬지기', look: 'npc_priest', kind: 'talk', x: 21.4, y: 18.6,
      idleLines: ['마법진을 밟을 때는 마음을 가다듬게. 길이 흔들리지 않도록.', '수정이 흐린 날은 섬 밖으로 나가지 말게.'] }
  ],

  /* ── 예일린 항구 — 부두 사람들 ── */
  yailin_port: [
    { id: 'port_master', name: '항구 관리인', look: 'npc_gatekeeper', kind: 'talk', x: 22.6, y: 22.6,
      idleLines: ['배는 루미나 섬으로만 오간다네. 그 너머는 안개가 삼킨다지.', '부두에 짐을 내려 두게. 배가 오면 내가 실어 보내겠네.'] },
    { id: 'ferryman', name: '뱃사공', look: 'npc_youngman', kind: 'talk', x: 18.6, y: 19.4,
      idleLines: ['예일린에서 루미나까지는 반나절이면 닿지.', '바람이 좋은 날엔 마법사도 내 배를 탄다네.'] },
    /* 2026-12-01 — 피드백 5번: 부두 창고의 상점 */
    { id: 'port_merchant', name: '항구 상인', look: 'npc_merchant', kind: 'shop', x: 27.6, y: 22.6,
      shop: ['potion-s', 'potion-m', 'potion-l'],
      idleLines: ['먼 바다에서 온 물건들이야. 회복 물약은 여기서 제일 싸지.', '사막 쪽으로 가려면 남문으로 나가게. 모래바람을 조심하고.'] }
  ],

  /* ── 마법의 평원 — 풍차를 돌보는 농부 ── */
  magic_plains: [
    { id: 'plain_farmer', name: '평원 농부', look: 'npc_villager_woman', kind: 'talk', x: 20.4, y: 17.4,
      idleLines: ['이 평원의 밀은 마력을 머금어서 밀가루가 푸르게 빛난다네.', '마법진 근처에는 짐승이 얼씬도 안 하지. 어쩌다 새끼용이 앉기도 하지만.'] }
  ],

  /* ── 태양의 사막 — 오아시스 상인 ── */
  sun_desert: [
    { id: 'desert_merchant', name: '오아시스 상인', look: 'npc_merchant', kind: 'talk', x: 22.6, y: 16.4,
      idleLines: ['해가 지면 사막은 얼음처럼 차가워지네. 물을 넉넉히 챙기게.', '신전에 들어가지 말게. 모래가 아직도 미라를 토해 내고 있네.'] }
  ],

  /* ── 드워프의 성채 — 대장간과 성벽 ── */
  dwarf_citadel: [
    { id: 'dwarf_smith', name: '성채 대장장이', look: 'npc_blacksmith', kind: 'talk', x: 20.6, y: 20.6,
      idleLines: ['우리 성채의 쇠는 용암을 견딘다네. 검도 여기서 벼리면 오래 간다.', '성벽 밖은 산양과 까마귀뿐이네. 너무 멀리 가지 말게.'] },
    { id: 'dwarf_captain', name: '성채 수비대장', look: 'npc_knight', kind: 'talk', x: 25.4, y: 17.4,
      idleLines: ['동쪽 성문 밖은 마왕의 땅이네. 혼자 나가지 말게.', '용암의 산맥은 불의 오러 교관도 조심하는 곳이지.'] },
    { id: 'dwarf_miner', name: '광부', look: 'npc_beast_lion', kind: 'talk', x: 25.4, y: 21.4,
      idleLines: ['성채 아래 굴에서는 검은 수정이 나온다네. 마법사들이 비싸게 사 가더군.', '동굴 깊이 내려가다 마수의 숨소리를 들은 게 마지막이다.'] },
    /* 2026-12-01 — 피드백 5번: 성채 안의 상인 (안전 거점 상점) */
    { id: 'dwarf_trader', name: '성채 상인', look: 'npc_merchant', kind: 'shop', x: 26.5, y: 20.0,
      shop: ['potion-m', 'potion-l'],
      idleLines: ['성채에 들어온 지 오래군. 여기서는 물약밖에 팔 것이 없네.', '용암의 산맥으로 가려면 큰 물약을 챙기게.'] }
  ],

  /* ── 마왕의 성채 — 사자(使者). 싸우지 않고 한마디만 남깁니다 ── */
  demon_citadel: [
    { id: 'demon_envoy', name: '마왕의 사자', look: 'envoy', kind: 'lore', x: 24.6, y: 21.6,
      idleLines: ['검은 산맥을 넘어 여기까지 왔는가. 용기를 칭찬해 주지.', '마왕님은 아직 자네를 이름으로 부르지 않는다. 아직은, 라는 뜻이지.'] }
  ]
};

/* ------------------------------------------------------------------
 * 사이 퀘스트 — 2026-11-29 (영무 님 확정 「NPC·퀘스트」 지시)
 *
 * 메인 이야기(STORY)와 구분되는 곁가지 부탁입니다. 메인과 같은 대화창·단추·보상 규칙을
 * 쓰지만, 메인 장면 번호(num)와 달리 퀘스트 목록에 '사이 퀘스트'로 표시됩니다.
 *
 *   goal     { kind, map · npc · count }  목표 하나
 *   require  먼저 끝내야 받을 수 있는 '사이 퀘스트' id
 *   storyRequire  먼저 끝내야 하는 '메인 장면' id (이야기가 열려야 받을 수 있음)
 *   minLevel  이 레벨이 되어야 받을 수 있음
 *   rewardExp 완료 경험치
 *
 * 수락·진행·완료 판정은 서버(lib/quest-engine.js)가 합니다. 예전 q-aura · q-first-hunt는
 * 메인 이야기(장면 3 「입학, 그리고 선서」 · 장면 6 「첫 오러」)로 옮겨져 여기서 빠졌습니다.
 * ------------------------------------------------------------------ */

const QUESTS = {
  'q-plains-cull': {
    id: 'q-plains-cull', order: 1, npc: 'elder', side: true,
    title: '평원의 위협 줄이기',
    summary: '바람의 평원에서 몬스터 3마리를 처치해 마을로 흘러드는 위협을 줄인다.',
    goal: { kind: 'kill', map: 'plains', count: 3 },
    goalText: '바람의 평원 몬스터 처치',
    require: [],
    storyRequire: ['s2'],
    minLevel: 3,
    rewardExp: 45,
    intro: [
      '경비병이 자네 이야기를 했네. 평원에서 한 마리 잡아 왔다고?',
      '그렇다면 부탁이 있네. 몬스터 세 마리를 더 줄여 주게. 그래야 마을이 좀 놓일 걸세.'
    ],
    hint: '바람의 평원에서 몬스터를 세 마리 처치하자.',
    readyText: ['세 마리라니, 마을을 위해 큰일 했네.'],
    doneText: '이 은혜는 마을이 잊지 않겠네. 자네 검을 믿겠네.'
  },
  'q-iron-scraps': {
    id: 'q-iron-scraps', order: 2, npc: 'blacksmith', side: true,
    title: '숲의 쇠붙이',
    summary: '비밀의 숲에서 몬스터 2마리를 쫓아내고 폐허 곁의 쇠붙이를 되찾는다.',
    goal: { kind: 'kill', map: 'forest', count: 2 },
    goalText: '비밀의 숲 몬스터 처치',
    require: [],
    storyRequire: ['s7'],
    minLevel: 5,
    rewardExp: 50,
    intro: [
      '자네, 숲에 다녀온다고 들었네. 폐허 곁에 옛 쇠붙이가 널려 있다지?',
      '몬스터가 붙어 있어서 내가 가지를 못 하네. 두 마리만 쫓아내 주게. 쇠는 내가 알아서 챙기겠네.'
    ],
    hint: '비밀의 숲에서 몬스터를 두 마리 처치하자.',
    readyText: ['숨이 차 있는 걸 보니 제대로 싸우고 왔군.'],
    doneText: '이 쇠면 학생들 검을 벼릴 수 있겠어. 고맙네.'
  }
};

const QUEST_ORDER = Object.keys(QUESTS).sort((a, b) => QUESTS[a].order - QUESTS[b].order);

/* ------------------------------------------------------------------
 * Step 7 — 스토리 장면 1 · 3 · 4 · 5 (시나리오 초안 SCENARIO-DRAFT.md)
 *
 * 장면 2(늙은 기사)는 영무 님 결정으로 빠졌으므로 1 → 3 → 4 → 5 로 이어집니다.
 * 퀘스트(QUESTS)와 같은 대화창·버튼·보상 규칙을 쓰되, 목표 종류가 조금 다릅니다.
 *   goal.kind 'kill'   그 지역에서 전투 승리 (map · count)
 *   goal.kind 'aura'   오러 고르기 (count 1)
 *   goal.kind 'attend' 입학식 참석 — 수락하는 순간 채워집니다 (count 1)
 *   goal.kind 'relic'  유물(벽화) 조사 — RELICS의 id (count 1)
 * require: 앞 장면 id (그 장면을 마치야 받을 수 있습니다)
 * num: 시나리오에서의 장면 번호 (2번은 삭제됨)
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * 메인 이야기 — 프롤로그 ~ 1장 (2026-11-29)
 *
 * 확정 기준 문서 projects/web-sword-academy/STORY-WORLD-BIBLE-V1.md 를 그대로 따릅니다.
 *   · 만렙 999 · 메인 이야기는 약 Lv.700에서 완결 · 3장(잊혀진 왕국)은 Lv.500 해금
 *   · 프롤로그(Lv.1~4): 초보자의 마을 → 바람의 평원 → 제국. 마신·마왕의 진실은 말하지 않습니다.
 *   · 1장 입학: 입학식 · 입학 시험(교장) · 4대 오러 교관 소개와 오러 훈련 · 비밀의 숲 실습
 *     (폐허의 용 형상 벽화는 복선으로만 — 아무도 그 뜻을 설명하지 않습니다)
 *
 * 장면 하나의 상태 (lib/story-engine.js)
 *   'locked' 미해금 / 'available' 수락 가능 / 'active' 진행 중 / 'ready' 완료 가능 / 'done' 완료
 *   → NPC 머리 위 ! (수락 가능) · ? (완료 가능) · 회색 ? (진행 중)
 *
 *   map        이 장면이 일어나는 지역
 *   npc        이야기를 주고 보고를 받는 사람 (NPCS의 id)
 *   goals      목표 배열 — 하나의 장면이 목표를 여럿 가질 수 있습니다
 *              { kind:'kill', map, count }   그 지역에서 전투 승리
 *              { kind:'talk', npc, count }   그 사람에게 말 걸기
 *              { kind:'visit', map, count }  그 지역에 들어가기
 *              { kind:'aura', count }        오러 고르기(job:select)
 *              { kind:'attend', count }      수락하는 순간 채워짐(입학식 참석)
 *              { kind:'relic', relic, count }유물 조사
 *              { kind:'level', level }       그 레벨 도달
 *   require    먼저 마쳐야 하는 장면 id
 *   minLevel   이 레벨이 되어야 수락할 수 있습니다
 *   next       완료 뒤 화면에 적어 주는 다음 길
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * 메인 이야기 — 프롤로그 ~ 1장 (2026-11-29)
 *
 * 확정 기준 문서 projects/web-sword-academy/STORY-WORLD-BIBLE-V1.md 를 그대로 따릅니다.
 *   · 만렙 999 · 메인 이야기는 약 Lv.700에서 완결 · 3장(잊혀진 왕국)은 Lv.500 해금
 *   · 프롤로그(Lv.1~4): 초보자의 마을 → 바람의 평원 → 제국. 마신·마왕의 진실은 말하지 않습니다.
 *   · 1장 입학: 입학식 · 입학 시험(교장) · 4대 오러 교관 소개와 오러 훈련 · 비밀의 숲 실습
 *     (폐허의 용 형상 벽화는 복선으로만 — 아무도 그 뜻을 설명하지 않습니다)
 *
 * 장면 하나의 상태 (lib/story-engine.js)
 *   'locked' 미해금 / 'available' 수락 가능 / 'active' 진행 중 / 'ready' 완료 가능 / 'done' 완료
 *   → NPC 머리 위 ! (수락 가능) · ? (완료 가능) · 회색 ? (진행 중)
 *
 *   map        이 장면이 일어나는 지역
 *   npc        이야기를 주고 보고를 받는 사람 (NPCS의 id)
 *   goals      목표 배열 — 하나의 장면이 목표를 여럿 가질 수 있습니다
 *              { kind:'kill', map, count }   그 지역에서 전투 승리
 *              { kind:'talk', npc, count }   그 사람에게 말 걸기
 *              { kind:'visit', map, count }  그 지역에 들어가기
 *              { kind:'aura', count }        오러 고르기(job:select)
 *              { kind:'attend', count }      수락하는 순간 채워짐(입학식 참석)
 *              { kind:'relic', relic, count }유물 조사
 *              { kind:'level', level }       그 레벨 도달
 *   require    먼저 마쳐야 하는 장면 id
 *   minLevel   이 레벨이 되어야 수락할 수 있습니다
 *   next       완료 뒤 화면에 적어 주는 다음 길
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * 메인 이야기 — 프롤로그 ~ 1장 (2026-11-29)
 *
 * 확정 기준 문서 projects/web-sword-academy/STORY-WORLD-BIBLE-V1.md 를 그대로 따릅니다.
 *   · 만렙 999 · 메인 이야기는 약 Lv.700에서 완결 · 3장(잊혀진 왕국)은 Lv.500 해금
 *   · 프롤로그(Lv.1~4): 초보자의 마을 → 바람의 평원 → 제국. 마신·마왕의 진실은 말하지 않습니다.
 *   · 1장 입학: 입학식 · 입학 시험(교장) · 4대 오러 교관 소개와 오러 훈련 · 비밀의 숲 실습
 *     (폐허의 용 형상 벽화는 복선으로만 — 아무도 그 뜻을 설명하지 않습니다)
 *
 * 장면 하나의 상태 (lib/story-engine.js)
 *   'locked' 미해금 / 'available' 수락 가능 / 'active' 진행 중 / 'ready' 완료 가능 / 'done' 완료
 *   → NPC 머리 위 ! (수락 가능) · ? (완료 가능) · 회색 ? (진행 중)
 *
 *   map        이 장면이 일어나는 지역
 *   npc        이야기를 주고 보고를 받는 사람 (NPCS의 id)
 *   goals      목표 배열 — 하나의 장면이 목표를 여럿 가질 수 있습니다
 *              { kind:'kill', map, count }   그 지역에서 전투 승리
 *              { kind:'talk', npc, count }   그 사람에게 말 걸기
 *              { kind:'visit', map, count }  그 지역에 들어가기
 *              { kind:'aura', count }        오러 고르기(job:select)
 *              { kind:'attend', count }      수락하는 순간 채워짐(입학식 참석)
 *              { kind:'relic', relic, count }유물 조사
 *              { kind:'level', level }       그 레벨 도달
 *   require    먼저 마쳐야 하는 장면 id
 *   minLevel   이 레벨이 되어야 수락할 수 있습니다
 *   next       완료 뒤 화면에 적어 주는 다음 길
 * ------------------------------------------------------------------ */

const STORY = {
  /* ══════════════ 프롤로그 — 모험의 시작 (Lv.1~4) ══════════════ */
  s1: {
    id: 's1', num: 1, order: 1, chapter: 'prologue', npc: 'elder', map: 'village',
    title: '축제날의 습격',
    scene: '초보자의 마을, 축제날',
    summary: '입학 통지를 받은 날 밤, 늪지에서 흘러든 몬스터가 마을 언저리까지 왔다.',
    goals: [{ kind: 'kill', map: 'village', count: 1, text: '마을로 흘러든 몬스터 처치' }],
    goalText: '마을로 흘러든 몬스터 처치',
    require: [],
    rewardExp: 20,
    where: '초보자의 마을 · 광장 서쪽',
    intro: [
      '축제날이구먼. 광장마다 등불이 걸려서 밤이 와도 밝네.',
      '자네에게 제국 아카데미에서 입학 통지가 왔네. 축제가 끝나면 떠날 채비를 하게.',
      '그런데 늪지 쪽이 심상찮아. 밤이 되면 몬스터가 마을 언저리까지 흘러들어 오네.',
      '검을 한 번 휘둘러 보겠나? 근처에서 한 마리만 쫓아내 주게.'
    ],
    hint: '마을 언저리의 몬스터 구름에 닿아 한 마리를 쫓아내자.',
    readyText: ['정말 쫓아냈구먼. 등불 아래서 검이 제법 어울리네.'],
    doneText: '검을 쥐는 법은 익혔구먼. 이번에는 성문 밖을 보고 오게. 길을 아는 것도 검만큼 중요하네.',
    next: '마을 북문 → 바람의 평원'
  },
  s2: {
    id: 's2', num: 2, order: 2, chapter: 'prologue', npc: 'elder', map: 'village',
    title: '성문 밖으로',
    scene: '초보자의 마을 · 북문',
    summary: '성문을 나서 바람의 평원까지 다녀온다. 이동과 지역 이동을 익히는 첫걸음.',
    goals: [{ kind: 'visit', map: 'plains', count: 1, text: '바람의 평원에 다녀오기' }],
    goalText: '바람의 평원에 다녀오기',
    require: ['s1'],
    minLevel: 2,
    rewardExp: 15,
    where: '초보자의 마을 북문 ↔ 바람의 평원',
    intro: [
      '북문으로 나가면 바람의 평원이 나오네. 성문을 지나면 지역이 바뀌지.',
      '오늘은 싸우지 말고 평원 어귀까지만 다녀오게. 길과 사냥터를 눈에 익혀 두면 좋네.',
      '다녀와서 말을 걸면 다음 이야기를 해 주지.'
    ],
    hint: '북문으로 나가 바람의 평원에 들어갔다가 마을로 돌아오자.',
    readyText: ['평원까지 다녀왔구먼. 길은 어땠나?'],
    doneText: '한 번 걸어 본 길은 다시 잊지 않게 되지. 성문 곁의 경비병이 자네를 찾더군. 말을 걸어 보게.',
    next: '북문 곁의 성문 경비병'
  },
  s3: {
    id: 's3', num: 3, order: 3, chapter: 'prologue', npc: 'guard', map: 'village',
    title: '성문 밖 첫 사냥',
    scene: '초보자의 마을 · 북문',
    summary: '바람의 평원에서 몬스터와 겨룬다. 전투·경험치·레벨업을 익히는 첫 사냥.',
    goals: [{ kind: 'kill', map: 'plains', count: 1, text: '바람의 평원 몬스터 처치' }],
    goalText: '바람의 평원 몬스터 처치',
    require: ['s2'],
    rewardExp: 25,
    where: '바람의 평원 (북문 밖)',
    intro: [
      '길을 익혔다니 잘됐네. 그런데 평원에 몬스터 구름이 자꾸 몰려온다네.',
      '오러는 아카데미에 가서 배우게 될 테니, 지금은 검끝만 믿고 다녀오게.',
      '구름에 닿으면 싸움이 시작되고, 이기면 경험치가 쌓여 레벨이 오른다네.',
      '한 마리만 잡고 돌아오게. 성문지기로서는 그걸로 충분하네.'
    ],
    hint: '북문을 나가 바람의 평원에서 몬스터 구름에 닿아 한 마리를 처치하자.',
    readyText: ['한 마리 잡고 왔구나. 검을 쥐는 법은 이제 익힌 셈일세.'],
    doneText: '이제 혼자서도 평원을 걸을 만하겠어. 평원 동쪽 성문으로 가면 제국 아카데미라네. 입학 통지를 잊지 말고.',
    next: '바람의 평원 동쪽 성문 → 제국 아카데미'
  },

  /* ══════════════ 1장 — 입학 (Lv.4~) ══════════════ */
  s4: {
    id: 's4', num: 4, order: 4, chapter: 'ch1', npc: 'admission', map: 'academy',
    title: '입학, 그리고 선서',
    scene: '제국 아카데미 · 중앙 광장',
    summary: '제국 아카데미 입학식. 선서를 마치고 본관으로 향한다.',
    goals: [{ kind: 'attend', count: 1, text: '입학식에 참석하기' }],
    goalText: '입학식에 참석하기',
    require: ['s3'],
    minLevel: 3,
    rewardExp: 30,
    where: '제국 아카데미 · 중앙 광장',
    intro: [
      '제국 아카데미 입학생인가? 기다리고 있었네.',
      '검을 내려놓고 앞으로 나오게. 오늘부터 자네는 이 아카데미의 학생일세.',
      '따라 하게. — 배운 검으로 약한 이를 지키고, 검을 휘두르기 전에 까닭을 묻는다.',
      '선서를 마쳤으니 입학식은 이것으로 끝일세. 본관 4층의 교장님이 자네를 부르셨네.'
    ],
    hint: '입학 교관 앞에서 선서를 마치자.',
    readyText: ['선서는 잘 마쳤네. 교장님이 본관 4층에서 기다리시네.'],
    doneText: '축하하네, 오늘부터 학생일세. 본관 정문으로 들어가 계단을 따라 4층까지 올라가게.',
    next: '아카데미 광장 북쪽 본관 → 4층 교장'
  },
  s5: {
    id: 's5', num: 5, order: 5, chapter: 'ch1', npc: 'principal', map: 'academy_hall',
    title: '입학 시험',
    scene: '제국 아카데미 본관 · 4층',
    summary: '현시대의 검성인 교장을 처음 만난다. 입학 시험은 훈련장 허수아비 한 번 베기.',
    goals: [{ kind: 'kill', map: 'academy', count: 1, text: '훈련장 허수아비 베어 보기' }],
    goalText: '훈련장 허수아비 베어 보기',
    require: ['s4'],
    minLevel: 4,
    rewardExp: 35,
    where: '제국 아카데미 · 서쪽 훈련장',
    intro: [
      '들어오게. 나는 이 아카데미의 교장이라네.',
      '자네가 마지막 입학생인가. 검을 다루는 눈은 사람을 속이지 않지.',
      '입학 시험은 간단하네. 서쪽 훈련장의 허수아비를 한 번 베어 보게.',
      '허수아비는 아무리 베어도 불평하지 않네. 초심자에게는 그것이 가장 좋은 상대일세.'
    ],
    hint: '본관을 나가 서쪽 훈련장에서 허수아비와 한 번 겨뤄 보자.',
    readyText: ['허수아비를 베고 왔나. 손목에 힘이 들어간 게 보이는군.'],
    doneText: '합격일세. 다음은 교관들을 만나게. 네 오러를 정하는 것은 그분들의 몫이지.',
    next: '본관 홀 1층 → 3층 → 4층, 교관 세 분께 인사 (바람의 교관은 숲에)'
  },
  s6: {
    id: 's6', num: 6, order: 6, chapter: 'ch1', npc: 'principal', map: 'academy_hall',
    title: '네 가지 오러',
    scene: '제국 아카데미 본관 · 4층',
    summary: '4대 오러 교관을 차례로 만나 인사한다. 물 레온 · 바람 진 · 대지 세라피나 · 불 가론.',
    goals: [
      { kind: 'talk', npc: 'leon', count: 1, text: '물의 오러 교관 레온' },
      { kind: 'talk', npc: 'jin', count: 1, text: '바람의 오러 교관 진' },
      { kind: 'talk', npc: 'seraphina', count: 1, text: '대지의 오러 교관 세라피나' },
      { kind: 'talk', npc: 'garon', count: 1, text: '불의 오러 교관 가론' }
    ],
    goalText: '교관 네 분께 인사',
    require: ['s5'],
    rewardExp: 40,
    where: '본관 각 층의 교관실 네 곳',
    intro: [
      '네 분의 교관은 이제 저마다 자기 방에 계시네. 홀 각 층의 아치 문이 그 방으로 통하지.',
      '1층은 물의 오러 교관 레온, 2층은 대지의 오러 교관 세라피나, 3층은 바람의 오러 교관 진, 4층은 불의 오러 교관 가론일세.',
      '문 옆 표찰에 방 이름이 적혀 있으니, 문 앞에서 들어가면 만날 수 있네.',
      '네 분 모두에게 인사를 올리고 오게. 검을 배우기 전에 사람을 아는 것이 먼저일세.'
    ],
    hint: '홀 1층 물 · 2층 대지 · 3층 바람 · 4층 불의 교관실을 차례로 찾아가자.',
    readyText: ['네 분을 다 만났나. 교관들이 자네를 어떻게 보았는지 궁금하군.'],
    doneText: '이제 오러를 정할 때일세. 교관에게 말을 걸면 오러를 고를 수 있네. 한 번 깃든 오러는 언제든 바꿀 수 있지.',
    next: '아무 교관에게나 말을 걸어 오러 고르기'
  },
  s7: {
    id: 's7', num: 7, order: 7, chapter: 'ch1', npc: 'principal', map: 'academy_hall',
    title: '첫 오러',
    scene: '제국 아카데미 본관 · 4층',
    summary: '네 가지 오러 중 하나를 골라 검에 깃들인다.',
    goals: [{ kind: 'aura', count: 1, text: '오러 하나 고르기' }],
    goalText: '오러 하나 고르기',
    require: ['s6'],
    rewardExp: 35,
    where: '제국 아카데미 본관 · 교관 앞',
    intro: [
      '검은 하나지만 오러는 네 가지라네. 불 · 물 · 대지 · 바람.',
      '불은 화상을 남기고, 물은 상대를 느리게 하고, 대지는 몸을 지키고, 바람은 네 발을 빠르게 하지.',
      '한 번 골라 보게. 검에 깃든 힘이 어떤지 직접 겪어 봐야 알 걸세.'
    ],
    hint: '교관에게 말을 걸어 오러를 하나 고르자.',
    readyText: ['오러가 깃들었군. 눈빛이 조금 달라졌네.'],
    doneText: '가론 교관이 오늘 훈련을 맡을 걸세. 4층 불의 오러 교관실에 계시니 문을 두드려 보게.',
    next: '4층 불의 오러 교관실 → 가론'
  },
  s8: {
    id: 's8', num: 8, order: 8, chapter: 'ch1', npc: 'garon', map: 'academy_room_fire',
    title: '오러 훈련',
    scene: '불의 오러 교관실',
    summary: '불의 오러 교관 가론에게 검을 다루는 법을 배운다. 훈련장 허수아비 두 번 베기.',
    goals: [{ kind: 'kill', map: 'academy', count: 2, text: '훈련장 허수아비 베기' }],
    goalText: '훈련장 허수아비 두 번 베기',
    require: ['s7'],
    rewardExp: 45,
    where: '제국 아카데미 · 서쪽 훈련장',
    intro: [
      '불의 오러 교관, 가론이라 하네.',
      '오러가 깃들었다고 검을 휘두르는 법이 저절로 바뀌지는 않네. 몸이 익혀야 하지.',
      '서쪽 훈련장의 허수아비를 두 번 베어 오게. 두 번째에야 네가 무엇을 잘못하는지 보일 걸세.'
    ],
    hint: '서쪽 훈련장에서 허수아비를 두 번 베자.',
    readyText: ['두 번이면 충분하네. 첫 번째는 운이고, 두 번째는 실력이지.'],
    doneText: '오늘 훈련은 여기까지일세. 내일은 비밀의 숲에서 야외 실습이 있네. 동쪽 성문으로 나가면 숲이 나온다네.',
    next: '아카데미 동쪽 성문 → 비밀의 숲'
  },
  s9: {
    id: 's9', num: 9, order: 9, chapter: 'ch1', npc: 'jin', map: 'academy_room_wind',
    title: '비밀의 숲 실습',
    scene: '바람의 오러 교관실 · 비밀의 숲 폐허',
    summary: '바람의 오러 교관 진과 첫 야외 실습. 숲 안쪽 폐허에 남은 벽화를 확인해 온다.',
    goals: [{ kind: 'relic', relic: 'dragon-mural', count: 1, text: '폐허의 벽화 조사' }],
    goalText: '폐허의 벽화 조사',
    require: ['s8'],
    rewardExp: 50,
    where: '비밀의 숲 · 폐허 (숲 안쪽)',
    intro: [
      '바람의 오러 교관, 진이라 하네. 내 방까지 찾아오다니 발이 가볍군.',
      '야외 실습이다. 오늘은 싸우는 날이 아니라 살피는 날일세.',
      '이 숲 안쪽에 폐허가 하나 있고, 거기에 옛 벽화가 남아 있네.',
      '우리 기록에는 그냥 유물로만 적혀 있지. 가서 벽화를 확인하고 돌아오게.',
      '숲에는 야생 몬스터도 있으니 길을 벗어나지 말고.'
    ],
    hint: '숲 안쪽 폐허로 올라가 벽화를 조사하자.',
    readyText: ['확인하고 왔나. 수고했네.'],
    doneText: '폐허 조사는 이걸로 끝일세. 오늘 실습은 여기까지야. 해가 지기 전에 아카데미로 돌아가게.',
    next: '아카데미 본관 4층 → 교장에게 보고'
  },
  s10: {
    id: 's10', num: 10, order: 10, chapter: 'ch1', npc: 'principal', map: 'academy_hall',
    title: '학기의 시작',
    scene: '제국 아카데미 본관 · 4층',
    summary: '숲 실습을 마치고 교장에게 보고한다. 1장의 끝, 그리고 다음 이야기의 예고.',
    goals: [{ kind: 'level', level: 6, count: 1, text: 'Lv.6 달성' }],
    goalText: 'Lv.6 달성',
    require: ['s9'],
    rewardExp: 60,
    where: '제국 아카데미 본관 · 4층',
    intro: [
      '숲에서 돌아왔다지. 벽화 이야기는 나도 들었네.',
      '그 폐허는 아카데미가 세워지기 전부터 거기 있었지. 기록에는 유물이라고만 적혀 있네.',
      '한 가지는 분명하네. 자네는 이제 혼자서도 검을 쓸 줄 아는 학생일세.',
      'Lv.6이 되면 다시 오게. 그때는 교관들이 각자 다른 시험을 낼 걸세.'
    ],
    hint: 'Lv.6을 달성하면 교장님께 돌아오자.',
    readyText: ['Lv.6이라니. 입학한 지 얼마 안 됐는데 제법인걸.'],
    doneText: '1장은 여기까지일세. 다음 이야기는 숲 너머, 그림자 늪지에서 시작될 걸세. — 1장 끝',
    next: '— 1장 끝'
  }
};

/* 장(章) — 확정 기준 문서의 구조 그대로.
 * 3장은 Lv.500에서 열리고, 메인 이야기는 약 Lv.700에서 완결, 만렙은 999입니다.
 * 2장의 해금 레벨은 아직 확정되지 않아 null로 둡니다(임의로 정하지 않습니다). */
const STORY_CHAPTERS = [
  { id: 'prologue', num: 0, name: '프롤로그 — 모험의 시작', level: 1, range: 'Lv.1~4' },
  { id: 'ch1', num: 1, name: '1장 — 입학', level: 4, range: 'Lv.4~' },
  { id: 'ch2', num: 2, name: '2장 — 분열', level: null, range: '추후 확정' },
  { id: 'ch3', num: 3, name: '3장 — 잊혀진 왕국', level: 500, range: 'Lv.500~' },
  { id: 'ch4', num: 4, name: '4장 이후 — 마신과 마왕', level: null, range: '~약 Lv.700 완결' }
];

/* 이야기 전체의 확정 수치 (STORY-WORLD-BIBLE-V1.md) */
const STORY_GOAL = { maxLevel: 999, mainEndLevel: 700, chapter3Level: 500 };

/** 장면 id → 그 장면이 속한 장(章) */
function chapterOfScene(id) {
  const scene = STORY[id];
  if (!scene) return null;
  return STORY_CHAPTERS.find((c) => c.id === scene.chapter) || null;
}

const STORY_ORDER = Object.keys(STORY).sort((a, b) => STORY[a].order - STORY[b].order);

function storySceneOf(id) {
  return STORY[id] || null;
}

/** 그 지역에서 이야기가 진행되는 장면 목록 */
function storyScenesForMap(mapId) {
  return STORY_ORDER.map((id) => STORY[id]).filter((s) => s.map === mapId);
}

/* ------------------------------------------------------------------
 * Step 7 — 조사할 수 있는 유물 (지금은 비밀의 숲 폐허의 벽화 하나)
 * x · y 는 타일 좌표(서버가 거리를 확인합니다). 그림은 textures.js 의 코드 픽셀.
 * ⚠ 2026-11-27 — NPC와 함께 맵에서 뺐습니다. 정의는 보관용으로 남아 있습니다. RELIC_SPAWN 참고.
 * ------------------------------------------------------------------ */

const RELICS = {
  forest: [
    {
      id: 'dragon-mural', map: 'forest', name: '폐허의 벽화', look: 'mural',
      x: 26.0, y: 16.2, r: 2.2,
      pages: [
        '이끼가 낀 폐허의 벽. 무너진 담장 안쪽에 낡은 벽화가 남아 있다.',
        '날개를 펼치고 목을 길게 뺀 짐승의 형상. 머리에는 뾰족한 뿔이 두 개. 오래돼 군데군데 닳아 있다.'
      ],
      // 조사하고 나서 혼자 남는 한 마디 (교관도 퀘스트도 설명하지 않습니다)
      monologue: '이게 뭐지…'
    }
  ],
  /* Step 9 — 장면 6: 진흙 속에 반쯤 잠긴 옛 갑옷. 설명은 담백하게, 떡밥 없음. */
  swamp: [
    {
      id: 'old-armor', map: 'swamp', name: '오래된 갑옷', look: 'armor',
      x: 24.6, y: 24.4, r: 2.0,
      pages: [
        '진흙 속에 반쯤 잠긴 제국식 옛 갑옷이다.',
        '무릎까지 진흙에 박혀 있다. 끌어올리면 무거울 것 같다.'
      ]
    }
  ]
};

/* ------------------------------------------------------------------
 * 2026-11-27 — 맵에서 NPC·조사 유물 잠시 빼기 (영무 님 요청)
 *   "맵에 있는 요소들(NPC들) 일단 다 지워줘 나중에 내가 맵 디자인해서 다시 추가하자"
 *
 * 위의 NPCS · QUESTS · STORY · RELICS 정의는 하나도 지우지 않고 그대로 보관합니다.
 * 다만 게임(브라우저)과 서버가 맵에 세울지 여부를 아래 스위치로 정합니다. 기본값은 꺼짐 →
 * 여덟 지역 어디에도 NPC·유물이 서지 않고, 말 걸기·조사도 받지 않습니다.
 *
 *   NPC_SPAWN · RELIC_SPAWN    false = 맵에 안 세움(지금), true = 보관된 정의대로 다시 세움
 *   SWORD_ARCHIVE env          검증 스크립트가 보관된 정의를 켠 채 서버를 띄울 때만 '1'
 *                              (npm test가 퀘스트·스토리 흐름을 계속 확인할 수 있게)
 *
 * 배치·대사 전체 백업: BACKUP-NPCS-AND-STORY.md (되살리는 법도 그 문서에 있습니다)
 * ------------------------------------------------------------------ */
/* 2026-11-29 — 영무 님 확정: NPC와 조사 유물을 다시 맵에 세웁니다.
 *   2026-11-27에 "나중에 내가 맵 디자인해서 다시 추가하자"로 잠시 빼 두었던 것을,
 *   영무 님이 보내주신 NPC 21명 도트·교관 일러스트와 함께 되살렸습니다.
 *   배치 확인: node tools/npc_place.js */
const NPC_SPAWN = true;
const RELIC_SPAWN = true;
const ARCHIVE_SPAWN = (typeof process !== 'undefined' && process.env && process.env.SWORD_ARCHIVE === '1');
let npcSpawnOn = NPC_SPAWN || ARCHIVE_SPAWN;
let relicSpawnOn = RELIC_SPAWN || ARCHIVE_SPAWN;

/** 검증용 — 보관된 NPC·유물 정의를 이 실행에서만 켜고 끕니다. */
function setNpcSpawn(on) { npcSpawnOn = !!on; return npcSpawnOn; }
function setRelicSpawn(on) { relicSpawnOn = !!on; return relicSpawnOn; }
function npcSpawnEnabled() { return npcSpawnOn; }
function relicSpawnEnabled() { return relicSpawnOn; }

function relicsForMap(mapId) {
  if (!relicSpawnOn) return [];
  return RELICS[mapId] || [];
}

function relicOf(mapId, relicId) {
  return relicsForMap(mapId).find((r) => r.id === relicId) || null;
}

/** 그 지역의 NPC 목록 (맵에 세우는 NPC가 없으면 빈 배열) */
function npcsForMap(mapId) {
  if (!npcSpawnOn) return [];
  return NPCS[mapId] || [];
}

/** 지역 + id로 NPC 하나 찾기 */
function npcOf(mapId, npcId) {
  return npcsForMap(mapId).find((n) => n.id === npcId) || null;
}

/** 그 지역 NPC의 퀘스트 상태 표시('!' 수락 가능 / '?' 완료 가능 / 'progress' 진행 중) */
function questMarksFor(mapId, stateOf) {
  const out = {};
  for (const npc of npcsForMap(mapId)) {
    if (!npc.quests || !npc.quests.length) continue;
    const states = npc.quests.map((id) => stateOf(id));
    if (states.includes('ready')) out[npc.id] = 'ready';
    else if (states.includes('available')) out[npc.id] = 'accept';
    else if (states.includes('active')) out[npc.id] = 'progress';
  }
  return out;
}

const DEFAULT_REGION_KEY = 'village';
const MAP_IDS = Object.keys(REGIONS);

/* ------------------------------------------------------------------
 * 대륙 지도(지도 팝업)에 그릴 지역 자리와 동선
 *   x, y   대륙 지도(제국의 대륙 그림 1672×941) 안에서의 자리 (0~1 · 왼쪽 위가 0,0)
 *          영무 님이 보내 준 지도에 그려진 이름표 자리를 그대로 읽어 적었습니다.
 *   순서   제국 아카데미에서 시작해 난이도 순으로 한 바퀴 도는 동선 (CONTINENT_ROUTE)
 * 지도 팝업은 이 자리에 거점 표시를 찍고, 포털로 이어진 지역끼리 선을 긋습니다.
 * (좌표를 여기 한 곳에 두어 서버·클라이언트·테스트가 같은 지도를 봅니다)
 *
 * 2026-12-01 — 새 대륙 지도(「제국의 대륙 — 다시, 빛이 닿는 곳까지」)의 12개 거점으로 바꿨습니다.
 * 1막·2막 지역(초보자의 마을 … 얼어붙은 고대 유적)은 제국 아카데미에서 이어지는 옛 길로 남아 있고,
 * 이야기 동선(CONTINENT_ROUTE)에는 넣지 않습니다.
 * ------------------------------------------------------------------ */
const CONTINENT_MAP = {
  image: 'assets/continent/imperial-continent.jpg',
  w: 1672,
  h: 941,
  title: '제국의 대륙',
  subtitle: '다시, 빛이 닿는 곳까지'
};

/* 거점 선언 순서 = 동선(CONTINENT_ROUTE) 순서 — 지도에 찍히는 번호가 이 순서입니다. */
const CONTINENT_NODES = {
  glacier_island: { x: 0.667, y: 0.207 },
  academy: { x: 0.506, y: 0.368 },
  moon_forest: { x: 0.321, y: 0.227 },
  lumina_island: { x: 0.158, y: 0.240 },
  yailin_port: { x: 0.112, y: 0.451 },
  magic_plains: { x: 0.308, y: 0.494 },
  sun_desert: { x: 0.239, y: 0.744 },
  forgotten_kingdom: { x: 0.538, y: 0.758 },
  volcano_island: { x: 0.797, y: 0.808 },
  lava_mountains: { x: 0.898, y: 0.541 },
  demon_citadel: { x: 0.809, y: 0.371 },
  dwarf_citadel: { x: 0.650, y: 0.505 }
};

/* 2026-12-01 — 대륙 한 바퀴 동선. 이웃한 두 거점은 실제로 성문으로 이어져 있습니다.
 * (빙하의 섬 → 아카데미 → 달의 숲 → 루미나 섬 → 예일린 항구 → 마법의 평원 → 태양의 사막
 *  → 잊혀진 왕국 → 화산섬 → 용암의 산맥 → 마왕의 성채 → 드워프의 성채) */
const CONTINENT_ROUTE = [
  'glacier_island', 'academy', 'moon_forest', 'lumina_island', 'yailin_port', 'magic_plains',
  'sun_desert', 'forgotten_kingdom', 'volcano_island', 'lava_mountains', 'demon_citadel', 'dwarf_citadel'
];

/** 저장소가 좌표를 자를 때 쓰는 최대 크기 (지역 중 가장 큰 맵) */
const WORLD_LIMIT = MAP_IDS.reduce((acc, k) => ({
  w: Math.max(acc.w, REGIONS[k].world.w),
  h: Math.max(acc.h, REGIONS[k].world.h)
}), { w: 0, h: 0 });

/** 지역 key → 포탈 목록 (없으면 빈 배열) */
function portalsOf(mapId) {
  const r = REGIONS[mapId];
  return r && Array.isArray(r.portals) ? r.portals : [];
}

/** 지역 key → 서버·클라이언트 공용 지역 정보 */
function regionInfo(mapId) {
  const r = REGIONS[mapId] || REGIONS[DEFAULT_REGION_KEY];
  return { key: r.key, name: r.name, stage: r.stage, w: r.world.w, h: r.world.h };
}
const START_SCENE_KEY = REGIONS[DEFAULT_REGION_KEY].sceneKey;

/* ------------------------------------------------------------------
 * Step 4.5 — 계정·캐릭터 규칙 (서버 lib/store와 클라이언트가 같은 값을 봅니다)
 * ------------------------------------------------------------------ */
const ACCOUNT = {
  maxCharacters: 3,        // 계정당 캐릭터 수 (영무 님 지시, 2026-11-26)
  minName: 2,
  maxName: 8,
  usernameMin: 4,
  usernameMax: 12,
  minPassword: 6
};

/* ------------------------------------------------------------------
 * 전투 설정 (Step 2 — 전투 화면 뼈대)
 * 서버(lib/battle-engine.js)와 클라이언트(public/main.js)가 같은 값을 봅니다.
 * 데미지·HP 같은 판정 값은 전부 서버가 정하고, 클라이언트는 받은 값만 그립니다.
 * ------------------------------------------------------------------ */
const BATTLE = {
  playerHp: 60,
  monsterHp: 40,
  playerDamage: [8, 12],      // 때리기 데미지 범위 (레벨 보너스는 여기에 더해집니다)
  monsterDamage: [5, 8],      // 몬스터가 나를 때리는 데미지 범위 (구름별 값이 있으면 그 값)
  playerGaugeMs: 2200,        // 내 행동 게이지가 0 → 가득 차는 시간
  monsterGaugeMs: 3000,       // 몬스터 행동 게이지
  contactPad: 0.55,           // 구름 반경에 더해 접촉으로 보는 여유(타일)
  reenterCooldownMs: 5000,    // 같은 구름 재진입 방지
  cloudRespawnMs: 10000,      // 구름(몬스터) 부활 대기
  /* 2026-11-27 — 필드 자동 회복을 크게 늦췄습니다 (영무 님 지적: "체력바가 너무 빨리 참").
   * 이전 값 3(초당 3)은 최대 HP 60을 20초 만에 다 채워, 맞아도 금방 차서
   * 회복 아이템·쉬는 시간이 의미가 없었습니다. 지금은 초당 0.12 = 약 8초에 1 HP
   * (최대 HP 60 기준 10초에 약 1.2 = 2%). 레벨업 때의 전부 회복은 그대로 둡니다. */
  fieldRegenPerSec: 0.12,
  mapEnterCooldownMs: 1400,   // 성문을 지나온 직후 다시 들어가지 않게 하는 대기
  tickMs: 100,
  actionPerSec: 6,            // 커맨드 연타 제한
  startPer10Sec: 10,          // 전투 진입 시도 제한
  npcTalkRange: 1.9           // 전직 교관과 말을 걸 수 있는 거리(타일)
};

/* ------------------------------------------------------------------
 * Step 3 — 1차 전직 4종 · 오러 검기 · 속성 상성
 * 클라이언트(원형 메뉴·전직 화면·이펙트)와 서버(데미지·상성·상태이상 판정)가
 * 같은 값을 봅니다. 수치를 바꾸면 양쪽이 함께 바뀝니다.
 *
 * 검에 깃드는 네 가지 힘은 '원소'가 아니라 '오러'라고 부릅니다.
 * (불 오러 · 물 오러 · 대지 오러 · 바람 오러 — 영무 님 지시, 2026-11-26)
 * ------------------------------------------------------------------ */

// 상성: 강한 쪽 → 약한 쪽. 불 → 바람 → 대지 → 물 → 불 (한 바퀴 도는 가위바위보)
const ELEMENT_BEATS = { fire: 'wind', wind: 'earth', earth: 'water', water: 'fire' };
const ELEMENT_ORDER = ['fire', 'water', 'earth', 'wind'];

const SKILL = {
  cooldownTurns: 2,           // 검기를 쓴 뒤 내 턴 2번은 다시 쓸 수 없음
  advantageMultiplier: 1.45,  // 상성 유리 (효과가 좋다!)
  weakMultiplier: 0.75,       // 상성 불리
  burn: { turns: 2, damage: 3 },        // 화상: 몬스터 턴마다 3 피해, 2턴
  slow: { turns: 2, rate: 0.55 },       // 둔화: 몬스터 게이지 55% 속도, 2턴
  guard: { turns: 2, reduction: 0.4 },  // 방어 태세: 받는 피해 40% 감소, 2턴
  haste: { gauge: 0.4 }                 // 신속: 내 다음 게이지 40% 즉시 충전
};

const ELEMENTS = {
  fire: {
    key: 'fire', name: '불', aura: '불 오러', className: '불의 검사',
    skill: { name: '화염 검기', icon: '火', damage: [14, 18], note: '화상 2턴', effect: 'burn' },
    effectText: '화상 2턴 · 턴마다 3 피해',
    color: '#ff7a3d', mid: '#d1502a', light: '#ffd28a', dark: '#5a1d0c', badge: '#c2421f'
  },
  water: {
    key: 'water', name: '물', aura: '물 오러', className: '물의 검사',
    skill: { name: '빙결 검기', icon: '水', damage: [11, 14], note: '둔화 2턴', effect: 'slow' },
    effectText: '둔화 2턴 · 적 게이지 45% 느려짐',
    color: '#5fc8f0', mid: '#2f86c9', light: '#d3f4ff', dark: '#123c5a', badge: '#2f86c9'
  },
  earth: {
    key: 'earth', name: '대지', aura: '대지 오러', className: '대지의 검사',
    skill: { name: '대지 검기', icon: '土', damage: [12, 16], note: '방어 2턴', effect: 'guard' },
    effectText: '방어 태세 2턴 · 받는 피해 40% 감소',
    color: '#c9a26a', mid: '#96703f', light: '#f2e0b6', dark: '#40301a', badge: '#8f6a37'
  },
  wind: {
    key: 'wind', name: '바람', aura: '바람 오러', className: '바람의 검사',
    skill: { name: '질풍 검기', icon: '風', damage: [10, 14], note: '신속', effect: 'haste' },
    effectText: '신속 · 내 게이지 40% 즉시 충전',
    color: '#8fe3b0', mid: '#3f9a72', light: '#e0fff1', dark: '#14402f', badge: '#2f8a63'
  }
};

/* ------------------------------------------------------------------
 * 2026-12-01 — 스킬 15슬롯 · 스킬 목록 · 아이템 · 상점 · 아카데미 입학 문
 *
 * 영무 님 피드백(2026-12-01) 1번·5번·6번·7번·15번을 위한 값입니다.
 *   · 배운 스킬은 15칸(SKILL_SLOTS)까지만 장착하고, 전투의 `스킬` 단추에서
 *     장착한 스킬을 골라 씁니다. 장착/해제는 기술 창(S)에서 합니다.
 *   · 오러마다 4단계 검기(기본 → 강타 → 쌍격 → 비검)가 레벨에 따라 열리고,
 *     오러와 상관없이 배우는 공통 검술 3가지가 있습니다.
 *   · 상점 NPC는 골드로 회복 아이템을 팝니다. 골드는 몬스터를 이기면 쌓입니다.
 * ------------------------------------------------------------------ */

const SKILL_SLOTS = 15;              // 장착할 수 있는 스킬 수 (영무 님 스케치)

/* 오러별 검기 이름 앞에 붙는 말 */
const SKILL_PREFIX = { fire: '화염', water: '빙결', earth: '대지', wind: '질풍' };

/* 검기 4단계 — 배우는 레벨과 피해 배수 · 쿨다운(내 턴) */
const SKILL_TIERS = [
  { key: 'basic', label: '검기', unlockLevel: 1, mult: 1.0, cd: 2, hits: 1 },
  { key: 'heavy', label: '강타', unlockLevel: 4, mult: 1.6, cd: 3, hits: 1 },
  { key: 'twin', label: '쌍격', unlockLevel: 8, mult: 0.62, cd: 3, hits: 2 },
  { key: 'finale', label: '비검', unlockLevel: 12, mult: 2.4, cd: 4, hits: 1 }
];

/* 오러와 상관없이 배우는 공통 검술 — 방어 · 신속 · 회복 */
const COMMON_SKILLS = [
  { id: 'common-guard', name: '철벽 자세', icon: '盾', unlockLevel: 2, damage: [2, 4], cd: 3,
    effect: 'guard', note: '방어 2턴', effectText: '방어 태세 2턴 · 받는 피해 40% 감소' },
  { id: 'common-focus', name: '집중', icon: '集', unlockLevel: 3, damage: [3, 5], cd: 3,
    effect: 'haste', note: '신속', effectText: '신속 · 내 게이지 40% 즉시 충전' },
  { id: 'common-heal', name: '응급 치료', icon: '治', unlockLevel: 6, damage: [0, 0], cd: 4,
    effect: 'heal', healPct: 0.3, note: 'HP 30% 회복', effectText: '최대 HP의 30%를 회복' }
];

/** 스킬 하나를 찾는 표 — 서버·브라우저가 같은 값을 봅니다. */
const SKILLS = {};
for (const key of ELEMENT_ORDER) {
  const el = ELEMENTS[key];
  for (const tier of SKILL_TIERS) {
    const id = key + '-' + tier.key;
    SKILLS[id] = {
      id,
      element: key,
      tier: tier.key,
      unlockLevel: tier.unlockLevel,
      name: tier.key === 'basic' ? el.skill.name : SKILL_PREFIX[key] + ' ' + tier.label,
      icon: el.skill.icon,
      damage: [
        Math.max(1, Math.round(el.skill.damage[0] * tier.mult)),
        Math.max(1, Math.round(el.skill.damage[1] * tier.mult))
      ],
      hits: tier.hits,
      cd: tier.cd,
      effect: el.skill.effect,
      note: el.skill.note,
      effectText: el.effectText
    };
  }
}
for (const s of COMMON_SKILLS) {
  SKILLS[s.id] = Object.assign({ element: null, tier: 'common', hits: 1 }, s);
}

/** 오러 하나의 기본 검기 id (전투의 `마법` 단추 = 이 스킬) */
function basicSkillId(element) {
  return element && ELEMENTS[element] ? element + '-basic' : null;
}

/** 이 오러로 배울 수 있는 스킬 전부 (오러 없으면 공통 검술만) */
function skillsFor(element) {
  const out = COMMON_SKILLS.map((s) => SKILLS[s.id]);
  if (element && ELEMENTS[element]) {
    for (const tier of SKILL_TIERS) out.push(SKILLS[element + '-' + tier.key]);
  }
  return out.sort((a, b) => a.unlockLevel - b.unlockLevel || a.name.localeCompare(b.name, 'ko'));
}

/** 레벨까지 배운 스킬 — 지금 쓸 수 있는 것 */
function knownSkills(element, level) {
  const lv = clampLevel(level);
  return skillsFor(element).filter((s) => s.unlockLevel <= lv);
}

/** 장착 목록에서 실제로 지금 쓸 수 있는 스킬만 (서버 판정과 같은 규칙) */
function equippedSkills(element, level, equipped) {
  const known = new Set(knownSkills(element, level).map((s) => s.id));
  const list = [];
  for (const id of (Array.isArray(equipped) ? equipped : [])) {
    if (!known.has(id) || list.includes(id)) continue;
    list.push(id);
    if (list.length >= SKILL_SLOTS) break;
  }
  return list;
}

/* ── 아이템 · 상점 ──
 * 회복 아이템만 둡니다(포션 · 빵). 가격은 골드, heal은 회복량입니다. */
const ITEMS = {
  'potion-s': { id: 'potion-s', name: '작은 회복 물약', icon: '🧪', price: 40, heal: 30, note: 'HP 30 회복' },
  'potion-m': { id: 'potion-m', name: '회복 물약', icon: '⚗', price: 100, heal: 70, note: 'HP 70 회복' },
  'potion-l': { id: 'potion-l', name: '큰 회복 물약', icon: '🍶', price: 220, heal: 150, note: 'HP 150 회복' },
  'bread': { id: 'bread', name: '말린 빵', icon: '🍞', price: 12, heal: 12, note: 'HP 12 회복' }
};
const ITEM_SLOTS = 24;                     // 아이템 창의 칸 수
const START_GOLD = 200;                   // 새 캐릭터가 들고 시작하는 골드
const START_INVENTORY = { 'potion-s': 2, 'bread': 1 };
const GOLD_PER_EXP = 0.6;                 // 이긴 몬스터의 경험치 → 골드

/** 상점마다 파는 물건 (NPC 정의의 shop 배열이 우선) */
const SHOP_STOCK = {
  village: ['bread', 'potion-s', 'potion-m'],
  academy: ['bread', 'potion-s', 'potion-m', 'potion-l'],
  yailin_port: ['potion-s', 'potion-m', 'potion-l'],
  dwarf_citadel: ['potion-m', 'potion-l']
};

/* ── 아카데미 입학 문 (피드백 15번) ──
 * 초보자의 마을 촌장의 첫 이야기(s1 「축제날의 습격」)를 시작하지 않은 캐릭터는
 * 바람의 평원 → 제국 아카데미 성문을 지날 수 없습니다. */
const ACADEMY_GATE = { from: 'plains', to: 'academy', needStory: 's1' };

/**
 * 이 성문을 지나갈 수 없는 까닭 (없으면 ''). 서버 map:enter와 브라우저가 함께 봅니다.
 * story = { active:{}, done:{} }
 */
function portalBlockReason(fromMap, toMap, story) {
  if (fromMap !== ACADEMY_GATE.from || toMap !== ACADEMY_GATE.to) return '';
  const st = story && typeof story === 'object' ? story : {};
  const need = ACADEMY_GATE.needStory;
  const started = !!(st.active && st.active[need]) || !!(st.done && st.done[need]);
  if (started) return '';
  return '성문지기: 촌장님의 부탁을 받기 전에는 아카데미로 들일 수 없다네. 마을 촌장님께 먼저 말을 걸어 보게.';
}

/** 공격 오러 → 수비 오러 상성 배율 */
function elementMultiplier(attacker, defender) {
  if (!attacker || !defender || !ELEMENTS[attacker] || !ELEMENTS[defender]) {
    return { mult: 1, relation: 'normal' };
  }
  if (ELEMENT_BEATS[attacker] === defender) return { mult: SKILL.advantageMultiplier, relation: 'good' };
  if (ELEMENT_BEATS[defender] === attacker) return { mult: SKILL.weakMultiplier, relation: 'weak' };
  return { mult: 1, relation: 'normal' };
}

/** 오러 → 유리한 오러 / 불리한 오러 (전직 화면 안내용) */
function elementMatchup(key) {
  const good = ELEMENT_BEATS[key] || null;
  const weak = ELEMENT_ORDER.find((k) => ELEMENT_BEATS[k] === key) || null;
  return { good, weak };
}

/* ------------------------------------------------------------------
 * Step 5 — 경험치(EXP) · 레벨 · 스탯 성장
 *
 * 서버(판정·저장)와 브라우저(HUD·카드)가 같은 표를 봅니다.
 *   필요 경험치 maxExp(Lv.n) = baseExp + (n-1) × stepExp
 *   최대 HP       = playerHp + (n-1) × hpPerLevel
 *   때리기 보너스  = (n-1) × atkPerLevel      (기본 8~12 에 더해짐)
 *   검기 보너스    = (n-1) × skillPerLevel    (검기 피해에 더해짐)
 * ------------------------------------------------------------------ */
const LEVEL = {
  /* 2026-11-29 — 확정 기준 문서(STORY-WORLD-BIBLE-V1.md): 만렙 999.
   * 메인 이야기는 약 Lv.700에서 완결되고, 3장은 Lv.500에서 열립니다(STORY_GOAL 참고).
   * 경험치 곡선(baseExp 20 + 레벨당 12)은 그대로입니다. */
  max: 999,
  baseExp: 20,          // Lv.1 → Lv.2 에 필요한 경험치
  stepExp: 12,          // 레벨마다 늘어나는 필요 경험치
  hpPerLevel: 8,        // 레벨당 최대 HP
  atkPerLevel: 1,       // 레벨당 기본 공격(때리기) 보너스
  skillPerLevel: 2      // 레벨당 오러 검기 보너스
};

function clampLevel(level) {
  const n = Math.floor(Number(level));
  if (!Number.isFinite(n)) return 1;
  return Math.min(LEVEL.max, Math.max(1, n));
}

/** 이 레벨에서 다음 레벨로 가는 데 필요한 경험치 */
function maxExpFor(level) {
  return LEVEL.baseExp + (clampLevel(level) - 1) * LEVEL.stepExp;
}

/** 레벨 → 최대 HP · 공격 보너스 · 검기 보너스 */
function levelStats(level) {
  const lv = clampLevel(level);
  const bonus = lv - 1;
  return {
    level: lv,
    maxHp: BATTLE.playerHp + bonus * LEVEL.hpPerLevel,
    atkBonus: bonus * LEVEL.atkPerLevel,
    skillBonus: bonus * LEVEL.skillPerLevel,
    maxExp: maxExpFor(lv)
  };
}

/**
 * 경험치 획득 — 여러 레벨이 한 번에 오를 수도 있습니다.
 * 반환: { level, exp, maxExp, gained, levelUps(오른 레벨 배열), leveled }
 */
function addExp(level, exp, gain) {
  let lv = clampLevel(level);
  let e = Math.max(0, Math.floor(Number(exp) || 0)) + Math.max(0, Math.floor(Number(gain) || 0));
  const levelUps = [];
  while (lv < LEVEL.max && e >= maxExpFor(lv)) {
    e -= maxExpFor(lv);
    lv += 1;
    levelUps.push(lv);
  }
  if (lv >= LEVEL.max) e = Math.min(e, maxExpFor(lv));   // 만렙에서는 경험치가 넘치지 않음
  return { level: lv, exp: e, maxExp: maxExpFor(lv), levelUps, leveled: levelUps.length > 0 };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONTINENT, CONTINENT_MAP, REGIONS, DEFAULT_REGION_KEY, START_SCENE_KEY, BATTLE, ACCOUNT,
    MAP_IDS, WORLD_LIMIT, portalsOf, regionInfo,
    CONTINENT_NODES, CONTINENT_ROUTE,
    ELEMENTS, ELEMENT_ORDER, ELEMENT_BEATS, SKILL, LEVEL,
    SKILL_SLOTS, SKILLS, COMMON_SKILLS, SKILL_TIERS, basicSkillId, skillsFromCatalog: skillsFor,
    skillsFor, knownSkills, equippedSkills,
    ITEMS, ITEM_SLOTS, START_GOLD, START_INVENTORY, GOLD_PER_EXP, SHOP_STOCK,
    ACADEMY_GATE, portalBlockReason,
    NPCS, QUESTS, QUEST_ORDER, npcsForMap, npcOf, questMarksFor,
    NPC_SPAWN, RELIC_SPAWN, setNpcSpawn, setRelicSpawn, npcSpawnEnabled, relicSpawnEnabled,
    STORY, STORY_ORDER, storySceneOf, storyScenesForMap, RELICS, relicsForMap, relicOf,
    STORY_CHAPTERS, STORY_GOAL, chapterOfScene,
    elementMultiplier, elementMatchup,
    clampLevel, maxExpFor, levelStats, addExp
  };
}
