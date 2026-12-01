'use strict';

/* ------------------------------------------------------------------
 * 모든 그림을 코드로 만드는 텍스처 팩토리 (외부 이미지 파일 없음)
 * - 바닥: 맵 전체를 한 장의 픽셀 텍스처로 미리 굽습니다
 * - 나무/건물/캐릭터: 작은 캔버스에 그린 뒤 픽셀 단위로 확대
 * ------------------------------------------------------------------ */

const CHAR_PALETTES = [
  { hair: '#3b2a1e', hairL: '#5b422e', skin: '#e8c39a', tunic: '#3f5d8a', tunicD: '#2e4467', trim: '#c9a24a', pants: '#2f3a4a', boots: '#3a2a1e' },
  { hair: '#20180f', hairL: '#3a2c1e', skin: '#e6bf95', tunic: '#3f6b47', tunicD: '#2c5034', trim: '#cbb26a', pants: '#33402f', boots: '#33261a' },
  { hair: '#5a3520', hairL: '#7d4c2e', skin: '#edc8a0', tunic: '#8a3a3a', tunicD: '#682a2a', trim: '#d8b25e', pants: '#3a2e2e', boots: '#2f231b' },
  { hair: '#c9a24a', hairL: '#e0bd68', skin: '#f0cda6', tunic: '#5d4a86', tunicD: '#443567', trim: '#d9c07a', pants: '#3b3350', boots: '#302820' },
  { hair: '#2a2a2e', hairL: '#44444c', skin: '#e0b98f', tunic: '#2f7a7a', tunicD: '#1f5c5c', trim: '#cbb26a', pants: '#2c3a3a', boots: '#2a231c' },
  { hair: '#cfcfd6', hairL: '#ececf2', skin: '#f0cda6', tunic: '#4a4f5a', tunicD: '#383c45', trim: '#c9c2a8', pants: '#33363d', boots: '#2a2723' }
];

function paletteForName(name) {
  return CHAR_PALETTES[hashStr(String(name || '')) % CHAR_PALETTES.length];
}

