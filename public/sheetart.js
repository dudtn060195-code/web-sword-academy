'use strict';

/* ------------------------------------------------------------------
 * 픽셀 아트 스프라이트 시트 (사용자가 보내준 시트를 Pillow/cv2로 잘라 낸 PNG)
 * ------------------------------------------------------------------
 * Step 8c — 코드 픽셀(textures.js)로 그리던 그림을 시트 그림으로 바꿉니다.
 * - 여기 목록에 있는 PNG는 public/assets/sprites/ 에 있고, 이미 게임에 쓸 크기로
 *   잘려 있습니다(투명 PNG · 1픽셀 = 화면 1픽셀).
 * - Phaser 씬은 preload()에서 preloadSheetArt(this)로 모두 올린 뒤
 *   'art-<이름>' 텍스처로 씁니다. textures.js는 그 텍스처가 있으면 그걸 쓰고,
 *   없으면(테스트의 Node 환경 등) 예전 코드 픽셀로 그립니다.
 * - 캐릭터 선택 카드·HUD 초상화처럼 Phaser 밖(DOM)에서 쓰는 곳은
 *   SheetArt.image()로 HTMLImageElement를 받아 캔버스에 그립니다.
 * ------------------------------------------------------------------ */

const SHEET_SPRITES = {
  'bush_a': 'assets/sprites/bush_a.png',
  'bush_b': 'assets/sprites/bush_b.png',
  'dummy': 'assets/sprites/dummy.png',
  'eslash_earth': 'assets/sprites/eslash_earth.png',
  'eslash_fire': 'assets/sprites/eslash_fire.png',
  'eslash_water': 'assets/sprites/eslash_water.png',
  'eslash_wind': 'assets/sprites/eslash_wind.png',
  'fence_long': 'assets/sprites/fence_long.png',
  'fence_short': 'assets/sprites/fence_short.png',
  'flower_pink': 'assets/sprites/flower_pink.png',
  'flower_white': 'assets/sprites/flower_white.png',
  'flower_yellow': 'assets/sprites/flower_yellow.png',
  'fx_crescent_strong': 'assets/sprites/fx_crescent_strong.png',
  'fx_earth': 'assets/sprites/fx_earth.png',
  'fx_fire': 'assets/sprites/fx_fire.png',
  'fx_water': 'assets/sprites/fx_water.png',
  'fx_wind': 'assets/sprites/fx_wind.png',
  'hero_female_back': 'assets/sprites/hero_female_back.png',
  'hero_female_front': 'assets/sprites/hero_female_front.png',
  'hero_female_step': 'assets/sprites/hero_female_step.png',
  'hero_male_back': 'assets/sprites/hero_male_back.png',
  'hero_male_front': 'assets/sprites/hero_male_front.png',
  'hero_male_side': 'assets/sprites/hero_male_side.png',
  'hero_male_step': 'assets/sprites/hero_male_step.png',
  // Step 12 — 새 플레이어 캐릭터 시트(3/4 앞모습 · 걷기 3프레임)
  'hero2_m_idle': 'assets/sprites/hero_m_idle.png',
  'hero2_m_walk1': 'assets/sprites/hero_m_walk1.png',
  'hero2_m_walk2': 'assets/sprites/hero_m_walk2.png',
  'hero2_m_walk3': 'assets/sprites/hero_m_walk3.png',
  'hero2_f_idle': 'assets/sprites/hero_f_idle.png',
  'hero2_f_walk1': 'assets/sprites/hero_f_walk1.png',
  'hero2_f_walk2': 'assets/sprites/hero_f_walk2.png',
  'hero2_f_walk3': 'assets/sprites/hero_f_walk3.png',
  'monster_bird': 'assets/sprites/monster_bird.png',
  'monster_cat': 'assets/sprites/monster_cat.png',
  'monster_earth': 'assets/sprites/monster_earth.png',
  'monster_earth2': 'assets/sprites/monster_earth2.png',
  'monster_fairy': 'assets/sprites/monster_fairy.png',
  'monster_fire': 'assets/sprites/monster_fire.png',
  'monster_water': 'assets/sprites/monster_water.png',
  'monster_wind': 'assets/sprites/monster_wind.png',
  'npc_admission': 'assets/sprites/npc_admission.png',
  'npc_chief': 'assets/sprites/npc_chief.png',
  'npc_guard': 'assets/sprites/npc_guard.png',
  'npc_instructor': 'assets/sprites/npc_instructor.png',
  'npc_ranger': 'assets/sprites/npc_ranger.png',
  'npc_villager_boy': 'assets/sprites/npc_villager_boy.png',
  'npc_villager_girl': 'assets/sprites/npc_villager_girl.png',
  'npc_villager_hood': 'assets/sprites/npc_villager_hood.png',
  'npc_villager_red': 'assets/sprites/npc_villager_red.png',
  'patch_dirt': 'assets/sprites/patch_dirt.png',
  'patch_grass': 'assets/sprites/patch_grass.png',
  'patch_grass_bright': 'assets/sprites/patch_grass_bright.png',
  'patch_grass_dark': 'assets/sprites/patch_grass_dark.png',
  'patch_stone': 'assets/sprites/patch_stone.png',
  'patch_water': 'assets/sprites/patch_water.png',
  'plant_a': 'assets/sprites/plant_a.png',
  'plant_b': 'assets/sprites/plant_b.png',
  'plant_c': 'assets/sprites/plant_c.png',
  'relic_stele': 'assets/sprites/relic_stele.png',
  'rock_big': 'assets/sprites/rock_big.png',
  'rock_mossy': 'assets/sprites/rock_mossy.png',
  'ruin_arch': 'assets/sprites/ruin_arch.png',
  'ruin_block': 'assets/sprites/ruin_block.png',
  'ruin_column': 'assets/sprites/ruin_column.png',
  'ruin_pillar_broken': 'assets/sprites/ruin_pillar_broken.png',
  'ruin_stairs': 'assets/sprites/ruin_stairs.png',
  'ruin_wall_block': 'assets/sprites/ruin_wall_block.png',
  'ruin_wall_long': 'assets/sprites/ruin_wall_long.png',
  'tree_broad': 'assets/sprites/tree_broad.png',
  'tree_cypress': 'assets/sprites/tree_cypress.png',
  'tree_fir': 'assets/sprites/tree_fir.png',
  'tree_small': 'assets/sprites/tree_small.png'
};

