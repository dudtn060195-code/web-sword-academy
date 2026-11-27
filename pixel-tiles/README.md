# 디자인 픽셀 타일 — 별도 보관본

검술 아카데미 온라인에 쓰는 **픽셀 아트 64종**을 맵 디자인용으로 따로 모아 둔 폴더입니다.
2026-11-27, 영무 님 요청("디자인 픽셀 타일을 따로 저장해서 기억해줘")으로 만들었습니다.

- 파일은 **`public/assets/sprites/`에 있는 게임용 사본을 그대로 복사**한 것입니다(같은 이름·같은 그림).
- 게임 코드는 이 폴더를 읽지 않습니다. 이 폴더는 **보관·카탈로그**용이고, 게임은 예전처럼 `public/assets/sprites/`를 씁니다.
- 그래서 여기 그림을 고치거나 새로 넣어도 게임 화면은 바뀌지 않습니다. 맵에 실제로 쓰려면 같은 파일을
  `public/assets/sprites/`에 넣고 `public/sheetart.js`의 `SHEET_SPRITES` 목록에 이름을 더하면 됩니다.
- 원본 스프라이트 시트(한 장짜리 큰 이미지)는 작업 폴더에 남아 있지 않습니다. 잘라 낸 이 PNG 64종이 유일한 사본입니다.

## 한눈에 보기

![픽셀 타일 64종](contact-sheet.png)

`contact-sheet.png` — 64종을 용도별로 늘어놓은 한 장(각 그림 아래에 파일 이름과 크기).

## 폴더 구조

```
pixel-tiles/
├── README.md          ← 이 문서(카탈로그)
├── INDEX.md           ← 이름·크기·용도만 표로 빠르게 찾는 색인
├── index.json         ← 같은 내용의 기계용 목록(맵 에디터·스크립트에서 읽기)
├── contact-sheet.png  ← 64종 한 장 요약
├── 01-ground/           6개 — 바닥 타일 (ground)
├── 02-nature/          16개 — 자연물 (nature)
├── 03-ruins/            8개 — 폐허 · 유적 (ruins)
├── 04-characters/      17개 — 캐릭터 (characters)
├── 05-monsters/         8개 — 몬스터 (monsters)
└── 06-effects/          9개 — 이펙트 (effects)
```

## 이름 붙는 규칙 (게임에서 꺼내 쓰는 법)

| 쓰는 곳 | 방법 |
|---|---|
| Phaser 씬(맵·전투) | 그림 키 = **`art-<파일 이름>`** — 예: `npc_chief.png` → `art-npc_chief` |
| DOM(캐릭터 카드·HUD 초상화) | `SheetArt.image("npc_chief")` → `HTMLImageElement` |
| 새 그림 추가 | PNG를 `public/assets/sprites/`에 넣고 `public/sheetart.js`의 `SHEET_SPRITES`에 `'이름': 'assets/sprites/이름.png'` 한 줄 추가 |

확대는 **정수배(×1·×2)** 로만 하면 픽셀이 뭉개지지 않습니다. (`image-rendering: pixelated` / Phaser `roundPixels`)

## 용도별 목록

### 바닥 타일 (ground) — 6종

땅·길·물 위에 까는 48×28 결 패치. 지역마다 색조를 곱해 씁니다.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `patch_dirt.png` | 48×28 | 흙길 결 | O | 길 타일 위 결 |
| `patch_grass.png` | 48×28 | 잔디 바닥 결 | O | 지역 바닥 타일 위 결(흙·물·돌과 섞어 확률로) |
| `patch_grass_bright.png` | 48×28 | 밝은 잔디 결 | O | 지역 바닥 타일 위 결 |
| `patch_grass_dark.png` | 48×28 | 어두운 잔디 결 | O | 지역 바닥 타일 위 결(늪지·숲) |
| `patch_stone.png` | 48×28 | 돌바닥 결 | O | 광장·훈련장 돌바닥 결 |
| `patch_water.png` | 48×28 | 물 결 | O | 연못·물 타일 위 결 |

### 자연물 (nature) — 16종

나무·덤불·바위·풀·꽃·울타리.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `bush_a.png` | 40×36 | 덤불 A | O | 지역 장식 props(look: bush_a) |
| `bush_b.png` | 44×40 | 덤불 B | O | 지역 장식 props(look: bush_b) |
| `fence_long.png` | 71×46 | 긴 울타리 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |
| `fence_short.png` | 45×50 | 짧은 울타리 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |
| `flower_pink.png` | 25×24 | 분홍 꽃 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |
| `flower_white.png` | 26×24 | 흰 꽃 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |
| `flower_yellow.png` | 20×24 | 노란 꽃 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |
| `plant_a.png` | 44×30 | 풀포기 A | O | 지역 장식 props |
| `plant_b.png` | 37×40 | 풀포기 B | O | 지역 장식 props |
| `plant_c.png` | 49×45 | 풀포기 C | O | 지역 장식 props |
| `rock_big.png` | 50×34 | 큰 바위 | O | 바위 지형 그림 · 장식 |
| `rock_mossy.png` | 45×30 | 이끼 낀 바위 | O | 바위 지형 그림 · 늪지·유적 장식 |
| `tree_broad.png` | 63×78 | 활엽수(둥근 나무) | O | 지역 나무 그림 v0 · 테두리 숲 |
| `tree_cypress.png` | 41×80 | 측백나무 | O | 지역 나무 그림 v1 |
| `tree_fir.png` | 57×80 | 전나무 | O | 지역 나무 그림 v2 · 서리 봉우리 위주 |
| `tree_small.png` | 39×50 | 작은 나무 | 예비 | 아직 코드에서 쓰지 않는 여분 그림 |