function canvasTexture(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  draw(g, canvas.width, canvas.height);
  const tex = scene.textures.createCanvas(key, canvas.width, canvas.height);
  tex.context.imageSmoothingEnabled = false;
  tex.context.drawImage(canvas, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/* ─────────── Step 8b — 검은 외곽선 한 겹 ───────────
 * 「달의 계승자」 레퍼런스처럼 어떤 바닥 위에서도 그림이 또렷하게 읽히도록,
 * 투명한 칸 중 그림과 맞닿은 칸을 검은색으로 채웁니다. (1픽셀)
 * 외곽선은 캔버스 가장자리에서 잘리므로 그림은 테두리에서 한 칸 띄워 그립니다.
 */

function parseHex(color) {
  const s = String(color || '#12100b').replace('#', '');
  const n = parseInt(s.length === 3 ? s.replace(/(.)/g, '$1$1') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function outlinePixels(g, w, h, color) {
  const W = Math.max(1, Math.floor(w));
  const H = Math.max(1, Math.floor(h));
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const src = new Uint8ClampedArray(d);
  const oc = parseHex(color);
  const solid = (x, y) => src[(y * W + x) * 4 + 3] > 8;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (src[i + 3] > 8) continue;
      const near = (x > 0 && solid(x - 1, y)) || (x < W - 1 && solid(x + 1, y)) ||
        (y > 0 && solid(x, y - 1)) || (y < H - 1 && solid(x, y + 1));
      if (!near) continue;
      d[i] = oc[0];
      d[i + 1] = oc[1];
      d[i + 2] = oc[2];
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

/** canvasTexture + 검은 외곽선 (NPC·몬스터·소품 공통) */
function canvasTextureOutlined(scene, key, w, h, draw, color) {
  return canvasTexture(scene, key, w, h, (g, cw, ch) => {
    draw(g, cw, ch);
    outlinePixels(g, cw, ch, color || '#12100b');
  });
}

/* ─────────── Step 8c — 스프라이트 시트 그림 ───────────
 * sheetart.js가 public/assets/sprites/*.png를 'art-<이름>' 텍스처로 올려 둡니다.
 * 있으면 그 그림을 그대로 쓰고, 없으면(예전 코드·Node 테스트) 아래 코드 픽셀로 그립니다.
 */
function sheetKey(scene, name) {
  return (typeof hasArt === 'function' && hasArt(scene, name)) ? artKey(name) : null;
}

/** 시트 텍스처의 픽셀을 읽습니다 (바닥 결을 이어 붙일 때) */
function sheetPixels(scene, name) {
  if (!sheetKey(scene, name)) return null;
  try {
    const src = scene.textures.get(artKey(name)).getSourceImage();
    const cv = document.createElement('canvas');
    cv.width = src.width;
    cv.height = src.height;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    return { w: cv.width, h: cv.height, d };
  } catch (_) {
    return null;
  }
}

function h3(a, b, c) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/* ─────────── Step 12 — 고품질 타일셋 ───────────
 * 영무 님이 보내준 5장의 그림 시트에서 잘라 낸 PNG(tileset-hd)를 씁니다.
 * 지역 설정 world.art === 'hd' 인 지역(1~5단계)만 바꾸고, 픽셀 그림이 더 맞는
 * 2막 지역(6~8단계)은 예전 그림을 그대로 둡니다.
 *   HD_LOOK : 예전 소품 이름 → 고품질 그림 이름(여러 개면 자리마다 골라 씀)
 *   hdMode  : 이 지역이 고품질 그림을 쓰는가
 *   hdArt   : 이 소품에 쓸 고품질 그림 키(없으면 null)
 */
const HD_LOOK = {
  'v-fountain': ['fountain'],
  'v-banner': ['banner_a', 'banner_b', 'banner_c'],
  'v-flowerbed': ['flowers'],
  'v-windmill': ['windmill'],
  'v-crops': ['wheat'],
  'v-hay': ['crates'],
  'v-cart': ['cart'],
  'v-barrel': ['barrel', 'barrel_small'],
  'v-crate': ['crates'],
  'v-stall': ['stall_blue'],
  'v-stall-red': ['stall_red'],
  'v-tower': ['watchtower'],
  'v-gate': ['gate_arch'],
  'v-stairs': ['stairs'],
  'v-pillar-banner': ['academy_pillar'],
  'v-bridge': ['bridge'],
  'v-bridge-long': ['bridge'],
  'tree_broad': ['tree_broad'],
  'tree_small': ['tree_fruit'],
  'bush_a': ['bush_flower'],
  'plant_a': ['flowers'],
  'plant_b': ['bush_flower'],
  'rock_big': ['rocks'],
  'dummy': ['dummy'],
  'fence_long': ['fence'],
  'fence_short': ['fence']
};

function hdMode(scene) {
  const world = scene && scene.region && scene.region.world;
  return !!(world && world.art === 'hd' && typeof hdKey === 'function');
}

/** 소품 하나에 쓸 고품질 그림 — 여러 장이면 자리(x·y)로 골라 반복을 줄입니다. */
function hdArt(scene, look, p) {
  if (!look) return null;
  if (look.indexOf('hd_') === 0) return (typeof hdKey === 'function') ? hdKey(scene, look.slice(3)) : null;
  if (!hdMode(scene)) return null;
  const names = HD_LOOK[look];
  if (!names || !names.length) return null;
  const seed = p ? Math.abs(Math.round((p.x || 0) * 31 + (p.y || 0) * 17)) : 0;
  const name = names[seed % names.length];
  return (typeof hdKey === 'function') ? hdKey(scene, name) : null;
}

/* ─────────────────────────── 바닥 ─────────────────────────── */

const GROUND_COLORS = {
  woods: [44, 62, 45],
  woodsL: [56, 76, 54],
  woodsD: [34, 48, 36],
  grass: [86, 138, 68],
  grassL: [100, 152, 78],
  grassD: [76, 124, 60],
  tuft: [62, 104, 52],
  flower: [235, 220, 130],
  path: [168, 138, 96],
  pathL: [180, 150, 106],
  pathD: [150, 120, 84],
  stoneA: [153, 151, 145],
  stoneB: [149, 147, 141],
  stoneD: [140, 138, 132],
  stoneL: [166, 163, 155],
  stoneRim: [122, 120, 114],
  grout: [112, 110, 106],
  waterM: [56, 110, 162],
  waterL: [72, 130, 182],
  waterHi: [96, 154, 200],
  foam: [130, 184, 212],
  sand: [198, 184, 140],
  sandD: [174, 160, 120],
  rock: [96, 92, 84],
  rockL: [116, 110, 99],
  rockD: [76, 72, 65]
};

/**
 * 맵 전체 바닥을 한 장의 픽셀 텍스처로 굽습니다.
 * 픽셀마다 어떤 타일인지 역산해 칠하므로 이음매가 생기지 않습니다.
 * 픽셀은 2×2 블록 단위 → 캐릭터(2배 확대)와 같은 픽셀 크기.
 */
function bakeGround(scene, world) {
  const key = 'ground-' + world.region.key;
  if (scene.textures.exists(key)) return key;

  const view = world.view;
  const W = world.W;
  const H = world.H;
  // Step 7 — 바닥은 '그림 픽셀 1개 = 캔버스 1픽셀'로 굽고 화면에서 2배로 그립니다.
  // (예전에는 2×2 블록으로 발라 캔버스가 4배 컸습니다 → 지역이 넷이 되며 메모리·업로드 부담)
  const cw = Math.ceil(view.pxW / 2);
  const chh = Math.ceil(view.pxH / 2);
  const ox = view.ox;
  const oy = view.oy;
  const A = view.A;
  const B = view.B;
  // Step 5 — 지역별 색(풀·흙)을 덮어쓸 수 있습니다 (바람의 평원은 볕에 바랜 풀빛)
  const C = Object.assign({}, GROUND_COLORS, (world.cfg && world.cfg.palette) || {});
  const WOODS = [C.woods, C.woodsL, C.woodsD];

  // Step 8c — 시트의 잔디·흙·돌·물 결(작은 패치 PNG)을 타일마다 이어 붙입니다.
  // Step 12 — 고품질 지역은 새 시트의 네모 바닥 그림을 씁니다(가장자리를 피해 잘라 둠).
  const HD = (world.cfg && world.cfg.art === 'hd');
  const PAT = {
    grass: HD ? sheetPixels(scene, 'hd_ground_grass') : sheetPixels(scene, 'patch_grass'),
    grassB: HD ? sheetPixels(scene, 'hd_ground_grass') : sheetPixels(scene, 'patch_grass_bright'),
    grassD: HD ? sheetPixels(scene, 'hd_ground_grass') : sheetPixels(scene, 'patch_grass_dark'),
    dirt: HD ? sheetPixels(scene, 'hd_ground_dirt') : sheetPixels(scene, 'patch_dirt'),
    stone: HD ? sheetPixels(scene, 'hd_ground_cobble') : sheetPixels(scene, 'patch_stone'),
    water: HD ? sheetPixels(scene, 'hd_ground_water') : sheetPixels(scene, 'patch_water')
  };
  const hasPat = !!(PAT.grass && PAT.dirt && PAT.stone && PAT.water);
  // 결을 읽을 때 타일마다 어긋나는 폭 — 고품질 그림은 넓게(160px)라 크게 흔들어도 안전
  const PATCH_MASK = HD ? 127 : 63;
  const PATCH_SHIFT = HD ? 7 : 6;

  /* Step 9 — 지역별 바닥 결·색조.
   *   ground.grass/path/stone/water/rock : 쓸 시트 결 패치('grass'·'grassD'·'dirt'·'stone'·'water')
   *   ground.mul [r,g,b]                 : 결 색에 곱하는 값(1 = 그대로)
   *   ground.wash [r,g,b,a]              : 그 색으로 덮는 안개(늪기운·서리)
   * 늪지는 어두운 잔디 결, 서리 봉우리는 돌 결을 밝게 써서 눈밭처럼 보입니다. */
  const G = (world.cfg && world.cfg.ground) || {};
  /* 2026-12-01 — 바닥 결 이름은 HD_SET의 아무 그림이나 될 수 있습니다
   * (사막은 모래·사구·갈라진 바닥, 마왕성은 흑요석 바닥). */
  const PAT_EXTRA = {};
  const patByName = (name) => {
    if (!name) return null;
    if (PAT[name]) return PAT[name];
    if (String(name).indexOf('hd_') === 0) {
      if (!(name in PAT_EXTRA)) PAT_EXTRA[name] = sheetPixels(scene, name);
      return PAT_EXTRA[name];
    }
    return null;
  };
  const patOf = (name, fallback) => patByName(name) || fallback;
  const PAT_G = {
    grass: patOf(G.grass, PAT.grass),
    grassB: patOf(G.grassBright, PAT.grassB || PAT.grass),
    path: patOf(G.path, PAT.dirt),
    stone: patOf(G.stone, PAT.stone),
    water: patOf(G.water, PAT.water),
    rock: patOf(G.rock, PAT.dirt)
  };
  const GMUL = Array.isArray(G.mul) && G.mul.length === 3 ? G.mul : null;
  /* 2026-12-01 — ground.water: 'none' 이면 물결 패치를 섞지 않고 지역 색만 씁니다.
   * (마왕의 성채 용암은 파란 물결 패치를 섞으면 회청색으로 뜹니다) */
  const WATER_NO_PAT = G.water === 'none';
  const GWASH = Array.isArray(G.wash) && G.wash.length === 4 ? G.wash : null;
  // Step 9 — 시트 결의 비중 (지역 색을 더 강하게 낼 때 낮춥니다. 기본 0.86)
  const GSHEET = Number.isFinite(G.patWeight) ? Math.max(0, Math.min(1, G.patWeight)) : 0.62;
  const samplePat = (pat, sx, sy) => {
    const i = ((sy % pat.h) * pat.w + (sx % pat.w)) * 4;
    return [pat.d[i], pat.d[i + 1], pat.d[i + 2]];
  };
  const grid = world.grid;
  const plaza = world.plaza;   // 없으면(평원) 광장 장식은 건너뜁니다
  // Step 10 — 밭 이랑 · 별 문양 돌바닥 (성곽 도시)
  const PLOTS = (world.cfg && world.cfg.plots) || [];
  const STARS = (world.cfg && world.cfg.starPaving) || [];
  const inPlot = (tx, ty) => PLOTS.some((f) => tx + 0.5 >= f.x0 && tx + 0.5 <= f.x1 && ty + 0.5 >= f.y0 && ty + 0.5 <= f.y1);
  const STAR_DIRS = [];
  for (let i = 0; i < 8; i++) STAR_DIRS.push([Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
  /** 별 문양 — 가운데 원 · 두 겹 테 · 여덟 방향 광선 (1 = 진한 선, 2 = 테) */
  const starPattern = (dxc, dyc, r) => {
    const dc = Math.sqrt(dxc * dxc + dyc * dyc);
    if (dc > r) return 0;
    if (dc > r - 0.42) return 2;                   // 바닥 테두리
    if (dc < 1.15) return 1;                       // 가운데 원
    if (Math.abs(dc - 1.75) < 0.26) return 1;      // 안쪽 테
    if (Math.abs(dc - r * 0.62) < 0.18) return 3;  // 중간 테(옅게)
    for (const d of STAR_DIRS) {                   // 여덟 방향 광선
      const along = dxc * d[0] + dyc * d[1];
      if (along <= 0.7 || along > r * 0.95) continue;
      const off = Math.abs(-dxc * d[1] + dyc * d[0]);
      if (off < 0.34) return 1;
    }
    return 0;
  };

  // 바닥은 텍스처의 캔버스에 바로 그립니다 (임시 캔버스 복사 없이 → 큰 맵에서도 안정적)
  const tex = scene.textures.createCanvas(key, cw, chh);
  const ctx = tex.context;
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(cw, chh);
  const d = img.data;

  /* Step 11 — 16×16 픽셀 얼룩 해시는 픽셀마다 계산하지 않고 미리 한 번만 구합니다.
   * (94×84 마을: 400만 픽셀 → 해시 25만 번) 바닥 굽기가 눈에 띄게 빨라집니다. */
  const PB = 16;
  const pw = Math.ceil(cw / PB);
  const ph = Math.ceil(chh / PB);
  const patchTable = new Uint32Array(pw * ph);
  for (let by = 0; by < ph; by++) {
    for (let bx = 0; bx < pw; bx++) patchTable[by * pw + bx] = h3(bx, by, 7);
  }

  for (let py = 0; py < chh; py += 1) {
    for (let px = 0; px < cw; px += 1) {
      const cx = px * 2 + 1;
      const cy = py * 2 + 1;
      const u = (cx - ox) / A;
      const v = (cy - oy) / B;
      const ti = Math.round((u + v) / 2);
      const tj = Math.round((v - u) / 2);

      if (ti < 0 || tj < 0 || ti >= W || tj >= H) {
        // 지도 바깥(다이아몬드 모서리)은 검은 허공 대신 어두운 숲으로 덮습니다.
        const wh = h3(px, py, 991);
        const woods = (wh & 15) === 0 ? WOODS[1] : ((wh & 15) === 1 ? WOODS[2] : WOODS[0]);
        const wo = (py * cw + px) * 4;
        d[wo] = woods[0];
        d[wo + 1] = woods[1];
        d[wo + 2] = woods[2];
        d[wo + 3] = 255;
        continue;
      }

      const idx = tj * W + ti;
      const code = grid[idx];
      /* 2026-11-28 — 광장 안 건물·분수대 자리(막힘 타일)는 돌바닥과 똑같이 깝니다.
       * (예전에는 광장 한가운데에 옅은 돌마름모가 드러나 분수 밑이 뜬 것처럼 보였습니다) */
      let paintCode = code;
      if (code === TILE.BUILD && plaza &&
        Math.hypot((u + v) / 2 - plaza.x, (v - u) / 2 - plaza.y) < plaza.r + 0.6) {
        paintCode = TILE.STONE;
      }
      const h = h3(px, py, idx);

      // 다이아몬드 안에서의 위치(p, q). 네 변 중 어느 쪽이 이웃과 맞닿았는지 구합니다.
      const p = u - (ti - tj);
      const q = v - (ti + tj);
      const s1 = p + q;        // 이웃 (ti+1, tj)
      const s2 = -p + q;       // 이웃 (ti, tj+1)
      const s3 = -p - q;       // 이웃 (ti-1, tj)
      const s4 = p - q;        // 이웃 (ti, tj-1)
      let best = s1;
      let nx = ti + 1;
      let ny = tj;
      if (s2 > best) { best = s2; nx = ti; ny = tj + 1; }
      if (s3 > best) { best = s3; nx = ti - 1; ny = tj; }
      if (s4 > best) { best = s4; nx = ti; ny = tj - 1; }
      const nbr = (nx < 0 || ny < 0 || nx >= W || ny >= H) ? -1 : grid[ny * W + nx];
      /* 2026-11-28 — 광장 안 막힘 타일(BUILD)은 돌바닥과 같은 것으로 보므로 경계로 치지 않습니다.
       * (예전에는 그 자리에만 테두리·명암이 달라 분수 밖으로 드러났습니다) */
      const inPlazaAt = (tx, ty) => !!plaza &&
        Math.hypot(tx + 0.5 - plaza.x, ty + 0.5 - plaza.y) < plaza.r + 0.6;
      const nbrPaint = (nbr === TILE.BUILD && inPlazaAt(nx, ny)) ? TILE.STONE : nbr;
      const border = best > 0.84 && nbrPaint !== paintCode;

      // 16px 단위 큰 얼룩 (잔디·흙의 고른 결)
      const patch = patchTable[(py >> 4) * pw + (px >> 4)];

      let col;
      let patCol = null;      // Step 10 — 이랑·별 문양처럼 결 위에 또렷이 얹을 색
      let groundKind = paintCode;  // Step 10 — 결(시트 패치)을 고를 때 쓰는 바닥 종류

      switch (paintCode) {
        case TILE.PATH:
          col = (patch & 7) === 0 ? C.pathD : ((patch & 7) === 1 ? C.pathL : C.path);
          // Step 8b — 잔자갈 잡픽셀을 줄여 길이 고르게 읽히도록
          if ((h & 511) === 0) col = C.pathD;
          // 2026-11-28 — 풀과 만나는 길 가장자리는 전환 띠가 맡습니다(곧은 테두리 제거)
          if (border && nbr === TILE.WATER) col = C.pathD;
          // Step 10 — 밭: 한 줄 걸러 이랑을 그어 밭고랑처럼 보이게 (결 위에 얹음)
          if (inPlot(ti, tj)) {
            patCol = (ti & 1) ? C.pathD : C.pathL;
            if (best > 0.9 && nbr === TILE.GRASS) patCol = C.sandD;
          }
          break;
        case TILE.STONE: {
          col = ((ti + tj) & 1) ? C.stoneA : C.stoneB;
          if ((h & 448) === 0) col = C.stoneD;
          else if (best > 0.955 && ((h >> 4) & 3) === 0) col = C.grout;
          if (border) col = C.stoneRim;
          else if (plaza) {
            // 광장 장식: 가운데 표식 + 세 겹 테두리 띠 (픽셀 단위 연속 좌표로 매끄럽게)
            // 2026-11-28 — 가운데 표식은 분수대가 덮지 못하는 아래쪽이 드러나므로 그리지 않습니다.
            const dxc = (u + v) / 2 - plaza.x;
            const dyc = (v - u) / 2 - plaza.y;
            const dc = Math.sqrt(dxc * dxc + dyc * dyc);
            // 돌 테 세 줄 (가운데에서 바깥으로) — 그림의 광장 바닥 무늬
            if (Math.abs(dc - plaza.r * 0.45) < 0.22) patCol = C.grout;
            else if (Math.abs(dc - plaza.r * 0.68) < 0.24) patCol = C.grout;
            else if (Math.abs(dc - plaza.r * 0.9) < 0.26) patCol = C.stoneRim;
          }
          // Step 10 — 별 문양 돌바닥 (수련단·광장)
          for (const s of STARS) {
            const dxc = (u + v) / 2 - s.x;
            const dyc = (v - u) / 2 - s.y;
            const dc = Math.hypot(dxc, dyc);
            if (dc > s.r) continue;
            const pat = starPattern(dxc, dyc, s.r);
            if (pat === 1) patCol = C.grout;
            else if (pat === 2) patCol = C.stoneRim;
            else if (pat === 3) patCol = C.stoneD;
            else if (dc < s.r - 0.42) patCol = ((ti + tj) & 1) ? C.stoneB : C.stoneL;
            break;
          }
          break;
        }
        case TILE.WALL:
          // Step 10 — 성벽 아래 바닥: 성벽 그림이 덮으므로 돌빛만 깔아 둡니다
          col = (patch & 7) === 0 ? C.stoneD : C.stoneRim;
          if (border) col = C.grout;
          break;
        case TILE.ROCK:
          // 바위가 놓인 자리 — 바위 그림 아래가 비치지 않게 마른 흙빛으로
          col = (patch & 7) === 0 ? C.rockD : ((patch & 7) === 1 ? C.rockL : C.rock);
          if ((h & 127) === 0) col = C.rockD;
          break;
        case TILE.WATER:
          col = Math.sin(px * 0.07 + py * 0.19) > 0.72 ? C.waterL : C.waterM;
          if ((h & 191) === 0) col = C.waterHi;
          if (border) col = C.foam;
          // Step 10 — 흐르는 물결 (강): 물길을 따라 밝은 줄이 흐릅니다
          if (!border && Math.sin((px * 0.9 + py * 1.7) + h3(px >> 2, py >> 2, 3) * 0.02) > 0.93) col = C.waterHi;
          break;
        case TILE.BUILD: {
          // 건물·분수대가 서 있는 자리 — 광장 안이면 돌바닥, 바깥이면 풀밭
          const inPlaza = plaza && Math.hypot((u + v) / 2 - plaza.x, (v - u) / 2 - plaza.y) < plaza.r + 0.6;
          if (inPlaza) {
            col = ((ti + tj) & 1) ? C.stoneA : C.stoneB;
            if (border) col = C.stoneRim;
            groundKind = TILE.STONE;
          } else {
            col = (patch & 3) === 0 ? C.grassD : ((patch & 3) === 1 ? C.grassL : C.grass);
          }
          break;
        }
        case TILE.GRASS:
        default:
          col = (patch & 3) === 0 ? C.grassD : ((patch & 3) === 1 ? C.grassL : C.grass);
          if ((h & 4095) === 3) col = C.flower;
          else if ((h & 1535) === 5) col = C.tuft;
          // 연못가 모래톱
          if (nbr === TILE.WATER && best > 0.62) col = (best > 0.86 ? C.sandD : C.sand);
          break;
      }

      if (hasPat) {
        // 타일 종류에 맞는 시트 결을 골라, 타일마다 어긋난 자리에서 샘플합니다.
        let pat = PAT_G.grass;
        if (groundKind === TILE.PATH) pat = PAT_G.path;
        else if (groundKind === TILE.STONE) pat = PAT_G.stone;
        else if (groundKind === TILE.WATER) pat = PAT_G.water;
        else if (groundKind === TILE.ROCK) pat = PAT_G.rock;
        else {
          // 풀밭은 한 가지 결을 기본으로 쓰고, 드물게 밝은 결을 섞습니다(격자무늬 방지).
          const gv = h3(ti, tj, 29) & 63;
          pat = gv === 0 ? (PAT_G.grassB || PAT_G.grass) : PAT_G.grass;
        }
        const off = (groundKind === TILE.PATH || groundKind === TILE.STONE)
          ? ((world.cfg.seed | 0) * 13 + 7)      // 흙길·돌바닥은 이음매 없이 쭉 이어지게
          : h3(ti, tj, 41);                       // 풀밭은 타일마다 조금씩 다른 자리
        let col2 = samplePat(pat, px + (off & PATCH_MASK), py + ((off >> PATCH_SHIFT) & PATCH_MASK));
        // Step 9 — 지역 색조(곱하기) → 안개(섞기)
        if (GMUL) col2 = [col2[0] * GMUL[0], col2[1] * GMUL[1], col2[2] * GMUL[2]];
        if (GWASH) {
          const a = GWASH[3];
          col2 = [col2[0] * (1 - a) + GWASH[0] * a, col2[1] * (1 - a) + GWASH[1] * a, col2[2] * (1 - a) + GWASH[2] * a];
        }
        // Step 10 — 돌바닥은 시트 결 비중을 낮춰 이끼 잡티 없이 고르게 (무늬가 또렷이 읽히게)
        // Step 12 — 물도 조금 낮춰 마을 팔레트의 푸른빛이 살게 합니다
        const sheetW = groundKind === TILE.STONE ? GSHEET * 0.45
          : (groundKind === TILE.WATER ? (WATER_NO_PAT ? 0 : GSHEET * 0.72) : GSHEET);
        // 시트 결(GSHEET) + 지금까지 계산한 명암·경계(나머지)를 섞어 이음매를 지웁니다.
        col = [
          Math.round(col2[0] * sheetW + col[0] * (1 - sheetW)),
          Math.round(col2[1] * sheetW + col[1] * (1 - sheetW)),
          Math.round(col2[2] * sheetW + col[2] * (1 - sheetW))
        ];
      } else if (GWASH) {
        // 시트 결이 없는 환경(테스트)에서도 지역 색조는 적용합니다.
        const a = GWASH[3];
        col = [
          Math.round(col[0] * (1 - a) + GWASH[0] * a),
          Math.round(col[1] * (1 - a) + GWASH[1] * a),
          Math.round(col[2] * (1 - a) + GWASH[2] * a)
        ];
      }

      // Step 10 — 이랑·별 문양은 시트 결 위에 또렷하게 얹습니다
      if (patCol) col = patCol;

      /* 2026-11-28 — 풀·흙·돌이 만나는 경계의 전환(오토타일 느낌).
       * 타일 경계에 가까울수록 이웃 바닥의 결을 잡음 섞어 스며들게 해,
       * 흙길과 풀이 곧은 선으로 잘린 것처럼 보이지 않게 합니다. */
      if (hasPat && !patCol && best > 0.50 && nbr >= 0 && nbr !== paintCode) {
        const kNb = nbr === TILE.BUILD
          ? (plaza && Math.hypot((u + v) / 2 - plaza.x, (v - u) / 2 - plaza.y) < plaza.r + 0.6 ? TILE.STONE : TILE.GRASS)
          : nbr;
        const SOFT = { 0: true, 1: true, 2: true };   // 풀(0) · 길(1) · 돌(2) 사이만
        if (SOFT[groundKind] && SOFT[kNb] && groundKind !== kNb) {
          const n1 = ((h3(px >> 3, py >> 3, 73) & 255) / 255 - 0.5) * 0.34;
          const n2 = ((h3(px >> 5, py >> 5, 91) & 255) / 255 - 0.5) * 0.62;
          const wob = n1 + n2;
          let m = (best - 0.46) / 0.44 + wob;
          m = Math.max(0, Math.min(1, m));
          m = m * m * (3 - 2 * m) * 0.78;
          const patN = kNb === TILE.PATH ? PAT_G.path : (kNb === TILE.STONE ? PAT_G.stone : PAT_G.grass);
          if (patN) {
            const off3 = h3(ti + nx * 7, tj + ny * 11, 41);
            let nc = samplePat(patN, px + (off3 & PATCH_MASK), py + ((off3 >> PATCH_SHIFT) & PATCH_MASK));
            if (GMUL) nc = [nc[0] * GMUL[0], nc[1] * GMUL[1], nc[2] * GMUL[2]];
            if (GWASH) {
              const wa = GWASH[3];
              nc = [nc[0] * (1 - wa) + GWASH[0] * wa, nc[1] * (1 - wa) + GWASH[1] * wa, nc[2] * (1 - wa) + GWASH[2] * wa];
            }
            col = [
              Math.round(col[0] * (1 - m) + nc[0] * m),
              Math.round(col[1] * (1 - m) + nc[1] * m),
              Math.round(col[2] * (1 - m) + nc[2] * m)
            ];
          }
        }
      }

      const o = (py * cw + px) * 4;
      d[o] = col[0];
      d[o + 1] = col[1];
      d[o + 2] = col[2];
      d[o + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/* ─────────────────────── 2026-11-28 — 실내 바닥 ───────────────────────
 * 건물 안(실내 맵)의 바닥은 풀·흙이 아니라 나무 마루와 돌바닥입니다.
 * 바깥 바닥과 같은 방식으로 맵 전체를 한 장에 굽되, 결만 실내에 맞춥니다.
 *   · 널판 마루 — 널판 줄마다 밝기를 달리하고, 널 사이·판자 끝에 이음선
 *   · 돌바닥   — 현관 발판(지역 설정 stones) 자리에 깔립니다
 *   · 가구 밑   — 가구가 놓인 칸도 마루로 깔아 발밑이 비어 보이지 않게
 * 그림자·조명은 실내 벽 그림(interior shell)이 맡습니다.
 */
function bakeIndoorGround(scene, world) {
  const key = 'ground-' + world.region.key;
  if (scene.textures.exists(key)) return key;

  const view = world.view;
  const W = world.W;
  const H = world.H;
  const cw = Math.ceil(view.pxW / 2);
  const chh = Math.ceil(view.pxH / 2);
  const ox = view.ox;
  const oy = view.oy;
  const A = view.A;
  const B = view.B;
  const C = Object.assign({
    wood: [148, 104, 66], woodL: [168, 122, 80], woodD: [124, 86, 54],
    seam: [86, 58, 34], grain: [112, 78, 46],
    stoneA: [152, 146, 134], stoneB: [142, 136, 124], stoneRim: [114, 108, 98], grout: [98, 92, 84],
    dark: [16, 12, 9]
  }, (world.cfg && world.cfg.palette) || {});

  const tex = scene.textures.createCanvas(key, cw, chh);
  const ctx = tex.context;
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(cw, chh);
  const d = img.data;
  const grid = world.grid;

  /* 2026-11-28 — 바닥도 고품질 그림으로.
   * 시트에서 잘라 낸 마름모 타일(2:1)의 픽셀을 타일 칸 좌표(p,q)로 그대로 물려 깝니다.
   *   p = −1..1 (서→동 방향), q = −1..1 (북→남 방향) — 마름모 네 꼭짓점이
   *   (0,−1)(1,0)(0,1)(−1,0) 이므로 그림의 (w/2)(1+p), (h/2)(1+q) 를 집으면 됩니다.
   * 도서관 서재는 짙은 마루, 나머지는 밝은 마루, 현관 돌바닥은 돌 타일. */
  const floorTile = (hdName) => {
    const k = (typeof hdKey === 'function') ? hdKey(scene, hdName) : null;
    if (!k) return null;
    try {
      const src = scene.textures.get(k).getSourceImage();
      const c2 = document.createElement('canvas');
      c2.width = src.width;
      c2.height = src.height;
      const g2 = c2.getContext('2d');
      g2.drawImage(src, 0, 0);
      const dd = g2.getImageData(0, 0, c2.width, c2.height).data;
      // 타일 평균색 — 가장자리 테두리를 눅일 때 씁니다
      let r = 0, gg = 0, bb = 0, n = 0;
      for (let i = 0; i < dd.length; i += 4) {
        if (dd[i + 3] < 100) continue;
        r += dd[i]; gg += dd[i + 1]; bb += dd[i + 2]; n++;
      }
      return { w: c2.width, h: c2.height, d: dd, mean: n ? [r / n, gg / n, bb / n] : [150, 110, 70] };
    } catch (_) {
      return null;
    }
  };
  const indoorStyle = (world.cfg && world.cfg.indoor && world.cfg.indoor.style) || 'house';
  /* 교관실 4곳 — 불은 짙은 마루, 물은 돌바닥, 나머지는 밝은 마루 */
  const FLOOR_OF_STYLE = {
    library: 'in_floor_wood_dark', fire_room: 'in_floor_wood_dark', water_room: 'in_floor_stone'
  };
  const woodTile = floorTile(FLOOR_OF_STYLE[indoorStyle] || 'in_floor_wood');
  const stoneTile = floorTile('in_floor_stone');

  for (let py = 0; py < chh; py += 1) {
    for (let px = 0; px < cw; px += 1) {
      const cx = px * 2 + 1;
      const cy = py * 2 + 1;
      const u = (cx - ox) / A;
      const v = (cy - oy) / B;
      const ti = Math.round((u + v) / 2);
      const tj = Math.round((v - u) / 2);

      if (ti < 0 || tj < 0 || ti >= W || tj >= H) {
        // 방 바깥(다이아몬드 모서리)은 어두운 나무빛 — 벽 그림이 덮습니다
        const o = (py * cw + px) * 4;
        d[o] = C.dark[0];
        d[o + 1] = C.dark[1];
        d[o + 2] = C.dark[2];
        d[o + 3] = 255;
        continue;
      }

      const idx = tj * W + ti;
      const code = grid[idx];
      const h = h3(px, py, idx);

      // 타일 경계까지의 거리 (이웃과 맞닿은 변) — 바깥 바닥과 같은 계산
      const p = u - (ti - tj);
      const q = v - (ti + tj);
      const s1 = p + q;
      const s2 = -p + q;
      const s3 = -p - q;
      const s4 = p - q;
      let best = s1;
      let nx = ti + 1;
      let ny = tj;
      if (s2 > best) { best = s2; nx = ti; ny = tj + 1; }
      if (s3 > best) { best = s3; nx = ti - 1; ny = tj; }
      if (s4 > best) { best = s4; nx = ti; ny = tj - 1; }
      const nbr = (nx < 0 || ny < 0 || nx >= W || ny >= H) ? -1 : grid[ny * W + nx];

      let col = null;
      const S = code === TILE.STONE ? stoneTile : woodTile;
      if (S) {
        /* 타일 안쪽만 집고, 마름모 테두리(빗면)에 가까운 픽셀은 타일 평균색 쪽으로 눅입니다.
         * 그래야 바닥이 '마름모 격자'가 아니라 쪽빛 마루 한 판으로 이어져 보입니다.
         * 타일마다 좌우·상하를 뒤집어 같은 무늬가 바둑판처럼 되풀이되지 않게 합니다. */
        const flipP = ((ti * 7 + tj * 13) & 1) ? -1 : 1;
        const flipQ = ((ti * 5 + tj * 3) & 2) ? -1 : 1;
        const sp = p * 0.94 * flipP;
        const sq = q * 0.94 * flipQ;
        const sx = Math.min(S.w - 1, Math.max(0, Math.round((S.w / 2) * (1 + sp))));
        const sy = Math.min(S.h - 1, Math.max(0, Math.round((S.h / 2) * (1 + sq))));
        const o4 = (sy * S.w + sx) * 4;
        if (S.d[o4 + 3] > 60) {
          const edge = Math.min(1, Math.max(0, (Math.abs(sp) + Math.abs(sq) - 0.66) / 0.34));
          const k2 = edge * 0.85;
          const m = S.mean;
          col = [
            Math.round(S.d[o4] * (1 - k2) + m[0] * k2),
            Math.round(S.d[o4 + 1] * (1 - k2) + m[1] * k2),
            Math.round(S.d[o4 + 2] * (1 - k2) + m[2] * k2)
          ];
        }
      }
      if (!col && code === TILE.STONE) {
        col = ((ti + tj) & 1) ? C.stoneA : C.stoneB;
        if ((h & 511) === 0) col = C.stoneRim;
        if (best > 0.86) col = C.grout;
      } else if (!col) {
        /* 나무 마루 — 반 타일 폭의 긴 널판을 x 방향으로 이어 붙입니다.
         * wx·wy는 타일 단위 연속 좌표라 널판 이음이 타일 경계와 어긋나도 이어집니다.
         * 이음선은 얇게(1~2px) 그어 바닥이 자갈밭처럼 보이지 않게 했습니다. */
        const wx = (u + v) / 2;
        const wy = (v - u) / 2;
        const row = Math.floor(wy * 2);
        const shade = Math.abs(row) % 3;
        col = [C.wood, C.woodL, C.woodD][shade];
        // 널판 사이(긴 이음)
        if (Math.abs(wy * 2 - Math.round(wy * 2)) < 0.022) col = C.seam;
        // 널판 끝(짧은 이음) — 줄마다 2.5타일씩 어긋나게
        const jx = ((((wx + (Math.abs(row) % 2) * 1.25) % 2.5) + 2.5) % 2.5);
        if (jx < 0.018 || jx > 2.482) col = C.seam;
        // 나뭇결 — 판자 결을 따라 길게, 드물게
        if ((h & 1535) === 11) col = C.grain;
        else if ((h & 4095) === 29) col = C.woodD;
      }

      // 방 가장자리는 살짝 어둡게 (벽 밑 그늘이 바닥에 스며듦)
      const edgeDark = Math.hypot(Math.min(p, 1 - p), Math.min(q, 1 - q));
      if (edgeDark > 0.42 && nbr < 0) {
        const k = Math.min(0.22, (edgeDark - 0.42) * 0.5);
        col = [Math.round(col[0] * (1 - k)), Math.round(col[1] * (1 - k)), Math.round(col[2] * (1 - k))];
      }

      const o = (py * cw + px) * 4;
      d[o] = col[0];
      d[o + 1] = col[1];
      d[o + 2] = col[2];
      d[o + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/* ─────────────────────── 나무 ─────────────────────── */

function makeTreeTextures(scene) {
  /* 2026-12-01 — 지역이 직접 고른 나무 그림(world.treeArt).
   * 태양의 사막은 잎이 넓은 나무 대신 야자수 세 그루를 숲 테두리에 세웁니다. */
  const art = (scene && scene.region && scene.region.world) ? scene.region.world.treeArt : null;
  if (Array.isArray(art) && art.length && typeof hdKey === 'function') {
    const keys = art.map((n) => hdKey(scene, n)).filter(Boolean);
    if (keys.length >= 3) return keys.slice(0, 3);
    if (keys.length) return [keys[0], keys[keys.length - 1], keys[0]];
  }
  // Step 12 — 고품질 지역은 새 시트의 나무 세 그루 (활엽수 · 무성한 나무 · 열매 나무)
  if (hdMode(scene)) {
    const hd = ['tree_broad', 'tree_lush', 'tree_fruit'].map((n) => (typeof hdKey === 'function' ? hdKey(scene, n) : null));
    if (hd.every(Boolean)) return hd;
  }
  // Step 8c — 시트의 활엽수 · 측백나무 · 전나무
  const sheet = ['tree_broad', 'tree_cypress', 'tree_fir'].map((n) => sheetKey(scene, n));
  if (sheet.every(Boolean)) return sheet;

  const keys = [];
  const W = 40;
  const Hh = 60;

  for (let variant = 0; variant < 3; variant++) {
    const key = 'tree' + variant;
    canvasTexture(scene, key, W, Hh, (g) => {
      const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
      // 그루터기
      px(9, 22, 2, 7, '#5a4028');
      px(9, 22, 1, 7, '#6f5133');
      px(8, 28, 4, 1, '#4a3420');

      const rowFill = (cx, y, half, mid, light, dark) => {
        const x0 = cx - half;
        px(x0, y, half * 2, 1, mid);
        px(x0, y, Math.max(1, Math.round(half * 0.35)), 1, light);
        px(cx + half - Math.max(1, Math.round(half * 0.3)), y, Math.max(1, Math.round(half * 0.3)), 1, dark);
        // Step 8b — 잎 테두리를 진한 한 칸으로 닫아 나무 실루엣을 또렷하게
        px(x0 - 1, y, 1, 1, '#1b3325');
        px(cx + half, y, 1, 1, '#1b3325');
      };

      if (variant === 0) {
        // 침엽수: 겹친 삼각형 세 단
        const tiers = [[3, 12, 5], [7, 17, 6.5], [11, 22, 8]];
        for (const [yTop, yBot, halfAt] of tiers) {
          for (let y = yTop; y <= yBot; y++) {
            const t = (y - yTop) / (yBot - yTop);
            const half = Math.max(1, Math.round(1 + (halfAt - 1) * t));
            rowFill(10, y, half, '#2f5f3c', '#3f7a4c', '#254a2f');
          }
        }
      } else if (variant === 1) {
        // 활엽수: 둥근 수관
        const cx = 10;
        const cyc = 13;
        const rx = 7;
        const ry = 8;
        for (let y = cyc - ry; y <= cyc + ry; y++) {
          const t = (y - cyc) / ry;
          const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
          if (half < 1) continue;
          rowFill(cx, y, half, '#356a41', '#4a8752', '#28502f');
        }
        // 잎 하이라이트
        px(6, 8, 2, 1, '#63a462');
        px(5, 9, 1, 2, '#63a462');
        px(12, 15, 2, 1, '#24492b');
      } else {
        // 가느다란 나무
        const cx = 10;
        const cyc = 12;
        const rx = 4.5;
        const ry = 9;
        for (let y = cyc - ry; y <= cyc + ry; y++) {
          const t = (y - cyc) / ry;
          const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
          if (half < 1) continue;
          rowFill(cx, y, half, '#2f6340', '#468050', '#244a30');
        }
        px(9, 4, 2, 3, '#468050');
      }
    });
    keys.push(key);
  }

  return keys;
}

/* ─────────────────────────── 바위 (Step 5 · 바람의 평원) ─────────────────────────── */

/** 쿼터뷰 바위 3종 — 길을 막는 지형 */
function makeRockTextures(scene) {
  /* 2026-12-01 — 지역이 직접 고른 바위 그림(world.rockArt). */
  const art = (scene && scene.region && scene.region.world) ? scene.region.world.rockArt : null;
  if (Array.isArray(art) && art.length && typeof hdKey === 'function') {
    const keys = art.map((n) => hdKey(scene, n)).filter(Boolean);
    if (keys.length) return keys;
  }
  // Step 12 — 고품질 지역은 새 시트의 돌무더기
  if (hdMode(scene)) {
    const hd = (typeof hdKey === 'function') ? hdKey(scene, 'rocks') : null;
    if (hd) return [hd, hd, hd];
  }
  // Step 8c — 시트의 바위(이끼 낀 바위 포함)
  const sheet = ['rock_big', 'rock_mossy', 'rock_big'].map((n) => sheetKey(scene, n));
  if (sheet.every(Boolean)) return sheet;

  const keys = [];
  const W = 28;
  const Hh = 26;

  for (let variant = 0; variant < 3; variant++) {
    const key = 'rock' + variant;
    canvasTexture(scene, key, W, Hh, (g) => {
      const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * 2, y * 2, w * 2, h * 2); };

      // 바닥 그늘
      px(4, 21, 20, 2, 'rgba(0,0,0,0.22)');
      px(6, 23, 16, 1, 'rgba(0,0,0,0.14)');

      if (variant === 0) {
        // 납작한 바위 두 덩이
        px(5, 12, 16, 9, '#7a746a');
        px(6, 10, 13, 3, '#8d877b');
        px(7, 11, 8, 2, '#a29b8c');
        px(17, 14, 4, 6, '#6c665d');
        px(5, 19, 16, 2, '#615c54');
        px(16, 7, 6, 5, '#87806f');
        px(17, 6, 4, 2, '#9c9483');
      } else if (variant === 1) {
        // 뾰족한 선돌
        px(8, 6, 9, 15, '#817b70');
        px(9, 4, 7, 3, '#9a9384');
        px(10, 8, 4, 10, '#a59e8e');
        px(14, 10, 3, 9, '#6b665d');
        px(7, 20, 12, 2, '#5f5a52');
      } else {
        // 흩어진 돌무더기
        px(6, 14, 9, 7, '#7d776c');
        px(7, 12, 6, 3, '#968f80');
        px(14, 16, 8, 5, '#736d64');
        px(15, 14, 5, 3, '#8c857a');
        px(9, 20, 13, 2, '#605b53');
      }
    });
    keys.push(key);
  }

  return keys;
}

/* ─────────────────────────── 성문 기둥 (Step 5) ─────────────────────────── */

/**
 * 지역을 잇는 성문 옆의 돌기둥 + 등불.
 * 길 양옆에 하나씩 세워 '여기가 성문'임을 보여 줍니다.
 */
function makeGatePostTexture(scene) {
  const key = 'gate-post';
  // Step 12 — 고품질 지역은 시트의 이끼 낀 돌기둥
  if (hdMode(scene)) {
    const hd = (typeof hdKey === 'function') ? hdKey(scene, 'stone_pillar') : null;
    if (hd) return hd;
  }
  // Step 8c — 시트의 룬 새긴 돌기둥을 성문 기둥으로
  const art = sheetKey(scene, 'ruin_column');
  if (art) return art;
  return canvasTexture(scene, key, 22, 54, (g) => {
    const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * 2, y * 2, w * 2, h * 2); };

    // 그늘
    px(3, 50, 16, 2, 'rgba(0,0,0,0.25)');

    // 기단
    px(2, 45, 18, 5, '#6f695f');
    px(3, 44, 16, 1, '#847d70');

    // 기둥 몸체
    px(6, 12, 10, 33, '#9a9284');
    px(6, 12, 3, 33, '#b3ab9a');
    px(13, 12, 3, 33, '#7d7568');
    px(8, 20, 6, 2, '#8b8376');
    px(8, 32, 6, 2, '#8b8376');

    // 머리
    px(4, 8, 14, 5, '#8a8275');
    px(5, 6, 12, 2, '#a49b8b');

    // 등불 (왼쪽에 매달린 램프)
    px(1, 14, 4, 2, '#5d574d');
    px(1, 16, 4, 5, '#3c382f');
    px(2, 17, 2, 3, '#ffd98a');
    px(2, 17, 1, 1, '#fff2c4');
  });
}

/* ------------------------------------------------------------------
 * 2026-12-01 — 이동 포탈 돌 (영무 님 피드백 16번)
 * 성문 앞에 세우는 작은 마법 비석. 아래에서 위로 푸른 빛이 흐르는 룬이 새겨져 있습니다.
 * (필드는 여전히 픽셀 느낌 — 2배 캔버스에 그려 1배로 그립니다)
 * ------------------------------------------------------------------ */
function makePortalStoneTexture(scene) {
  return canvasTexture(scene, 'portal-stone', 40, 68, (g) => {
    const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * 2, y * 2, w * 2, h * 2); };

    // 바닥 받침
    px(3, 30, 14, 4, '#4a5763');
    px(4, 29, 12, 1, '#6f8291');

    // 비석 몸체 (살짝 깎인 오벨리스크)
    px(6, 6, 8, 24, '#6b7e8c');
    px(6, 6, 3, 24, '#8ea6b6');
    px(11, 6, 3, 24, '#4f606c');
    px(7, 4, 6, 2, '#9db4c4');
    px(8, 2, 4, 2, '#b8d0de');

    // 룬 — 푸른 빛 세 줄기
    px(8, 10, 4, 1, '#a8ecff');
    px(9, 12, 3, 1, '#7fd8f4');
    px(8, 15, 4, 1, '#c8f6ff');
    px(9, 17, 3, 1, '#7fd8f4');
    px(8, 20, 4, 1, '#a8ecff');
    px(8, 23, 4, 2, '#5fb8e0');

    // 은은한 외곽 빛
    g.fillStyle = 'rgba(150, 224, 255, 0.18)';
    g.fillRect(4 * 2, 4 * 2, 16 * 2, 28 * 2);
  });
}

/* ─────────────────────────── 건물 ─────────────────────────── */

/**
 * 타일 크기(wT×hT)의 발자국을 가진 쿼터뷰 건물.
 * 반 해상도로 그린 뒤 확대해 픽셀 느낌을 맞춥니다.
 */
function makeBuildingTexture(scene, world, b, index) {
  // Step 12 — 고품질 지역: 시트의 건물 그림을 그대로 씁니다(크기는 buildDecor가 맞춤).
  if (hdMode(scene) && typeof hdKey === 'function') {
    const pick = b.art || (b.kind === 'manor' ? 'manor' : (b.kind === 'hall' ? 'academy' : ((index % 2) ? 'house_red' : 'house_blue')));
    const hd = hdKey(scene, pick);
    if (hd) return hd;
  }
  const key = 'bld-' + world.region.key + '-' + index;
  const view = world.view;
  const A = view.A;
  const B = view.B;
  const wT = b.w;
  const hT = b.h;
  const kind = b.kind === 'manor' ? 'manor' : (b.kind === 'hall' ? 'hall' : 'side');
  const isHall = kind === 'hall' || kind === 'manor';

  const wallH = kind === 'manor' ? 92 : (kind === 'hall' ? 78 : 52);
  const roofH = kind === 'manor' ? 84 : (kind === 'hall' ? 46 : 30);
  const extra = kind === 'manor' ? 46 : 0;      // 대저택 첨탑이 솟을 자리
  const cw = (wT + hT) * A;
  const chh = (wT + hT) * B + wallH + roofH + 4 + extra;

  // Step 10 — 지붕 색을 건물마다 고를 수 있습니다 (b.roof: blue · navy · red · teal)
  const ROOF = {
    blue: { roofL: '#4f6a86', roofR: '#5f7c9c', roofBack: '#455d78', ridge: '#374a64' },
    navy: { roofL: '#3a4f78', roofR: '#46608c', roofBack: '#31425f', ridge: '#283452' },
    red: { roofL: '#8f4a40', roofR: '#a25a4c', roofBack: '#7d4139', ridge: '#65302a' },
    teal: { roofL: '#3f6f74', roofR: '#4d848a', roofBack: '#355e63', ridge: '#2a4a4e' }
  };
  const rf = ROOF[b.roof] || (kind === 'hall' ? ROOF.red : ROOF.blue);
  const pal = Object.assign(
    { wallL: '#bcb5a6', wallR: '#9e9689', beam: '#6b4a30', door: '#4a3121', win: '#9fd0d8', winDark: '#5a8b98' },
    rf
  );

  // 반 해상도로 그린 뒤 2배 확대해 픽셀 느낌을 냅니다 (좌표는 전부 실제 크기 기준)
  const half = document.createElement('canvas');
  half.width = Math.ceil(cw / 2);
  half.height = Math.ceil(chh / 2);
  const g = half.getContext('2d');
  g.imageSmoothingEnabled = false;

  {
    const S = 0.5;
    const P = (x, y) => [x * S, y * S];

    const poly = (pts, fill, stroke) => {
      g.beginPath();
      const p0 = P(pts[0][0], pts[0][1]);
      g.moveTo(p0[0], p0[1]);
      for (let i = 1; i < pts.length; i++) {
        const p = P(pts[i][0], pts[i][1]);
        g.lineTo(p[0], p[1]);
      }
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
    };

    const add = (p, q) => [p[0] + q[0], p[1] + q[1]];

    const Bv = [wT * A, chh];
    const Lv = [0, chh - wT * B];
    const Rv = [cw, chh - hT * B];
    const Tv = [hT * A, chh - (wT + hT) * B];
    const up = [0, -wallH];

    // ── 벽면 ──
    poly([Lv, Bv, add(Bv, up), add(Lv, up)], pal.wallL);
    poly([Bv, Rv, add(Rv, up), add(Bv, up)], pal.wallR);

    // 벽 하단 어두운 띠
    poly([Lv, Bv, add(Bv, [0, -14]), add(Lv, [0, -14])], 'rgba(0,0,0,0.16)');
    poly([Bv, Rv, add(Rv, [0, -14]), add(Bv, [0, -14])], 'rgba(0,0,0,0.22)');

    // Step 8c — 시트의 돌벽처럼 벽돌 줄눈을 얕게 그립니다.
    for (const v of [0.16, 0.32, 0.46, 0.72, 0.86]) {
      poly([add(Lv, [0, -wallH * v]), add(Bv, [0, -wallH * v]), add(Bv, [0, -wallH * v - 1.5]), add(Lv, [0, -wallH * v - 1.5])], 'rgba(72,62,48,0.20)');
      poly([add(Bv, [0, -wallH * v]), add(Rv, [0, -wallH * v]), add(Rv, [0, -wallH * v - 1.5]), add(Bv, [0, -wallH * v - 1.5])], 'rgba(60,50,38,0.24)');
    }

    // 벽 중간 들보
    const beamAt = (O, A2, v) => poly([add(O, [0, -wallH * v]), add(A2, [0, -wallH * v]), add(A2, [0, -wallH * v - 5]), add(O, [0, -wallH * v - 5])], pal.beam);
    beamAt(Lv, Bv, 0.55);
    beamAt(Bv, Rv, 0.55);

    // 창문(오른쪽 벽) / 문(왼쪽 벽)
    const faceQuad = (O, A2, u0, u1, v0, v1, fill) => {
      const pt = (u, v) => add([O[0] + (A2[0] - O[0]) * u, O[1] + (A2[1] - O[1]) * u], [0, -wallH * v]);
      poly([pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)], fill);
      return { pt };
    };

    const winCount = isHall ? 3 : 2;
    for (let i = 0; i < winCount; i++) {
      const u0 = 0.14 + i * (0.72 / winCount);
      const u1 = u0 + 0.16;
      faceQuad(Bv, Rv, u0, u1, 0.18, 0.5, pal.winDark);
      faceQuad(Bv, Rv, u0 + 0.02, u1 - 0.02, 0.22, 0.46, pal.win);
    }
    if (kind === 'manor') {
      // 장미창 — 둥근 창 하나를 크게
      faceQuad(Bv, Rv, 0.4, 0.62, 0.5, 0.82, pal.winDark);
      faceQuad(Bv, Rv, 0.43, 0.59, 0.55, 0.78, pal.win);
      faceQuad(Bv, Rv, 0.4, 0.62, 0.52, 0.55, '#7a5a3a');
    }

    // 문
    faceQuad(Lv, Bv, 0.62, 0.86, 0, 0.5, pal.door);
    faceQuad(Lv, Bv, 0.62, 0.86, 0.5, 0.54, pal.beam);

    // ── 지붕 ──
    const topB = add(Bv, up);
    const topL = add(Lv, up);
    const topR = add(Rv, up);
    const topT = add(Tv, up);
    const cc = [(topT[0] + topB[0]) / 2, (topT[1] + topB[1]) / 2];
    const grow = (p, k) => [cc[0] + (p[0] - cc[0]) * k, cc[1] + (p[1] - cc[1]) * k];
    const over = kind === 'manor' ? 1.02 : 1.1;   // Step 10 — 대저택은 처마를 좁게
    const eT = grow(topT, over);
    const eL = grow(topL, over);
    const eR = grow(topR, over);
    const eB = grow(topB, over);
    const apex = [cc[0], cc[1] - roofH];

    poly([eT, eL, apex], pal.roofBack);
    poly([eT, eR, apex], pal.roofBack);
    poly([eL, eB, apex], pal.roofL);
    poly([eB, eR, apex], pal.roofR);

    // 지붕 능선/마감
    poly([eL, eB, apex], null, pal.ridge);
    poly([eB, eR, apex], null, pal.ridge);
    poly([eT, eL, apex], null, 'rgba(0,0,0,0.25)');
    poly([eT, eR, apex], null, 'rgba(0,0,0,0.25)');

    // 용마루 기와 줄
    for (let i = 1; i <= 2; i++) {
      const k = i / 3;
      const p1 = [eL[0] + (apex[0] - eL[0]) * k, eL[1] + (apex[1] - eL[1]) * k];
      const p2 = [eB[0] + (apex[0] - eB[0]) * k, eB[1] + (apex[1] - eB[1]) * k];
      poly([p1, p2, [p2[0] + 3, p2[1] + 2], [p1[0] + 3, p1[1] + 2]], 'rgba(0,0,0,0.10)');
    }

    // 꼭대기 장식
    poly([[apex[0] - 4, apex[1]], [apex[0] + 4, apex[1]], [apex[0], apex[1] - 12]], pal.ridge);
    poly([[apex[0] - 2, apex[1] - 6], [apex[0] + 2, apex[1] - 6], [apex[0], apex[1] - 14]], '#c9a24a');

    // 벽 윤곽
    poly([Lv, Bv, topB, topL], null, 'rgba(60,44,28,0.55)');
    poly([Bv, Rv, topR, topB], null, 'rgba(60,44,28,0.55)');

    /* Step 10 — 대저택(성당풍): 용마루 위로 푸른 첨탑과 좌우 작은 첨탑, 깃대 */
    if (kind === 'manor') {
      const spikeTop = [apex[0], Math.max(8, apex[1] - (extra - 6))];
      poly([[apex[0] - 9, apex[1] + 2], [apex[0] + 9, apex[1] + 2], spikeTop], pal.roofR);
      poly([[apex[0], apex[1] + 2], [apex[0] + 9, apex[1] + 2], spikeTop], pal.ridge);
      poly([[apex[0] - 9, apex[1] + 2], [apex[0], apex[1] + 2], spikeTop], pal.roofL);
      for (let i = 1; i <= 3; i++) {
        const y = apex[1] - ((extra - 6) * i) / 4;
        const half = 9 * (1 - (i / 4));
        poly([[apex[0] - half, y], [apex[0] + half, y], [apex[0] + half, y + 2], [apex[0] - half, y + 2]], 'rgba(0,0,0,0.14)');
      }
      poly([[spikeTop[0] - 3, spikeTop[1] + 2], [spikeTop[0] + 3, spikeTop[1] + 2], [spikeTop[0], spikeTop[1] - 12]], '#c9a24a');
      // 좌우 작은 첨탑
      for (const k of [0.16, 0.84]) {
        const rx0 = eL[0] + (eB[0] - eL[0]) * k;
        const ry0 = eL[1] + (eB[1] - eL[1]) * k - 6;
        poly([[rx0 - 7, ry0], [rx0 + 7, ry0], [rx0, ry0 - 26]], pal.roofR);
        poly([[rx0 - 7, ry0], [rx0, ry0], [rx0, ry0 - 26]], pal.roofL);
        poly([[rx0 - 2, ry0 - 22], [rx0 + 2, ry0 - 22], [rx0, ry0 - 30]], '#c9a24a');
      }
      // 정문 차양
      const doorC = [Lv[0] + (Bv[0] - Lv[0]) * 0.74, Lv[1] + (Bv[1] - Lv[1]) * 0.74];
      poly([[doorC[0] - 26, doorC[1] - 44], [doorC[0] + 26, doorC[1] - 40], [doorC[0] + 22, doorC[1] - 34], [doorC[0] - 30, doorC[1] - 38]], pal.roofL);
    }
  }

  return canvasTexture(scene, key, cw, chh, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(half, 0, 0, half.width, half.height, 0, 0, cw, chh);
  });
}

/* ─────────────────────────── 캐릭터 ─────────────────────────── */

/* Step 4.5 — 남자/여자 두 스프라이트.
 * 「달의 계승자」 톤(검은 외곽선 + 파스텔 몸통)을 유지하면서,
 * 작은 크기에서도 한눈에 구분되게
 *   여자 = 긴 머리(어깨까지 내려오는 옆머리) + 퍼지는 치마 실루엣 + 가는 팔
 *   남자 = 짧은 머리 + 바지 실루엣 + 넓은 어깨
 * 로 그립니다. 모든 픽셀은 코드로만 찍습니다(외부 이미지 없음).
 */

const HERO_W = 16;
const HERO_H = 24;
const HERO_OUTLINE = '#211710';

/**
 * 16×24 픽셀 격자를 만듭니다. 색 문자열 또는 null.
 * 실루엣을 먼저 채운 뒤, 바깥과 맞닿은 칸에 검은 외곽선을 두릅니다.
 */
function heroPixels(pal, gender, frame) {
  const w = HERO_W;
  const h = HERO_H;
  const px = new Array(w * h).fill(null);
  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    px[y * w + x] = c;
  };
  const rect = (x, y, rw, rh, c) => {
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) set(x + i, y + j, c);
  };
  const female = gender === 'female';

  if (female) {
    /* ── 여자: 긴 머리 + 치마 ── */
    // 뒷머리 (머리 위 + 양옆으로 길게)
    rect(4, 1, 8, 3, pal.hair);
    rect(3, 2, 1, 3, pal.hairL);
    rect(2, 5, 2, 10, pal.hair);        // 왼쪽 긴 머리
    rect(12, 5, 2, 10, pal.hair);       // 오른쪽 긴 머리
    rect(2, 15, 1, 1, pal.hairD || pal.hair);
    rect(13, 15, 1, 1, pal.hairD || pal.hair);

    // 얼굴
    rect(5, 4, 6, 4, pal.skin);
    rect(5, 3, 6, 1, pal.hair);         // 앞머리
    set(6, 6, '#2a2018');
    set(9, 6, '#2a2018');
    set(5, 7, 'rgba(0,0,0,0.10)');
    rect(7, 8, 2, 1, pal.skin);         // 목

    // 어깨·몸통 (남자보다 좁게)
    rect(5, 9, 6, 5, pal.tunic);
    rect(5, 9, 6, 1, pal.trim);
    rect(5, 13, 6, 1, pal.trim);         // 허리띠
    // 팔
    rect(4, 10, 1, 5, pal.tunicD);
    rect(11, 10, 1, 5, pal.tunicD);
    set(4, 15, pal.skin);
    set(11, 15, pal.skin);

    // 치마 (아래로 퍼지는 실루엣)
    rect(5, 14, 6, 1, pal.tunicD);
    rect(4, 15, 8, 2, pal.tunic);
    rect(3, 17, 10, 1, pal.tunic);
    rect(2, 18, 12, 1, pal.tunicD);      // 치맛단

    // 다리·부츠 (가는 다리)
    if (frame === 0) {
      rect(6, 19, 1, 2, pal.pants);
      rect(9, 19, 1, 2, pal.pants);
      rect(6, 21, 1, 2, pal.boots);
      rect(9, 21, 1, 2, pal.boots);
    } else {
      rect(6, 19, 1, 1, pal.pants);
      rect(9, 19, 1, 2, pal.pants);
      rect(6, 20, 1, 2, pal.boots);
      rect(9, 21, 1, 2, pal.boots);
    }

    // 장식: 어깨 견장 + 머리 핀
    set(5, 10, pal.trim);
    set(10, 10, pal.trim);
    set(4, 3, '#e8d9a9');
  } else {
    /* ── 남자: 짧은 머리 + 바지 ── */
    rect(4, 1, 8, 5, pal.hair);
    rect(5, 2, 3, 1, pal.hairL);
    rect(4, 2, 1, 2, pal.hairL);

    // 얼굴
    rect(5, 5, 6, 4, pal.skin);
    set(6, 7, '#2a2018');
    set(9, 7, '#2a2018');
    set(5, 8, 'rgba(0,0,0,0.12)');
    rect(7, 9, 2, 1, pal.skin);         // 목

    // 망토/어깨 (넓게)
    rect(3, 10, 10, 7, pal.tunic);
    rect(3, 14, 10, 3, pal.tunicD);
    rect(4, 10, 8, 1, pal.trim);         // 어깨 장식
    rect(4, 16, 8, 1, pal.trim);         // 벨트

    // 팔
    rect(3, 11, 2, 5, pal.tunicD);
    rect(11, 11, 2, 5, pal.tunicD);
    rect(3, 15, 2, 2, pal.skin);
    rect(11, 15, 2, 2, pal.skin);

    // 다리
    if (frame === 0) {
      rect(5, 17, 2, 5, pal.pants);
      rect(9, 17, 2, 5, pal.pants);
      rect(5, 21, 2, 2, pal.boots);
      rect(9, 21, 2, 2, pal.boots);
    } else {
      rect(5, 17, 2, 4, pal.pants);
      rect(9, 18, 2, 4, pal.pants);
      rect(5, 20, 2, 2, pal.boots);
      rect(9, 21, 2, 2, pal.boots);
    }

    // 어깨 견장 포인트
    set(3, 11, pal.trim);
    set(12, 11, pal.trim);
  }

  // 검은 외곽선 — 실루엣 바로 바깥 칸 (대각선까지 메워 네 귀퉁이가 성기지 않게)
  const out = px.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[y * w + x]) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (px[ny * w + nx]) { near = true; break; }
        }
      }
      if (near) out[y * w + x] = HERO_OUTLINE;
    }
  }
  return out;
}