/* 고품질 타일셋(Step 12) — hdset.js 목록을 'hd_<이름>' 으로 함께 올립니다.
 * 그림 파일은 public/assets/tileset-hd/ 에 있고, 게임 타일 크기에 맞춰 미리 줄여 둡니다. */
const HD_ART = (typeof HD_SET === 'object' && HD_SET) ? HD_SET : {};
for (const hdName in HD_ART) {
  SHEET_SPRITES['hd_' + hdName] = HD_ART[hdName].src;
}

const SheetArt = (function () {
  const images = {};
  let started = false;

  function start() {
    if (started) return;
    started = true;
    for (const name in SHEET_SPRITES) {
      const img = new Image();
      img.decoding = 'async';
      img.src = SHEET_SPRITES[name];
      images[name] = img;
    }
  }

  function ready(name) {
    const img = images[name];
    return !!(img && img.complete && img.naturalWidth > 0);
  }

  function image(name) {
    return ready(name) ? images[name] : null;
  }

  if (typeof window !== 'undefined') {
    start();
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    }
  }

  return { start, ready, image, images };
})();

/** Phaser 씬 preload() — 시트 PNG를 'art-<이름>' 텍스처로 올립니다. */
const SHEET_QUEUED = {};

function preloadSheetArt(scene) {
  for (const name in SHEET_SPRITES) {
    const key = 'art-' + name;
    if (scene.textures.exists(key) || SHEET_QUEUED[key]) continue;
    SHEET_QUEUED[key] = true;
    scene.load.image(key, SHEET_SPRITES[name]);
  }
  // 고품질 그림은 부드럽게 줄여 그립니다(픽셀 그림과 달리 NEAREST면 계단이 크게 보임).
  if (scene.load && scene.load.once) {
    scene.load.once('complete', () => {
      for (const hdName in HD_ART) {
        try {
          const tex = scene.textures.get('art-hd_' + hdName);
          if (tex && tex.setFilter) tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
        } catch (_) { /* 필터를 못 바꿔도 그림은 그대로 나옵니다 */ }
      }
    });
  }
  // 로드에 실패한 그림은 표시를 지워 다음 씬에서 다시 시도합니다.
  if (scene.load && scene.load.once) {
    scene.load.once('loaderror', (file) => { if (file && file.key) delete SHEET_QUEUED[file.key]; });
  }
}

/** 이 씬에 시트 텍스처가 있으면 키('art-<이름>'), 없으면 null */
function artKey(name) { return 'art-' + name; }

/** 고품질 그림 키 — 이 씬에 없으면 null */
function hdKey(scene, name) {
  if (!name || !HD_ART[name]) return null;
  try {
    return scene && scene.textures && scene.textures.exists('art-hd_' + name) ? 'art-hd_' + name : null;
  } catch (_) {
    return null;
  }
}

function hasArt(scene, name) {
  try {
    return !!(scene && scene.textures && scene.textures.exists(artKey(name)));
  } catch (_) {
    return false;
  }
}

/** 시트 그림(HTMLImageElement) — Phaser 없이 DOM에서 그릴 때 */
function sheetArtImage(name) {
  return SheetArt.image(name);
}
