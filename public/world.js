'use strict';

/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — 지역(맵) 지도 생성
 * 쿼터뷰(2.5D) 다이아몬드 타일 맵. 모든 그림이 코드로 생성되어 이미지 파일이 필요 없습니다.
 * 좌표계: (tx, ty) 타일 단위 실수 좌표. 타일 (tx, ty)의 중심은 view.center().
 *
 * Step 5 — 지역이 둘이 되면서 지형 규칙을 설정으로 뺐습니다.
 *   plaza      광장(돌바닥)       roads   곧은 길(사각형)
 *   lanes      바람길(굽이치는 길)  rocks   바위(막는 지형)
 *   pond(s)    연못·늪지 웅덩이   trees   테두리 숲 · 숲 덩어리
 *   palette    지역별 색(풀·흙)   gate    성문 그림 자리
 *   ground     바닥 결·틴트(Step 9)  props  장식 오브젝트(Step 9)
 *
 * Step 9 — 2막 네 지역(늪지·협곡·서리 봉우리·얼어붙은 유적)을 위해 늘어난 설정:
 *   ponds: [{x,y,r}]        웅덩이 여러 개 (pond 는 옛 설정과의 호환용)
 *   rocks[].sparse          0~1 — 바위 지대의 안쪽 타일 그림을 솎아 냅니다(협곡 벽)
 *   rockKeepsPath: true     바위가 길(흙바닥)을 덮지 않습니다(협곡 통로)
 *   trees.variants: [0,1,2] 나무 그림 고르기 (0 활엽수 · 1 측백 · 2 전나무)
 *   ground: { grass, path, water, mul, wash }  바닥 결 패치·색조(서리·늪기운)
 *
 * Step 10 — 초보자의 마을을 성곽 도시로 다시 지으면서 늘어난 설정:
 *   plazaCross: false       광장에서 십자로 뻗던 기본 길을 그리지 않습니다(마을은 pavings 로 직접)
 *   pavings: [{x,y,r} | {pts,w}]   돌바닥 원 · 돌길(폴리라인)
 *   plots: [{x0,y0,x1,y1}]  밭 — 흙바닥 + 이랑(밭고랑)
 *   streams: [{pts,w}]      강물(폴리라인) — 막히는 물
 *   bridges: [{x0,y0,x1,y1}] 다리 — 강 위를 걸을 수 있게 흙바닥으로 바꿉니다
 *   walls: [{pts,w}]        성벽 — 막히는 성벽 타일(TILE.WALL)과 그림 조각(wallPieces)
 *   wallGaps: [{x,y,r}]     성문 자리 — 성벽을 비웁니다
 *   blockers: [{x,y,w,h}]   보이지 않게 막는 자리(분수대처럼 그림만 있는 것)
 *   starPaving: [{x,y,r}]   별 문양 돌바닥(수련단·광장 바닥)
 * ------------------------------------------------------------------ */

const TW = 64;   // 타일 화면 너비(px)
const TH = 32;   // 타일 화면 높이(px)

const TILE = { GRASS: 0, PATH: 1, STONE: 2, WATER: 3, BUILD: 4, TREE: 5, ROCK: 6, WALL: 7 };
const BLOCKED = { 3: true, 4: true, 5: true, 6: true, 7: true };   // WATER, BUILD, TREE, ROCK, WALL

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 점 → 선분 거리 (바람길을 타일 위에 그릴 때) */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
}