function drawHeroSprite(g, pal, gender, frame) {
  const px = heroPixels(pal, gender, frame);
  for (let y = 0; y < HERO_H; y++) {
    for (let x = 0; x < HERO_W; x++) {
      const c = px[y * HERO_W + x];
      if (!c) continue;
      g.fillStyle = c;
      g.fillRect(x, y, 1, 1);
    }
  }
}

/** 게임용 캐릭터 텍스처 — 성별마다 앞·뒤·옆 그림과 걷기 프레임(Step 8c 시트)
 *  2026-11-27 — 걷기 4단계를 위해 한 발짝 그림의 좌우 반전(stepAlt)과
 *  옆·뒤 그림의 다리 흔들기 프레임(sideStep/sideStepAlt 등)을 함께 만듭니다. */
function makeCharTextures(scene, paletteIndex, gender) {
  const pal = CHAR_PALETTES[paletteIndex % CHAR_PALETTES.length];
  const sex = gender === 'female' ? 'female' : 'male';

  /* Step 12 — 새 플레이어 캐릭터 시트: 3/4 앞모습 아이들 1 + 걷기 3프레임.
   * 왼쪽으로 걸을 때는 main.js가 setFlipX로 그림을 뒤집습니다. */
  if (typeof sheetKey === 'function') {
    const ab = sex === 'female' ? 'f' : 'm';
    const q = (n) => sheetKey(scene, 'hero2_' + n);
    const walk4 = [q(ab + '_idle'), q(ab + '_walk1'), q(ab + '_walk2'), q(ab + '_walk3')];
    if (walk4.every(Boolean)) {
      return { idle: walk4[0], walk4, gender: sex, sheet: true };
    }
  }

  const set = sex === 'female'
    ? { idle: 'hero_female_front', step: 'hero_female_step', back: 'hero_female_back', side: 'hero_female_front' }
    : { idle: 'hero_male_front', step: 'hero_male_step', back: 'hero_male_back', side: 'hero_male_side' };

  if (sheetKey(scene, set.idle)) {
    const art = (n) => (n && sheetKey(scene, n)) || artKey(set.idle);
    const idle = art(set.idle);
    const step = art(set.step);
    const back = art(set.back);
    const side = art(set.side);
    return {
      idle, step, back, side,
      // 두 번째 발짝 — 시트에 없는 방향은 다리만 1px 밀어 만듭니다
      stepAlt: mirrorTexture(scene, step, step + '-alt'),
      sideStep: walkShiftTexture(scene, side, side + '-step', 1, 1),
      sideStepAlt: walkShiftTexture(scene, side, side + '-step2', -1, 0),
      backStep: walkShiftTexture(scene, back, back + '-step', 1, 1),
      backStepAlt: walkShiftTexture(scene, back, back + '-step2', -1, 0),
      gender: sex, sheet: true
    };
  }

  const keys = [];

  for (let frame = 0; frame < 2; frame++) {
    const key = 'hero-' + sex + '-' + paletteIndex + '-' + frame;
    canvasTexture(scene, key, HERO_W, HERO_H, (g) => drawHeroSprite(g, pal, sex, frame));
    keys.push(key);
  }

  return { idle: keys[0], step: keys[1], back: keys[0], side: keys[0], gender: sex, sheet: false };
}

/** 그림 키를 좌우로 뒤집은 텍스처 — 발을 바꾸는 두 번째 발짝 */
function mirrorTexture(scene, srcKey, newKey) {
  if (!srcKey) return null;
  if (scene.textures.exists(newKey)) return newKey;
  const src = scene.textures.get(srcKey).getSourceImage();
  return canvasTexture(scene, newKey, src.width, src.height, (g) => {
    g.translate(src.width, 0);
    g.scale(-1, 1);
    g.drawImage(src, 0, 0);
  });
}

/** 그림의 다리 부분만 dx·dy 픽셀 밀어 만든 걷기 프레임 — 옆·뒤를 걷는 느낌 */
function walkShiftTexture(scene, srcKey, newKey, dx, dy) {
  if (!srcKey) return null;
  if (scene.textures.exists(newKey)) return newKey;
  const src = scene.textures.get(srcKey).getSourceImage();
  const w = src.width;
  const h = src.height;
  const legY = Math.round(h * 0.62);
  return canvasTexture(scene, newKey, w, h, (g) => {
    g.drawImage(src, 0, 0);
    g.clearRect(0, legY, w, h - legY);
    g.drawImage(src, 0, legY, w, h - legY, dx, legY + dy, w, h - legY);
  });
}

/**
 * 캐릭터 선택·생성 카드용 미리보기 — 게임에 나오는 바로 그 스프라이트를
 * 캔버스에 그려 data URL로 돌려줍니다(외부 이미지 파일 없음).
 */
function heroSpriteDataUrl(gender, paletteIndex) {
  const pal = CHAR_PALETTES[Math.abs(Number(paletteIndex) || 0) % CHAR_PALETTES.length];
  const sex = gender === 'female' ? 'female' : 'male';
  // Step 12 — 새 시트의 아이들 그림(작은 도트를 3배로 키워 또렷하게)
  const art = (typeof sheetArtImage === 'function')
    ? (sheetArtImage('hero2_' + (sex === 'female' ? 'f' : 'm') + '_idle')
      || sheetArtImage(sex === 'female' ? 'hero_female_front' : 'hero_male_front'))
    : null;
  if (art) {
    const k = 3;
    const cv = document.createElement('canvas');
    cv.width = art.naturalWidth * k;
    cv.height = art.naturalHeight * k;
    const g2 = cv.getContext('2d');
    g2.imageSmoothingEnabled = false;
    g2.drawImage(art, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  }
  const canvas = document.createElement('canvas');
  canvas.width = HERO_W;
  canvas.height = HERO_H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  drawHeroSprite(g, pal, sex, 0);
  return canvas.toDataURL('image/png');
}

/* ─────────────────────────── 그림자 ─────────────────────────── */

function makeShadowTexture(scene) {
  return canvasTexture(scene, 'shadow', 40, 20, (g) => {
    castShadowCanvas(g, 40, 20);
  });
}

/* ─────────── 2026-11-28 — 바닥에 드리우는 그림자(ground shadow) ───────────
 * 빛은 화면 왼쪽 위에서 오른쪽 아래로 비스듬히 들어옵니다.
 * 그림 한 장의 **접지점**(AT: 가로 0.34 · 세로 0.38)이 물체가 땅에 닿는 자리입니다.
 * main.js의 addGroundShadow가 이 점을 물체 발밑에 놓으므로, 발밑은 진하고
 * 몸통·꼬리가 오른쪽 아래 바닥으로 뚜렷하게 뻗어 나갑니다.
 * 색은 살짝 푸른 흑색이라 초록 잔디·회색 돌바닥·나무 마루 위에서 모두 그림자로 읽힙니다.
 *   shadow-cast    큰 물체(건물·나무·소품)용 160×80
 *   shadow-cast-s  사람·작은 소품용 44×22
 */
const SHADOW_ANCHOR = { x: 0.34, y: 0.38 };

function castShadowCanvas(g, w, h) {
  const RGB = '20,30,52';          // 살짝 푸른 흑색
  /* 타원 하나를 (cx, cy) 중심·반지름 (rx, ry)로 칠합니다.
   * 원형 그라디언트를 세로로 눌러 그려 어떤 비율에서도 가장자리가 뭉개지지 않습니다. */
  const blob = (cx, cy, rx, ry, a0, a1) => {
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    const grd = g.createRadialGradient(0, 0, 1, 0, 0, rx);
    grd.addColorStop(0, 'rgba(' + RGB + ',' + a0 + ')');
    grd.addColorStop(0.70, 'rgba(' + RGB + ',' + a1 + ')');
    grd.addColorStop(1, 'rgba(' + RGB + ',0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  // 꼬리(가장 멀리) → 몸통 → 접지(발밑) 순서로 겹칩니다
  blob(w * 0.78, h * 0.74, w * 0.24, h * 0.26, 0.50, 0.26);
  blob(w * 0.56, h * 0.55, w * 0.28, h * 0.30, 0.78, 0.46);
  blob(w * SHADOW_ANCHOR.x, h * SHADOW_ANCHOR.y, w * 0.23, h * 0.26, 1.0, 0.72);
}

function makeCastShadowTextures(scene) {
  canvasTexture(scene, 'shadow-cast', 160, 80, (g) => castShadowCanvas(g, 160, 80));
  canvasTexture(scene, 'shadow-cast-s', 44, 22, (g) => castShadowCanvas(g, 44, 22));
  return { wide: 'shadow-cast', small: 'shadow-cast-s' };
}

/* ════════════════════════ Step 2 · 전투 ════════════════════════ */

/**
 * 몬스터 구름 (필드). 반투명 안개 덩어리 안에 몬스터 실루엣이 비칩니다.
 * 32×18 로 그린 뒤 4배 확대해 픽셀 느낌을 냅니다.
 */
const ELEMENT_LOOK = {
  fire: {
    cloud: { light: '255,196,150', mid: '226,120,72', dark: '176,74,42', inner: '92,32,16', eye: '255,238,170' },
    mon: { body: '#8a3a26', bodyD: '#5e2114', bodyL: '#c4643c', horn: '#ffb26a', eye: '#ffe38a', accent: '#ff8a45' }
  },
  water: {
    cloud: { light: '176,222,244', mid: '116,170,206', dark: '78,126,164', inner: '30,54,78', eye: '196,244,255' },
    mon: { body: '#2f5d80', bodyD: '#1d3d57', bodyL: '#5a96ba', horn: '#a8e2f6', eye: '#d8f7ff', accent: '#7fd4f2' }
  },
  earth: {
    cloud: { light: '222,204,166', mid: '176,150,108', dark: '132,108,74', inner: '62,48,32', eye: '255,226,150' },
    mon: { body: '#6b563a', bodyD: '#453521', bodyL: '#9a7d54', horn: '#d8bd8a', eye: '#ffe6a8', accent: '#c9a26a' }
  },
  wind: {
    cloud: { light: '200,244,222', mid: '140,202,176', dark: '98,156,132', inner: '36,64,54', eye: '214,255,238' },
    mon: { body: '#2f6b56', bodyD: '#1d493a', bodyL: '#57a184', horn: '#a8e9c8', eye: '#dcfff0', accent: '#8fe3b0' }
  }
};

/* 2026-11-28 — 몬스터 강함 단계별 안개 색.
 * 약한 몬스터는 연한 회색, 강해질수록 청록 → 주황/진붉은 → 보라/검붉은으로 갈립니다.
 * (필드에서 멀리서도 "저건 강하다"가 색으로 읽히게) */
const MIST_TIERS = {
  1: { light: '232,232,238', mid: '186,186,204', dark: '138,138,164', inner: '72,70,94', eye: '240,244,255' },
  2: { light: '176,236,238', mid: '96,184,208', dark: '52,132,160', inner: '20,60,84', eye: '206,250,255' },
  3: { light: '255,208,158', mid: '238,132,68', dark: '184,66,36', inner: '92,26,12', eye: '255,238,186' },
  4: { light: '228,180,255', mid: '150,82,206', dark: '98,34,118', inner: '44,6,52', eye: '255,198,255' }
};

function makeCloudTextures(scene) {
  const keys = {};

  for (const element of ELEMENT_ORDER) {
    const t = ELEMENT_LOOK[element].cloud;
    const key = 'cloud-' + element;

    // Step 8c — 필드의 몬스터도 시트 그림. 발밑에 옅은 안개만 깔아 줍니다.
    const art = sheetKey(scene, 'monster_' + element);
    if (art) {
      canvasTexture(scene, key, 128, 72, (g) => {
        const mist = g.createRadialGradient(64, 64, 3, 64, 64, 52);
        mist.addColorStop(0, 'rgba(' + t.light + ',0.30)');
        mist.addColorStop(0.55, 'rgba(' + t.mid + ',0.16)');
        mist.addColorStop(1, 'rgba(' + t.dark + ',0)');
        g.fillStyle = mist;
        g.beginPath();
        g.ellipse(64, 64, 52, 9, 0, 0, Math.PI * 2);
        g.fill();
        g.drawImage(scene.textures.get(art).getSourceImage(), 16, 0, 96, 64);
      });
      keys[element] = key;
      continue;
    }

    canvasTexture(scene, key, 128, 72, (g) => {
      const small = document.createElement('canvas');
      small.width = 32;
      small.height = 18;
      const s = small.getContext('2d');
      s.imageSmoothingEnabled = false;

      const blob = (cx, cy, rx, ry, color) => {
        s.fillStyle = color;
        s.beginPath();
        s.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        s.fill();
      };

      // 안개 덩어리 (아래쪽은 살짝 어둡게)
      blob(9, 12, 5.2, 4.2, 'rgba(' + t.mid + ',0.40)');
      blob(13.5, 9.6, 6.4, 5.0, 'rgba(' + t.light + ',0.44)');
      blob(19, 9.2, 6.8, 5.2, 'rgba(' + t.light + ',0.42)');
      blob(24.5, 12, 5.0, 4.0, 'rgba(' + t.mid + ',0.40)');
      blob(16, 13.4, 6.0, 4.4, 'rgba(' + t.mid + ',0.34)');
      blob(21.5, 13.6, 5.2, 4.0, 'rgba(' + t.dark + ',0.34)');
      blob(6.5, 13.6, 3.6, 3.0, 'rgba(' + t.dark + ',0.30)');
      blob(27, 13.4, 3.4, 2.8, 'rgba(' + t.dark + ',0.30)');

      // 안쪽 몬스터 실루엣 — 흐릿하게
      s.fillStyle = 'rgba(' + t.inner + ',0.36)';
      s.beginPath();
      s.ellipse(16.5, 12.2, 5.2, 4.2, 0, 0, Math.PI * 2);
      s.fill();
      s.beginPath();
      s.ellipse(16.8, 9.6, 3.4, 3.0, 0, 0, Math.PI * 2);
      s.fill();
      // 뿔
      s.beginPath();
      s.moveTo(13.6, 8.0);
      s.lineTo(15.2, 6.0);
      s.lineTo(15.6, 8.4);
      s.closePath();
      s.fill();
      s.beginPath();
      s.moveTo(19.6, 8.0);
      s.lineTo(18.2, 6.0);
      s.lineTo(17.8, 8.4);
      s.closePath();
      s.fill();

      // 반짝이는 눈
      s.fillStyle = 'rgba(' + t.eye + ',0.72)';
      s.fillRect(15, 9, 1, 1);
      s.fillRect(18, 9, 1, 1);

      // 아래로 흘러내리는 안개 자락
      s.fillStyle = 'rgba(' + t.mid + ',0.26)';
      s.fillRect(11, 16, 3, 1);
      s.fillRect(16, 17, 4, 1);
      s.fillRect(22, 16, 2, 1);

      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, 32, 18, 0, 0, 128, 72);
    });
    keys[element] = key;
  }

  return keys;
}

/** 전투 배경 — 숲 바닥 + 어두운 비네트 (외부 이미지 없음) */
function makeBattleBackground(scene) {
  const key = 'battle-bg';
  const W = 480;
  const H = 270;

  // Step 8c — 시트의 숲 톤(잔디 결 + 나무 실루엣)으로 전투 배경을 다시 그렸습니다.
  const grass = sheetKey(scene, 'patch_grass_dark');
  const trees = ['tree_broad', 'tree_cypress', 'tree_fir'].map((n) => sheetKey(scene, n)).filter(Boolean);

  if (grass && trees.length) {
    return canvasTexture(scene, key, W, H, (g) => {
      const src = (k) => scene.textures.get(k).getSourceImage();
      const horizon = H * 0.42;

      // 1) 위쪽은 어두운 수관
      const sky = g.createLinearGradient(0, 0, 0, horizon + 12);
      sky.addColorStop(0, '#0f1d16');
      sky.addColorStop(0.7, '#1c2f23');
      sky.addColorStop(1, '#2b4330');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, horizon + 12);

      // 2) 먼 나무 실루엣 (작고 어둡게)
      g.save();
      g.globalAlpha = 0.85;
      if ('filter' in g) g.filter = 'brightness(0.34) saturate(0.7)';
      const far = [0.06, 0.24, 0.44, 0.63, 0.82, 0.96];
      far.forEach((fx, i) => {
        const img = src(trees[i % trees.length]);
        const hh = 96 + (i % 3) * 16;
        const ww = Math.round(img.width * (hh / img.height));
        g.drawImage(img, Math.round(fx * W - ww / 2), Math.round(horizon - hh + 18), ww, hh);
      });
      g.restore();

      // 3) 바닥 — 시트의 잔디 결을 가로로 늘여 깝니다
      g.save();
      const floorBase = g.createLinearGradient(0, horizon - 6, 0, H);
      floorBase.addColorStop(0, '#2c4028');
      floorBase.addColorStop(0.45, '#24361f');
      floorBase.addColorStop(1, '#16241a');
      g.fillStyle = floorBase;
      g.fillRect(0, horizon - 8, W, H - horizon + 8);

      const pat = src(grass);
      for (let y = Math.round(horizon - 4); y < H; y += 26) {
        const t = (y - horizon) / (H - horizon);
        const scale = 1.1 + t * 1.6;
        const hh = Math.ceil(30 * scale * 0.6);
        const ww = Math.ceil(pat.width * (hh / pat.height));
        for (let x = -((y % 2) ? ww / 2 : 0); x < W; x += ww - 1) {
          g.globalAlpha = 0.55 + t * 0.35;
          if ('filter' in g) g.filter = 'brightness(' + (0.5 + t * 0.35).toFixed(2) + ') saturate(0.9)';
          g.drawImage(pat, Math.round(x), y, ww, hh);
        }
      }
      g.restore();

      // 4) 가운데 빈터 빛
      const light = g.createRadialGradient(W * 0.5, H * 0.72, 10, W * 0.5, H * 0.72, W * 0.6);
      light.addColorStop(0, 'rgba(176,196,132,0.16)');
      light.addColorStop(0.6, 'rgba(120,144,96,0.06)');
      light.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = light;
      g.fillRect(0, 0, W, H);

      // 5) 지평선 안개
      const haze = g.createLinearGradient(0, horizon - 26, 0, horizon + 34);
      haze.addColorStop(0, 'rgba(120,150,120,0)');
      haze.addColorStop(0.5, 'rgba(150,178,140,0.14)');
      haze.addColorStop(1, 'rgba(90,116,88,0)');
      g.fillStyle = haze;
      g.fillRect(0, horizon - 26, W, 60);

      // 6) 비네트
      const vig = g.createRadialGradient(W / 2, H * 0.62, H * 0.3, W / 2, H * 0.62, W * 0.75);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.65, 'rgba(0,0,0,0.18)');
      vig.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = vig;
      g.fillRect(0, 0, W, H);
    });
  }

  return canvasTexture(scene, key, W, H, (g) => {
    // 하늘 대신 어두운 수관
    const sky = g.createLinearGradient(0, 0, 0, H * 0.55);
    sky.addColorStop(0, '#0d1713');
    sky.addColorStop(0.55, '#1a2b22');
    sky.addColorStop(1, '#26382b');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // 바닥 — 흙과 이끼
    const floor = g.createLinearGradient(0, H * 0.35, 0, H);
    floor.addColorStop(0, '#2f4029');
    floor.addColorStop(0.45, '#27351f');
    floor.addColorStop(1, '#131c15');
    g.fillStyle = floor;
    g.beginPath();
    g.moveTo(0, H * 0.52);
    g.quadraticCurveTo(W * 0.5, H * 0.44, W, H * 0.52);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.closePath();
    g.fill();

    // 바닥 얼룩 (2px 블록)
    let seed = 20261126;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 2600; i++) {
      const x = Math.floor(rnd() * (W / 2)) * 2;
      const y = Math.floor((H * 0.45 + rnd() * H * 0.55) / 2) * 2;
      const r = rnd();
      g.fillStyle = r < 0.5 ? 'rgba(70,96,56,0.22)' : (r < 0.8 ? 'rgba(26,36,24,0.28)' : 'rgba(104,128,84,0.14)');
      g.fillRect(x, y, 2, 2);
    }

    // 가운데 빈터 (전투 공간)
    const light = g.createRadialGradient(W * 0.5, H * 0.72, 10, W * 0.5, H * 0.72, W * 0.55);
    light.addColorStop(0, 'rgba(150,168,120,0.20)');
    light.addColorStop(0.6, 'rgba(120,140,100,0.07)');
    light.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = light;
    g.fillRect(0, 0, W, H);

    // 배경 나무 기둥 (실루엣)
    const trunk = (x, w, h, color) => {
      g.fillStyle = color;
      g.fillRect(x, H * 0.52 - h, w, h);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(x + w * 0.65, H * 0.52 - h, w * 0.35, h);
    };
    trunk(W * 0.08, 26, 150, '#101a14');
    trunk(W * 0.20, 14, 96, '#16241b');
    trunk(W * 0.72, 18, 110, '#16241b');
    trunk(W * 0.90, 30, 158, '#101a14');
    trunk(W * 0.56, 9, 70, '#1a2a1f');

    // 수관 잎
    const canopy = (cx, cy, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
      g.fill();
    };
    canopy(W * 0.06, 26, 62, '#0e1912');
    canopy(W * 0.26, 14, 52, '#12211a');
    canopy(W * 0.5, 6, 58, '#0e1912');
    canopy(W * 0.78, 16, 56, '#12211a');
    canopy(W * 0.95, 30, 60, '#0e1912');

    // 풀 포기
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(rnd() * W);
      const y = Math.floor(H * 0.55 + rnd() * H * 0.42);
      g.fillStyle = rnd() < 0.5 ? 'rgba(96,132,72,0.35)' : 'rgba(64,96,54,0.4)';
      g.fillRect(x, y, 1, 3);
      g.fillRect(x + 2, y + 1, 1, 2);
    }

    // 어두운 비네트
    const vig = g.createRadialGradient(W / 2, H * 0.62, H * 0.28, W / 2, H * 0.62, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.65, 'rgba(0,0,0,0.22)');
    vig.addColorStop(1, 'rgba(0,0,0,0.66)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
  });
}

/** 전투 몬스터 — 안개에서 모습을 드러낸 그림자 짐승 (32×32 픽셀), 속성별 색 */
function makeMonsterTextures(scene) {
  // Step 8c — 시트의 몬스터(사슴뿔 짐승·골렘·슬라임·늑대)
  const artMap = { fire: 'monster_fire', water: 'monster_water', earth: 'monster_earth', wind: 'monster_wind' };
  if (ELEMENT_ORDER.every((el) => sheetKey(scene, artMap[el]))) {
    const keys = {};
    for (const el of ELEMENT_ORDER) keys[el] = artKey(artMap[el]);
    return keys;
  }

  const keys = {};

  for (const element of ELEMENT_ORDER) {
    const p = ELEMENT_LOOK[element].mon;
    const key = 'monster-' + element;
    canvasTextureOutlined(scene, key, 32, 32, (g) => {
      const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

      // 몸통 (아래로 흐트러지는 안개)
      px(8, 14, 16, 11, p.body);
      px(10, 12, 12, 4, p.body);
      px(6, 17, 3, 6, p.bodyD);
      px(23, 17, 3, 6, p.bodyD);
      px(8, 25, 4, 2, p.bodyD);
      px(14, 25, 3, 3, p.bodyD);
      px(20, 25, 4, 2, p.bodyD);
      px(11, 27, 2, 2, p.bodyD);
      px(18, 27, 2, 3, p.bodyD);

      // 위쪽 하이라이트
      px(10, 12, 12, 1, p.bodyL);
      px(9, 13, 4, 2, p.bodyL);
      px(15, 16, 6, 1, p.bodyL);

      // 뿔
      px(8, 6, 2, 6, p.horn);
      px(7, 4, 2, 3, p.horn);
      px(22, 6, 2, 6, p.horn);
      px(23, 4, 2, 3, p.horn);

      // 눈 ( glow )
      px(11, 15, 4, 3, '#1a1a24');
      px(17, 15, 4, 3, '#1a1a24');
      px(12, 16, 2, 2, p.eye);
      px(18, 16, 2, 2, p.eye);

      // 입
      px(14, 20, 4, 1, '#151722');
      px(13, 21, 1, 1, '#151722');
      px(18, 21, 1, 1, '#151722');

      // 몸통 점박이
      px(11, 22, 1, 1, p.bodyL);
      px(20, 23, 1, 1, p.bodyL);

      // 속성 표식 — 몸통에 새겨진 룬
      px(15, 18, 2, 2, p.accent);
      px(13, 18, 1, 1, p.accent);
      px(18, 18, 1, 1, p.accent);

      // 속성별 장식
      if (element === 'fire') {
        px(15, 3, 2, 3, p.accent);   // 머리 위 불꽃
        px(14, 5, 1, 2, p.accent);
        px(17, 5, 1, 2, p.accent);
      } else if (element === 'water') {
        px(15, 2, 2, 4, p.accent);   // 고드름
        px(12, 8, 1, 2, p.accent);
        px(19, 8, 1, 2, p.accent);
      } else if (element === 'earth') {
        px(9, 10, 4, 2, p.accent);   // 바위 돌기
        px(19, 10, 4, 2, p.accent);
        px(15, 24, 2, 2, p.accent);
      } else if (element === 'wind') {
        px(5, 21, 4, 1, p.accent);   // 휘돌이 줄기
        px(23, 23, 4, 1, p.accent);
        px(4, 23, 3, 1, p.bodyL);
      }
    });
    keys[element] = key;
  }

  return keys;
}

/** 베기 자국 — 때리기 연출용 */
function makeSlashTexture(scene) {
  const key = 'slash';
  // Step 8c — 시트의 초승달 궤적(때리기 연출). 'slash' 키로 복사해 둡니다.
  const art = sheetKey(scene, 'fx_crescent_strong');
  if (art) {
    const img = scene.textures.get(art).getSourceImage();
    return canvasTexture(scene, key, 48, 48, (g) => {
      g.imageSmoothingEnabled = false;
      const k = Math.min(48 / img.width, 48 / img.height);
      const w = Math.round(img.width * k);
      const h = Math.round(img.height * k);
      g.drawImage(img, Math.round((48 - w) / 2), Math.round((48 - h) / 2), w, h);
    });
  }
  return canvasTexture(scene, key, 48, 48, (g) => {
    g.clearRect(0, 0, 48, 48);
    g.strokeStyle = 'rgba(255,246,214,0.95)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(24, 30, 20, -2.5, -0.7);
    g.stroke();
    g.strokeStyle = 'rgba(255,246,214,0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(24, 26, 24, -2.6, -0.5);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(4, 24, 16, 2);
  });
}

/* ════════════════════ Step 3 · 전직 교관 · 오러 검기 ════════════════════ */

/**
 * 전직 교관 NPC — 광장에 서서 오러를 골라 주는 사람.
 * 로브·지팡이·회색 수염. 외부 이미지 없이 16×26 픽셀 그림을 2배로 그립니다.
 */
function makeInstructorTexture(scene) {
  const art = sheetKey(scene, 'npc_instructor');
  if (art) return art;
  return canvasTextureOutlined(scene, 'npc-instructor', 16, 26, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // 지팡이
    px(2, 7, 1, 19, '#7a5a34');
    px(1, 4, 3, 3, '#c9a24a');
    px(2, 3, 1, 1, '#ffe9a8');
    px(2, 5, 1, 1, '#ffe9a8');

    // 머리 (백발 + 수염)
    px(5, 2, 7, 5, '#dcd7c9');
    px(5, 2, 7, 1, '#f2eee2');
    px(6, 4, 5, 4, '#e8c39a');
    px(6, 8, 5, 2, '#dcd7c9');
    px(7, 5, 1, 1, '#2a2018');
    px(9, 5, 1, 1, '#2a2018');

    // 로브
    px(4, 10, 9, 12, '#3d3a63');
    px(4, 10, 9, 1, '#c9a24a');
    px(4, 16, 9, 1, '#c9a24a');
    px(4, 22, 9, 2, '#2b2949');
    // 어깨 망토
    px(3, 10, 1, 6, '#2b2949');
    px(13, 10, 1, 6, '#2b2949');
    // 소매·손
    px(3, 13, 1, 4, '#4c4878');
    px(13, 13, 1, 4, '#4c4878');
    px(13, 16, 1, 1, '#e8c39a');
    // 발
    px(6, 24, 2, 2, '#33261a');
    px(10, 24, 2, 2, '#33261a');
  });
}

/* ════════════════════ Step 6 · 마을 사람 NPC ════════════════════ */

/**
 * 마을 촌장 — 인자한 노인. 갈색 도포에 흰 수염, 나무 지팡이.
 * 16×26 픽셀(교관과 같은 크기)을 2배로 그려 다른 캐릭터와 키를 맞춥니다.
 */
function makeChiefTexture(scene) {
  const art = sheetKey(scene, 'npc_chief');
  if (art) return art;
  return canvasTextureOutlined(scene, 'npc-chief', 16, 26, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // 나무 지팡이
    px(2, 9, 1, 16, '#7d5a30');
    px(1, 7, 3, 2, '#b98f46');
    px(2, 6, 1, 1, '#e2c07a');

    // 머리 — 벅적한 회백색 머리·수염
    px(5, 2, 7, 5, '#d9d3c3');
    px(5, 2, 7, 1, '#f1ecdf');
    px(6, 4, 5, 4, '#e8c39a');
    px(7, 5, 1, 1, '#2a2018');
    px(9, 5, 1, 1, '#2a2018');
    px(6, 8, 5, 4, '#e4dfd1');
    px(7, 9, 3, 3, '#f2eee4');
    px(6, 7, 1, 1, '#cfc9b9');
    px(10, 7, 1, 1, '#cfc9b9');

    // 도포 (갈색) — 자락이 넓게 퍼진 모양
    px(4, 11, 9, 11, '#6b5334');
    px(4, 11, 9, 1, '#8a6a42');
    px(4, 15, 9, 1, '#4e3b22');
    px(5, 16, 7, 6, '#755c3a');
    px(4, 22, 4, 3, '#5a4428');
    px(9, 22, 4, 3, '#5a4428');
    // 깃 — 금색 목선
    px(6, 11, 5, 1, '#c9a24a');
    px(7, 12, 3, 2, '#8a6a42');
    // 소매·손 (왼손은 지팡이를 짚음)
    px(3, 13, 1, 5, '#755c3a');
    px(13, 13, 1, 5, '#755c3a');
    px(2, 15, 2, 1, '#e8c39a');
    px(13, 17, 1, 1, '#e8c39a');

    // 금색 실록이 호사스러움을 살짝
    px(4, 12, 1, 1, '#c9a24a');
    px(12, 12, 1, 1, '#c9a24a');

    // 발
    px(6, 25, 2, 1, '#33261a');
    px(10, 25, 2, 1, '#33261a');
  });
}

/**
 * 성문 경비병 — 투구·붉은 깃·창에 남색 갑옷.
 * 성문 길목에 서서 오가는 사람을 지킵니다.
 */