### 폐허 · 유적 (ruins) — 8종

담·기둥·계단·아치·비석. 2막 유적 지역 장식에 씁니다.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `relic_stele.png` | 97×120 | 용 비석(유물) | O | 얼어붙은 유적의 제단 비석 · 유물 그림 기본 |
| `ruin_arch.png` | 65×82 | 무너진 아치 | O | 유적 장식 props |
| `ruin_block.png` | 52×68 | 돌덩이 | O | 유적 장식 props |
| `ruin_column.png` | 41×80 | 온전한 기둥 | O | 유적 장식 props |
| `ruin_pillar_broken.png` | 56×80 | 부러진 기둥 | O | 유적 장식 props |
| `ruin_stairs.png` | 91×70 | 돌계단 | O | 유적 장식 props |
| `ruin_wall_block.png` | 50×58 | 담장 조각 | O | 유적 장식 props |
| `ruin_wall_long.png` | 150×58 | 긴 담장 | O | 유적 장식 props |

### 캐릭터 (characters) — 17종

플레이어 7 · NPC 9(지금은 보관) · 허수아비 1.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `dummy.png` | 36×60 | 훈련용 허수아비 | O | 아카데미 훈련장 전투 소품 |
| `hero_female_back.png` | 40×52 | 여자 주인공 — 뒷모습 | O | 플레이어(여) 걷기 |
| `hero_female_front.png` | 40×52 | 여자 주인공 — 정면 | O | 플레이어(여) 걷기 · 옆모습 대용 |
| `hero_female_step.png` | 40×52 | 여자 주인공 — 걸음 | O | 플레이어(여) 걷기 |
| `hero_male_back.png` | 40×52 | 남자 주인공 — 뒷모습 | O | 플레이어(남) 걷기 |
| `hero_male_front.png` | 40×52 | 남자 주인공 — 정면 | O | 플레이어(남) 걷기 |
| `hero_male_side.png` | 40×52 | 남자 주인공 — 옆모습 | O | 플레이어(남) 걷기 |
| `hero_male_step.png` | 40×52 | 남자 주인공 — 걸음 | O | 플레이어(남) 걷기 |
| `npc_admission.png` | 40×52 | 입학 교관 | 보관 | NPC admission (지금 맵에 없음) |
| `npc_chief.png` | 40×52 | 마을 촌장 | 보관 | NPC chief (지금 맵에 없음) |
| `npc_guard.png` | 40×52 | 성문 경비병 | 보관 | NPC guard (지금 맵에 없음) |
| `npc_instructor.png` | 40×52 | 전직 교관 | 보관 | NPC instructor · professor (지금 맵에 없음) |
| `npc_ranger.png` | 40×52 | 실습 교관 | 보관 | NPC ranger (지금 맵에 없음) |
| `npc_villager_boy.png` | 40×52 | 마을 소년 | 예비 | 아직 쓰지 않는 마을 사람 그림 |
| `npc_villager_girl.png` | 40×52 | 마을 소녀 | 예비 | 아직 쓰지 않는 마을 사람 그림 |
| `npc_villager_hood.png` | 40×52 | 두건 쓴 마을 사람 | 예비 | 아직 쓰지 않는 마을 사람 그림 |
| `npc_villager_red.png` | 40×52 | 붉은 옷 마을 사람 | 예비 | 아직 쓰지 않는 마을 사람 그림 |

### 몬스터 (monsters) — 8종

전투·필드 몬스터 그림. 지역별로 tint를 곱해 씁니다.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `monster_bird.png` | 96×64 | 독수리 | O | 절벽 독수리 |
| `monster_cat.png` | 96×64 | 고양이형 수호자 | O | 서리 기사 |
| `monster_earth.png` | 96×64 | 대지형 뿔짐승 | O | 서리 바위골렘 · 유적 수호자 |
| `monster_earth2.png` | 96×64 | 대지형 뿔짐승(붉은) | O | 진흙 뿔짐승 · 뿔짐승 전사 |
| `monster_fairy.png` | 96×64 | 요정형 망령 | O | 안개 망령 |
| `monster_fire.png` | 96×64 | 불꽃 뿔짐승 | O | 불 속성 몬스터 그림(평원·마을 구름) |
| `monster_water.png` | 96×64 | 물 슬라임 | O | 맹독 슬라임 · 얼음 슬라임 · 유적 파수꾼 |
| `monster_wind.png` | 96×64 | 바람 늑대 | O | 협곡 늑대 · 서리 늑대 |