/**
 * 본관 계단 — 모듈형 두 오름판 + 층계참의 칸 사각형.
 * 굽기(bakeHallScene)와 보행·충돌이 **같은 값**을 쓰도록 여기서 한 번만 계산합니다.
 *
 * 설계(2026-11-30 (3)):
 *   · 오름판 하나는 층 높이의 절반만 오릅니다(아래층 → 층계참 → 위층).
 *     그림(hall2_stairs_long)의 발치~꼭대기 비율이 그대로 살아 있어 픽셀이 뭉개지지 않습니다.
 *   · A 판은 x 가 줄수록(x−) 오르고, B 판은 y 가 줄수록(y−) 올라 ㄱ자로 꺾입니다.
 *     두 판을 나란히 겹쳐 세우므로 계단실이 8~11칸 폭 안에 들어옵니다.
 *   · 꼭대기는 위층 앞자락(sTop)에, 발치는 아래층 바닥(sTop + 2L + W)에 정확히 닿습니다.
 *
 *   stairL  오름판의 달리기(칸, x/y 방향)  stairW  오름판의 폭(칸)
 *   parts   { kind, axis, x0,x1,y0,y1, e0,e1, flip } — axis 'x'|'y' 이면 그 축이 줄수록 상승
 */
function hallStairParts(hall) {
  const E = hall.elev || 128;
  const L = hall.stairL || 3.6;
  const Wd = hall.stairW || 2.4;
  const out = [];
  for (const st of hall.stairs || []) {
    if (st.sTop == null || st.kLow == null) continue;
    const eLow = ((st.kLow || 1) - 1) * E;
    const eHigh = ((st.kHigh || 1) - 1) * E;
    const rise = (eHigh - eLow) / 2;
    /* ㄱ자 계단: A(x− 오름) → 참(정사각) → B(y− 오름). 세 판이 **겹치지 않고 변으로만** 붙습니다.
     *   xa + ya = sTop + L + W/2 → B 판 꼭대기(가장 작은 s)가 위층 앞자락에 걸칩니다
     *   xa − ya = d + 2W       → 계단실 왼쪽 끝이 홀 왼쪽(d)에 붙습니다 */
    const sxy = st.sTop + L + Wd / 2;
    const dxy = (st.d != null ? st.d : -21) + 2 * Wd;
    const xa = (sxy + dxy) / 2;
    const ya = (sxy - dxy) / 2;
    const A = { kind: 'flight', axis: 'x', x0: xa, x1: xa + L, y0: ya, y1: ya + Wd, e0: eLow, e1: eLow + rise, flip: false };
    const M = { kind: 'land', x0: xa - Wd, x1: xa, y0: ya, y1: ya + Wd, e0: eLow + rise, e1: eLow + rise, flip: false };
    const B = { kind: 'flight', axis: 'y', x0: xa - Wd, x1: xa, y0: ya - L, y1: ya, e0: eLow + rise, e1: eHigh, flip: true };
    /* 꼭대기 어귀 — 위층 난간 틈과 바닥 참이 이 자리에 놓입니다 */
    const dTop = (B.x0 + B.x1) / 2 - B.y0;
    out.push({
      kLow: st.kLow, kHigh: st.kHigh, eLow, eHigh, rise,
      sTop: st.sTop, sFoot: st.sTop + 2 * L + 1.5 * Wd,
      d0: st.d != null ? st.d : -21, d1: (st.d != null ? st.d : -21) + 2 * (L + Wd),
      dTop,
      /* 계단실 전체(난간·바닥 참 포함)를 감싸는 칸 사각형 */
      box: { x0: xa - Wd, x1: xa + L, y0: ya - L, y1: ya + Wd },
      parts: [A, M, B], A, M, B
    });
  }
  return out;
}

/**
 * 지역 하나의 타일 지도와 화면 좌표 변환을 만듭니다.
 * 지역이 늘어나도 이 함수를 지역 설정만 바꿔 다시 부르면 됩니다.
 */