function makeGuardTexture(scene) {
  const art = sheetKey(scene, 'npc_guard');
  if (art) return art;
  return canvasTextureOutlined(scene, 'npc-guard', 16, 26, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // 창
    px(1, 3, 1, 22, '#8a6a3a');
    px(1, 1, 1, 2, '#d8dce6');
    px(0, 2, 3, 1, '#aab0bc');
    px(1, 6, 1, 1, '#c9a24a');

    // 투구 + 붉은 깃
    px(8, 0, 1, 3, '#b8412f');
    px(7, 1, 3, 1, '#d4573f');
    px(5, 2, 7, 3, '#9aa1ad');
    px(5, 2, 7, 1, '#c3c9d3');
    px(4, 4, 9, 1, '#7f8792');
    px(8, 2, 1, 2, '#7f8792');

    // 얼굴
    px(6, 5, 5, 3, '#e8c39a');
    px(7, 6, 1, 1, '#2a2018');
    px(9, 6, 1, 1, '#2a2018');
    px(8, 7, 1, 1, '#c9a07a');

    // 목 · 어깨 갑옷
    px(6, 8, 5, 1, '#d8d2c2');
    px(3, 9, 2, 4, '#9aa1ad');
    px(11, 9, 2, 4, '#9aa1ad');
    px(3, 9, 2, 1, '#c3c9d3');
    px(11, 9, 2, 1, '#c3c9d3');

    // 남색 갑옷 + 금색 테두리
    px(5, 9, 7, 10, '#2f4a7a');
    px(5, 9, 7, 1, '#c9a24a');
    px(5, 15, 7, 1, '#3a2a1e');
    px(7, 10, 3, 5, '#3d5b8f');
    px(8, 10, 1, 5, '#c9a24a');

    // 팔·손 (창을 쥐움)
    px(4, 11, 1, 5, '#2f4a7a');
    px(12, 11, 1, 5, '#2f4a7a');
    px(2, 15, 2, 1, '#e8c39a');
    px(12, 16, 1, 1, '#e8c39a');

    // 다리·부채
    px(5, 19, 3, 5, '#33394a');
    px(9, 19, 3, 5, '#33394a');
    px(5, 24, 3, 2, '#2a231c');
    px(9, 24, 3, 2, '#2a231c');
  });
}

/** look 이름 → NPC 텍스처 키 (없는 이름은 교관 그림)
 *
 * 2026-11-29 — 영무 님이 보내준 NPC 도트 21명은 hdset.js에 npc_* 로 등록되어 있고,
 * hdKey(scene, 'npc_garon') 이 그 그림 텍스처를 돌려줍니다. 코드 픽셀 그림보다 먼저 씁니다.
 * (Node 테스트처럼 Phaser가 없는 곳에서는 hdKey가 null이라 예전 코드 픽셀로 그립니다) */
function makeNpcTexture(scene, look) {
  if (look && look.indexOf('npc_') === 0) {
    const hd = (typeof hdKey === 'function') ? hdKey(scene, look) : null;
    if (hd) return hd;
  }
  if (look === 'chief') return makeChiefTexture(scene);
  if (look === 'guard') return makeGuardTexture(scene);
  if (look === 'admission') return makeAdmissionTexture(scene);
  if (look === 'ranger') return makeRangerTexture(scene);
  if (look === 'envoy') return makeEnvoyTexture(scene);
  if (look === 'warlord') return makeWarlordTexture(scene);
  return makeInstructorTexture(scene);
}

/** NPC 그림의 화면 높이(px) — 이름표·퀘스트 표시·그림자를 그림 키에 맞춰 올립니다. */
function npcArtHeight(scene, key) {
  try {
    const src = scene && scene.textures && scene.textures.get(key).getSourceImage();
    if (src && src.height) return src.height;
  } catch (_) { /* 그림을 못 읽으면 기본값 */ }
  return 52;
}

/**
 * 오러 검기 궤적 — 「달의 계승자」 레퍼런스처럼 작은 캐릭터 대비 큼직하고 선명한 픽셀 초승달.
 * 32×32 로 그린 뒤 3배 확대(96×96)해 픽셀 알갱이를 크게 보이게 합니다.
 */
function makeElementSlashTextures(scene) {
  const keys = {};

  for (const element of ELEMENT_ORDER) {
    const el = ELEMENTS[element];
    const key = 'eslash-' + element;
    // Step 8c — 시트의 초승달 궤적을 오러 색으로 물들여 씁니다.
    // (다른 코드가 'eslash-<속성>' 키를 그대로 찾으므로 같은 키로 복사해 둡니다)
    const art = sheetKey(scene, 'eslash_' + element);
    if (art) {
      const img = scene.textures.get(art).getSourceImage();
      canvasTexture(scene, key, 96, 96, (g) => {
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0, 96, 96);
      });
      keys[element] = key;
      continue;
    }
    canvasTexture(scene, key, 96, 96, (g) => {
      const small = document.createElement('canvas');
      small.width = 32;
      small.height = 32;
      const s = small.getContext('2d');
      s.imageSmoothingEnabled = false;

      const OUT_R = 14.2;
      const IN_R = 12.4;
      const oc = { x: 16, y: 16 };
      const ic = { x: 19.5, y: 21.0 };

      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const dx = x + 0.5 - oc.x;
          const dy = y + 0.5 - oc.y;
          const d1 = Math.hypot(dx, dy);
          const d2 = Math.hypot(x + 0.5 - ic.x, y + 0.5 - ic.y);
          if (d1 > OUT_R || d2 <= IN_R) continue;

          const outEdge = OUT_R - d1;          // 바깥쪽 가장자리에서의 거리
          const inEdge = d2 - IN_R;            // 안쪽 가장자리에서의 거리
          const band = Math.min(outEdge, inEdge);

          let col;
          if (band < 0.9) col = el.light;             // 안쪽은 거의 흰색
          else if (band < 2.2) col = el.color;        // 가운데는 오러 색
          else col = el.mid;                          // 바깥은 진한 색

          // 픽셀 알갱이: 일부 칸은 밝게 튀게
          const h = h3(x, y, element.length * 37);
          if (band < 2.4 && (h & 7) === 0) col = el.light;
          if (band > 2.4 && (h & 3) === 0) col = el.mid;
          s.fillStyle = col;
          s.fillRect(x, y, 1, 1);
        }
      }

      // 궤적 끝의 튀는 불티(픽셀 알갱이)
      const rnd = mulberryLocal(9137 + element.length * 71);
      for (let i = 0; i < 26; i++) {
        const a = -2.45 + rnd() * 1.55;              // 초승달 바깥쪽 방향
        const r = OUT_R + 1 + rnd() * 5.5;
        const sx = Math.round(oc.x + Math.cos(a) * r);
        const sy = Math.round(oc.y + Math.sin(a) * r);
        if (sx < 0 || sy < 0 || sx > 31 || sy > 31) continue;
        s.fillStyle = rnd() < 0.5 ? el.color : el.light;
        const sz = rnd() < 0.35 ? 2 : 1;
        s.fillRect(sx, sy, sz, sz);
      }

      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, 32, 32, 0, 0, 96, 96);
    });
    keys[element] = key;
  }

  return keys;
}

/** 텍스처용 작은 난수기 (시드 고정 → 매번 같은 그림) */
function mulberryLocal(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ════════════════════ Step 7 · 제국 아카데미 · 비밀의 숲 ════════════════════ */

/**
 * 폐허의 벽화 — 날개를 펼치고 목을 길게 뺀 짐승(용)의 형상.
 * 돌판에 새겨진 선을 픽셀 블록으로 그립니다. 96×60 픽셀을 2배로 그려
 * 캐릭터(16×24 · 2배)보다 큰 '벽'처럼 보이게 합니다.
 */
function makeMuralTexture(scene) {
  const key = 'relic-mural';
  // Step 8c — 시트의 용이 새겨진 비석
  const art = sheetKey(scene, 'relic_stele');
  if (art) return art;
  return canvasTexture(scene, key, 192, 144, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
    const carve = (x, y, w, h) => px(x, y, w, h, '#3b3527');
    const hi = (x, y, w, h) => px(x, y, w, h, '#b4ab94');

    // ── 돌판 (96 × 72 픽셀) ──
    px(0, 0, 96, 72, '#4e4737');
    px(2, 2, 92, 68, '#8b8371');
    px(2, 2, 92, 3, '#a29a86');
    px(2, 64, 92, 6, '#79715f');
    px(2, 2, 3, 68, '#948c7a');
    px(89, 2, 5, 68, '#6f6858');

    // 돌 이음매 · 금
    px(2, 20, 92, 1, '#7a7260');
    px(2, 45, 92, 1, '#7a7260');
    px(13, 2, 1, 18, '#6f6858');
    px(64, 21, 1, 24, '#6f6858');
    px(30, 46, 1, 18, '#6f6858');
    px(80, 3, 1, 16, '#6f6858');

    // 이끼
    const rnd = mulberryLocal(7717);
    for (let i = 0; i < 44; i++) {
      const mx = 3 + Math.floor(rnd() * 88);
      const my = rnd() < 0.55 ? 2 + Math.floor(rnd() * 4) : 62 + Math.floor(rnd() * 6);
      px(mx, my, 1 + Math.floor(rnd() * 2), 1, rnd() < 0.5 ? '#4d6a3f' : '#5d7c49');
    }

    // ── 새겨진 짐승: 긴 목 + 뿔 두 개 + 펼친 날개 ──
    const wing = (ax, ay, bx, by, cx, cy) => {
      const minX = Math.floor(Math.min(ax, bx, cx));
      const maxX = Math.ceil(Math.max(ax, bx, cx));
      const minY = Math.floor(Math.min(ay, by, cy));
      const maxY = Math.ceil(Math.max(ay, by, cy));
      const sign = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const d1 = sign(x, y, ax, ay, bx, by);
          const d2 = sign(x, y, bx, by, cx, cy);
          const d3 = sign(x, y, cx, cy, ax, ay);
          const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
          const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
          if (!(hasNeg && hasPos)) carve(x, y, 1, 1);
        }
      }
    };
    // 날개 (몸 뒤에서 양쪽으로 크게)
    wing(48, 46, 10, 22, 28, 54);
    wing(56, 46, 90, 24, 72, 54);
    // 날개 살
    for (const [x, y] of [[44, 42], [38, 37], [32, 32], [26, 27], [20, 23]]) hi(x, y, 1, 1);
    for (const [x, y] of [[44, 46], [36, 46], [28, 47], [22, 48]]) hi(x, y, 1, 1);
    for (const [x, y] of [[60, 42], [66, 37], [72, 32], [78, 27], [83, 24]]) hi(x, y, 1, 1);
    for (const [x, y] of [[60, 46], [68, 46], [76, 47], [82, 48]]) hi(x, y, 1, 1);

    // 몸통 — 둥근 덩어리
    for (let y = 44; y <= 62; y++) {
      const t = (y - 53) / 9;
      const half = Math.round(16 * Math.sqrt(Math.max(0, 1 - t * t)));
      if (half < 1) continue;
      carve(58 - half, y, half * 2, 1);
      hi(58 - half, y, 1, 1);
    }

    // 긴 목 — 몸통에서 왼쪽 위 머리까지 (가는 곡선)
    const neck = [[52, 48], [50, 44], [48, 41], [46, 38], [44, 35], [42, 32], [40, 29], [38, 26], [36, 23]];
    for (const [x, y] of neck) { carve(x - 1, y, 4, 3); hi(x - 1, y, 1, 1); }

    // 머리 · 주둥이 · 턱
    carve(24, 12, 15, 10);
    carve(18, 15, 8, 6);
    hi(24, 12, 15, 1);
    carve(34, 17, 2, 2);            // 눈
    hi(36, 17, 2, 2);
    carve(22, 22, 11, 2);           // 턱
    carve(16, 20, 6, 2);            // 아래 주둥이

    // 뿔 두 개 (위로 뻗은)
    carve(26, 9, 2, 4); carve(25, 4, 2, 6); carve(24, 1, 1, 4);
    carve(34, 9, 2, 4); carve(36, 4, 2, 6); carve(37, 1, 1, 4);

    // 다리 · 발톱
    carve(48, 60, 4, 8); carve(45, 66, 9, 2);
    carve(64, 60, 4, 8); carve(61, 66, 9, 2);
    hi(48, 60, 1, 8); hi(64, 60, 1, 8);

    // 꼬리 — 오른쪽으로 길게 뻗어 살짝 말림
    for (const [x, y] of [[74, 56], [78, 59], [82, 61], [86, 61], [89, 58], [90, 54]]) carve(x, y, 3, 2);
    carve(91, 50, 2, 3);
  });
}

/** 폐허의 담장 조각 — 무너진 돌담. 위쪽이 들쭉날쭉합니다. */
function makeRuinWallTexture(scene) {
  const key = 'relic-ruin-wall';
  // Step 8c — 시트의 이끼 낀 돌담
  const art = sheetKey(scene, 'ruin_wall_long');
  if (art) return art;
  return canvasTexture(scene, key, 132, 76, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };

    // 벽 몸체
    px(0, 8, 66, 30, '#7d7568');
    px(0, 8, 66, 2, '#968d7d');
    px(0, 34, 66, 4, '#685f53');

    // 위쪽을 들쭉날쭉하게 깎아 냅니다 (무너진 담장)
    const rnd = mulberryLocal(3311);
    for (let x = 0; x < 66; x++) {
      const notch = 8 + Math.round(rnd() * 14);
      g.clearRect(x * 2, 0, 2, notch * 2);
      // 깎인 자리에 밝은 단면
      px(x, notch, 1, 1, '#a39a89');
    }

    // 벽돌 이음매
    for (let row = 0; row < 3; row++) {
      const y = 14 + row * 7;
      px(0, y, 66, 1, '#6a6255');
      for (let x = (row % 2) * 5; x < 66; x += 10) px(x, y - 6, 1, 6, '#6a6255');
    }

    // 이끼
    for (let i = 0; i < 26; i++) {
      px(Math.floor(rnd() * 66), 9 + Math.floor(rnd() * 28), 1 + Math.floor(rnd() * 2), 1,
        rnd() < 0.5 ? '#4d6a3f' : '#3f5a36');
    }
  });
}

/** 폐허의 돌무더기 (작은 장식) */
function makeRubbleTexture(scene) {
  const key = 'relic-rubble';
  // Step 8c — 시트의 이끼 낀 바위를 돌무더기로
  const art = sheetKey(scene, 'rock_mossy');
  if (art) return art;
  return canvasTexture(scene, key, 48, 24, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
    px(2, 7, 7, 5, '#857c6c');
    px(2, 7, 7, 1, '#9a9181');
    px(10, 8, 5, 4, '#77705f');
    px(16, 6, 4, 6, '#8b8371');
    px(9, 3, 4, 3, '#7f7767');
    px(0, 10, 24, 2, '#5f5847');
  });
}

/** 훈련장 허수아비 — 짚 몸통과 자루 머리, 밀짚모자. */
function makeDummyTexture(scene) {
  const key = 'prop-dummy';
  // Step 12 — 고품질 지역은 새 시트의 나무 허수아비
  if (hdMode(scene)) {
    const hd = (typeof hdKey === 'function') ? hdKey(scene, 'dummy') : null;
    if (hd) return hd;
  }
  // Step 8c — 시트 톤(검은 외곽선 + 밀짚·나무)에 맞춰 만든 허수아비
  const art = sheetKey(scene, 'dummy');
  if (art) return art;
  return canvasTexture(scene, key, 40, 64, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };

    // 그림자 · 받침
    px(4, 31, 12, 1, 'rgba(0,0,0,0.28)');
    px(7, 29, 6, 2, '#5a4028');
    // 기둥
    px(9, 12, 2, 18, '#6f5133');
    px(9, 12, 1, 18, '#835f3c');
    // 가로대
    px(3, 15, 14, 2, '#6f5133');
    px(3, 15, 14, 1, '#835f3c');

    // 짚 몸통
    px(6, 16, 8, 9, '#c9b073');
    px(6, 16, 8, 1, '#dcc78f');
    for (let i = 0; i < 5; i++) px(6, 18 + i * 1.4 | 0, 8, 1, '#b19457');
    px(4, 17, 2, 3, '#c9b073');
    px(14, 17, 2, 3, '#c9b073');

    // 머리 자루
    px(6, 6, 8, 8, '#d8c79a');
    px(6, 6, 8, 1, '#e8d9b0');
    px(7, 9, 2, 2, '#6b5334');
    px(11, 9, 2, 2, '#6b5334');
    px(9, 9, 2, 1, '#6b5334');
    px(8, 12, 4, 1, '#8a6a42');     // 입 (자루 꿰맨 자리)

    // 밀짚모자
    px(4, 4, 12, 2, '#a98542');
    px(4, 4, 12, 1, '#c29c52');
    px(6, 2, 8, 2, '#b8934e');
    px(6, 2, 8, 1, '#cfa963');

    // 발
    px(8, 29, 4, 2, '#5a4028');
  });
}

/** 축제 등불 — 초보자의 마을 축제날 장식. */
function makeLanternTexture(scene) {
  // Step 12 — 고품질 지역은 시트의 등불
  if (hdMode(scene)) {
    const hd = (typeof hdKey === 'function') ? hdKey(scene, 'lantern_a') : null;
    if (hd) return hd;
  }
  const key = 'prop-lantern';
  return canvasTexture(scene, key, 20, 34, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
    // 줄
    px(9, 0, 1, 4, '#4a3520');
    px(8, 3, 3, 1, '#c9a24a');
    // 몸통
    px(4, 4, 9, 11, '#d24b34');
    px(4, 4, 9, 1, '#e8724f');
    px(4, 14, 9, 1, '#a83a28');
    px(6, 6, 5, 7, '#ffd98a');
    px(7, 7, 3, 5, '#fff2c4');
    // 위·아래 금장
    px(4, 3, 9, 1, '#e0c47a');
    px(4, 15, 9, 1, '#c9a24a');
    px(8, 16, 2, 2, '#a98542');
    // 술
    px(8, 18, 1, 3, '#b8934e');
  });
}

/** 입학 교관 — 제식 예복과 입학 명단(두루마리). */
function makeAdmissionTexture(scene) {
  const art = sheetKey(scene, 'npc_admission');
  if (art) return art;
  return canvasTextureOutlined(scene, 'npc-admission', 16, 26, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // 두루마리 (오른손)
    px(12, 12, 3, 8, '#efe6c9');
    px(12, 12, 3, 1, '#c9a24a');
    px(12, 16, 3, 1, '#b3a888');
    px(12, 18, 3, 1, '#b3a888');

    // 머리 — 짧은 회색 머리
    px(5, 2, 7, 5, '#c4bfb1');
    px(5, 2, 7, 1, '#ded9cb');
    px(6, 4, 5, 4, '#e8c39a');
    px(7, 5, 1, 1, '#2a2018');
    px(9, 5, 1, 1, '#2a2018');

    // 예복 — 남색 + 금장 띠
    px(4, 10, 9, 12, '#2f4a7a');
    px(4, 10, 9, 1, '#c9a24a');
    px(4, 15, 9, 1, '#c9a24a');
    px(7, 10, 3, 12, '#3d5b8f');
    px(8, 10, 1, 12, '#c9a24a');
    // 어깨 망토
    px(3, 10, 1, 6, '#22375c');
    px(13, 10, 1, 6, '#22375c');
    // 소매·손
    px(3, 13, 1, 4, '#3d5b8f');
    px(13, 13, 1, 4, '#3d5b8f');
    px(13, 17, 1, 1, '#e8c39a');
    // 발
    px(6, 24, 2, 2, '#33261a');
    px(10, 24, 2, 2, '#33261a');
  });
}

/** 실습 교관 — 후드를 쓴 야외 복장, 어깨에 활. */
function makeRangerTexture(scene) {
  const art = sheetKey(scene, 'npc_ranger');
  if (art) return art;
  return canvasTextureOutlined(scene, 'npc-ranger', 16, 26, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // 활 (왼쪽)
    px(1, 8, 1, 12, '#7a5a34');
    px(2, 8, 1, 2, '#8f6b3e');
    px(2, 18, 1, 2, '#8f6b3e');
    px(2, 10, 1, 8, '#c9b073');
    px(1, 10, 1, 8, '#5d4425');

    // 후드
    px(4, 1, 9, 6, '#3d5a3a');
    px(4, 1, 9, 1, '#4e6f48');
    px(5, 3, 7, 4, '#2c4429');
    px(6, 4, 5, 3, '#e2bd93');
    px(7, 5, 1, 1, '#2a2018');
    px(9, 5, 1, 1, '#2a2018');

    // 망토
    px(4, 9, 9, 13, '#4a6b45');
    px(3, 9, 1, 9, '#39533a');
    px(13, 9, 1, 9, '#39533a');
    px(4, 9, 9, 1, '#5f8257');
    px(4, 14, 9, 1, '#33502f');
    // 가슴 끈
    px(8, 10, 1, 8, '#8a6a42');
    px(9, 12, 2, 2, '#c9a24a');
    // 소매·손
    px(3, 12, 1, 5, '#4a6b45');
    px(13, 12, 1, 5, '#4a6b45');
    px(13, 16, 1, 1, '#e2bd93');
    // 다리·장화
    px(6, 22, 2, 4, '#33402f');
    px(9, 22, 2, 4, '#33402f');
    px(6, 25, 2, 1, '#2a231c');
    px(9, 25, 2, 1, '#2a231c');
  });
}

/** 은은한 빛무리 — 축제 등불·연출용 (가산 합성으로 겹쳐 그립니다). */
function makeGlowTexture(scene) {
  return canvasTexture(scene, 'fx-glow', 64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grd.addColorStop(0, 'rgba(255, 232, 168, 0.85)');
    grd.addColorStop(0.45, 'rgba(255, 202, 110, 0.32)');
    grd.addColorStop(1, 'rgba(255, 180, 70, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  });
}

/* ════════════════ Step 9 · 2막 네 지역 (늪지 · 협곡 · 서리 · 유적) ════════════════ */

/**
 * 20×26 격자로 그린 코드 픽셀 NPC를 40×52(시트 NPC와 같은 크기)로 두 배 확대해 굽습니다.
 * (시트에 없는 그림은 이렇게 시트 톤·해상도에 맞춰 새로 그립니다 — 허수아비와 같은 방식)
 */
function canvasTexture2xOutlined(scene, key, draw, color) {
  return canvasTextureOutlined(scene, key, 40, 52, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
    draw(px);
  }, color || '#0d0b12');
}

/** 마왕의 부하 — 뿔 달린 투구와 어두운 망토. 덤비지 않고 한마디만 남기는 사람. */
function makeEnvoyTexture(scene) {
  const key = 'npc-envoy';
  if (scene.textures.exists(key)) return key;
  return canvasTexture2xOutlined(scene, key, (px) => {
    // 뿔
    px(5, 1, 2, 2, '#b8ac96');
    px(6, 3, 1, 2, '#8f8574');
    px(13, 1, 2, 2, '#b8ac96');
    px(13, 3, 1, 2, '#8f8574');
    // 투구
    px(6, 4, 8, 6, '#3a3346');
    px(7, 4, 6, 1, '#4d4560');
    px(6, 6, 8, 2, '#14111c');
    px(8, 7, 1, 1, '#e0503a');
    px(11, 7, 1, 1, '#e0503a');
    // 어깨 · 가슴
    px(4, 10, 12, 4, '#2b2536');
    px(3, 10, 1, 3, '#463d58');
    px(16, 10, 1, 3, '#463d58');
    px(5, 13, 10, 8, '#332b40');
    px(5, 16, 10, 1, '#6b5a8a');
    px(9, 14, 2, 2, '#b04a5a');
    // 팔 · 손
    px(3, 13, 2, 6, '#2b2536');
    px(15, 13, 2, 6, '#2b2536');
    px(3, 19, 2, 2, '#8a7a86');
    px(15, 19, 2, 2, '#8a7a86');
    // 망토 자락 · 다리
    px(4, 18, 3, 5, '#241f2e');
    px(13, 18, 3, 5, '#241f2e');
    px(7, 21, 2, 3, '#241f2e');
    px(11, 21, 2, 3, '#241f2e');
    px(6, 24, 3, 2, '#1a1622');
    px(11, 24, 3, 2, '#1a1622');
  });
}

/** 마왕 — 검은 갑옷과 뾰족한 관, 붉은 눈. 싸우지 않고 명분만 말하는 존재. */
function makeWarlordTexture(scene) {
  const key = 'npc-warlord';
  if (scene.textures.exists(key)) return key;
  return canvasTexture2xOutlined(scene, key, (px) => {
    // 관(뿔 세 개)
    px(2, 0, 2, 3, '#cfc4ae');
    px(16, 0, 2, 3, '#cfc4ae');
    px(9, 0, 2, 2, '#cfc4ae');
    // 머리 · 눈
    px(6, 3, 8, 6, '#2a2230');
    px(7, 5, 6, 3, '#1b1620');
    px(8, 6, 1, 1, '#ff5040');
    px(11, 6, 1, 1, '#ff5040');
    // 목가리개
    px(5, 9, 10, 3, '#3a2f42');
    // 어깨 갑옷
    px(2, 9, 4, 5, '#4a3a55');
    px(14, 9, 4, 5, '#4a3a55');
    px(1, 8, 2, 2, '#6a5478');
    px(17, 8, 2, 2, '#6a5478');
    // 가슴 판금
    px(5, 11, 10, 9, '#33293c');
    px(7, 12, 1, 7, '#4a3c56');
    px(12, 12, 1, 7, '#4a3c56');
    px(9, 13, 2, 2, '#c03030');
    px(5, 19, 10, 1, '#7a5a3a');
    // 망토
    px(3, 12, 2, 10, '#241c2c');
    px(15, 12, 2, 10, '#241c2c');
    // 팔 · 장갑
    px(3, 13, 2, 5, '#33293c');
    px(15, 13, 2, 5, '#33293c');
    px(3, 17, 2, 2, '#4a3c56');
    px(15, 17, 2, 2, '#4a3c56');
    // 다리 · 장화
    px(6, 20, 8, 4, '#2a2230');
    px(6, 24, 3, 2, '#171219');
    px(11, 24, 3, 2, '#171219');
  });
}

/** 오래된 갑옷 — 진흙에 반쯤 잠긴 제국식 갑옷 (장면 6의 조사물). */
function makeArmorRelicTexture(scene) {
  const key = 'relic-armor';
  if (scene.textures.exists(key)) return key;
  return canvasTextureOutlined(scene, key, 64, 48, (g) => {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
    // 진흙 바닥
    px(2, 16, 28, 7, '#463c2c');
    px(3, 20, 26, 3, '#372f22');
    px(6, 15, 20, 1, '#57492f');
    // 갑옷 — 반쯤 잠긴 가슴판
    px(8, 8, 16, 9, '#8a8f96');
    px(8, 8, 16, 1, '#a4a9b0');
    px(9, 11, 14, 1, '#6f747c');
    px(9, 14, 14, 1, '#6f747c');
    px(11, 12, 3, 2, '#7a4a30');      // 녹
    px(15, 10, 3, 3, '#c9a24a');      // 제국 문장
    px(16, 11, 1, 1, '#7a5a1c');
    // 왼쪽 어깨
    px(5, 7, 6, 6, '#9aa0a8');
    px(5, 7, 6, 1, '#b0b6bd');
    px(5, 12, 6, 1, '#6f747c');
    // 눞힌 투구
    px(19, 6, 7, 6, '#8a8f96');
    px(20, 9, 5, 1, '#3a3f46');
    px(22, 4, 2, 3, '#b03a30');
    // 진흙 · 이끼
    px(8, 16, 16, 2, '#463c2c');
    px(7, 12, 2, 2, '#4f6b3a');
    px(18, 15, 2, 1, '#4f6b3a');
  });
}

/** 유물 이름(look) → 조사 그림 */
function makeRelicTextureFor(scene, look) {
  if (look === 'armor') return makeArmorRelicTexture(scene);
  return makeMuralTexture(scene);
}

/** 필드 몬스터 그림 — 구름처럼 발밑 안개와 함께(사용자 지정 look). */function makeCloudLookTexture(scene, look) {
  const art = sheetKey(scene, look);
  if (!art) return null;
  const key = 'cloud-look-' + look;
  if (scene.textures.exists(key)) return key;
  return canvasTexture(scene, key, 128, 72, (g) => {
    g.imageSmoothingEnabled = false;
    const img = scene.textures.get(art).getSourceImage();
    g.drawImage(img, 16, 6, 96, 64);
  });
}

/* ─────────── 2026-11-27 — 필드의 몬스터는 '안개 형체' ───────────
 * 필드에서는 안개·그림자 덩어리로만 떠다니고(모습은 흐릿한 실루엣),
 * 부딪혀 전투로 들어가면 그때 실체(원래 몬스터 그림)가 또렷하게 나타납니다.
 * 그래서 필드 그림은 원본을 안개빛 실루엣으로만 쓰고 눈빛만 살짝 남깁니다.
 */
function makeMistFormTexture(scene, look, element, tier) {
  const el = ELEMENT_LOOK[element] ? element : 'earth';
  const lv = Math.max(1, Math.min(4, (tier | 0) || 1));
  const t = MIST_TIERS[lv] || ELEMENT_LOOK[el].cloud;
  const key = 'mist-' + (look || 'el-' + el) + '-t' + lv;
  if (scene.textures.exists(key)) return key;
  const art = (look && sheetKey(scene, look)) || sheetKey(scene, 'monster_' + el);
  const W = 128;
  const H = 92;

  return canvasTexture(scene, key, W, H, (g) => {
    g.imageSmoothingEnabled = false;
    const blob = (cx, cy, rx, ry, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    };

    // 1) 발밑에 납작하게 퍼지는 안개
    const base = g.createRadialGradient(W / 2, H - 14, 4, W / 2, H - 14, 58);
    base.addColorStop(0, 'rgba(' + t.light + ',0.30)');
    base.addColorStop(0.55, 'rgba(' + t.mid + ',0.16)');
    base.addColorStop(1, 'rgba(' + t.dark + ',0)');
    g.fillStyle = base;
    g.beginPath();
    g.ellipse(W / 2, H - 14, 58, 15, 0, 0, Math.PI * 2);
    g.fill();

    // 2) 몸통을 감싸는 안개 덩어리 — 테두리가 흔들리며 피어오르는 모양
    const halo = g.createRadialGradient(W / 2, H - 40, 6, W / 2, H - 40, 50);
    halo.addColorStop(0, 'rgba(' + t.light + ',0.26)');
    halo.addColorStop(0.55, 'rgba(' + t.mid + ',0.16)');
    halo.addColorStop(1, 'rgba(' + t.mid + ',0)');
    g.fillStyle = halo;
    g.beginPath();
    g.ellipse(W / 2, H - 40, 50, 38, 0, 0, Math.PI * 2);
    g.fill();

    blob(W / 2 - 18, H - 30, 20, 15, 'rgba(' + t.mid + ',0.30)');
    blob(W / 2 + 20, H - 32, 18, 14, 'rgba(' + t.mid + ',0.28)');
    blob(W / 2, H - 40, 26, 19, 'rgba(' + t.light + ',0.30)');
    blob(W / 2 - 30, H - 22, 14, 9, 'rgba(' + t.mid + ',0.30)');
    blob(W / 2 + 32, H - 24, 13, 9, 'rgba(' + t.mid + ',0.30)');

    // 3) 흐릿한 실루엣 — 실물 그림을 안개빛 한 색으로만
    if (art) {
      const src = scene.textures.get(art).getSourceImage();
      const sw = 86;
      const sh = 58;
      const sx = Math.round((W - sw) / 2);
      const sy = H - 18 - sh;
      const sil = document.createElement('canvas');
      sil.width = sw;
      sil.height = sh;
      const sg = sil.getContext('2d');
      sg.imageSmoothingEnabled = false;
      sg.drawImage(src, 0, 0, src.width, src.height, 0, 0, sw, sh);
      sg.globalCompositeOperation = 'source-in';
      sg.fillStyle = 'rgba(' + t.light + ',1)';
      sg.fillRect(0, 0, sw, sh);
      // 안개처럼 번지게 — 살짝씩 어긋나게 여러 번 찍습니다 (색은 옅게, 기운만 남게)
      g.globalAlpha = 0.10;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 1], [2, -1]]) g.drawImage(sil, sx + dx, sy + dy);
      g.globalAlpha = 0.26;
      g.drawImage(sil, sx, sy);
      g.globalAlpha = 1;
      // 몸 가운데는 조금 짙은 안개로 부피감
      blob(sx + sw * 0.5, sy + sh * 0.58, sw * 0.3, sh * 0.34, 'rgba(' + t.mid + ',0.20)');
      blob(sx + sw * 0.5, sy + sh * 0.42, sw * 0.2, sh * 0.2, 'rgba(' + t.inner + ',0.16)');

      // 4) 안개 사이의 눈빛 두 점 (실체가 아니어도 '무언가 있다'가 읽히게)
      g.fillStyle = 'rgba(' + t.eye + ',0.95)';
      g.fillRect(sx + Math.round(sw * 0.37), sy + Math.round(sh * 0.30), 4, 4);
      g.fillRect(sx + Math.round(sw * 0.55), sy + Math.round(sh * 0.30), 4, 4);
    }

    // 5) 위로 피어오르는 김 — 얇은 자락
    g.fillStyle = 'rgba(' + t.light + ',0.16)';
    g.fillRect(W / 2 - 26, H - 62, 16, 2);
    g.fillRect(W / 2 + 10, H - 68, 20, 2);
    g.fillRect(W / 2 - 6, H - 74, 12, 2);
    g.fillStyle = 'rgba(' + t.mid + ',0.14)';
    g.fillRect(W / 2 - 34, H - 50, 12, 2);
    g.fillRect(W / 2 + 24, H - 54, 10, 2);
  });
}