### 이펙트 (effects) — 9종

오러 스킬 검기·시전 이펙트.

| 파일 | 크기 | 그림 | 게임 사용 | 쓰는 곳 |
|---|---|---|---|---|
| `eslash_earth.png` | 96×96 | 대지 검기 | O | 대지 오러 검기 궤적 |
| `eslash_fire.png` | 96×96 | 불 검기 | O | 불 오러 검기(스킬) 궤적 |
| `eslash_water.png` | 96×96 | 물 검기 | O | 물 오러 검기 궤적 |
| `eslash_wind.png` | 96×96 | 바람 검기 | O | 바람 오러 검기 궤적 |
| `fx_crescent_strong.png` | 65×76 | 강한 초승달 검기 | O | 강타·필살 검기 이펙트 |
| `fx_earth.png` | 63×64 | 대지 이펙트 | O | 대지 오러 스킬 시전 |
| `fx_fire.png` | 73×66 | 불 이펙트 | O | 불 오러 스킬 시전 |
| `fx_water.png` | 60×66 | 물 이펙트 | O | 물 오러 스킬 시전 |
| `fx_wind.png` | 79×66 | 바람 이펙트 | O | 바람 오러 스킬 시전 |

## 지금 게임에 쓰는 그림 / 여분 / 보관

| 구분 | 수 | 목록 |
|---|---|---|
| 게임에 쓰는 중 | 49 | `patch_dirt`, `patch_grass`, `patch_grass_bright`, `patch_grass_dark`, `patch_stone`, `patch_water`, `bush_a`, `bush_b`, `plant_a`, `plant_b`, `plant_c`, `rock_big`, `rock_mossy`, `tree_broad`, `tree_cypress`, `tree_fir`, `relic_stele`, `ruin_arch`, `ruin_block`, `ruin_column`, `ruin_pillar_broken`, `ruin_stairs`, `ruin_wall_block`, `ruin_wall_long`, `dummy`, `hero_female_back`, `hero_female_front`, `hero_female_step`, `hero_male_back`, `hero_male_front`, `hero_male_side`, `hero_male_step`, `monster_bird`, `monster_cat`, `monster_earth`, `monster_earth2`, `monster_fairy`, `monster_fire`, `monster_water`, `monster_wind`, `eslash_earth`, `eslash_fire`, `eslash_water`, `eslash_wind`, `fx_crescent_strong`, `fx_earth`, `fx_fire`, `fx_water`, `fx_wind` |
| 여분(아직 안 씀) | 10 | `fence_long`, `fence_short`, `flower_pink`, `flower_white`, `flower_yellow`, `tree_small`, `npc_villager_boy`, `npc_villager_girl`, `npc_villager_hood`, `npc_villager_red` |
| NPC 보관(맵에서 뺌) | 5 | `npc_admission`, `npc_chief`, `npc_guard`, `npc_instructor`, `npc_ranger` |

- **여분**은 그림만 있고 코드가 아직 안 쓰는 것입니다. 맵 디자인할 때 꽃·울타리·작은 나무로 바로 꺼내 쓸 수 있습니다.
- **NPC 5종**(`npc_instructor`·`npc_chief`·`npc_guard`·`npc_admission`·`npc_ranger`)은 2026-11-27에 맵에서 뺀 NPC들의 그림입니다.
  그림과 대사·좌표는 `BACKUP-NPCS-AND-STORY.md`에 그대로 남아 있고, `public/config.js`의 `NPC_SPAWN = true`로 되살립니다.
  (마왕·마왕의 부하는 코드 픽셀 그림이라 이 폴더에 PNG가 없습니다.)

## 맵 디자인할 때 참고

- 타일 한 칸은 화면 **64×32px**(2.5D 다이아몬드). 그림 크기는 대개 세로가 길어(나무 78~80px) 타일 위로 솟습니다.
- 캐릭터는 **40×52**, 몬스터는 **96×64**, 바닥 패치는 **48×28** 로 규격이 맞춰져 있습니다.
- 바닥 결 6종은 서로 섞어 깔면 자연스럽습니다. 지역 색은 코드에서 곱하기(tint)로 입히므로 그림은 원색입니다.
- 그림을 새로 그릴 때는 이 크기·투명 PNG(RGBA) 규격을 지키면 코드 수정 없이 그대로 쓸 수 있습니다.

## 이 폴더를 만들 때 쓴 원본 위치

| 항목 | 경로 |
|---|---|
| 게임이 쓰는 그림 | `public/assets/sprites/*.png` (64개, 이 폴더와 같은 파일) |
| 그림 이름 목록 | `public/sheetart.js` — `SHEET_SPRITES` |
| 코드 픽셀(시트 그림이 없을 때 대신 그리는 그림) | `public/textures.js` |
| 어떤 그림을 어디에 세우는지 | `public/config.js` — 지역별 `world.props`·`look`, `public/clouds.js` — 몬스터 |