function buildWorld(region) {
  const cfg = region.world;
  const W = cfg.w;
  const H = cfg.h;
  const rng = mulberry32(cfg.seed);
  const grid = new Uint8Array(W * H);   // 0 = GRASS

  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const at = (x, y) => y * W + x;
  const get = (x, y) => (inside(x, y) ? grid[at(x, y)] : TILE.BUILD);
  const set = (x, y, c) => { if (inside(x, y)) grid[at(x, y)] = c; };

  const plaza = cfg.plaza || null;

  // 1) 중앙 광장
  if (plaza) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - plaza.x;
        const dy = y + 0.5 - plaza.y;
        if (dx * dx + dy * dy <= plaza.r * plaza.r) set(x, y, TILE.STONE);
      }
    }

    // 2) 광장에서 뻗는 길 (Step 10 — plazaCross: false 이면 그리지 않습니다)
    if (cfg.plazaCross !== false) {
      for (let y = 0; y < H; y++) {
        for (let x = Math.round(plaza.x) - 2; x <= Math.round(plaza.x) + 1; x++) {
          if (get(x, y) === TILE.GRASS) set(x, y, TILE.PATH);
        }
      }
      for (let x = 0; x < W; x++) {
        for (let y = Math.round(plaza.y) - 1; y <= Math.round(plaza.y); y++) {
          if (get(x, y) === TILE.GRASS) set(x, y, TILE.PATH);
        }
      }
    }
  }

  // 3) 연못 · 늪지 웅덩이 (Step 9 — 여러 개)
  const ponds = [];
  if (cfg.pond) ponds.push(cfg.pond);
  for (const p of cfg.ponds || []) ponds.push(p);
  for (const p of ponds) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - p.x;
        const dy = y + 0.5 - p.y;
        if (Math.sqrt(dx * dx + dy * dy) <= p.r && get(x, y) === TILE.GRASS) set(x, y, TILE.WATER);
      }
    }
  }

  // 4) 곧은 길 (성문으로 이어지는 길 등)
  for (const r of cfg.roads || []) {
    for (let y = r.y0; y < r.y1; y++) {
      for (let x = r.x0; x < r.x1; x++) {
        if (get(x, y) === TILE.GRASS) set(x, y, TILE.PATH);
      }
    }
  }

  // 5) 바람길 — 점들을 잇는 굽이치는 길 (반폭 w/2 타일)
  for (const lane of cfg.lanes || []) {
    const pts = lane.pts || [];
    const half = (lane.w || 2) / 2;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (get(x, y) !== TILE.GRASS) continue;
        const cx = x + 0.5;
        const cy = y + 0.5;
        for (let i = 1; i < pts.length; i++) {
          const d = segDist(cx, cy, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
          if (d <= half) { set(x, y, TILE.PATH); break; }
        }
      }
    }
  }

  // 5-1) 돌마당 (Step 7 — 아카데미 훈련장): 풀밭 위에 돌바닥을 깝니다
  for (const s of cfg.stones || []) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - s.x;
        const dy = y + 0.5 - s.y;
        if (Math.sqrt(dx * dx + dy * dy) <= s.r && get(x, y) === TILE.GRASS) set(x, y, TILE.STONE);
      }
    }
  }

  /* 5-2) Step 10 — 성곽 도시의 바닥: 돌길·돌마당(pavings) · 밭(plots) · 강(streams) · 다리(bridges)
   * 폴리라인은 반폭(half) 안쪽 타일을 칠합니다. */
  const paintLine = (pts, half, code) => {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const cx = x + 0.5;
        const cy = y + 0.5;
        for (let i = 1; i < pts.length; i++) {
          if (segDist(cx, cy, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= half) {
            set(x, y, code);
            break;
          }
        }
      }
    }
  };
  for (const p of cfg.pavings || []) {
    if (Array.isArray(p.pts)) paintLine(p.pts, (p.w || 3) / 2, TILE.STONE);
    else {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= p.r) set(x, y, TILE.STONE);
        }
      }
    }
  }
  // 밭 — 풀밭만 흙으로 바꿉니다(이미 깔린 돌길은 그대로)
  for (const f of cfg.plots || []) {
    for (let y = Math.floor(f.y0); y < Math.ceil(f.y1); y++) {
      for (let x = Math.floor(f.x0); x < Math.ceil(f.x1); x++) {
        if (get(x, y) === TILE.GRASS) set(x, y, TILE.PATH);
      }
    }
  }
  for (const s of cfg.streams || []) paintLine(s.pts || [], (s.w || 3) / 2, TILE.WATER);
  for (const b of cfg.bridges || []) {
    for (let y = Math.floor(b.y0); y < Math.ceil(b.y1); y++) {
      for (let x = Math.floor(b.x0); x < Math.ceil(b.x1); x++) {
        if (get(x, y) === TILE.WATER) set(x, y, TILE.PATH);
      }
    }
  }

  // 6) 바위 — 걸어갈 수 없는 지형
  // Step 9 — 협곡의 바위 벽은 넓게 깔리므로, 안쪽 타일 그림은 솎아 내고(sparse)
  //          길 위로는 바위가 올라오지 않게(rockKeepsPath) 할 수 있습니다.
  const rocks = [];
  const keepPath = cfg.rockKeepsPath === true;
  for (const r of cfg.rocks || []) {
    const sparse = Number(r.sparse) || 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = Math.hypot(x + 0.5 - r.x, y + 0.5 - r.y);
        if (d > r.r) continue;
        const here = get(x, y);
        if (here === TILE.BUILD || here === TILE.WATER) continue;
        if (keepPath && (here === TILE.PATH || here === TILE.STONE)) continue;
        set(x, y, TILE.ROCK);
        const edge = d > r.r - 1.4;
        // 솎아 낸 바위 지대: 가장자리 + 일부 안쪽 타일만 그림을 세웁니다(수백 장 방지)
        // 가장자리 바위는 조금 크게 그려 벽처럼 보이게 합니다.
        if (sparse > 0 && !edge && rng() > sparse) continue;
        const size = sparse > 0 && edge ? 1.1 + rng() * 0.4 : 0.9 + rng() * 0.25;
        rocks.push({ x, y, v: r.v != null ? r.v : Math.floor(rng() * 3), s: size, edge });
      }
    }
  }

  // 7) 건물
  const buildings = cfg.buildings || [];
  for (const b of buildings) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) set(x, y, TILE.BUILD);
    }
  }
  // 건물 앞 계단
  if (cfg.steps) {
    const s = cfg.steps;
    for (let x = s.x0; x <= s.x1; x++) set(x, s.y, TILE.STONE);
  }

  /* 7-1) Step 10 — 성벽: 폴리라인을 따라 성벽 타일을 세우고, 그림 조각 목록을 만듭니다.
   * wallGaps(성문 자리)는 비워 둡니다. 물 위에는 세우지 않습니다. */
  const wallSet = new Set();
  if (Array.isArray(cfg.walls) && cfg.walls.length) {
    const gaps = Array.isArray(cfg.wallGaps) ? cfg.wallGaps : [];
    const inGap = (x, y) => gaps.some((g) => Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y) <= (g.r || 2));
    for (const wall of cfg.walls) {
      const pts = wall.pts || [];
      const half = Math.max(0.55, (wall.w || 1) / 2);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (inGap(x, y)) continue;
          const cx = x + 0.5;
          const cy = y + 0.5;
          let hit = false;
          for (let i = 1; i < pts.length && !hit; i++) {
            if (segDist(cx, cy, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= half) hit = true;
          }
          if (!hit || get(x, y) === TILE.WATER) continue;
          set(x, y, TILE.WALL);
          wallSet.add(y * W + x);
        }
      }
    }
  }
  const wallPieces = [];
  for (const idx of wallSet) {
    const x = idx % W;
    const y = Math.floor(idx / W);
    const xRun = get(x - 1, y) === TILE.WALL || get(x + 1, y) === TILE.WALL;
    const yRun = get(x, y - 1) === TILE.WALL || get(x, y + 1) === TILE.WALL;
    wallPieces.push({ x, y, v: (xRun ? 1 : 0) | (yRun ? 2 : 0) });
  }
  wallPieces.sort((a, b) => (a.y - b.y) || (a.x - b.x));

  // 7-2) 보이지 않는 막힘 (분수대·샘터처럼 그림만 있고 발은 못 디디는 자리)
  for (const b of cfg.blockers || []) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) set(x, y, TILE.BUILD);
    }
  }

  /* 7-3) 2026-11-29 — 계단식 홀(제국 아카데미 본관)
   * 한 방 안에 4개 층 테라스가 계단으로 이어집니다. 격자는 평면이지만, 층마다
   * 화면 y를 elev 만큼 들어 올려(아래 view.center 참고) 그림이 층층이 쌓여 보입니다.
   *   hall.floors []  { k, s0, s1, ... }   s = x + y  (작을수록 화면 위 = 안쪽)
   *   hall.stairs []  { s0, s1, lowD, highD, lowK, highK }  계단(왼쪽 d 구간)
   * 바닥은 STONE, 난간·빈 터는 BUILD(막힘)입니다. */
  const hall = cfg.hall || null;
  const stairParts = hall ? hallStairParts(hall) : [];
  if (hall) {
    for (let i = 0; i < grid.length; i++) grid[i] = TILE.BUILD;
    const half = hall.half || 20;
    const floors = hall.floors || [];
    const gapW = (hall.stairW || 2.7) / 2 + 0.3;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const s = x + y;
        const d = x - y;
        if (Math.abs(d) > half) continue;
        let walk = false;
        for (const f of floors) {
          if (s < f.s0 || s >= f.s1) continue;
          walk = true;
          // 앞쪽 난간 줄 — 계단이 올라와 닿는 자리만 엽니다
          if (f.rail === s && Array.isArray(f.open)) {
            walk = f.open.some((o) => Math.abs(d - o) <= gapW);
          }
          break;
        }
        if (walk) set(x, y, TILE.STONE);
      }
    }
    /* 계단실(2026-11-30 (3)) — 오름판·층계참 칸만 걷습니다. 계단실 안의 나머지
     * (난간 밖·계단 옆 빈 틈)는 막혀 있어 계단 밖으로 떨어지지 않습니다. */
    for (const st of stairParts) {
      const b = st.box;
      for (let y = Math.floor(b.y0); y < Math.ceil(b.y1); y++) {
        for (let x = Math.floor(b.x0); x < Math.ceil(b.x1); x++) {
          if (inside(x, y)) set(x, y, TILE.BUILD);
        }
      }
      for (const p of st.parts) {
        for (let y = Math.floor(p.y0); y < Math.ceil(p.y1); y++) {
          for (let x = Math.floor(p.x0); x < Math.ceil(p.x1); x++) {
            if (inside(x, y)) set(x, y, TILE.STONE);
          }
        }
      }
    }
  }

  // 8) 나무 (테두리 숲 + 숲 덩어리) — 길·바위·물 위에는 서지 않습니다
  const trees = [];
  const plant = (x, y) => {
    if (!inside(x, y) || get(x, y) !== TILE.GRASS) return;
    if (inClearing(x, y)) return;
    set(x, y, TILE.TREE);
    trees.push({ x, y, v: pickTree(), s: 0.85 + rng() * 0.3 });
  };

  const treeCfg = cfg.trees || {};
  // Step 9 — 지역별 나무 그림 고르기 (서리 봉우리는 전나무 위주 등)
  const treeVariants = Array.isArray(treeCfg.variants) && treeCfg.variants.length
    ? treeCfg.variants
    : [0, 1, 2];
  const pickTree = () => treeVariants[Math.floor(rng() * treeVariants.length) % treeVariants.length];
  // Step 7 — 나무를 심지 않을 자리(폐허·NPC 자리 등)를 지역 설정에서 정할 수 있습니다.
  const clearings = Array.isArray(treeCfg.clear) ? treeCfg.clear : [];
  const inClearing = (x, y) => clearings.some((c) => (c.x0 != null
    ? (x + 0.5 >= c.x0 && x + 0.5 <= c.x1 && y + 0.5 >= c.y0 && y + 0.5 <= c.y1)
    : Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]) <= (c[2] || 2)));
  const border = treeCfg.border !== false;
  if (border) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
        if (edge <= 1) plant(x, y);
        else if (edge === 2 && rng() < 0.65) plant(x, y);
      }
    }
  }
  const clusters = treeCfg.clusters || [[7, 26], [33, 7], [10, 33], [35, 24], [4, 20], [27, 35], [24, 30]];
  for (const c of clusters) {
    for (let y = c[1] - 2; y <= c[1] + 2; y++) {
      for (let x = c[0] - 2; x <= c[0] + 2; x++) {
        if (Math.hypot(x - c[0], y - c[1]) <= 2.2 && rng() < 0.8) plant(x, y);
      }
    }
  }

  // ── 화면 좌표 변환 ──
  const HA = TW / 2;
  const HB = TH / 2;
  const ox = H * HA;
  const oy = HB;

  /* 2026-11-29 — 계단식 홀의 층 높이. 타일 (x,y)의 화면 y에서 elev 만큼 빼면
   * 그 층 바닥에 발이 닿습니다. 계단 칸은 오름판·층계참이 정한 높이를 씁니다. */
  const stairE = (tx, ty) => {
    for (const st of stairParts) {
      for (const p of st.parts) {
        if (tx < p.x0 || tx >= p.x1 || ty < p.y0 || ty >= p.y1) continue;
        if (p.axis === 'x') {
          const t = Math.min(1, Math.max(0, (p.x1 - tx) / (p.x1 - p.x0)));
          return p.e0 + (p.e1 - p.e0) * t;
        }
        if (p.axis === 'y') {
          const t = Math.min(1, Math.max(0, (p.y1 - ty) / (p.y1 - p.y0)));
          return p.e0 + (p.e1 - p.e0) * t;
        }
        return p.e0;
      }
    }
    return null;
  };
  const elevOf = (tx, ty) => {
    if (!hall) return 0;
    const se = stairE(tx, ty);
    if (se != null) return se;
    const s = tx + ty;
    const E = hall.elev || 136;
    for (const f of hall.floors || []) {
      if (s >= f.s0 && s < f.s1) return ((f.k || 1) - 1) * E;
    }
    return 0;
  };

  const view = {
    region,
    w: W,
    h: H,
    A: HA,
    B: HB,
    ox,
    oy,
    pxW: (W + H) * HA,
    pxH: (W + H) * HB,
    hall: hall,
    elevOf,

    /** 타일 중심 → 화면 좌표 (계단식 홀은 층 높이만큼 들어 올림) */
    center(tx, ty) {
      return { x: ox + (tx - ty) * HA, y: oy + (tx + ty) * HB - elevOf(tx, ty) };
    },

    /** 타일 경계 교차점(정수 타일 좌표) → 화면 좌표 */
    corner(tx, ty) {
      return { x: ox + (tx - ty) * HA, y: oy + (tx + ty - 1) * HB - elevOf(tx - 0.5, ty - 0.5) };
    },

    /** 화면 좌표 → 타일 좌표(실수). 계단식 홀은 층 높이 때문에 몇 번 되짚어 풉니다. */
    toTile(px, py, hint) {
      const u = (px - ox) / HA;
      const toXY = (e) => {
        const v = (py - oy + (e || 0)) / HB;
        return { x: (u + v) / 2, y: (v - u) / 2 };
      };
      if (!hall) return toXY(0);

      /* 2026-11-30 (2) — 예전에는 한 가지 높이만 가정하고 네 번 되짚어 풀었는데,
       * 층이 높아지면 엉뚱한 층의 자리로 수렴해 클릭한 곳과 다른 자리로 걸어갔습니다.
       * 이제는 '층마다·계단마다' 풀어 보고, 그 자리의 화면 좌표가 누른 점과 가장 잘 맞는
       * 답을 고릅니다(발놀림·클릭 이동이 층을 정확히 오가게). */
      const E = hall.elev || 128;
      const cands = [];
      const push = (p) => {
        const c = {
          x: ox + (p.x - p.y) * HA,
          y: oy + (p.x + p.y) * HB - elevOf(p.x, p.y)
        };
        let err = Math.abs(c.x - px) + Math.abs(c.y - py);
        /* 같은 화면 자리에 '한 층 위·더 안쪽'과 '한 층 아래·더 바깥'이 겹칩니다.
         * 지금 서 있는 자리(hint)에서 가까운 쪽을 고릅니다 — 누른 곳과 이어지는 층. */
        if (hint) err += Math.min(6, Math.hypot(p.x - hint.x, p.y - hint.y) * 0.12);
        cands.push({ p, err });
      };
      for (const f of hall.floors || []) {
        push(toXY(((f.k || 1) - 1) * E));
      }
      /* 2026-11-30 (3) — 계단 칸은 오름판·층계참의 높이가 x·y 에 따라 달라서
       * 한 번에 풀지 않고, 판마다 몇 번 되짚어 그 자리의 화면 좌표가 누른 점과
       * 가장 잘 맞는 답을 고릅니다(계단 위를 눌러도 발이 계단에 놓이게). */
      for (const st of stairParts) {
        for (const p of st.parts) {
          let e = (p.e0 + p.e1) / 2;
          for (let k = 0; k < 5; k++) {
            const q = toXY(e);
            const ee = stairE(q.x, q.y);
            if (ee == null) break;
            e = ee;
          }
          push(toXY(e));
        }
      }
      if (!cands.length) return toXY(0);
      cands.sort((a, b) => a.err - b.err);
      return cands[0].p;
    }
  };

  return {
    region, cfg, W, H, grid, trees, rocks, buildings, plaza, view, inside, at, get,
    wallPieces, walls: cfg.walls || [], plots: cfg.plots || [],
    starPaving: cfg.starPaving || [], bridges: cfg.bridges || [],
    stairParts
  };
}