/** 전투 몬스터 그림 — 사용자 지정 look(시트 그림 이름)이 있으면 그 그림. */
function makeBattleLookTexture(scene, look) {
  const art = sheetKey(scene, look);
  return art || null;
}

/* ════════════════ Step 10 · 초보자의 마을 — 성곽 도시 그림 ════════════════
 * 영무 님이 보내준 마을 그림(성벽 · 중앙 분수 광장 · 풍차 밭 · 시장 · 별 광장)을
 * 게임의 쿼터뷰 타일에 맞춰 코드 픽셀로 다시 그렸습니다(외부 이미지 없음).
 * 설계 좌표는 '화면 픽셀'이고, villageArt가 절반 해상도로 찍은 뒤 2배로 늘려
 * 캐릭터 스프라이트와 같은 '그림 픽셀 1개 = 화면 2px' 결을 냅니다.
 * ------------------------------------------------------------------ */

/** 그림 도구 — px(찍기) · poly(다각형) · ell(타원) · line(선)
 * w·h 는 화면 픽셀 크기입니다. 그림은 절반 해상도(w/2 × h/2)로 찍은 뒤 2배로 늘립니다. */
function villageArt(scene, key, w, h, draw, outline) {
  if (scene.textures.exists(key)) return key;
  const cw = Math.max(1, Math.round(w / 2));
  const chh = Math.max(1, Math.round(h / 2));
  const half = document.createElement('canvas');
  half.width = cw;
  half.height = chh;
  const g = half.getContext('2d');
  g.imageSmoothingEnabled = false;

  const S = 0.5;   // 설계 좌표(화면 px) → 그림 픽셀
  const px = (x, y, ww, hh, c) => {
    if (!c) return;
    g.fillStyle = c;
    g.fillRect(Math.round(x * S), Math.round(y * S), Math.max(1, Math.round(ww * S)), Math.max(1, Math.round(hh * S)));
  };
  const poly = (pts0, c) => {
    if (!c) return;
    const pts = pts0.map((p) => [p[0] * S, p[1] * S]);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    g.fillStyle = c;
    for (let y = Math.floor(minY); y < Math.ceil(maxY); y++) {
      const yc = y + 0.5;
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
          xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = Math.round(xs[i]);
        const x1 = Math.round(xs[i + 1]);
        if (x1 > x0) g.fillRect(x0, y, x1 - x0, 1);
      }
    }
  };
  const ell = (cx0, cy0, rx0, ry0, c) => {
    if (!c) return;
    g.fillStyle = c;
    const cx = cx0 * S;
    const cy = cy0 * S;
    const rx = rx0 * S;
    const ry = ry0 * S;
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      const t = ry > 0 ? y / ry : 0;
      const half2 = Math.sqrt(Math.max(0, 1 - t * t)) * rx;
      const x0 = Math.round(cx - half2);
      const x1 = Math.round(cx + half2);
      if (x1 > x0) g.fillRect(x0, Math.round(cy) + y, x1 - x0, 1);
    }
  };
  const line = (xa, ya, xb, yb, c, t) => {
    if (!c) return;
    const thick = Math.max(1, t || 1);
    const steps = Math.max(2, Math.ceil(Math.max(Math.abs(xb - xa), Math.abs(yb - ya)) * 0.8));
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      px(xa + (xb - xa) * k, ya + (yb - ya) * k, thick, thick, c);
    }
  };

  draw({ px, poly, ell, line, g, w: cw, h: chh });
  outlinePixels(g, cw, chh, outline || '#0d0b12');

  return canvasTexture(scene, key, w, h, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(half, 0, 0, cw, chh, 0, 0, Math.round(w), Math.round(h));
  });
}

/** 성벽 한 칸 — 성벽 위 길에 총안(merlon)을 세운 돌담.
 * 설계 좌표는 화면 픽셀(타일 폭 64 · 높이 104). */
/* 성벽 그림의 두 가지 돌빛 — 지역이 world.wallStyle 로 고릅니다.
 *   stone    : 고품질 시트의 베이지 돌(초보자의 마을·아카데미)
 *   obsidian : 마왕의 성채의 검은 흑요석 성벽
 */
const WALL_STYLES = {
  stone: {
    l: '#b3a382', r: '#8f8167', top: '#c8b795', edge: '#4a3f30',
    jointL: 'rgba(96,80,56,0.34)', jointR: 'rgba(74,60,42,0.38)',
    seamL: 'rgba(112,94,68,0.26)', seamR: 'rgba(88,72,50,0.30)',
    railL: '#a8987a', railLt: '#bfae8d', railR: '#8a7d64', railRt: '#a99a7b'
  },
  obsidian: {
    l: '#3d3646', r: '#2b2632', top: '#4e4658', edge: '#100e16',
    jointL: 'rgba(14,12,20,0.5)', jointR: 'rgba(10,8,14,0.55)',
    seamL: 'rgba(30,26,40,0.42)', seamR: 'rgba(22,18,30,0.5)',
    railL: '#463e52', railLt: '#5a5168', railR: '#332d3e', railRt: '#474055'
  }
};

function makeWallTexture(scene) {
  const world = (scene && scene.region && scene.region.world) || {};
  const styleName = world.wallStyle === 'obsidian' ? 'obsidian' : 'stone';
  const S = WALL_STYLES[styleName];
  return villageArt(scene, styleName === 'obsidian' ? 'v-wall-obsidian' : 'v-wall', TW, 104, ({ px, poly }) => {
    const A = TW / 2;        // 32 — 타일 반폭
    const B = 16;            // 16 — 타일 반높이
    const HH = 56;           // 성벽 높이
    const by = 102;          // 바닥 앞 꼭짓점

    const Lv = [0, by - B];
    const Rv = [A * 2, by - B];
    const Bv = [A, by];
    const Tv = [A, by - B * 2];
    const up = (p, d) => [p[0], p[1] - d];
    const Lt = up(Lv, HH);
    const Rt = up(Rv, HH);
    const Bt = up(Bv, HH);
    const Tt = up(Tv, HH);

    /* Step 12 — 고품질 시트의 베이지 돌빛에 맞춰 성벽을 다시 칠했습니다.
     * 2026-12-01 — 지역별 돌빛(WALL_STYLES)으로 뺐습니다. */
    // 벽 몸통 (빛 받는 왼면 / 그늘 오른면)
    poly([Lv, Bv, Bt, Lt], S.l);
    poly([Bv, Rv, Rt, Bt], S.r);
    // 성벽 위 길
    poly([Lt, Tt, Rt, Bt], S.top);
    // 바깥쪽 난간 그늘 (먼 쪽 두 변)
    poly([Lt, Tt, [Tt[0], Tt[1] + 4], [Lt[0], Lt[1] + 4]], 'rgba(60,50,40,0.16)');

    // 돌 줄눈 (앞면)
    for (let i = 1; i <= 3; i++) {
      const y = by - B - (HH * i) / 4;
      px(3 + i * 2, y + 1, A - 6, 2, S.jointL);
      px(A + 3, y + 5, A - 6, 2, S.jointR);
    }
    for (let i = 0; i < 3; i++) {
      const t = 0.18 + i * 0.3;
      px(3 + (A - 8) * t, by - B - 8, 2, HH * 0.42, S.seamL);
      px(A + 6 + (A - 10) * t, by - B - 12, 2, HH * 0.46, S.seamR);
    }
    // 벽 아래쪽 살짝 그늘 — 위·아래가 한 덩이로 읽히게
    poly([Lv, Bv, up(Bv, 10), up(Lv, 10)], 'rgba(40,34,30,0.10)');
    poly([Bv, Rv, up(Rv, 10), up(Bv, 10)], 'rgba(34,28,26,0.16)');

    // 난간(총안·마루) — 먼 쪽 두 변에 낮은 담을 올립니다 (한 칸씩 이어져 어색한 돌기둥이 없게)
    const Cm = [A, by - B - 6];
    const inw = (p, k) => [p[0] + (Cm[0] - p[0]) * k, p[1] + (Cm[1] - p[1]) * k];
    const PH = 11;   // 난간 높이
    const rail = (p, q, face, top) => {
      poly([p, q, up(q, PH), up(p, PH)], face);
      poly([up(p, PH), up(q, PH), up(inw(q, 0.16), PH), up(inw(p, 0.16), PH)], top);
    };
    rail(Lt, Tt, S.railL, S.railLt);
    rail(Tt, Rt, S.railR, S.railRt);
    // 난간 밑 그늘
    poly([Lt, Tt, up(Tt, 3), up(Lt, 3)], 'rgba(40,34,30,0.16)');
    poly([Tt, Rt, up(Rt, 3), up(Tt, 3)], 'rgba(32,26,24,0.22)');

    // 밑동 그늘
    poly([Lv, Bv, up(Bv, 6), up(Lv, 6)], 'rgba(28,24,20,0.16)');
    poly([Bv, Rv, up(Rv, 6), up(Bv, 6)], 'rgba(24,20,18,0.24)');
  }, S.edge);
}

/* ── 개별 건물·소품 그림 ── */

/** 중앙 분수대 — 2단 수반과 물줄기, 기사 석상 */
function makeFountainTexture(scene) {
  return villageArt(scene, 'v-fountain', 132, 118, ({ px, poly, ell, line }) => {
    // 바닥 그림자 · 큰 수반
    ell(66, 106, 56, 13, 'rgba(0,0,0,0.22)');
    ell(66, 96, 54, 17, '#6a6559');
    ell(66, 92, 54, 17, '#a29a8b');
    ell(66, 88, 54, 16, '#c9c1ae');
    ell(66, 92, 46, 13, '#3f7fae');
    ell(66, 90, 46, 12, '#63a9d8');
    // 잔물결
    px(30, 90, 16, 2, '#a4d8f0');
    px(68, 97, 22, 2, '#8ecbe9');
    px(46, 82, 14, 2, '#bce6f8');
    px(84, 84, 10, 2, '#bce6f8');
    // 수반 돌 테두리 하이라이트
    for (let i = -40; i <= 40; i += 8) {
      const t = i / 46;
      px(66 + i, 89 - 13 * Math.sqrt(Math.max(0, 1 - t * t)), 5, 3, '#ded6c1');
    }

    // 1단 기둥
    px(58, 62, 16, 26, '#b5ad9c');
    px(58, 62, 5, 26, '#cfc7b4');
    px(68, 62, 5, 26, '#958d7f');
    px(58, 72, 16, 2, '#877f72');
    px(58, 84, 16, 2, '#877f72');

    // 2단 수반
    ell(66, 60, 30, 9, '#a29a8b');
    ell(66, 56, 30, 9, '#cbc3b0');
    ell(66, 58, 24, 6, '#6fa9cc');
    ell(66, 57, 24, 5, '#9cd2ee');

    // 2단 기둥
    px(62, 40, 8, 15, '#b5ad9c');
    px(62, 40, 3, 15, '#d2cab7');

    // 꼭대기 물그릇 + 석상
    ell(66, 39, 13, 5, '#c9c1ae');
    ell(66, 38, 9, 3, '#a5d8f0');
    px(62, 22, 8, 15, '#d8d2c0');
    px(63, 15, 6, 7, '#e4ddca');
    px(61, 12, 10, 3, '#c9a24a');
    px(55, 20, 6, 3, '#cfc7b4');
    px(71, 20, 6, 3, '#cfc7b4');
    px(65, 32, 10, 3, '#b7dff2');

    // 떨어지는 물줄기
    line(52, 40, 44, 84, '#6fbde4', 3);
    line(80, 40, 88, 84, '#6fbde4', 3);
    line(54, 40, 47, 82, '#c9eefc', 2);
    line(78, 40, 85, 82, '#c9eefc', 2);
    // 물보라
    px(38, 82, 6, 3, '#d9f2ff');
    px(86, 82, 6, 3, '#d9f2ff');
    px(60, 84, 12, 2, '#e6f7ff');
  });
}

/** 풍차 — 넓은 돌 탑과 네 날개 */
function makeWindmillTexture(scene) {
  return villageArt(scene, 'v-windmill', 140, 190, ({ px, poly, ell, line }) => {
    ell(70, 184, 44, 9, 'rgba(0,0,0,0.26)');

    // 탑 몸통 (아래가 넓은 사다리꼴)
    poly([[44, 62], [96, 62], [108, 178], [32, 178]], '#b7b0a0');
    poly([[70, 62], [96, 62], [108, 178], [70, 178]], '#9a9384');
    poly([[44, 62], [58, 62], [50, 178], [32, 178]], '#c8c1b0');
    // 돌 줄눈
    for (let i = 1; i < 9; i++) {
      const y = 62 + i * 12.5;
      const wd = 22 + i * 2.1;
      px(70 - wd, y, wd * 2, 2, '#a69f8f');
      px(70, y + 2, wd, 1, '#867f71');
    }
    // 지붕(둥근 회색 덮개)
    ell(70, 56, 32, 14, '#5f5e6c');
    ell(70, 52, 32, 13, '#7d7c88');
    ell(70, 48, 27, 10, '#9796a0');
    px(46, 48, 48, 3, '#b2b0b8');
    // 문 · 창
    poly([[58, 178], [82, 178], [82, 146], [70, 138], [58, 146]], '#5b4026');
    px(61, 150, 18, 26, 'rgba(0,0,0,0.10)');
    px(58, 100, 8, 10, '#43331f');
    px(76, 126, 8, 10, '#43331f');
    px(57, 99, 3, 11, '#6b5334');

    // 날개 — 허브에서 45° 네 방향
    const hub = [70, 66];
    const sail = (dx, dy) => {
      const nx = -dy;
      const ny = dx;
      const L = 60;
      const W = 11;
      const tipX = hub[0] + dx * L;
      const tipY = hub[1] + dy * L;
      line(hub[0], hub[1], tipX, tipY, '#8a6a42', 3);
      poly([
        [hub[0] + dx * 6 + nx * 3, hub[1] + dy * 6 + ny * 3],
        [tipX + nx * 3, tipY + ny * 3],
        [tipX + nx * W, tipY + ny * W],
        [hub[0] + dx * 6 + nx * W, hub[1] + dy * 6 + ny * W]
      ], '#ece6d2');
      poly([
        [hub[0] + dx * 6 + nx * (W - 3), hub[1] + dy * 6 + ny * (W - 3)],
        [tipX + nx * (W - 3), tipY + ny * (W - 3)],
        [tipX + nx * W, tipY + ny * W],
        [hub[0] + dx * 6 + nx * W, hub[1] + dy * 6 + ny * W]
      ], '#cdc6ae');
      for (let k = 2; k <= 4; k++) {
        const t = k / 5;
        line(hub[0] + (tipX - hub[0]) * t + nx * 3, hub[1] + (tipY - hub[1]) * t + ny * 3,
          hub[0] + (tipX - hub[0]) * t + nx * W, hub[1] + (tipY - hub[1]) * t + ny * W, '#bdb69f', 2);
      }
      px(tipX + nx * 3 - 2, tipY + ny * 3 - 2, 5, 5, '#7a5a34');
    };
    ell(70, 66, 8, 8, '#6b5334');
    ell(70, 65, 5, 5, '#96713f');
    sail(0.707, -0.707);
    sail(0.707, 0.707);
    sail(-0.707, 0.707);
    sail(-0.707, -0.707);
  });
}

/** 성문 탑 · 망루 — 둥근 돌탑 + 푸른 원뿔 지붕 + 깃발 */
function makeRoundTowerTexture(scene) {
  return villageArt(scene, 'v-tower', 84, 158, ({ px, poly, ell, line }) => {
    ell(42, 152, 26, 7, 'rgba(0,0,0,0.26)');
    // 몸통
    poly([[26, 62], [58, 62], [62, 148], [22, 148]], '#b3ac9b');
    poly([[42, 62], [58, 62], [62, 148], [42, 148]], '#948d7f');
    poly([[26, 62], [35, 62], [30, 148], [22, 148]], '#c6bfad');
    for (let i = 1; i < 8; i++) {
      const y = 62 + i * 10.5;
      const wd = 8 + i * 0.6;
      px(42 - wd, y, wd * 2, 2, '#a29b8b');
      px(42, y + 2, wd, 1, '#847d70');
    }
    // 창 (화살 구멍)
    px(37, 86, 5, 11, '#2d2a26');
    px(38, 87, 2, 8, '#4a453c');
    px(45, 116, 5, 10, '#2d2a26');
    // 총안 테
    px(20, 54, 46, 9, '#c3bcab');
    px(20, 61, 46, 3, '#8a8374');
    for (let i = 0; i < 5; i++) px(21 + i * 9, 48, 7, 7, '#cdc6b4');
    // 푸른 원뿔 지붕
    poly([[13, 52], [73, 52], [42, 10]], '#4a6ea8');
    poly([[42, 52], [73, 52], [42, 10]], '#3a5a90');
    poly([[13, 52], [42, 52], [42, 10]], '#6f92c4');
    for (let i = 1; i <= 3; i++) {
      const y = 52 - i * 10;
      const half = 29 * (i * 10) / 42;
      px(42 - half, y, half * 2, 1, '#31517f');
    }
    // 지붕 끝 장식 · 깃대 · 깃발
    px(40, 4, 5, 8, '#c9a24a');
    line(42, 0, 42, 12, '#6b5334', 2);
    poly([[44, 1], [64, 5], [44, 10]], '#4f7ec2');
    px(45, 2, 16, 2, '#8fb4e8');
  });
}

/** 북쪽 성문 — 쌍둥이 탑 사이의 아치 성문(푸른 깃발) */
function makeGateArchTexture(scene) {
  return villageArt(scene, 'v-gate', 226, 150, ({ px, poly, line }) => {
    const left = 4;
    const right = 222;
    const baseY = 144;
    const topY = 36;
    const openL = 66;
    const openR = 160;
    const springY = 98;
    const crownY = 64;
    const midX = (openL + openR) / 2;
    const R = (openR - openL) / 2;
    const stoneMid = '#b0a897';
    const stoneLight = '#c8c0ae';
    const stoneDark = '#948c7d';

    // 좌우 기둥 (통로 양옆 벽)
    px(left, topY, openL - left, baseY - topY, stoneMid);
    px(openR, topY, right - openR, baseY - topY, stoneMid);
    px(left, topY, 11, baseY - topY, stoneLight);
    px(openR, topY, 11, baseY - topY, stoneLight);
    // 아치 위쪽 벽 — 열마다 아치 곡선까지만 채웁니다(통로는 뚫린 채)
    for (let x = openL; x < openR; x += 2) {
      const dx = (x + 1 - midX) / R;
      const archY = Math.abs(dx) <= 1 ? springY - Math.sqrt(1 - dx * dx) * (springY - crownY) : springY;
      px(x, topY, 2, Math.max(0, archY - topY), stoneMid);
    }
    // 돌 줄눈
    for (let i = 1; i < 5; i++) {
      px(left + 2, topY + i * 20, openL - left - 4, 2, stoneDark);
      px(openR + 2, topY + i * 20, right - openR - 4, 2, stoneDark);
    }
    for (let i = 0; i < 3; i++) {
      px(left + 24 + i * 14, topY + 2, 2, baseY - topY - 4, '#a49c8b');
      px(openR + 18 + i * 14, topY + 2, 2, baseY - topY - 4, '#a49c8b');
    }
    // 아치 테 (돌을 곡선을 따라)
    for (let a = 2; a <= 178; a += 5) {
      const rad = (a * Math.PI) / 180;
      const x = midX + Math.cos(rad) * (R + 5);
      const y = springY - Math.sin(rad) * (springY - crownY + 5);
      px(x - 6, y - 6, 12, 12, '#c0b8a7');
      px(x - 6, y + 3, 12, 3, '#948c7d');
    }
    // 아치 기둥 받침
    px(openL - 9, springY - 4, 12, baseY - springY + 4, '#c3bbaa');
    px(openR - 3, springY - 4, 12, baseY - springY + 4, '#a29a89');

    // 위 성벽 길 + 총안
    px(left, topY - 9, right - left, 10, '#cdc5b2');
    px(left, topY - 1, right - left, 2, stoneDark);
    for (let i = 0; i < 8; i++) px(left + 6 + i * 28, topY - 18, 17, 10, '#c6beab');
    for (let i = 0; i < 8; i++) px(left + 6 + i * 28, topY - 18, 17, 2, '#dad2c0');

    // 걸린 깃발 두 장
    for (const bx of [34, 192]) {
      px(bx - 2, topY + 8, 5, 4, '#6b5334');
      poly([[bx - 10, topY + 12], [bx + 10, topY + 12], [bx + 10, topY + 56], [bx, topY + 64], [bx - 10, topY + 56]], '#3f63a4');
      px(bx - 4, topY + 16, 8, 34, '#6f92c4');
      px(bx - 6, topY + 28, 12, 5, '#e8dfc0');
      px(bx - 5, topY + 38, 10, 4, '#e8dfc0');
    }
    // 깃대 두 개 (성벽 위)
    for (const fx of [78, 148]) {
      line(fx, -26, fx, topY - 10, '#6b5334', 3);
      poly([[fx + 2, -26], [fx + 28, -21], [fx + 2, -14]], '#4f7ec2');
      px(fx + 3, -25, 22, 2, '#8fb4e8');
      px(fx - 4, -30, 10, 5, '#c9a24a');
    }
    // 문턱 돌
    px(openL - 2, baseY - 6, openR - openL + 4, 7, '#9d9587');
  });
}

/** 시장 노점 — 줄무늬 천막 · 나무 카운터 · 진열된 물건 */
function makeStallTexture(scene, red) {
  const key = red ? 'v-stall-red' : 'v-stall-blue';
  const A = red ? '#b8483f' : '#3f63a4';
  const AL = red ? '#dc8078' : '#6f92c4';
  const WHITE = '#efe9d6';
  return villageArt(scene, key, 104, 96, ({ px, poly, ell, line }) => {
    ell(52, 90, 34, 6, 'rgba(0,0,0,0.24)');
    // 기둥 네 개
    for (const [x, h] of [[14, 50], [90, 50], [24, 44], [80, 44]]) {
      px(x - 2, 34, 4, 54, '#7a5a34');
      px(x - 2, 34, 1, 54, '#96713f');
    }
    // 카운터(판자)
    poly([[10, 74], [94, 66], [94, 80], [10, 88]], '#a8793f');
    poly([[10, 80], [94, 72], [94, 80], [10, 88]], '#8a6231');
    px(12, 72, 80, 3, '#c49a5c');
    // 진열 — 천, 과일, 빵
    px(18, 62, 14, 10, '#c9dcec');
    px(18, 62, 14, 3, '#eef5fa');
    px(34, 60, 10, 12, '#d9a24a');
    px(35, 63, 8, 4, '#f0d090');
    px(46, 61, 9, 11, '#b8543f');
    px(47, 63, 7, 3, '#e08060');
    px(57, 60, 12, 12, '#8fa85f');
    px(58, 63, 10, 3, '#b8cc82');
    px(71, 61, 12, 11, '#e6d7b4');
    // 천막 — 줄무늬 (왼쪽으로 기울어진 차양)
    const top = 40;
    for (let i = 0; i < 7; i++) {
      const x0 = 4 + i * 14;
      const col = i % 2 ? WHITE : A;
      poly([[x0, top + 10], [x0 + 14, top + 10], [x0 + 16, top - 8], [x0 + 2, top - 8]], col);
    }
    // 차양 끝 물결
    for (let i = 0; i < 7; i++) {
      const x0 = 4 + i * 14;
      px(x0, top + 8, 12, 5, i % 2 ? WHITE : AL);
    }
    // 천막 위 그늘
    poly([[4, top - 8], [100, top - 8], [100, top - 3], [4, top - 3]], 'rgba(0,0,0,0.10)');
    // 장식 천 (앞)
    px(4, top - 10, 96, 4, '#6b5334');
    // 바구니
    ell(20, 86, 8, 3, '#96713f');
    ell(78, 84, 7, 3, '#96713f');
  });
}

/** 나무 다리 — 타일 좌표로 정확히 그리는 판자 다리(+y 방향) */
function makeBridgeTexture(scene, span) {
  /* Step 11 — 다리 길이를 타일 수로 정합니다(기본 4타일). 넓어진 강(5타일)은 6타일 다리로 건넙니다.
   * 판자면·난간은 그대로 두고 길이만 늘려 그립니다(그림 픽셀 결 유지). */
  const tiles = span && span > 4 ? Math.round(span) : 4;
  const L = tiles / 2;        // 중심에서 양쪽으로 L타일
  const Wd = 0.85;
  const Hh = 18;
  const A = TW / 2;
  const B = TH / 2;
  // 판자면 한가운데가 그림 한가운데에 오도록 그립니다 —
  // prop 쪽에서 flat(바닥 그림)으로 놓으면 다리 한가운데가 그 타일 위에 정확히 앉습니다.
  const cw = Math.round((Wd + L) * 2 * A + 8);
  const chh = Math.round((Wd + L) * 2 * B + (Hh + 16) * 2);
  const key = tiles > 4 ? 'v-bridge-' + tiles : 'v-bridge';
  return villageArt(scene, key, cw, chh, ({ px, poly, line }) => {
    const cx = cw / 2;
    const cy = chh / 2;
    const iso = (dx, dy) => [cx + (dx - dy) * A, cy + (dx + dy) * B];
    const p1 = iso(-Wd, -L);
    const p2 = iso(Wd, -L);
    const p3 = iso(Wd, L);
    const p4 = iso(-Wd, L);
    const up = (p, h) => [p[0], p[1] - h];
    // 다리 밑 그늘
    poly([[p1[0], p1[1] + 8], [p4[0], p4[1] + 8], [p4[0], p4[1] + 2], [p1[0], p1[1] + 2]], 'rgba(0,0,0,0.20)');
    // 옆면(판자 두께)
    poly([p4, p3, up(p3, Hh), up(p4, Hh)], '#8a6231');
    poly([p1, p4, up(p4, Hh), up(p1, Hh)], '#6f4c24');
    // 다리 위 판자
    poly([up(p1, Hh), up(p2, Hh), up(p3, Hh), up(p4, Hh)], '#bb8d50');
    // 판자 이음
    const planks = Math.max(4, Math.round(tiles * 2));
    for (let i = -planks; i <= planks; i++) {
      const a = iso(-Wd, (i * L) / planks);
      const b = iso(Wd, (i * L) / planks);
      line(a[0], a[1] - Hh, b[0], b[1] - Hh, '#93682f', 2);
    }
    // 난간 기둥 · 가로대
    for (const [dx, dy] of [[-Wd, -L], [-Wd, -L * 0.33], [-Wd, L * 0.33], [-Wd, L], [Wd, -L], [Wd, -L * 0.33], [Wd, L * 0.33], [Wd, L]]) {
      const p = iso(dx, dy);
      px(p[0] - 3, p[1] - Hh - 16, 6, 18, '#7a5a34');
      px(p[0] - 3, p[1] - Hh - 16, 2, 18, '#96713f');
    }
    for (const dx of [-Wd, Wd]) {
      const a = iso(dx, -L);
      const b = iso(dx, L);
      poly([[a[0] - 2, a[1] - Hh - 16], [b[0] - 2, b[1] - Hh - 16], [b[0] + 2, b[1] - Hh - 12], [a[0] + 2, a[1] - Hh - 12]], '#8a6231');
    }
  });
}

/** 깃발 — 푸른 삼각 깃발이 달린 장대 (광장 테두리·성문) */
function makeBannerTexture(scene) {
  return villageArt(scene, 'v-banner', 32, 82, ({ px, poly, line, ell }) => {
    ell(11, 78, 8, 3, 'rgba(0,0,0,0.24)');
    px(9, 22, 3, 56, '#6b5334');
    px(9, 22, 1, 56, '#8a6a42');
    px(6, 17, 9, 6, '#c9a24a');
    px(7, 15, 7, 3, '#e2c07a');
    poly([[12, 22], [31, 29], [12, 44]], '#41659f');
    poly([[12, 22], [24, 27], [12, 33]], '#5c82bb');
    px(14, 26, 2, 4, '#e8dfc0');
    px(14, 33, 2, 4, '#e8dfc0');
  });
}

/** 별 광장 기둥 — 별 문양 돌기둥 + 푸른 깃발 */
function makePillarBannerTexture(scene) {
  return villageArt(scene, 'v-pillar-banner', 40, 104, ({ px, poly, ell }) => {
    ell(20, 100, 11, 4, 'rgba(0,0,0,0.24)');
    // 기단 · 기둥
    px(7, 92, 26, 7, '#a59e8f');
    px(10, 28, 20, 65, '#bdb6a5');
    px(10, 28, 6, 65, '#d0c9b7');
    px(25, 28, 5, 65, '#9b9484');
    px(10, 40, 20, 2, '#a29b8b');
    px(10, 80, 20, 2, '#a29b8b');
    // 기둥 머리
    px(6, 21, 28, 8, '#c9c2b0');
    px(6, 27, 28, 3, '#948d7f');
    // 걸린 깃발
    poly([[6, 30], [34, 30], [34, 64], [20, 58], [6, 64]], '#3f63a4');
    poly([[6, 30], [20, 30], [20, 58], [6, 64]], '#5478b4');
    px(16, 38, 6, 4, '#e8dfc0');
    px(13, 44, 12, 3, '#e8dfc0');
    px(17, 50, 4, 4, '#e8dfc0');
  });
}

/** 건초 더미 · 수레 · 통 · 상자 (풍차 밭 언저리) */
function makeHayTexture(scene) {
  return villageArt(scene, 'v-hay', 44, 38, ({ px, poly, ell, line }) => {
    ell(22, 34, 17, 4, 'rgba(0,0,0,0.22)');
    poly([[7, 14], [37, 14], [37, 32], [7, 32]], '#c9a251');
    poly([[22, 14], [37, 14], [37, 32], [22, 32]], '#b08a40');
    ell(22, 14, 15, 5, '#ddb968');
    px(11, 16, 22, 2, '#a5802f');
    px(11, 23, 22, 2, '#e0c07a');
    px(17, 14, 3, 18, '#8a6a2a');
    px(26, 14, 3, 18, '#8a6a2a');
    line(9, 28, 33, 25, '#a5802f', 2);
  });
}

function makeCartTexture(scene) {
  return villageArt(scene, 'v-cart', 62, 50, ({ px, poly, ell, line }) => {
    ell(30, 46, 24, 5, 'rgba(0,0,0,0.24)');
    poly([[8, 20], [50, 16], [50, 34], [8, 38]], '#a8793f');
    poly([[8, 29], [50, 25], [50, 34], [8, 38]], '#8a6231');
    px(9, 21, 40, 3, '#c49a5c');
    ell(17, 38, 9, 9, '#5f4222');
    ell(17, 38, 6, 6, '#7a5a34');
    ell(17, 38, 2, 2, '#4a3218');
    ell(44, 35, 8, 8, '#5f4222');
    ell(44, 35, 5, 5, '#7a5a34');
    px(13, 11, 30, 9, '#c9a251');
    px(14, 12, 28, 3, '#ddb968');
    line(15, 13, 38, 18, '#8a6a2a', 2);
    line(50, 22, 60, 17, '#7a5a34', 3);
  });
}

function makeBarrelTexture(scene) {
  return villageArt(scene, 'v-barrel', 28, 38, ({ px, poly, ell }) => {
    ell(14, 35, 11, 3, 'rgba(0,0,0,0.22)');
    poly([[4, 12], [24, 12], [26, 34], [2, 34]], '#96713f');
    poly([[14, 12], [24, 12], [26, 34], [14, 34]], '#7a5a34');
    ell(14, 12, 10, 4, '#b08a4a');
    px(3, 18, 22, 3, '#6b5334');
    px(2, 27, 24, 3, '#6b5334');
    px(6, 14, 4, 2, '#c49a5c');
  });
}

function makeCrateTexture(scene) {
  return villageArt(scene, 'v-crate', 32, 30, ({ px, poly }) => {
    poly([[3, 13], [29, 11], [29, 26], [3, 29]], '#c49a5c');
    poly([[3, 20], [29, 18], [29, 26], [3, 29]], '#a8793f');
    px(4, 14, 24, 2, '#d8b078');
    px(4, 21, 24, 2, '#8a6231');
    px(15, 11, 3, 17, '#8a6231');
  });
}

/** 성당 첨탑 — 본관 지붕 뒤로 솟는 푸른 첨탑 */
function makeSpireTexture(scene) {
  return villageArt(scene, 'v-spire', 44, 122, ({ px, poly, line, ell }) => {
    poly([[11, 114], [33, 114], [22, 10]], '#40628f');
    poly([[22, 114], [33, 114], [22, 10]], '#31517f');
    poly([[11, 114], [22, 114], [22, 10]], '#5b80b4');
    for (let i = 1; i <= 5; i++) {
      const y = 114 - i * 19;
      const half = 11 - i * 1.8;
      px(22 - half, y, half * 2, 2, '#2a4569');
    }
    px(18, 110, 8, 5, '#c9c2b0');
    line(22, 0, 22, 14, '#6b5334', 2);
    poly([[23, 1], [38, 5], [23, 10]], '#4f7ec2');
    ell(22, 114, 13, 3, 'rgba(0,0,0,0.2)');
  });
}

/** 돌계단 — 성문 밖으로 내려가는 계단 */
function makeStairsTexture(scene) {
  return villageArt(scene, 'v-stairs', 100, 64, ({ px, poly }) => {
    for (let i = 0; i < 4; i++) {
      poly([[6 + i * 5, 22 + i * 9], [94 - i * 5, 22 + i * 9], [94 - i * 5, 31 + i * 9], [6 + i * 5, 31 + i * 9]],
        i % 2 ? '#c1baa8' : '#b3ac9b');
      px(9 + i * 5, 22 + i * 9, 82 - i * 10, 2, '#d2cbb8');
      px(9 + i * 5, 30 + i * 9, 82 - i * 10, 2, '#9d9587');
    }
  });
}

/** 밭 작물 — 이랑에 자란 새싹 줄 (밭 위에 깔아 놓는 평면 그림) */
function makeCropsTexture(scene) {
  return villageArt(scene, 'v-crops', 130, 66, ({ px, poly, line }) => {
    for (let r = 0; r < 3; r++) {
      const y0 = 12 + r * 17;
      poly([[3, y0 + 11], [62, y0], [127, y0 + 11], [66, y0 + 22]], '#6e5a35');
      px(6, y0 + 9, 118, 2, '#5a4828');
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const x = 10 + t * 108;
        const y = y0 + 7 + Math.sin(t * 3.2) * 3;
        px(x, y - 3, 3, 6, '#5d8a38');
        px(x - 3, y - 4, 4, 3, '#7fb450');
        px(x + 2, y - 4, 4, 3, '#6a9c42');
        px(x - 1, y - 6, 2, 2, '#9cc860');
      }
    }
    line(3, 48, 127, 52, 'rgba(0,0,0,0.10)', 2);
  }, '#1b2a14');
}

/** 꽃밭 — 광장 화단 (평면 그림) */
function makeFlowerBedTexture(scene) {
  return villageArt(scene, 'v-flowerbed', 104, 60, ({ px, poly, ell }) => {
    const rnd = mulberryLocal(4411);
    // 흙 + 돌 테두리
    poly([[8, 30], [52, 16], [96, 30], [52, 44]], '#6b5a3a');
    poly([[11, 30], [52, 18], [93, 30], [52, 42]], '#7d6a45');
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      px(8 + t * 88, 29 + Math.abs(t - 0.5) * 1 + Math.abs(t - 0.5) * 12, 6, 4, i % 2 ? '#b3ac9b' : '#c6bfae');
    }
    // 잎 (초록 바탕)
    for (let i = 0; i < 46; i++) {
      const t = rnd() * 2 - 1;
      const s = rnd() * 2 - 1;
      if (Math.abs(t) + Math.abs(s) > 1.15) continue;
      const x = 52 + t * 40;
      const y = 30 + s * 11;
      px(x, y + 1, 3, 2, rnd() < 0.5 ? '#4f7a3a' : '#5f8c44');
    }
    // 꽃
    const pal = ['#d95d86', '#e8c25a', '#efe6d8', '#c98ad8', '#e88a4a'];
    for (let i = 0; i < 30; i++) {
      const t = rnd() * 2 - 1;
      const s = rnd() * 2 - 1;
      if (Math.abs(t) + Math.abs(s) > 1.05) continue;
      const x = 52 + t * 38;
      const y = 28 + s * 10;
      const c = pal[Math.floor(rnd() * pal.length)];
      px(x, y, 4, 4, c);
      px(x + 1, y + 1, 2, 2, '#fff4d0');
    }
    // 화단 그림자
    ell(52, 44, 42, 5, 'rgba(0,0,0,0.12)');
  }, '#241c10');
}

/** 마을 소품 look → 그림 (있으면 키, 없으면 null) */
function makeVillagePropTexture(scene, look) {
  switch (look) {
    case 'v-fountain': return makeFountainTexture(scene);
    case 'v-windmill': return makeWindmillTexture(scene);
    case 'v-tower': return makeRoundTowerTexture(scene);
    case 'v-gate': return makeGateArchTexture(scene);
    /* 2026-11-29 — 성곽 도시 · 본관 홀 */
    case 'v-statue': return makeKnightStatueTexture(scene);
    case 'v-magic-gold': return makeMagicCircleTexture(scene, false);
    case 'v-magic-blue': return makeMagicCircleTexture(scene, true);
    case 'v-magic-pillar': return makeMagicPillarTexture(scene);
    case 'v-plaza-ring': return makePlazaRingTexture(scene);
    case 'v-carpet': return makeCarpetTexture(scene);
    case 'v-gatehouse': return makeGatehouseTexture(scene);
    case 'v-stall': return makeStallTexture(scene, false);
    case 'v-stall-red': return makeStallTexture(scene, true);
    case 'v-bridge': return makeBridgeTexture(scene);
    case 'v-bridge-long': return makeBridgeTexture(scene, 6);
    case 'v-banner': return makeBannerTexture(scene);
    case 'v-pillar-banner': return makePillarBannerTexture(scene);
    case 'v-hay': return makeHayTexture(scene);
    case 'v-cart': return makeCartTexture(scene);
    case 'v-barrel': return makeBarrelTexture(scene);
    case 'v-crate': return makeCrateTexture(scene);
    case 'v-spire': return makeSpireTexture(scene);
    case 'v-stairs': return makeStairsTexture(scene);
    case 'v-crops': return makeCropsTexture(scene);
    case 'v-flowerbed': return makeFlowerBedTexture(scene);
    default: return null;
  }
}

/** 소품 하나의 텍스처 — 고품질 그림 → 시트 그림 → 새로 그린 마을 그림 순서 */
function makePropTexture(scene, look, p) {
  const hd = (typeof hdArt === 'function') ? hdArt(scene, look, p) : null;
  if (hd) return hd;
  const art = (typeof sheetKey === 'function') ? sheetKey(scene, look) : null;
  if (art) return art;
  const indoor = (typeof makeIndoorPropTexture === 'function') ? makeIndoorPropTexture(scene, look) : null;
  if (indoor) return indoor;
  return makeVillagePropTexture(scene, look);
}

/* ═══════════ 2026-11-28 — 작은 건물 안(실내) 맵 ═══════════
 * 초보자의 마을 민가·여관, 제국 아카데미 도서관·상점 안을 만들면서 새로 그린 그림입니다.
 *   INTERIOR_STYLE          집·여관·도서관·상점의 벽 색과 조명 톤
 *   makeInteriorShellTexture 방을 둘러싼 벽 그림 한 장(뒤쪽 높은 벽 + 앞쪽 낮은 벽)
 *   makeIndoorPropTexture     실내 가구(침대·책장·탁자·카운터·벽난로 …)
 * 벽 그림은 바닥 그림 바로 위(깊이 -9500)에 한 장으로 깔리고, 사람·가구는 그 위에서
 * 발밑 Y로 앞뒤가 갈립니다. 빛은 바깥과 같이 왼쪽 위에서 오른쪽 아래로 들어옵니다.
 */
const INTERIOR_STYLE = {
  house: {
    plasterHi: '#d9c8a4', plaster: '#c6b28b', wood: '#7d5533', woodD: '#5d3d22',
    trim: '#e6d8b4', beam: '#402a17', glass: '#a9cad8', glassHi: '#d8eef6', cloth: '#9a4438',
    light: 'rgba(255, 226, 160, 0.13)'
  },
  inn: {
    plasterHi: '#d3bb90', plaster: '#bfa67c', wood: '#83552f', woodD: '#5f3b1f',
    trim: '#ecd9a8', beam: '#3d2614', glass: '#bcd2c4', glassHi: '#e6f4e2', cloth: '#8c4a3a',
    light: 'rgba(255, 210, 140, 0.16)'
  },
  library: {
    plasterHi: '#5b4228', plaster: '#4a3520', wood: '#6b4526', woodD: '#4a2e18',
    trim: '#b99a62', beam: '#2c1c0e', glass: '#9fb8c8', glassHi: '#dcefff', cloth: '#7a3a44',
    light: 'rgba(255, 224, 168, 0.10)'
  },
  shop: {
    plasterHi: '#ddd0b0', plaster: '#c9b997', wood: '#7a5230', woodD: '#58391e',
    trim: '#e9dcb8', beam: '#3f2a15', glass: '#a8c8c4', glassHi: '#ddf2ec', cloth: '#3f6b52',
    light: 'rgba(255, 232, 176, 0.14)'
  },
  /* 2026-11-30 — 4대 오러 교관실: 방마다 속성의 빛과 색으로 나뉩니다 */
  fire_room: {
    plasterHi: '#6a3a28', plaster: '#552e1e', wood: '#5c3620', woodD: '#3b2112',
    trim: '#d2a05c', beam: '#2a160b', glass: '#e8a464', glassHi: '#ffd8a0', cloth: '#8f2a22',
    light: 'rgba(255, 168, 88, 0.18)'
  },
  earth_room: {
    plasterHi: '#5c5642', plaster: '#4a4433', wood: '#6b5a34', woodD: '#463a22',
    trim: '#c0ae74', beam: '#2c2414', glass: '#a8c890', glassHi: '#e0f2cc', cloth: '#4a6b3a',
    light: 'rgba(214, 255, 174, 0.12)'
  },
  wind_room: {
    plasterHi: '#c8d0c4', plaster: '#b4bcb0', wood: '#7a8a72', woodD: '#54604e',
    trim: '#dde6d8', beam: '#38423a', glass: '#c8e4e0', glassHi: '#f2fffb', cloth: '#3f7a72',
    light: 'rgba(224, 255, 246, 0.16)'
  },
  water_room: {
    plasterHi: '#7f8a96', plaster: '#6b7682', wood: '#4a5560', woodD: '#333c46',
    trim: '#c2d0dc', beam: '#222a32', glass: '#a8c8e0', glassHi: '#e6f4ff', cloth: '#2f4f86',
    light: 'rgba(192, 226, 255, 0.14)'
  }
};

/* 2026-11-29 — 방마다 쓸 벽 패널(영무 님이 이미지 AI로 뽑아 주신 좌향/우향 시트 4장).
 *   L = 왼쪽 위(`/`) 벽 · R = 오른쪽 위(`\`) 벽 (조각 이름 뒤 _p = 끝기둥판)
 *   plinth = 조각 아래 모서리 틈을 채우는 걸레받이 색 · shade = 그늘 면 진하기 */
const WALL_SETS = {
  house: {
    L: ['wall_l_house_p'], R: ['wall_r_house_p'],
    plinth: '#5d3d22', shade: 0.12, tint: null
  },
  inn: {
    L: ['wall_l_brick_p', 'wall_l_brick_p', 'wall_l_timber_p'],
    R: ['wall_r_brick_p', 'wall_r_brick_p', 'wall_r_timber_p'],
    plinth: '#3f2a18', shade: 0.16, tint: null
  },
  library: {
    L: ['wall_l_stone'], R: ['wall_r_stone'],
    plinth: '#4a3c28', shade: 0.16, tint: 'rgba(46,30,14,0.18)'
  },
  shop: {
    L: ['wall_l_academy'], R: ['wall_r_academy'],
    plinth: '#6b5c3c', shade: 0.12, tint: null
  },
  /* 교관실 — 벽돌(불) · 석벽(대지·물) · 목골(바람) */
  fire_room: {
    L: ['wall_l_brick_p', 'wall_l_brick_p', 'wall_l_timber_p'],
    R: ['wall_r_brick_p', 'wall_r_brick_p', 'wall_r_timber_p'],
    plinth: '#3a2415', shade: 0.18, tint: 'rgba(96,28,12,0.16)', cornice: '#e0c088'
  },
  earth_room: {
    L: ['wall_l_stone'], R: ['wall_r_stone'],
    plinth: '#453a24', shade: 0.16, tint: 'rgba(46,64,26,0.18)', cornice: '#cbbd84'
  },
  wind_room: {
    L: ['wall_l_timber'], R: ['wall_r_timber'],
    plinth: '#4a5a4a', shade: 0.10, tint: 'rgba(28,72,66,0.10)', cornice: '#dde6d8'
  },
  water_room: {
    L: ['wall_l_stone'], R: ['wall_r_stone'],
    plinth: '#3a4450', shade: 0.18, tint: 'rgba(20,44,78,0.20)', cornice: '#c2d2e0'
  }
};

/** 방 둘레의 벽 그림 — 뒤쪽 두 벽은 높게, 앞쪽 두 벽은 낮게(잘라 낸 단면).
 *  현관(아래 꼭짓점) 쪽은 벽을 비워 두어 들어오는 자리가 열려 보입니다. */
function makeInteriorShellTexture(scene, world, opt) {
  const key = 'in-shell-' + world.region.key;
  if (scene.textures.exists(key)) return key;
  const o = opt || {};
  const view = world.view;
  const W = world.W;
  const H = world.H;
  const wallH = o.wallH || 120;
  const frontH = o.frontH || 24;
  const st = INTERIOR_STYLE[o.style] || INTERIOR_STYLE.house;

  const pad = 40;
  const topPad = wallH + 30;
  const bottomPad = frontH + 30;
  const designW = Math.ceil(view.pxW + pad * 2);
  const designH = Math.ceil(topPad + view.pxH + bottomPad);

  const half = document.createElement('canvas');
  half.width = Math.ceil(designW / 2);
  half.height = Math.ceil(designH / 2);
  const g = half.getContext('2d');
  g.imageSmoothingEnabled = false;
  // 설계 좌표(화면 px)로 그리면 절반 해상도 캔버스에 찍혀 픽셀 느낌이 납니다
  g.setTransform(0.5, 0, 0, 0.5, pad / 2, topPad / 2);

  const poly = (pts, fill) => {
    if (!fill) return;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fill();
  };

  const cTop = view.corner(0, 0);
  const cLeft = view.corner(0, H);
  const cRight = view.corner(W, 0);
  const cBottom = view.corner(W, H);

  // 벽 하나 — 바닥 변(p0→p1) 위에 h 높이의 면을 세우고, u·v 좌표로 무늬를 얹습니다
  const face = (p0, p1, h) => {
    const pt = (u, v) => [p0.x + (p1.x - p0.x) * u, p0.y + (p1.y - p0.y) * u - h * v];
    const quad = (u0, u1, v0, v1, fill) => poly([pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)], fill);
    return { pt, quad, x0: p0.x, y0: p0.y, dx: p1.x - p0.x, dy: p1.y - p0.y, h };
  };

  /* 2026-11-28 — 실내 벽·창문·문도 고품질 그림으로.
   * 벽면(w2)의 (u0..u1, v0..v1) 자리에 그림을 어파인으로 맞춰 그립니다.
   * (벽면은 평행사변형이라 setTransform 한 번으로 그림을 눌러 붙일 수 있습니다) */
  const hdImg = (name) => {
    const k = (typeof hdKey === 'function') ? hdKey(scene, name) : null;
    return k ? scene.textures.get(k).getSourceImage() : null;
  };
  const windowImg = hdImg('in_window_curtain');
  const doorImg = hdImg('in_door');
  const sconceImg = hdImg('in_sconce');

  const blitFace = (w2, img, u0, u1, v0, v1) => {
    if (!img || !w2) return;
    const IW = img.width;
    const IH = img.height;
    const a = (w2.dx * (u1 - u0)) / IW;
    const b = (w2.dy * (u1 - u0)) / IW;
    const d2 = (w2.h * (v1 - v0)) / IH;
    const e = w2.x0 + w2.dx * u0;
    const f = w2.y0 + w2.dy * u0 - w2.h * v1;
    g.save();
    g.setTransform(0.5 * a, 0.5 * b, 0, 0.5 * d2, (e + pad) / 2, (f + topPad) / 2);
    g.imageSmoothingEnabled = true;
    g.drawImage(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.restore();
  };



  /* ══════ 뒤쪽 벽 두 면 — 영무 님이 보내주신 벽 패널 그림(2026-11-29) ══════
   * 패널 그림은 이미 2.5D 아이소 각도로 그려져 있습니다. 예전처럼 그림을 벽 모양으로
   * 눌러 붙이면(어파인 왜곡) 조각 사이가 벌어지고 조각조각 깨져 보였습니다.
   * 그래서 이제는 그림을 그대로 두고, 조각의 윗변을 벽 천장선에, 밑변을 바닥선에
   * 딱 맞춘 뒤 조각 폭만큼 옆으로 밀어 잇습니다 — 다음 조각의 끝점이 앞 조각의
   * 끝점과 정확히 같은 자리에 오므로 틈이 1px도 생기지 않습니다.
   * (조각마다 그려진 2:1 각도가 0.55~0.61로 조금씩 달라서, 그 기울기만 격자에 맞춥니다.)
   */
  const wallPanel = (name) => {
    const meta = (typeof HD_SET === 'object' && HD_SET && HD_SET[name]) || null;
    const img = meta ? hdImg(name) : null;
    return (meta && img) ? { meta, img } : null;
  };

  // 조각 하나를 벽 띠에 얹습니다 — 조각의 윗변을 천장선에, 밑변을 바닥선에 맞춤
  //   sx·sw = 그림에서 쓸 가로 구간(끝의 '벽 단면' 띠를 잘라 낸 조각) · tye = 그 구간 x=0의 윗변 y
  const placeWallPiece = (p, xLeft, sx, sw, tye, d, ws, p0) => {
    const a = d;
    const yFloor = p0.y + ws * (xLeft - p0.x);
    const m = ws * a + d * p.meta.bw;
    const c = (yFloor - wallH) - d * tye;
    g.save();
    g.setTransform(0.5 * a, 0.5 * m, 0, 0.5 * d, (xLeft + pad) / 2, (c + topPad) / 2);
    g.imageSmoothingEnabled = true;
    g.drawImage(p.img, sx, 0, sw, p.img.height, 0, 0, sw, p.img.height);
    g.imageSmoothingEnabled = false;
    g.restore();
    return sw * a;
  };

  const paintWall = (p0, p1, style, lit) => {
    const w2 = face(p0, p1, wallH);
    const set = WALL_SETS[style] || WALL_SETS.house;
    const dx = p1.x - p0.x;
    const ws = (p1.y - p0.y) / dx;                  // 왼쪽 벽 -0.5 · 오른쪽 벽 +0.5
    const isLeftWall = ws < 0;
    const list = (isLeftWall ? set.L : set.R).filter(Boolean);

    // 벽 띠 안쪽만 칠합니다 (밑변 아래로 6px는 조각의 접지 그늘이 바닥에 내려앉게 남김)
    g.save();
    g.beginPath();
    g.moveTo(p0.x, p0.y + 6);
    g.lineTo(p1.x, p1.y + 6);
    g.lineTo(p1.x, p1.y - wallH - 3);
    g.lineTo(p0.x, p0.y - wallH - 3);
    g.closePath();
    g.clip();

    // 바탕 — 조각 아래 모서리가 비스듬히 깎여 생기는 틈이 벽 색으로 보이게
    w2.quad(0, 1, 0, 1, lit ? st.plasterHi : st.plaster);
    w2.quad(0, 1, 0, 0.18, set.plinth || st.woodD);

    /* 조각을 벽을 따라 이어 붙입니다. 조각의 윗변·밑변·가운데 띠가 모두 조각 안에서
     * 같은 기울기라, 폭만큼 옆으로 밀면 이음매가 정확히 맞습니다(틈 0px). */
    const overlap = 6.0;                            // 이음선이 보이지 않게 겹쳐 붙임
    let x = p0.x;
    let k = 0;
    while (x < p1.x - 1 && k < 60) {
      const p = wallPanel(list[k % list.length]);
      if (!p) break;
      const d = wallH / p.meta.fh;
      x += placeWallPiece(p, x, p.meta.sx, p.meta.sw, p.meta.tye, d, ws, p0) - overlap;
      k++;
    }

    /* 방 모서리는 벽 조각이 잘린 자리입니다. 뒤 모서리는 아래 crease가,
     * 앞쪽 두 모서리는 앞벽의 문설주가 가려 줍니다. */
    g.restore();

    /* 천장 몰딩·걸레받이 — 조각을 이어 붙이면 윗모서리·아래모서리에 1~2px 들쭉날쭉한
     * 자리가 남습니다. 벽 위아래에 띠를 하나씩 눌러 두면 선이 곧아지고, 벽의 윗선과
     * 바닥선이 깨끗해집니다. */
    w2.quad(0, 1, 0.950, 1, set.cornice || st.trim);
    w2.quad(0, 1, 0.950, 0.965, 'rgba(0,0,0,0.20)');
    w2.quad(0, 1, 0.988, 1, 'rgba(255,255,255,0.14)');
    w2.quad(0, 1, 0, 0.072, set.plinth || st.woodD);
    w2.quad(0, 1, 0.072, 0.084, 'rgba(255,255,255,0.10)');
    w2.quad(0, 1, 0.084, 0.096, 'rgba(0,0,0,0.16)');

    // 빛 — 왼쪽 위에서 들어오므로 왼벽은 밝게, 오른벽은 한 겹 그늘지게
    if (set.tint) w2.quad(0, 1, 0, 1, set.tint);
    w2.quad(0, 1, 0, 1, lit ? 'rgba(255,240,210,0.04)' : 'rgba(20,13,6,' + (set.shade || 0.12) + ')');
    // 벽 밑 접지 그늘 — 바닥과 만나는 자리를 눌러 줍니다
    w2.quad(0, 1, 0, 0.06, 'rgba(0,0,0,0.18)');
    w2.quad(0, 1, 0.06, 0.11, 'rgba(0,0,0,0.08)');
    return w2;
  };

  const backLeft = paintWall(cLeft, cTop, o.style, true);
  const backRight = paintWall(cTop, cRight, o.style, false);

  /* 뒤쪽 모서리 — 두 벽이 만나는 자리. 벽 끝이 잘린 자리라 그늘을 겹쳐 눌러 감춥니다 */
  const crease = (w2, uEdge, dirIn) => {
    for (let i = 0; i < 6; i++) {
      const u0 = uEdge + dirIn * i * 0.005;
      const u1 = uEdge + dirIn * (i + 1) * 0.005;
      w2.quad(Math.min(u0, u1), Math.max(u0, u1), 0, 1,
        'rgba(12,8,4,' + (0.30 * Math.pow(0.70, i)).toFixed(3) + ')');
    }
  };
  crease(backLeft, 1, -1);     // 왼벽의 뒤쪽 끝 = 뒤 모서리
  crease(backRight, 0, 1);     // 오른벽의 앞쪽 끝 = 같은 모서리

  /* 벽에 붙는 그림(창문·문·벽걸이 촛대) — 그림의 세로/가로 비를 지켜 얹습니다.
   * 예전에는 u 칸을 미리 정해 두어 그림이 납작하게 눌렸는데, 이제는 높이만 정하고
   * 폭은 그림 비율에서 나오게 합니다(벽에 붙은 얇은 판이라 어파인은 그대로 맞습니다). */
  const decal = (w2, img, uCenter, vBottom, vH) => {
    if (!img || !w2) return;
    const wPx = wallH * vH * (img.width / img.height);
    const uW = wPx / Math.abs(w2.dx);
    blitFace(w2, img, uCenter - uW / 2, uCenter + uW / 2, vBottom, vBottom + vH);
  };

  // 창문 — 오른쪽 벽에 두 개, 왼쪽 벽에 하나
  decal(backRight, windowImg, 0.26, 0.32, 0.54);
  decal(backRight, windowImg, 0.66, 0.32, 0.54);
  decal(backLeft, windowImg, 0.42, 0.32, 0.54);

  // 문 — 왼쪽(서쪽) 벽의 앞쪽(현관 쪽)에 하나. 방 분위기는 INTERIOR_STYLE이 맡습니다
  decal(backLeft, doorImg, 0.13, 0.0, 0.62);

  // 벽걸이 촛대 — 문 옆·창문 사이에 하나씩
  decal(backRight, sconceImg, 0.46, 0.44, 0.24);
  decal(backRight, sconceImg, 0.85, 0.44, 0.24);
  decal(backLeft, sconceImg, 0.72, 0.44, 0.24);
  if (!sconceImg) {
    // 벽 장식 — 왼쪽 벽에 걸린 방패와 깃발
    backLeft.quad(0.14, 0.24, 0.55, 0.86, st.cloth);
    backLeft.quad(0.175, 0.205, 0.55, 0.86, 'rgba(255,255,255,0.18)');
    backLeft.quad(0.33, 0.42, 0.62, 0.84, '#8a7f66');
    backLeft.quad(0.345, 0.405, 0.65, 0.81, '#b8a878');
  }

  /* ── 벽 그늘 · 창문 빛이 바닥에 드리우는 자리 ── */
  const floorQuad = (x0, y0, x1, y1, fill) => {
    const p0 = view.center(x0, y0);
    const p1 = view.center(x1, y0);
    const p2 = view.center(x1, y1);
    const p3 = view.center(x0, y1);
    poly([[p0.x, p0.y], [p1.x, p1.y], [p2.x, p2.y], [p3.x, p3.y]], fill);
  };
  // 벽 밑 그늘 — 벽에서 방 안쪽으로 스며드는 어둠
  floorQuad(0.2, 0.2, W - 0.2, 0.7, 'rgba(0,0,0,0.16)');
  floorQuad(0.2, 0.2, 0.7, H - 0.2, 'rgba(0,0,0,0.16)');
  floorQuad(0.2, 0.7, W - 0.2, 1.1, 'rgba(0,0,0,0.07)');
  floorQuad(0.7, 0.2, 1.1, H - 0.2, 'rgba(0,0,0,0.07)');
  // 창문으로 들어온 빛 — 오른쪽 벽 창 두 개가 바닥에 비칩니다
  const winA0 = W * 0.24;
  const winA1 = W * 0.38;
  const winB0 = W * 0.60;
  const winB1 = W * 0.74;
  for (const [a, b] of [[winA0, winA1], [winB0, winB1]]) {
    poly([
      [view.center(a, 0.35).x, view.center(a, 0.35).y],
      [view.center(b, 0.35).x, view.center(b, 0.35).y],
      [view.center(b + 1.1, 2.6).x, view.center(b + 1.1, 2.6).y],
      [view.center(a + 1.1, 2.6).x, view.center(a + 1.1, 2.6).y]
    ], st.light);
  }

  /* ── 앞쪽 벽 두 면 — 낮게 잘라 내 방 안이 들여다보이게 ── */
  const gapU = 1.9 / W;   // 현관 쪽으로 비워 둘 폭(타일)
  const gapV = 1.9 / H;
  const paintFront = (p0, p1, gap) => {
    const w2 = face(p0, p1, frontH);
    const uEnd = Math.max(0.2, 1 - gap);
    w2.quad(0, uEnd, 0, 1, st.woodD);
    w2.quad(0, uEnd, 0.78, 1, st.wood);
    w2.quad(0, uEnd, 0.94, 1, st.trim);
    w2.quad(0, uEnd, 0, 0.12, 'rgba(0,0,0,0.30)');
    // 문설주 — 현관 자리 옆 기둥
    w2.quad(uEnd, uEnd + 0.02, 0, 1.05, st.beam);
  };
  paintFront(cLeft, cBottom, gapV);
  paintFront(cRight, cBottom, gapU);

  return canvasTexture(scene, key, designW, designH, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(half, 0, 0, half.width, half.height, 0, 0, designW, designH);
  });
}

/* ── 실내 가구 그림 ── */
function makeIndoorPropTexture(scene, look) {
  switch (look) {
    case 'in-bed': return makeBedTexture(scene);
    case 'in-shelf': return makeShelfTexture(scene);
    case 'in-desk': return makeDeskTexture(scene);
    case 'in-chair': return makeChairTexture(scene);
    case 'in-stool': return makeStoolTexture(scene);
    case 'in-counter': return makeCounterTexture(scene);
    case 'in-fireplace': return makeFireplaceTexture(scene);
    case 'in-plant': return makePlantTexture(scene);
    case 'in-chest': return makeChestTexture(scene);
    case 'in-lamp': return makeLampTexture(scene);
    case 'in-rug': return makeRugTexture(scene);
    case 'in-mat': return makeMatTexture(scene);
    case 'in-books': return makeBooksTexture(scene);
    case 'in-globe': return makeGlobeTexture(scene);
    case 'in-sack': return makeSackTexture(scene);
    case 'in-ladder': return makeLadderTexture(scene);
    case 'in-barrel': return makeBarrelTexture(scene);
    case 'in-crate': return makeCrateTexture(scene);
    default: return null;
  }
}

/** 침대 — 머리판·매트리스·담요·베개 */
function makeBedTexture(scene) {
  return villageArt(scene, 'in-bed', 100, 80, ({ px, poly, ell }) => {
    ell(50, 74, 42, 6, 'rgba(0,0,0,0.20)');
    poly([[8, 26], [22, 22], [22, 66], [8, 70]], '#7a4f2c');
    poly([[8, 26], [15, 24], [15, 68], [8, 70]], '#8f6038');
    poly([[84, 30], [96, 28], [96, 64], [84, 66]], '#6b4526');
    poly([[14, 44], [86, 34], [92, 52], [20, 64]], '#efe6cf');
    poly([[22, 56], [74, 46], [80, 60], [28, 70]], '#5b7aa6');
    poly([[22, 56], [74, 46], [76, 50], [24, 60]], '#7292bd');
    px(30, 58, 42, 2, '#4a678f');
    ell(26, 42, 9, 5, '#fbf6ea');
    px(22, 40, 10, 1, '#d8cfb8');
    px(12, 66, 4, 8, '#513018');
    px(86, 60, 4, 8, '#513018');
  });
}

/** 책장 — 네 단에 책을 꽂은 목재 책장 */
function makeShelfTexture(scene) {
  return villageArt(scene, 'in-shelf', 58, 104, ({ px, poly }) => {
    const rnd = mulberryLocal(90210);
    poly([[5, 10], [53, 6], [53, 96], [5, 100]], '#6b4526');
    poly([[9, 15], [49, 11], [49, 91], [9, 95]], '#39291a');
    const S = ['#8a3a3a', '#3f5d8a', '#3f6b47', '#8a6a2a', '#5d4a86', '#a8793f'];
    for (const y of [16, 34, 52, 70, 86]) {
      px(9, y, 40, 3, '#8a5a30');
      let x = 11;
      while (x < 46) {
        const w = 2 + Math.floor(rnd() * 3);
        const hgt = 8 + Math.floor(rnd() * 8);
        const c = S[Math.floor(rnd() * S.length)];
        px(x, y - hgt, w, hgt, c);
        px(x, y - hgt, 1, hgt, 'rgba(255,255,255,0.16)');
        x += w + 1;
      }
    }
    px(5, 10, 3, 90, '#82552f');
    px(50, 7, 3, 90, '#5a3a20');
    px(5, 96, 48, 3, '#4a2e18');
  });
}

/** 탁자 — 서류와 잉크병이 놓인 나무 탁자 */
function makeDeskTexture(scene) {
  return villageArt(scene, 'in-desk', 90, 58, ({ px, poly, ell }) => {
    ell(45, 53, 38, 5, 'rgba(0,0,0,0.20)');
    poly([[6, 26], [82, 18], [88, 30], [12, 38]], '#b07b45');
    poly([[12, 38], [88, 30], [88, 40], [12, 48]], '#7a5230');
    px(14, 40, 5, 11, '#5e3d22');
    px(76, 34, 5, 11, '#5e3d22');
    px(26, 21, 20, 6, '#efe8d4');
    px(34, 18, 12, 5, '#f7f2e2');
    px(56, 18, 7, 7, '#33465c');
    px(57, 15, 5, 3, '#5a7590');
    px(48, 22, 5, 2, '#8a6a2a');
  });
}

/** 의자 — 등받이 있는 나무 의자 */
function makeChairTexture(scene) {
  return villageArt(scene, 'in-chair', 32, 42, ({ px, poly, ell }) => {
    ell(16, 38, 12, 3, 'rgba(0,0,0,0.20)');
    poly([[8, 7], [25, 5], [25, 24], [8, 26]], '#8a5a32');
    px(11, 9, 11, 13, '#6b4526');
    px(11, 9, 11, 2, '#a97440');
    poly([[4, 24], [26, 20], [28, 28], [6, 32]], '#b07b45');
    px(6, 29, 4, 9, '#5e3d22');
    px(22, 25, 4, 9, '#5e3d22');
  });
}