/** 실수 타일 좌표가 걸어갈 수 있는 곳인지 (플레이어 반경 0.28타일) */
function isWalkable(world, x, y) {
  const R = 0.28;
  if (x < R || y < R || x > world.W - R || y > world.H - R) return false;
  const pts = [[-R, -R], [R, -R], [-R, R], [R, R]];
  for (let i = 0; i < 4; i++) {
    const gx = Math.floor(x + pts[i][0]);
    const gy = Math.floor(y + pts[i][1]);
    if (gx < 0 || gy < 0 || gx >= world.W || gy >= world.H) return false;
    if (BLOCKED[world.grid[gy * world.W + gx]]) return false;
  }
  return true;
}

/** 한 타일(칸 중심)로 걸어갈 수 있는가 */
function tileWalkable(world, tx, ty) {
  return isWalkable(world, tx + 0.5, ty + 0.5);
}

/** 두 점 사이를 곧장 걸어갈 수 있는가 — 0.25타일 간격으로 확인합니다. */
function walkLine(world, ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(len / 0.25));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!isWalkable(world, ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}

/**
 * 찾은 길을 짧게 — 지금 자리에서 곧장 걸어갈 수 있는 뒤쪽 갈래점은 지웁니다.
 * (칸마다 꿈틀거리지 않고 곧게 걷게, 그리고 모서리에 끼이는 일도 줄어듭니다)
 */