/** 걸상 — 등받이 없는 작은 의자 */
function makeStoolTexture(scene) {
  return villageArt(scene, 'in-stool', 26, 32, ({ px, poly, ell }) => {
    ell(13, 29, 10, 3, 'rgba(0,0,0,0.20)');
    poly([[4, 12], [22, 9], [24, 17], [6, 20]], '#b07b45');
    poly([[6, 20], [24, 17], [24, 21], [6, 24]], '#7a5230');
    px(7, 22, 3, 8, '#5e3d22');
    px(19, 19, 3, 8, '#5e3d22');
  });
}

/** 카운터 — 상판에 병·사과·빵을 올린 상점/여관 계산대 */
function makeCounterTexture(scene) {
  return villageArt(scene, 'in-counter', 122, 62, ({ px, poly, ell }) => {
    ell(60, 58, 52, 5, 'rgba(0,0,0,0.20)');
    poly([[8, 24], [112, 16], [114, 44], [10, 52]], '#8a5a32');
    poly([[8, 38], [112, 30], [114, 44], [10, 52]], '#6b4526');
    px(12, 42, 96, 2, '#5a3a20');
    poly([[4, 20], [108, 12], [116, 20], [10, 30]], '#c39158');
    px(10, 22, 98, 2, '#d8a869');
    // 진열 — 병 두 개
    px(24, 5, 6, 12, '#6f9fb4');
    px(25, 3, 4, 4, '#8fc0d4');
    px(33, 7, 6, 10, '#8a6a3a');
    px(34, 5, 4, 3, '#b08a4a');
    // 사과 바구니
    ell(56, 12, 8, 4, '#8a5a32');
    ell(52, 9, 3, 3, '#c9503e');
    ell(57, 8, 3, 3, '#d86a52');
    ell(61, 10, 3, 3, '#b8442f');
    // 빵
    ell(84, 11, 8, 4, '#c99a52');
    ell(84, 9, 6, 3, '#e0b86a');
    // 저울
    px(99, 6, 8, 2, '#8a7f66');
    px(102, 7, 2, 8, '#5a5245');
  });
}

/** 벽난로 — 아치 개구부와 불 */
function makeFireplaceTexture(scene) {
  return villageArt(scene, 'in-fireplace', 78, 98, ({ px, poly, ell }) => {
    ell(38, 93, 33, 5, 'rgba(0,0,0,0.24)');
    poly([[8, 30], [68, 22], [68, 86], [8, 94]], '#9a9284');
    poly([[8, 30], [38, 26], [38, 90], [8, 94]], '#b3ab9a');
    poly([[20, 44], [56, 38], [56, 84], [20, 90]], '#241a12');
    poly([[20, 44], [38, 41], [38, 87], [20, 90]], '#3a2a1c');
    poly([[26, 84], [50, 80], [48, 66], [40, 72], [34, 64], [28, 74]], '#e8762e');
    poly([[32, 84], [46, 81], [44, 72], [39, 76], [34, 70], [31, 78]], '#ffc154');
    poly([[36, 84], [43, 82], [41, 76], [38, 79]], '#fff0b8');
    px(12, 34, 26, 4, '#8a8275');
    px(16, 20, 40, 8, '#8a8275');
    px(16, 16, 40, 4, '#a29a8c');
    px(22, 74, 4, 12, '#7d7568');
    px(50, 70, 4, 12, '#7d7568');
  });
}

/** 화분 — 잎이 무성한 토분 */
function makePlantTexture(scene) {
  return villageArt(scene, 'in-plant', 36, 58, ({ px, poly, ell }) => {
    ell(18, 55, 13, 3, 'rgba(0,0,0,0.20)');
    poly([[9, 38], [27, 36], [29, 52], [7, 54]], '#a9603c');
    poly([[7, 38], [27, 36], [29, 41], [9, 43]], '#c47a52');
    ell(18, 26, 9, 8, '#3f7a45');
    ell(12, 30, 6, 6, '#4f8c50');
    ell(25, 28, 7, 7, '#356b3c');
    ell(18, 18, 6, 6, '#5aa05e');
    px(17, 20, 2, 16, '#2f5a34');
    px(12, 24, 2, 10, '#2f5a34');
    px(24, 22, 2, 12, '#2f5a34');
  });
}

/** 궤짝 — 자물쇠가 달린 나무 상자 */
function makeChestTexture(scene) {
  return villageArt(scene, 'in-chest', 46, 38, ({ px, poly, ell }) => {
    ell(23, 34, 19, 3, 'rgba(0,0,0,0.20)');
    poly([[4, 15], [40, 11], [40, 30], [4, 34]], '#8a5a32');
    poly([[4, 15], [22, 11], [40, 11], [22, 17]], '#a97440');
    px(4, 21, 36, 2, '#5e3d22');
    px(4, 27, 36, 2, '#5e3d22');
    px(19, 18, 7, 9, '#d8b25e');
    px(21, 21, 3, 4, '#8a6a2a');
  });
}

/** 촛대·등잔 — 따뜻한 불빛이 있는 등대 */
function makeLampTexture(scene) {
  return villageArt(scene, 'in-lamp', 32, 74, ({ px, poly, ell }) => {
    ell(16, 71, 11, 3, 'rgba(0,0,0,0.20)');
    px(8, 67, 16, 4, '#4a2f18');
    px(14, 28, 4, 40, '#5e3d22');
    px(15, 28, 1, 40, '#8a5a32');
    poly([[5, 18], [27, 13], [23, 29], [9, 32]], '#e8c86a');
    px(7, 18, 18, 2, '#f6e3a0');
    px(11, 26, 10, 3, '#c9a24a');
  });
}

/** 양탄자 — 바닥에 까는 둥근 깔개 */
function makeRugTexture(scene) {
  return villageArt(scene, 'in-rug', 176, 94, ({ px, poly, ell }) => {
    ell(88, 48, 86, 44, '#6e2f2f');
    ell(88, 48, 76, 37, '#a9544c');
    ell(88, 48, 54, 25, '#c68b62');
    ell(88, 48, 32, 14, '#8a4a40');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      px(88 + Math.cos(a) * 66 - 2, 48 + Math.sin(a) * 31 - 1, 4, 2, '#e8c98a');
    }
    px(20, 46, 6, 2, '#e8c98a');
    px(150, 46, 6, 2, '#e8c98a');
  });
}

/** 현관 발판 — 문 앞에 까는 작은 깔개 */
function makeMatTexture(scene) {
  return villageArt(scene, 'in-mat', 56, 30, ({ px, poly }) => {
    poly([[5, 8], [49, 4], [53, 21], [9, 25]], '#8a6a3a');
    poly([[8, 10], [46, 7], [49, 19], [11, 22]], '#c0a06a');
    for (let i = 0; i < 7; i++) px(12 + i * 5, 9 + (i % 2), 3, 1, '#8a6a3a');
    for (let i = 0; i < 7; i++) px(12 + i * 5, 17, 3, 1, '#8a6a3a');
  });
}

/** 바닥에 쌓아 둔 책 */
function makeBooksTexture(scene) {
  return villageArt(scene, 'in-books', 38, 28, ({ px, poly }) => {
    poly([[4, 12], [30, 8], [32, 19], [6, 23]], '#3f5d8a');
    px(6, 14, 24, 2, '#5f80ae');
    poly([[7, 5], [33, 2], [34, 12], [8, 15]], '#8a3a3a');
    px(9, 7, 22, 2, '#a9544c');
    poly([[6, 18], [28, 16], [29, 24], [7, 26]], '#3f6b47');
  });
}

/** 지구의 — 도서관 소품 */
function makeGlobeTexture(scene) {
  return villageArt(scene, 'in-globe', 40, 58, ({ px, poly, ell }) => {
    ell(20, 55, 12, 3, 'rgba(0,0,0,0.20)');
    px(18, 40, 4, 12, '#6b4526');
    poly([[8, 38], [32, 36], [31, 41], [9, 43]], '#8a5a32');
    ell(20, 24, 13, 13, '#3f6f8a');
    ell(15, 20, 5, 4, '#5f9a62');
    ell(24, 27, 4, 3, '#5f9a62');
    ell(22, 17, 3, 2, '#5f9a62');
    px(20, 11, 1, 26, '#2c4f63');
    px(7, 24, 26, 1, '#2c4f63');
    px(18, 8, 4, 4, '#c9a24a');
  });
}

/** 자루 — 곡물 자루 */
function makeSackTexture(scene) {
  return villageArt(scene, 'in-sack', 34, 40, ({ px, poly, ell }) => {
    ell(17, 37, 13, 3, 'rgba(0,0,0,0.20)');
    poly([[5, 12], [28, 10], [29, 34], [4, 36]], '#cfc0a0');
    poly([[5, 22], [28, 20], [29, 34], [4, 36]], '#b8a884');
    px(6, 14, 22, 2, '#a89a7c');
    px(14, 6, 6, 7, '#b8a884');
    px(15, 4, 4, 3, '#8f8166');
  });
}

/** 사다리 — 책장에 기대는 나무 사다리 */
function makeLadderTexture(scene) {
  return villageArt(scene, 'in-ladder', 36, 104, ({ px }) => {
    px(5, 4, 4, 96, '#8a5a32');
    px(26, 2, 4, 96, '#8a5a32');
    px(5, 4, 2, 96, '#a97440');
    px(26, 2, 2, 96, '#a97440');
    for (let y = 14; y < 96; y += 13) px(5, y, 26, 3, '#a97440');
  });
}

/* ══════════ 2026-11-29 — 제국 아카데미 성곽 도시 · 본관 홀 소품 ══════════
 * 참고 그림(성곽 도시)의 기사 석상·마법진·마법 기둥·원형 광장 계단·붉은 카펫·
 * 남쪽 정문 문루를 코드 픽셀로 그립니다. 빛은 왼쪽 위 → 그림자는 오른쪽 아래.
 */

/** 기사 석상 — 2단 받침대 위에 검을 내리꽂고 선 석상 */
function makeKnightStatueTexture(scene) {
  return villageArt(scene, 'v-statue', 66, 118, ({ px, poly, ell }) => {
    const L = '#d3cdbb', M = '#b3ac99', D = '#8f8878', S = '#6f6a5b';
    // 바닥 그림자
    ell(33, 113, 28, 5, 'rgba(0,0,0,0.22)');
    // 받침 — 윗면(마름모)과 앞면 두 개
    poly([[5, 93], [33, 84], [61, 93], [33, 102]], L);
    poly([[5, 93], [33, 102], [33, 111], [5, 102]], M);
    poly([[61, 93], [33, 102], [33, 111], [61, 102]], D);
    px(5, 101, 56, 2, S);
    px(31, 105, 4, 6, S);
    // 다리 — 두 기둥
    px(25, 76, 7, 20, M);
    px(34, 76, 7, 20, D);
    px(25, 76, 7, 2, L);
    // 몸통(갑옷)
    poly([[22, 50], [44, 50], [42, 80], [24, 80]], L);
    poly([[33, 50], [44, 50], [42, 80], [33, 80]], M);
    // 허리 띠
    px(23, 72, 20, 4, S);
    px(27, 74, 12, 4, '#c9b26a');
    // 가슴 문양
    px(28, 58, 10, 2, D);
    px(32, 54, 2, 12, D);
    px(26, 60, 14, 2, D);
    // 어깨 갑옷
    poly([[15, 48], [28, 44], [30, 58], [17, 60]], M);
    poly([[38, 44], [51, 48], [49, 60], [36, 58]], D);
    px(16, 44, 13, 2, L);
    px(38, 44, 13, 2, L);
    // 팔 — 검을 쥔 두 팔
    poly([[17, 58], [24, 56], [27, 76], [20, 78]], M);
    poly([[42, 56], [49, 58], [46, 78], [39, 76]], D);
    // 검 — 두 손으로 세워 내리꽂은 큰 검
    poly([[31, 30], [35, 30], [36, 92], [32, 96], [30, 92]], '#e6e2d6');
    poly([[32, 31], [33, 31], [34, 91], [32, 93]], '#fbf8ee');
    px(24, 62, 18, 3, '#c9b26a');
    px(30, 66, 6, 12, '#8a6a2a');
    // 목 · 머리(투구)
    px(29, 42, 8, 8, M);
    poly([[24, 24], [42, 24], [44, 36], [22, 36]], L);
    poly([[33, 22], [42, 24], [44, 36], [33, 36]], M);
    px(24, 28, 18, 3, S);
    px(27, 32, 5, 2, S);
    px(35, 32, 5, 2, S);
    // 투구 깃 — 오른쪽으로 흐르는 깃
    poly([[33, 22], [42, 20], [50, 26], [46, 28], [37, 24]], '#c05a48');
    poly([[34, 22], [41, 21], [46, 25], [40, 23]], '#e07a63');
    // 빗물 자국 · 이끼
    px(20, 82, 2, 8, S);
    px(44, 84, 2, 6, S);
    px(26, 101, 5, 2, '#7d8a66');
  }, '#2a2418');
}

/** 마법진 — 바닥에 깔리는 2:1 원형 마법진 (금빛 = false · 파란빛 = true) */
function makeMagicCircleTexture(scene, blue) {
  const key = blue ? 'v-magic-blue' : 'v-magic-gold';
  const C = blue
    ? { ring: 'rgba(120,190,255,0.92)', glow: 'rgba(90,170,255,0.30)', line: 'rgba(190,230,255,0.85)', core: 'rgba(220,245,255,0.9)' }
    : { ring: 'rgba(255,208,110,0.95)', glow: 'rgba(255,180,60,0.28)', line: 'rgba(255,235,170,0.9)', core: 'rgba(255,250,220,0.95)' };
  return villageArt(scene, key, 360, 180, ({ px, poly, ell }) => {
    const cx = 180, cy = 90;
    // 바닥 빛무리 (넓고 옅게)
    for (let i = 6; i >= 1; i--) ell(cx, cy, 176 * (i / 6), 88 * (i / 6), 'rgba(0,0,0,0)');
    ell(cx, cy, 172, 86, C.glow);
    // 바깥 고리 두 겹
    const ring = (rx, ry, w, col) => {
      for (let a = 0; a < 360; a += 1) {
        const t = (a * Math.PI) / 180;
        px(cx + Math.cos(t) * rx - w / 2, cy + Math.sin(t) * ry - w / 2, w, w, col);
      }
    };
    ell(cx, cy, 168, 84, 'rgba(20,16,10,0.18)');
    ring(168, 84, 3, C.ring);
    ring(158, 79, 1.5, C.line);
    ring(128, 64, 2, C.ring);
    ring(74, 37, 1.5, C.line);
    // 12방위 룬 — 고리 사이 작은 표식
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2;
      const x = cx + Math.cos(t) * 143;
      const y = cy + Math.sin(t) * 71;
      px(x - 3, y - 1, 6, 2, C.line);
      px(x - 1, y - 4, 2, 8, C.line);
    }
    // 6각 별 — 두 삼각형
    const star = (rot, col) => {
      const pts = [];
      for (let i = 0; i < 3; i++) {
        const t = rot + (i / 3) * Math.PI * 2;
        pts.push([cx + Math.cos(t) * 120, cy + Math.sin(t) * 60]);
      }
      for (let i = 0; i < 3; i++) {
        const a = pts[i], b = pts[(i + 1) % 3];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s <= len; s += 3) {
          const t = s / len;
          px(a[0] + (b[0] - a[0]) * t - 1, a[1] + (b[1] - a[1]) * t - 1, 3, 3, col);
        }
      }
    };
    star(-Math.PI / 2, C.line);
    star(Math.PI / 2, C.line);
    // 가운데 별빛
    ell(cx, cy, 26, 13, C.glow);
    ell(cx, cy, 12, 6, C.core);
    px(cx - 1, cy - 26, 2, 52, C.line);
    px(cx - 26, cy - 1, 52, 2, C.line);
  });
}

/** 마법 기둥 — 마법진 광장을 두르는 홈 파인 기둥과 빛나는 수정 */
function makeMagicPillarTexture(scene) {
  return villageArt(scene, 'v-magic-pillar', 40, 122, ({ px, poly, ell }) => {
    ell(20, 117, 16, 4, 'rgba(0,0,0,0.22)');
    // 받침
    poly([[4, 112], [20, 106], [36, 112], [20, 118]], '#d3cdbb');
    poly([[4, 112], [20, 118], [20, 121], [4, 115]], '#a29b8a');
    poly([[36, 112], [20, 118], [20, 121], [36, 115]], '#857f70');
    // 기둥 몸
    poly([[9, 30], [16, 27], [17, 108], [10, 110]], '#cfc9b8');
    poly([[24, 27], [31, 30], [30, 110], [23, 108]], '#9d9686');
    for (let y = 34; y < 104; y += 9) {
      px(11, y, 5, 1, '#8f8878');
      px(24, y, 5, 1, '#7d7668');
    }
    // 머리 장식
    poly([[5, 26], [20, 20], [35, 26], [20, 32]], '#e0dac8');
    poly([[5, 26], [20, 32], [20, 36], [5, 30]], '#a9a292');
    poly([[35, 26], [20, 32], [20, 36], [35, 30]], '#8e8878');
    // 빛나는 수정
    poly([[20, 2], [27, 12], [20, 22], [13, 12]], '#9fd6ff');
    poly([[20, 2], [27, 12], [20, 22], [20, 12]], '#d9f0ff');
    ell(20, 12, 7, 7, 'rgba(150,210,255,0.35)');
    px(19, 1, 2, 3, '#ffffff');
  }, '#2a2418');
}

/** 원형 광장 계단 — 분수대를 두른 두 단 돌계단 (바닥에 까는 그림) */
function makePlazaRingTexture(scene) {
  return villageArt(scene, 'v-plaza-ring', 460, 230, ({ px, ell, poly }) => {
    const cx = 230, cy = 115;
    // 바깥 단 — 밝은 돌 테두리와 그늘
    ell(cx, cy, 228, 114, '#8f897c');
    ell(cx, cy, 224, 112, '#b9b2a2');
    ell(cx, cy, 214, 107, '#cfc7b4');
    // 두 번째 단
    ell(cx, cy, 204, 102, '#a79f8e');
    ell(cx, cy, 198, 99, '#d8d0bc');
    // 안쪽 마당(분수대가 앉는 자리)
    ell(cx, cy, 180, 90, '#c4bca8');
    ell(cx, cy, 172, 86, '#e2dac6');
    // 이음선 — 방사형
    for (let i = 0; i < 32; i++) {
      const t = (i / 32) * Math.PI * 2;
      const r0 = 174, r1 = 226;
      for (let r = r0; r < r1; r += 4) {
        px(cx + Math.cos(t) * r - 0.5, cy + Math.sin(t) * (r / 2) - 0.5, 1, 1, 'rgba(110,102,88,0.35)');
      }
    }
    // 네 방향 계단 — 밝은 디딤돌 세 칸
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      for (let k = 0; k < 3; k++) {
        const rx = 148 + k * 22;
        const ry = 74 + k * 11;
        const w = 34 - k * 5;
        const h = 12 - k * 2;
        ell(cx + dx * rx, cy + dy * ry, dy ? w : h, dx ? h : w, k === 2 ? '#efe8d4' : '#ded6c2');
        ell(cx + dx * rx, cy + dy * ry, dy ? w - 6 : h - 2, dx ? h - 2 : w - 6, k === 2 ? '#f7f1de' : '#e8e0cc');
      }
    }
    // 금빛 자국 — 마법진과 이어지는 장식
    for (let i = 0; i < 8; i++) {
      const t = Math.PI / 8 + (i / 8) * Math.PI * 2;
      px(cx + Math.cos(t) * 206 - 2, cy + Math.sin(t) * 103 - 2, 4, 2, 'rgba(216,178,94,0.55)');
    }
  });
}

/** 붉은 카펫 — 건물 문 앞에 까는 금빛 테두리 융단 */
function makeCarpetTexture(scene) {
  return villageArt(scene, 'v-carpet', 116, 60, ({ px, poly, ell }) => {
    // 마름모(2:1) 융단
    poly([[8, 26], [58, 8], [108, 26], [58, 44]], '#7d2a28');
    poly([[8, 26], [58, 44], [58, 50], [8, 32]], '#5e1e1c');
    poly([[108, 26], [58, 44], [58, 50], [108, 32]], '#4a1614');
    poly([[14, 26], [58, 12], [102, 26], [58, 40]], '#a83a34');
    poly([[20, 26], [58, 15], [96, 26], [58, 37]], '#c04a40');
    // 금빛 테두리
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      px(14 + t * 44, 26 - t * 14, 2, 2, '#e8c267');
      px(58 + t * 44, 12 + t * 14, 2, 2, '#e8c267');
      px(14 + t * 44, 26 + t * 14, 2, 2, '#e8c267');
      px(58 + t * 44, 40 - t * 14, 2, 2, '#e8c267');
    }
    // 가운데 별
    ell(58, 26, 7, 4, '#e8c267');
    px(57, 21, 2, 10, '#e8c267');
    px(52, 25, 12, 2, '#e8c267');
    // 술
    for (let i = 0; i < 5; i++) {
      px(10 + i * 3, 30 + i, 1, 4, '#e8c267');
      px(104 - i * 3, 30 + i, 1, 4, '#e8c267');
    }
  });
}

/** 남쪽 정문 문루 — 쌍둥이 탑과 파란 별 깃발이 걸린 성문 */
function makeGatehouseTexture(scene) {
  return villageArt(scene, 'v-gatehouse', 268, 232, ({ px, poly, ell }) => {
    ell(134, 224, 116, 10, 'rgba(0,0,0,0.26)');
    // 성벽 몸통
    poly([[34, 130], [134, 96], [234, 130], [134, 164]], '#b6b0a2');
    poly([[34, 130], [134, 164], [134, 208], [34, 172]], '#cfc9bb');
    poly([[234, 130], [134, 164], [134, 208], [234, 172]], '#a7a193');
    // 성벽 총안
    for (let i = 0; i < 6; i++) {
      px(46 + i * 14, 120 + i * 3.4, 8, 10, '#d8d2c4');
      px(140 + i * 14, 140 - i * 3.4, 8, 10, '#c2bcae');
    }
    // 아치 문
    poly([[104, 172], [134, 162], [164, 172], [164, 210], [104, 210]], '#3b2a1c');
    poly([[104, 172], [134, 162], [134, 210], [104, 210]], '#2a1d12');
    ell(134, 172, 30, 12, '#3b2a1c');
    // 문 위 금빛 장식
    px(100, 160, 68, 3, '#c9a24a');
    // 쌍둥이 탑 (왼쪽·오른쪽)
    for (const [bx, sgn] of [[26, 1], [216, -1]]) {
      // 탑 몸통
      poly([[bx, 60], [bx + 26, 52], [bx + 26, 190], [bx, 198]], sgn > 0 ? '#cfc9bb' : '#cfc9bb');
      poly([[bx + 13, 56], [bx + 26, 52], [bx + 26, 190], [bx + 13, 194]], '#a7a193');
      for (let y = 70; y < 186; y += 16) px(bx + 2, y, 22, 1, 'rgba(90,86,76,0.35)');
      // 창
      px(bx + 8, 96, 8, 16, '#2b2418');
      px(bx + 9, 97, 6, 14, '#4a6b8a');
      // 지붕
      poly([[bx - 8, 58], [bx + 13, 8], [bx + 34, 58], [bx + 13, 66]], '#3f5a86');
      poly([[bx - 8, 58], [bx + 13, 66], [bx + 13, 72], [bx - 8, 64]], '#33496e');
      poly([[bx + 34, 58], [bx + 13, 66], [bx + 13, 72], [bx + 34, 64]], '#2b3c5c');
      px(bx + 12, 2, 3, 8, '#c9a24a');
      ell(bx + 13, 2, 4, 3, '#e8c267');
      // 깃발
      px(bx + 33, 40, 2, 30, '#6b4526');
      px(bx + 35, 40, 14, 22, '#2f4f86');
      px(bx + 42, 44, 2, 12, '#e8c267');
      px(bx + 39, 48, 8, 2, '#e8c267');
    }
  }, '#2a2418');
}

/* ══════════ 2026-11-29 — 제국 아카데미 본관: 4층 계단식 홀 ══════════
 * 참고 그림(웅장한 4층 계단식 대강당)을 한 장면으로 굽습니다.
 *   fig 좌표: fx = d * 32 (d = x−y, 화면 가로) · fy = s * 16 − 층높이 (s = x+y, 세로)
 *   작은 s·작은 d 가 화면 위·왼쪽. 1층 로비가 앞(아래), 4층이 뒤(위)입니다.
 * 층마다 뒤쪽 벽(아치 창·깃발·초상화·책장)과 앞쪽 난간이 있고, 왼쪽 계단이
 * 지그재그로 층을 잇습니다. 계단이 지나가는 자리는 벽을 비워 두어(왼쪽 12타일),
 * 계단이 벽 앞을 지나 층을 오르는 것이 보입니다.
 *
 * 2026-11-29 (2) — 영무 님이 보내준 고품질 타일셋 4장으로 교체:
 *   바닥 = 체크 대리석 타일(밝은/어두운) · 금테 대리석 타일,
 *   카펫 = 붉은 별 카펫, 계단 = 붉은 카펫 계단 그림, 문 = 아치 쌍문/단문,
 *   깃발 = 파란 별 배너(세로·가로), 기둥 = 대리석 기둥.
 * 그림은 tools/hall_extract.py · tools/hall_floor_tiles.py 가 시트에서 잘라 만듭니다.
 * 그림을 못 읽는 환경(Node 테스트 등)에서는 예전 코드 그림으로 그립니다.
 */
/* ══════════════ 본관 홀 — 한 장으로 굽기 (2026-11-29 · 영무 님 마스터 시트) ══════════════
 *
 * 영무 님이 보내주신 본관 홀 마스터 타일셋(검은 바탕 → tools/hall_build2.py로 투명 PNG)을
 * 한 장의 그림으로 구워 씬에 깝니다. 층마다
 *   벽(체크 대리석 벽면·창·문) → 벽 장식(깃발·게시판) → 바닥(체크 대리석) → 카펫(붉은 별)
 *   → 바닥 장식(책장·흉상·책상·독서대·촛대·수정구) → 난간(발코니) → 계단
 * 순서로 뒤에서 앞으로 그립니다.
 *
 * 그림은 모두 축척을 지켜(가로:세로 비율 유지) 그 자리의 발밑(baseY)과 가운데(cx)에 앉힙니다.
 * — 예전에는 칸 크기에 맞춰 늘려 그려 바닥·카펫·깃발이 깨져 보였습니다.
 * 그림이 없으면(hdset 미로드) 예전 코드 그림으로 그립니다.
 * ------------------------------------------------------------------ */
function bakeHallScene(scene, world) {
  const cfg = world.cfg.hall;
  const key = 'hall-' + world.region.key;
  if (scene.textures.exists(key)) return key;
  const half = cfg.half || 21;
  const E = cfg.elev || 136;
  const WH = cfg.wallH || 200;
  const WALL_D0 = cfg.wallD0 != null ? cfg.wallD0 : -12;
  const floors = (cfg.floors || []).map((f) => Object.assign({}, f, { e: ((f.k || 1) - 1) * E }));
  const stairs = cfg.stairs || [];
  const minS = Math.min.apply(null, floors.map((f) => f.s0));
  const maxS = Math.max.apply(null, floors.map((f) => f.s1));
  const PAD = 24;
  const DW = half * 2 * 32 + PAD * 2;
  const DH = (maxS * 16) - (minS * 16 - 3 * E - WH - 40) + PAD * 2;
  const OX = half * 32 + PAD;
  const OY = (3 * E + WH + 40 - minS * 16) + PAD;

  const X = (d) => d * 32 + OX;
  const Y = (s, e) => s * 16 - (e || 0) + OY;

  const C = {
    void: '#0b0906',
    wall: '#d9d0b7', wallD: '#b9af95', cornice: '#ece3cc', base: '#a49a83',
    gold: '#d8b25e', goldL: '#f2dba4',
    red: '#8f2f2c', redD: '#5a1c1a', redL: '#b6413a',
    blue: '#2f4f86',
    stone: '#d3cdbc', stoneD: '#a9a292', stoneS: '#8e8878'
  };

  /* 고품질 그림 — 없으면 null (그때는 예전 그림) */
  const OFF = (typeof window !== 'undefined' && window.__HALL_OFF) || [];
  const pic = (name) => {
    if (OFF.indexOf(name) >= 0) return null;
    try {
      const k = (typeof hdKey === 'function') ? hdKey(scene, name) : null;
      return k ? scene.textures.get(k).getSourceImage() : null;
    } catch (_) {
      return null;
    }
  };
  const IM = {
    wall: pic('hall_wall'),
    wallWin: pic('hall_wall_window'),
    wallBan: pic('hall_wall_banners'),
    window: pic('hall_window'),
    door: pic('hall_door'),
    doorSmall: pic('hall_door_small'),
    arch: pic('hall_arch'),
    gate: pic('hall_gate'),
    col: pic('hall_column'),
    colAlt: pic('hall_column_alt'),
    colShort: pic('hall_column_short'),
    colWhite: pic('hall_column_white'),
    pillarPlain: pic('hall_pillar_plain'),
    pillarTall: pic('hall_pillar_tall'),
    rail: pic('hall_railing'),
    railEnd: pic('hall_railing_end'),
    wallCorner: pic('hall_wall_corner'),
    floorL: pic('hall_floor_light'),
    floorD: pic('hall_floor_dark'),
    floorA: pic('hall_floor_alt'),
    floorS: pic('hall_floor_small'),
    medallion: pic('hall_medallion'),
    medallionS: pic('hall_medallion_small'),
    carpet: pic('hall_carpet'),
    carpetStar: pic('hall_carpet_star'),
    carpetCorner: pic('hall_carpet_corner'),
    carpetPlain: pic('hall_carpet_plain'),
    carpetSmall: pic('hall_carpet_small'),
    banV: pic('hall_banner_v_large'),
    banVLong: pic('hall_banner_v_long'),
    banVS: pic('hall_banner_v_small'),
    banH: pic('hall_banner_h'),
    banMid: pic('hall_banner_mid'),
    banWall: pic('hall_banner_wall'),
    stairsA: pic('hall_stairs_a'),
    stairsB: pic('hall_stairs_b'),
    stairsC: pic('hall_stairs_c'),
    stairsD: pic('hall_stairs_d'),
    stairsWide: pic('hall_stairs_wide'),
    stairsSmall: pic('hall_stairs_small'),
    /* 2026-11-30 (2) — 영무 님 새 계단 시트 파츠 (tools/hall_stairs_build.py) */
    stairLong: pic('hall2_stairs_long'),
    stairLongB: pic('hall2_stairs_long_b'),
    stairMid: pic('hall2_stairs_mid'),
    stairShort: pic('hall2_stairs_short'),
    stairTop: pic('hall2_stairs_top'),
    landCarpet: pic('hall2_land_carpet'),
    landMarble: pic('hall2_land_marble'),
    landRail: pic('hall2_land_rail'),
    landSteps: pic('hall2_land_steps'),
    railRamp: pic('hall2_rail_ramp'),
    railEnd: pic('hall2_rail_end'),
    railTurn: pic('hall2_rail_turn'),
    platform: pic('hall2_platform'),
    platformC: pic('hall2_platform_c'),
    desk: pic('hall_desk'),
    stool: pic('hall_stool'),
    bookcase: pic('hall_bookcase'),
    lectern: pic('hall_lectern'),
    candleTriple: pic('hall_candle_triple'),
    candle: pic('hall_candle'),
    bust: pic('hall_bust'),
    crystal: pic('hall_crystal'),
    vase: pic('hall_vase'),
    chest: pic('hall_chest'),
    board: pic('hall_board')
  };
  const HASFLOOR = !!(IM.floorL && IM.floorD);

  const draw = (ctx) => {
    const G = ctx;
    G.clearRect(0, 0, DW, DH);
    G.fillStyle = C.void;
    G.fillRect(0, 0, DW, DH);

    const fill = (d0, d1, y0, y1, col) => {
      if (!col || d1 <= d0 || y1 <= y0) return;
      G.fillStyle = col;
      G.fillRect(X(d0), y0, (d1 - d0) * 32, y1 - y0);
    };
    const fillPx = (x0, x1, y0, y1, col) => {
      if (!col || x1 <= x0 || y1 <= y0) return;
      G.fillStyle = col;
      G.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    const path = (pts, col) => {
      if (!col) return;
      G.fillStyle = col;
      G.beginPath();
      G.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) G.lineTo(pts[i][0], pts[i][1]);
      G.closePath();
      G.fill();
    };
    const oval = (cx, cy, rx, ry, col) => {
      if (!col || rx <= 0 || ry <= 0) return;
      G.fillStyle = col;
      G.beginPath();
      G.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      G.fill();
    };
    /** 그림을 지정한 칸에 그립니다 (비율은 칸에 맞춤 — 바닥 타일처럼 정확히 맞출 때) */
    const blit = (im, x, y, w, h, flip) => {
      if (!im || w <= 0 || h <= 0) return false;
      G.save();
      G.imageSmoothingEnabled = true;
      if (G.imageSmoothingQuality !== undefined) G.imageSmoothingQuality = 'high';
      if (flip) {
        G.translate(x + w, y);
        G.scale(-1, 1);
        G.drawImage(im, 0, 0, w, h);
      } else {
        G.drawImage(im, x, y, w, h);
      }
      G.restore();
      return true;
    };
    /** 그림의 비율을 지켜, 발밑(baseY)·가운데(cx)에 세웁니다. h 를 주면 그 높이에 맞춥니다. */
    const blitBase = (im, cx, baseY, w, flip, maxH, hFix) => {
      if (!im || (!w && !hFix)) return false;
      let h = hFix || w * im.height / im.width;
      let ww = hFix ? hFix * im.width / im.height : w;
      if (maxH && h > maxH) { h = maxH; ww = h * im.width / im.height; }
      return blit(im, cx - ww / 2, baseY - h, ww, h, flip);
    };
    /** 그림을 가로로 이어 붙입니다 — (d0~d1) 폭, 높이 h, 발밑 baseY */
    const tileRun = (im, d0, d1, baseY, h, skip) => {
      if (!im || h <= 0) return false;
      const w = h * im.width / im.height;
      if (w <= 0) return false;
      const x0 = X(d0) - 1;
      const x1 = X(d1) + 1;
      for (let x = x0; x < x1; x += w - 1) {
        if (skip && skip(x + w / 2)) continue;
        blit(im, x, baseY - h, w, h);
      }
      return true;
    };

    /* ── 벽 한 층 ── */
    const wallRun = (f, e) => {
      const yb = Y(f.s0, e) + 4;
      const top = yb - WH;
      // 바탕 (그림이 이어지지 못한 자리)
      fill(-half, half, top, yb, C.wall);
      const seq = f.k === 4 ? [IM.wallWin, IM.wallBan]
        : f.k === 3 ? [IM.wallBan, IM.wall]
          : [IM.wall, IM.wallBan];
      let k = 0;
      let x = X(-half) - 1;
      const xEnd = X(half) + 1;
      let guard = 0;
      while (x < xEnd && guard < 40) {
        guard += 1;
        const im = seq[k % seq.length] || IM.wall;
        if (!im) break;
        const w = WH * im.width / im.height;
        blit(im, x, top, w, WH);
        x += w - 1;
        k += 1;
      }
      // 위·아래 마감 그늘
      const gTop = G.createLinearGradient(0, top, 0, top + 40);
      gTop.addColorStop(0, 'rgba(18,12,6,0.55)');
      gTop.addColorStop(1, 'rgba(18,12,6,0)');
      G.fillStyle = gTop;
      G.fillRect(X(-half) - 1, top, (half * 2) * 32 + 2, 40);
      const gBot = G.createLinearGradient(0, yb - 46, 0, yb);
      gBot.addColorStop(0, 'rgba(30,22,12,0)');
      gBot.addColorStop(1, 'rgba(30,22,12,0.30)');
      G.fillStyle = gBot;
      G.fillRect(X(-half) - 1, yb - 46, (half * 2) * 32 + 2, 46);
      return { top, yb };
    };

    /* ── 바닥 — 체크 대리석 (시트의 대리석 톤으로 한 칸씩) ── */
    const floorBand = (s0, s1, e) => {
      const yTop = Y(s0, e) - 16;
      const yBot = Y(s1, e) + 16;
      fill(-half - 1, half + 1, yTop, yBot, '#8a8175');
      for (let s = s0; s < s1; s++) {
        for (let d = -half; d < half; d++) {
          const cx = X(d);
          const cy = Y(s, e);
          const light = (((d + s) % 2) + 2) % 2 === 0;
          const tone = (((d * 7 + s * 5) % 3) + 3) % 3;
          const col = light
            ? ['#e9e1d0', '#e4dac8', '#eee6d6'][tone]
            : ['#c3b9a7', '#bdb2a0', '#c8bda9'][tone];
          path([[cx, cy - 16], [cx + 32, cy], [cx, cy + 16], [cx - 32, cy]], col);
          // 칸 사이 줄눈 — 아주 옅게
          G.strokeStyle = 'rgba(120,110,94,0.20)';
          G.lineWidth = 1;
          G.beginPath();
          G.moveTo(cx - 32, cy);
          G.lineTo(cx, cy - 16);
          G.lineTo(cx + 32, cy);
          G.lineTo(cx, cy + 16);
          G.closePath();
          G.stroke();
        }
      }
      // 벽 아래 그늘
      const g = G.createLinearGradient(0, yTop, 0, yTop + 62);
      g.addColorStop(0, 'rgba(20,13,6,0.50)');
      g.addColorStop(1, 'rgba(20,13,6,0)');
      G.fillStyle = g;
      G.fillRect(X(-half) - 2, yTop, half * 64 + 4, 62);
      // 앞 가장자리 — 대리석 슬래브 두께
      fill(-half, half, Y(s1, e) + 13, Y(s1, e) + 18, 'rgba(52,42,34,0.35)');
      fill(-half, half, Y(s1, e) + 13, Y(s1, e) + 14.5, 'rgba(236,226,208,0.45)');
    };

    /* ── 붉은 별 카펫 — 층마다 바닥을 가로지르는 길 ── */
    const carpetBand = (f, e) => {
      const s0 = f.s0 + (f.k === 1 ? 4 : 2);
      const s1 = Math.min(f.s1 - 1, s0 + 4);
      const d0 = f.k === 1 ? -11 : -9;
      const d1 = -d0;
      const quad = (a0, a1, b0, b1, col) => path([
        [X(a0), Y(b0, e)], [X(a1), Y(b0, e)], [X(a1), Y(b1, e)], [X(a0), Y(b1, e)]
      ], col);
      quad(d0, d1, s0, s1, '#5f1a1e');                       // 테두리
      quad(d0 + 0.35, d1 - 0.35, s0 + 0.3, s1 - 0.3, '#a4292f');  // 바탕
      quad(d0 + 0.35, d1 - 0.35, s0 + 0.3, s0 + 0.55, 'rgba(255,226,170,0.35)');
      quad(d0, d1, s0, s0 + 0.18, '#e6c977');                 // 금테
      quad(d0, d1, s1 - 0.18, s1, '#e6c977');
      quad(d0, d0 + 0.18, s0, s1, '#e6c977');
      quad(d1 - 0.18, d1, s0, s1, '#e6c977');
      // 가운데 별 문양 (시트의 카펫 그림)
      const star = IM.carpetStar || IM.carpetCorner;
      if (star) {
        const cx = X((d0 + d1) / 2);
        const cy = Y((s0 + s1) / 2, e) + 2;
        const w = 150;
        const h = w * star.height / star.width;
        blit(star, cx - w / 2, cy - h / 2, w, h);
      }
    };

    /* ── 난간(발코니) ──
     * 2026-11-30 (2) — 계단이 올라와 닿는 자리(f.open)는 난간을 잘라 틈을 내고,
     * 틈 양옆은 난간 기둥으로 마감합니다. 예전에는 틈 폭이 40px(1.25타일)뿐이라
     * 계단이 난간에 가려 '막혀' 보였습니다. 이제 틈 = 계단이 닿는 폭(2타일). */
    const railRun = (f, e) => {
      if (!(f.rail > 0)) return;
      const y = Y(f.rail + 1, e) + 4;
      const H = 60;
      const xa = X(-half);
      const xb = X(half);
      const gaps = (f.open || []).map((o) => [X(o) - 66, X(o) + 66]);
      // 틈을 비켜 난간을 이어 붙일 구간들
      let segs = [[xa, xb]];
      for (const g of gaps) {
        const next = [];
        for (const [a, b] of segs) {
          if (g[1] <= a || g[0] >= b) { next.push([a, b]); continue; }
          if (g[0] > a) next.push([a, g[0]]);
          if (g[1] < b) next.push([g[1], b]);
        }
        segs = next;
      }
      if (IM.rail) {
        for (const [a, b] of segs) {
          if (b - a < 20) continue;
          const w = H * IM.rail.width / IM.rail.height;
          for (let x = a; x < b; x += w - 1) blit(IM.rail, x, y - H, w, H);
        }
      } else {
        const seg = (a, b) => {
          if (b - a < 12) return;
          const d0 = (a - X(0)) / 32;
          const d1 = (b - X(0)) / 32;
          fill(d0, d1, y - 12, y + 4, C.base);
          for (let d = d0 + 0.25; d < d1 - 0.15; d += 0.6) fill(d, d + 0.22, y - 38, y - 12, C.cornice);
          fill(d0, d1, y - 50, y - 38, C.cornice);
        };
        for (const [a, b] of segs) seg(a, b);
      }
      // 틈 양옆 마감 기둥 — 난간이 뚝 끊기지 않게
      for (const g of gaps) {
        for (const p of [g[0], g[1]]) {
          if (p <= xa + 2 || p >= xb - 2) continue;
          if (IM.pillarTall) blitBase(IM.pillarTall, p, y + 2, null, p === g[0], 62, 62);
          else fillPx(p - 6, p + 6, y - 42, y + 2, C.cornice);
        }
      }
      // 난간 아래 그늘
      const g2 = G.createLinearGradient(0, y, 0, y + 26);
      g2.addColorStop(0, 'rgba(0,0,0,0.30)');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      G.fillStyle = g2;
      for (const [a, b] of segs) G.fillRect(a, y, b - a, 26);
    };

    /* ── 계단 — 모듈형 두 오름판 + 층계참 (2026-11-30 (3) · 영무 님 상세 스펙) ──
     * 한 장의 큰 그림을 늘려 붙이는 방식을 버리고, 시트의 파츠를 건축 구조로 조립합니다.
     *   · 오름판 A(x− 로 오름, 그림 그대로) → 층계참(참) → 오름판 B(y− 로 오름, 좌우 뒤집기)
     *   · 오름판 하나가 층 높이의 절반(64px)만 올라 그림의 비율이 살아 있습니다(참은 가운데).
     *   · 발치는 아래층 바닥에, 꼭대기는 위층 앞자락에 정확히 앉고, 꼭대기 참이
     *     위층 난간 틈으로 이어집니다(계단참 → 발코니).
     * 칸 사각형은 world.js 의 hallStairParts() 가 정한 값 그대로 씁니다 —
     * 보행·충돌 높이와 그림이 같은 좌표를 쓰므로 그래픽과 충돌 영역이 어긋나지 않습니다. */
    const stairArt = (world && world.stairParts) || [];
    const flightArt = (p) => {
      const im = p.flip
        ? (IM.stairLongB || IM.stairLong || IM.stairMid)
        : (IM.stairLong || IM.stairLongB || IM.stairMid);
      if (!im) return false;
      const ext = (p.x1 - p.x0) + (p.y1 - p.y0);        // 그림이 덮는 d·s 폭(칸)
      const wpx = ext * 32;
      const hpx = ext * 16 + (p.e1 - p.e0) + 24;        // 발치~꼭대기 + 난간 손잡이
      const dmin = p.x0 - p.y1;
      const smax = p.x1 + p.y1;
      /* 그림의 발치(아래 모서리)를 (dmin, smax) 칸에 앉힙니다 — 계단 선이 바닥 격자와 맞습니다 */
      blit(im, X(dmin), Y(smax, p.e0) + 3 - hpx, wpx, hpx, !!p.flip);
      return true;
    };
    /* 2026-12-01 — 영무 님 "캐릭터가 밟고 있는 발판을 살짝 올려서 계단이랑 층 맞춰줘".
     * 층계참 그림(hall2_land_carpet)의 **윗면 마름모**를 참 칸 사각형에 정확히 포갭니다.
     *   그림 속 윗면 마름모: 꼭대기(그림 x 103.5, y 0), 폭 191px, 높이 95.5px (2:1 아이소)
     *   칸 사각형의 마름모: 폭 ext*32 · 높이 ext*16
     * 예전에는 그림 폭을 칸 폭에 맞추고 슬래브 두께 34px 만큼 내려 앉혀서, 참 윗면이
     * 아래층 오름판 꼭대기·위층 오름판 발치보다 10~15px 낮게(그리고 7% 작게) 그려져
     * 캐릭터가 밟는 발판만 푹 꺼져 보였습니다. 이제 마름모의 뒤 꼭대기를 참 칸의
     * 뒤 꼭대기(Y(smax,e) − ext*16)에, 좌우 중심을 칸 중심에 맞춥니다 — 오름판 두 장이
     * 변으로 맞닿는 자리와 그림 윗면이 같은 높이가 됩니다. */
    const LAND_RHW = 191;        // 그림 속 윗면 마름모 폭(px)
    const LAND_TIPX = 103.5;     // … 마름모 꼭대기의 그림 x(px)
    const landArt = (p) => {
      const im = IM.landCarpet || IM.platformC || IM.platform || IM.landMarble;
      if (!im) return false;
      const ext = (p.x1 - p.x0) + (p.y1 - p.y0);
      const smax = p.x1 + p.y1;
      const dc = (p.x0 + p.x1) / 2 - (p.y0 + p.y1) / 2;   // 참 칸의 좌우 중심(d)
      /* 카펫 참 그림은 윗면 마름모가 그림 안쪽(x 8~199)에 있어 그 폭으로 줄여야 하고,
       * 다른 참 그림(대리석·플랫폼)은 그림 폭이 곰 마름모 폭이라고 봅니다. */
      const k = im === IM.landCarpet ? ext * 32 / LAND_RHW : ext * 32 / im.width;
      const left = im === IM.landCarpet ? X(dc) - LAND_TIPX * k : X(dc) - (im.width / 2) * k;
      blit(im, left, Y(smax, p.e0) - ext * 16, im.width * k, im.height * k, false);
      return true;
    };
    /** 위층 어귀의 참 — 발코니 앞자락에서 계단 꼭대기까지 바닥을 이어 줍니다.
     *  바닥과 같은 체크 대리석으로 깔고, 앞면에 돌 두께를 보여 계단이 떠 보이지 않게 합니다. */
    const topLand = (st) => {
      const Wd = (world && world.cfg && world.cfg.hall && world.cfg.hall.stairW) || 2.7;
      const dc = (st.dTop != null) ? st.dTop : (st.d0 + st.d1) / 2;
      const dA = dc - Wd / 2, dB = dc + Wd / 2;
      const sA = st.sTop - 1.2, sB = st.sTop + Wd / 2 + 0.5;
      const e = st.eHigh;
      const quad = (a0, a1, b0, b1, col) => path([
        [X(a0), Y(b0, e)], [X(a1), Y(b0, e)], [X(a1), Y(b1, e)], [X(a0), Y(b1, e)]
      ], col);
      const yB = Y(sB, e);
      // 슬래브 앞면(돌 두께) — 참이 떠 있지 않게, 발코니 바닥 슬래브와 같은 톤
      const gF = G.createLinearGradient(0, yB, 0, yB + 17);
      gF.addColorStop(0, '#e7dcc5');
      gF.addColorStop(0.35, '#cabfa8');
      gF.addColorStop(1, '#7d7364');
      G.fillStyle = gF;
      G.fillRect(X(dA), yB, X(dB) - X(dA), 17);
      G.fillStyle = '#f6efdc';
      G.fillRect(X(dA), yB - 1, X(dB) - X(dA), 2);
      // 바닥면 — 체크 대리석, 발코니 바닥과 같은 톤
      G.save();
      G.beginPath();
      G.moveTo(X(dA), Y(sA, e));
      G.lineTo(X(dB), Y(sA, e));
      G.lineTo(X(dB), Y(sB, e));
      G.lineTo(X(dA), Y(sB, e));
      G.closePath();
      G.clip();
      for (let s = Math.floor(sA); s < sB + 1; s++) {
        for (let d = Math.floor(dA) - 1; d < dB + 1; d++) {
          const cx = X(d), cy = Y(s, e);
          const light = (((d + s) % 2) + 2) % 2 === 0;
          path([[cx, cy - 16], [cx + 32, cy], [cx, cy + 16], [cx - 32, cy]],
            light ? '#e4dcc9' : '#bfb5a3');
          G.strokeStyle = 'rgba(120,110,94,0.20)';
          G.lineWidth = 1;
          G.beginPath();
          G.moveTo(cx - 32, cy);
          G.lineTo(cx, cy - 16);
          G.lineTo(cx + 32, cy);
          G.lineTo(cx, cy + 16);
          G.closePath();
          G.stroke();
        }
      }
      // 앞자락 그늘 — 발코니 바닥처럼 가장자리가 어둡게
      const gS = G.createLinearGradient(0, Y(sB, e) - 26, 0, Y(sB, e));
      gS.addColorStop(0, 'rgba(28,20,12,0)');
      gS.addColorStop(1, 'rgba(28,20,12,0.22)');
      G.fillStyle = gS;
      G.fillRect(X(dA) - 2, Y(sB, e) - 26, X(dB) - X(dA) + 4, 26);
      G.restore();
    };
    const stairBay = (st) => {
      /* 위층 어귀 참을 먼저 깔고 오름판을 그 위에 세웁니다 —
       * 참이 계단 꼭대기를 덮어 '선반'처럼 보이던 것을 바로잡았습니다(2026-11-30 (3)). */
      topLand(st);                // 위층 어귀 참(발코니 바닥 이음)
      flightArt(st.B);           // 뒤(위층 쪽) 판
      landArt(st.M);              // 층계참
      flightArt(st.A);            // 앞(아래층 쪽) 판
    };

    /* ── 층 사이 그늘(층 아래 어두운 마감) — 검은 구멍이 남지 않게 ── */
    const soffit = (f, e) => {
      const y0 = Y(f.rail != null && f.rail > 0 ? f.rail + 1 : f.s1, e) + 4;
      const y1 = Y(f.s1, e) + 26;
      if (y1 <= y0) return;
      const g = G.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, '#4a3d31');
      g.addColorStop(1, '#2a2219');
      G.fillStyle = g;
      G.fillRect(X(-half), y0, half * 64, y1 - y0);
    };

    /* ── 2026-11-30 — 교관실 문: 아치 문 + 속성 빛 + 표찰 ──
     * 방마다 층(k)과 자리(d)는 config.js 의 hall.rooms 한 곳에서 정하고, 같은 값으로
     * 본관 홀의 문 그림과 문 앞 포탈이 놓입니다. */
    const hexA = (hex, a) => {
      const h = String(hex || '#ffd28a').replace('#', '');
      const s6 = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
      const n = parseInt(s6, 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    };
    /** 나무 표찰 — 교관실 이름과 속성 보석 */
    const plaque = (cx, cy, text, glow) => {
      const tw = Math.round(text.length * 13.5);
      const pw = tw + 52;
      const ph = 23;
      fillPx(cx - pw / 2 - 2, cx + pw / 2 + 2, cy - ph / 2 + 2, cy + ph / 2 + 4, 'rgba(20,12,4,0.45)');
      fillPx(cx - pw / 2, cx + pw / 2, cy - ph / 2, cy + ph / 2, '#3b2a17');
      fillPx(cx - pw / 2, cx + pw / 2, cy - ph / 2, cy - ph / 2 + 2, '#d8b25e');
      fillPx(cx - pw / 2, cx + pw / 2, cy + ph / 2 - 2, cy + ph / 2, '#8a6a2c');
      fillPx(cx - pw / 2, cx - pw / 2 + 2, cy - ph / 2, cy + ph / 2, '#b8954a');
      fillPx(cx + pw / 2 - 2, cx + pw / 2, cy - ph / 2, cy + ph / 2, '#8a6a2c');
      /* 왼쪽 끝 속성 보석 */
      const gx = cx - pw / 2 + 17;
      path([[gx, cy - 8], [gx + 8, cy], [gx, cy + 8], [gx - 8, cy]], '#7a5c22');
      path([[gx, cy - 5], [gx + 5, cy], [gx, cy + 5], [gx - 5, cy]], glow || '#ffd28a');
      path([[gx - 2, cy - 3], [gx + 2, cy - 3], [gx + 1, cy + 1], [gx - 1, cy + 1]], 'rgba(255,255,255,0.7)');
      G.save();
      G.font = 'bold 14px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      G.textAlign = 'center';
      G.textBaseline = 'middle';
      G.fillStyle = '#ffe9b0';
      G.fillText(text, cx + 12, cy + 1);
      G.restore();
    };
    const roomOf = (k) => (cfg.rooms || []).find((r) => r.k === k) || null;
    /** 교관실 문 — 문 뒤로 속성 빛이 새고, 위에 이름 표찰이 걸립니다 */
    const roomDoor = (r, yb) => {
      const cxp = X(r.d);
      const glow = r.glow || '#ffd28a';
      const gg = G.createRadialGradient(cxp, yb - 78, 6, cxp, yb - 78, 122);
      gg.addColorStop(0, hexA(glow, 0.40));
      gg.addColorStop(0.55, hexA(glow, 0.13));
      gg.addColorStop(1, hexA(glow, 0));
      G.fillStyle = gg;
      G.fillRect(cxp - 122, yb - 200, 244, 210);
      if (IM.door) blitBase(IM.door, cxp, yb - 4, null, false, 152, 152);
      plaque(cxp, yb - 172, r.name || '교관실', glow);
    };

    /* ── 벽 장식 ── */
    const wallDecor = (f, e) => {
      const yb = Y(f.s0, e) + 4;
      const wallTop = yb - WH;
      const room = roomOf(f.k);
      if (f.k === 4) {
        // 창 두 개 + 깃발 (문은 오른쪽 교관실 문)
        for (const d of [-7, 0]) if (IM.window) blitBase(IM.window, X(d), yb - 34, null, false, 168, 168);
        if (IM.banV) blitBase(IM.banV, X(-16.5), wallTop + 168, null, false, 132, 132);
        if (IM.banV) blitBase(IM.banV, X(16.5), wallTop + 168, null, false, 132, 132);
        if (IM.banH) blitBase(IM.banH, X(-4), wallTop + 74, 220, false, 108);
      } else if (f.k === 3) {
        if (IM.banH) blitBase(IM.banH, X(-3), wallTop + 150, 230, false, 116);
        /* 2026-11-30 (3) — 왼쪽(d −18)은 계단실 자리라 오른쪽 배너만 남깁니다 */
        if (IM.banVLong) blitBase(IM.banVLong, X(17), wallTop + 150, null, false, 120, 120);
        if (IM.window) blitBase(IM.window, X(-8), yb - 34, null, false, 150, 150);
      } else if (f.k === 2) {
        if (IM.banH) blitBase(IM.banH, X(-4), wallTop + 140, 220, false, 116);
        /* 2026-11-30 (3) — 왼쪽(d −17)은 계단실이 서는 자리라 배너를 오른쪽으로 옮겼습니다 */
        if (IM.banWall) blitBase(IM.banWall, X(16.5), wallTop + 140, null, false, 120, 120);
        if (IM.window) blitBase(IM.window, X(-8.5), yb - 34, null, false, 150, 150);
      } else {
        if (IM.banH) blitBase(IM.banH, X(-3), wallTop + 142, 220, false, 116);
        if (IM.board) blitBase(IM.board, X(16.5), yb - 22, null, false, 104, 104);
        if (IM.banVS) blitBase(IM.banVS, X(-7.5), wallTop + 132, null, false, 108, 108);
      }
      if (room) roomDoor(room, yb);
    };

    /* ── 바닥 장식 ── */
    const floorDecor = (f, e) => {
      const yb = Y(f.s0, e) + 10;
      if (f.k === 4) {
        if (IM.bust) blitBase(IM.bust, X(-6.5), yb, null, false, 104, 104);
        if (IM.bust) blitBase(IM.bust, X(4.5), yb, null, false, 104, 104);
        if (IM.candleTriple) { blitBase(IM.candleTriple, X(-9.5), yb, null, false, 92, 92); blitBase(IM.candleTriple, X(16.5), yb, null, false, 92, 92); }
      } else if (f.k === 3) {
        if (IM.bookcase) { blitBase(IM.bookcase, X(-8.5), yb, null, false, 118, 118); blitBase(IM.bookcase, X(15), yb, null, false, 118, 118); }
        if (IM.bust) blitBase(IM.bust, X(0), yb, null, false, 96, 96);
        if (IM.candle) { blitBase(IM.candle, X(-5.5), yb, null, false, 84, 84); blitBase(IM.candle, X(5.5), yb, null, false, 84, 84); }
      } else if (f.k === 2) {
        if (IM.bookcase) { blitBase(IM.bookcase, X(-7.5), yb, null, false, 116, 116); blitBase(IM.bookcase, X(15.5), yb, null, false, 116, 116); }
        if (IM.desk) blitBase(IM.desk, X(-1.5), yb, null, false, 104, 104);
        if (IM.stool) blitBase(IM.stool, X(1.5), yb, null, false, 52, 52);
        if (IM.candleTriple) blitBase(IM.candleTriple, X(-9.5), yb, null, false, 92, 92);
        if (IM.vase) blitBase(IM.vase, X(3.5), yb, null, false, 66, 66);
      } else {
        if (IM.bookcase) { blitBase(IM.bookcase, X(-8.5), yb, null, false, 120, 120); blitBase(IM.bookcase, X(15.5), yb, null, false, 120, 120); }
        if (IM.lectern) blitBase(IM.lectern, X(-3.5), yb, null, false, 100, 100);
        if (IM.chest) blitBase(IM.chest, X(13.5), yb, null, false, 76, 76);
        if (IM.crystal) blitBase(IM.crystal, X(3.0), yb + 6, null, false, 96, 96);
        if (IM.candle) { blitBase(IM.candle, X(-6.0), yb, null, false, 84, 84); blitBase(IM.candle, X(18.5), yb, null, false, 84, 84); }
      }
      /* 교관실 문 앞 융단 — 그 방의 기운을 바닥에도 남깁니다 */
      const room = roomOf(f.k);
      if (room && IM.carpetSmall) {
        const cx = X(room.d);
        const cy = Y(f.s0 + 3.8, e);
        blit(IM.carpetSmall, cx - 60, cy - 30, 120, 60);
        const gg = G.createRadialGradient(cx, cy, 2, cx, cy, 44);
        gg.addColorStop(0, hexA(room.glow, 0.52));
        gg.addColorStop(1, hexA(room.glow, 0));
        G.fillStyle = gg;
        G.fillRect(cx - 46, cy - 28, 92, 56);
        path([[cx, cy - 9], [cx + 13, cy], [cx, cy + 9], [cx - 13, cy]], 'rgba(70,48,16,0.85)');
        path([[cx, cy - 6], [cx + 9, cy], [cx, cy + 6], [cx - 9, cy]], hexA(room.glow, 0.95));
        path([[cx - 3, cy - 3], [cx + 3, cy - 3], [cx + 1, cy + 2], [cx - 1, cy + 2]], 'rgba(255,255,255,0.65)');
      }
    };

    /* ── 안내 표식(메달리온) ── */
    const inlay = (f, e) => {
      const im = IM.medallion;
      if (!im) return;
      const yb = Y(f.s0, e) + 4;
      const w = 3 * 32;
      blit(im, X(-5) - w / 2, yb - w * im.height / im.width / 2, w, w * im.height / im.width);
      blit(im, X(15) - w / 2, yb - w * im.height / im.width / 2, w, w * im.height / im.width);
    };

    /* ══════════ 뒤(작은 s) → 앞(큰 s) ══════════ */
    for (let i = floors.length - 1; i >= 0; i--) {
      const f = floors[i];
      const e = f.e;
      soffit(f, e);
      wallRun(f, e);
      wallDecor(f, e);
      floorBand(f.s0, f.s1, e);
      carpetBand(f, e);
      inlay(f, e);
      floorDecor(f, e);
      railRun(f, e);
      /* 이 층에서 위층으로 오르는 계단은 이 층을 다 그린 뒤에 세웁니다 (2026-11-30 (3)).
       * 계단 발치는 이 층 바닥·벽 앞에 서고, 앞쪽(아래) 층은 나중에 그려져
       * 계단 아래를 자연스럽게 가립니다 — 예전처럼 맨 위에 붙여 "스티커"처럼 보이지 않습니다. */
      for (const st of stairArt) if (st.kLow === f.k) stairBay(st);
    }

    /* 입구 — 1층 앞 가장자리. 가운데는 열린 아치 */
    {
      const y = Y(maxS, 0);
      const rx = 5.6 * 32;
      const ry = 4.4 * 16;
      const cy = y - 18;
      // 문 안쪽 — 바깥에서 들어오는 빛
      const g5 = G.createLinearGradient(0, cy - ry, 0, y + 10);
      g5.addColorStop(0, '#2a1f14');
      g5.addColorStop(0.55, '#5a4429');
      g5.addColorStop(1, '#8a6a43');
      G.fillStyle = g5;
      G.beginPath();
      G.moveTo(X(-5.6), y + 10);
      G.lineTo(X(-5.6), cy);
      G.ellipse(X(0), cy, rx, ry, 0, Math.PI, 0);
      G.lineTo(X(5.6), y + 10);
      G.closePath();
      G.fill();
      // 아치 테두리 (돌 고리)
      G.beginPath();
      G.ellipse(X(0), cy, rx + 18, ry + 9, 0, Math.PI, 0);
      G.ellipse(X(0), cy, rx, ry, 0, 0, Math.PI, true);
      G.closePath();
      G.fillStyle = '#d8cdb4';
      G.fill();
      G.strokeStyle = '#f1e7cf';
      G.lineWidth = 3;
      G.beginPath();
      G.ellipse(X(0), cy, rx + 15, ry + 7, 0, Math.PI, 0);
      G.stroke();
      G.strokeStyle = C.gold;
      G.lineWidth = 2;
      G.beginPath();
      G.ellipse(X(0), cy, rx + 20, ry + 10, 0, Math.PI, 0);
      G.stroke();
      // 양쪽 바닥 마감
      fill(-half, -5.6, y - 26, y + 12, '#cfc5ad');
      fill(5.6, half, y - 26, y + 12, '#cfc5ad');
      fill(-half, -5.6, y - 26, y - 22, '#e8dfc8');
      fill(5.6, half, y - 26, y - 22, '#e8dfc8');
      // 문설주 — 시트의 짧은 기둥
      for (const d of [-6.2, 6.2]) {
        if (IM.colShort && blitBase(IM.colShort, X(d), y + 12, null, false, 132, 132)) continue;
        fill(d - 0.6, d + 0.6, y - 120, y + 10, C.cornice);
      }
      // 문턱 · 입구 카펫
      fill(-5.6, 5.6, y - 2, y + 12, '#c9c2ae');
      fill(-5.6, 5.6, y - 2, y + 1, '#eae3cf');
      const cg = G.createLinearGradient(0, y + 2, 0, y + 44);
      cg.addColorStop(0, '#a4292f');
      cg.addColorStop(1, 'rgba(95,26,30,0.15)');
      G.fillStyle = cg;
      G.beginPath();
      G.moveTo(X(-5.2), y + 12);
      G.lineTo(X(-3.4), y + 46);
      G.lineTo(X(3.4), y + 46);
      G.lineTo(X(5.2), y + 12);
      G.closePath();
      G.fill();
    }

    /* 맨 위 — 천장 그늘 / 맨 아래 — 앞쪽 그늘 */
    const gTop = G.createLinearGradient(0, 0, 0, Y(minS, 3 * E) - WH + 44);
    gTop.addColorStop(0, 'rgba(0,0,0,0.85)');
    gTop.addColorStop(1, 'rgba(0,0,0,0)');
    G.fillStyle = gTop;
    G.fillRect(0, 0, DW, Math.max(1, Y(minS, 3 * E) - WH + 44));
    const gBot = G.createLinearGradient(0, Y(maxS, 0) - 30, 0, Y(maxS, 0) + 40);
    gBot.addColorStop(0, 'rgba(0,0,0,0)');
    gBot.addColorStop(1, 'rgba(0,0,0,0.55)');
    G.fillStyle = gBot;
    G.fillRect(0, Y(maxS, 0) - 30, DW, 70);
  };

  const out = canvasTexture(scene, key, DW, DH, (ctx) => {
    ctx.imageSmoothingEnabled = true;
    draw(ctx);
  });
  world.hallBake = {
    key: out,
    x: -(half * 32 + PAD),
    y: (minS * 16 - 3 * E - WH - 40 - PAD),
    w: DW,
    h: DH
  };
  return out;
}