function smoothPath(world, sx, sy, pts) {
  if (pts.length < 2) return pts;
  const out = [];
  let curX = sx;
  let curY = sy;
  let i = 0;
  while (i < pts.length) {
    let pick = i;
    for (let j = pts.length - 1; j > i; j--) {
      if (walkLine(world, curX, curY, pts[j].x, pts[j].y)) { pick = j; break; }
    }
    out.push(pts[pick]);
    curX = pts[pick].x;
    curY = pts[pick].y;
    i = pick + 1;
  }
  return out;
}

/**
 * 클릭 이동용 길찾기 — A*(8방향)로 타일 길을 찾고, 곧게 걸을 수 있는 곳은
 * 중간 지점을 지워 짧게 만듭니다. 돌려주는 값은 타일 좌표(칸 중심) 목록입니다.
 *
 *  · 목표 칸이 막혀 있으면(건물·물 등) 가까운 걸을 수 있는 칸으로 바꿉니다.
 *  · 대각선으로 좁은 틈을 비집고 지나가지 않게 양옆 칸도 확인합니다.
 */
function findPath(world, sx, sy, tx, ty) {  if (!world || !world.grid) return [];
  const W = world.W;
  const H = world.H;
  const clampTile = (v, max) => Math.max(0, Math.min(max - 1, Math.round(v)));

  let gx = clampTile(tx, W);
  let gy = clampTile(ty, H);
  if (!tileWalkable(world, gx, gy)) {
    // 목표가 막힌 자리면 주변에서 가장 가까운 걸을 수 있는 칸을 찾습니다 (반경 3칸까지)
    let best = null;
    let bestD = Infinity;
    for (let r = 1; r <= 3 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          if (!tileWalkable(world, nx, ny)) continue;
          const d = Math.hypot(nx - gx, ny - gy);
          if (d < bestD) { bestD = d; best = [nx, ny]; }
        }
      }
    }
    if (!best) return [];
    gx = best[0];
    gy = best[1];
  }

  const startX = clampTile(sx, W);
  const startY = clampTile(sy, H);
  const start = { x: startX, y: startY };
  if (startX === gx && startY === gy) return [];

  const idx = (x, y) => y * W + x;
  const open = [];                       // 간단한 이진 힙
  const push = (node) => {
    open.push(node);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p].f <= open[i].f) break;
      const tmp = open[p]; open[p] = open[i]; open[i] = tmp;
      i = p;
    }
  };
  const pop = () => {
    const top = open[0];
    const last = open.pop();
    if (open.length && last) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < open.length && open[l].f < open[m].f) m = l;
        if (r < open.length && open[r].f < open[m].f) m = r;
        if (m === i) break;
        const tmp = open[m]; open[m] = open[i]; open[i] = tmp;
        i = m;
      }
    }
    return top;
  };

  const gScore = new Float32Array(W * H).fill(Infinity);
  const cameFrom = new Int32Array(W * H).fill(-1);
  const closed = new Uint8Array(W * H);
  const h = (x, y) => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
  };

  gScore[idx(startX, startY)] = 0;
  push({ x: startX, y: startY, f: h(startX, startY) });

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  let guard = 0;
  while (open.length && guard++ < 40000) {
    const cur = pop();
    const ci = idx(cur.x, cur.y);
    if (closed[ci]) continue;
    closed[ci] = 1;

    if (cur.x === gx && cur.y === gy) {
      // 길을 역으로 되짚어 시작 칸을 뺀 목록을 만듭니다
      const out = [];
      let k = ci;
      while (k !== -1) {
        out.push({ x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 });
        k = cameFrom[k];
      }
      out.reverse();
      out.shift();
      return smoothPath(world, sx, sy, out);
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = idx(nx, ny);
      if (closed[ni]) continue;
      if (!tileWalkable(world, nx, ny)) continue;
      // 대각선은 양옆 칸이 모두 열려 있어야 합니다(벽 모서리로 파고들지 않게)
      if (dx && dy) {
        if (!tileWalkable(world, cur.x + dx, cur.y) || !tileWalkable(world, cur.x, cur.y + dy)) continue;
      }
      const step = (dx && dy) ? Math.SQRT2 : 1;
      const tentative = gScore[ci] + step;
      if (tentative >= gScore[ni]) continue;
      gScore[ni] = tentative;
      cameFrom[ni] = ci;
      push({ x: nx, y: ny, f: tentative + h(nx, ny) });
    }
  }
  return [];
}

/* Node(테스트·지도 검증)에서도 지역 지도를 만들 수 있게 내보냅니다.
 * 브라우저에서는 module이 없어 그냥 지나갑니다. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TW, TH, TILE, BLOCKED, buildWorld, isWalkable, findPath, walkLine, tileWalkable, smoothPath,
    mulberry32, hashStr, segDist
  };
}
