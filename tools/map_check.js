#!/usr/bin/env node
/* 맵 검증 도구 — 지역 설정을 타일 지도로 만들고 눈으로 보는 ASCII 지도와
 * 통행 검증(스폰·포탈·도착지·몬스터 궤도·POI 연결)을 한 번에 내놓습니다.
 *
 *   node tools/map_check.js village [--ascii]
 *   node tools/map_check.js academy --ascii
 */
'use strict';
const path = require('path');
const cfg = require(path.join(__dirname, '..', 'public', 'config.js'));
const world = require(path.join(__dirname, '..', 'public', 'world.js'));
const clouds = require(path.join(__dirname, '..', 'public', 'clouds.js'));

const key = process.argv[2] || 'village';
const wantAscii = process.argv.includes('--ascii');
const region = cfg.REGIONS[key];
if (!region) {
  console.error('없는 지역:', key, Object.keys(cfg.REGIONS).join(','));
  process.exit(1);
}
const W = world.buildWorld(region);
const T = world.TILE;
const CH = { 0: '.', 1: ',', 2: '#', 3: '~', 4: 'B', 5: 'T', 6: 'R', 7: 'W' };

if (wantAscii) {
  console.log('   ' + Array.from({ length: W.W }, (_, i) => (i % 10)).join(''));
  for (let y = 0; y < W.H; y++) {
    let line = '';
    for (let x = 0; x < W.W; x++) line += CH[W.grid[y * W.W + x]] || '?';
    console.log(String(y).padStart(2, ' ') + ' ' + line);
  }
  console.log('  범례: . 풀  , 흙길  # 돌  ~ 물  B 막힘/건물  T 나무  R 바위  W 성벽');
}

const problems = [];
const ok = [];
function check(label, cond, extra) {
  if (cond) ok.push(label + (extra ? ' — ' + extra : ''));
  else problems.push(label + (extra ? ' — ' + extra : ''));
}

// 1) 스폰·안전 지점
region.spawn.forEach((s, i) => {
  check('스폰 ' + i + ' (' + s[0] + ',' + s[1] + ') 걸을 수 있음', world.isWalkable(W, s[0], s[1]));
});
check('안전 지점 (' + region.safe.x + ',' + region.safe.y + ') 걸을 수 있음',
  world.isWalkable(W, region.safe.x, region.safe.y));

// 2) 포탈과 도착지
for (const p of region.portals) {
  check('포탈 ' + p.id + ' (' + p.x + ',' + p.y + ') 걸을 수 있음', world.isWalkable(W, p.x, p.y));
  const to = cfg.REGIONS[p.to];
  if (to) {
    const tw = world.buildWorld(to);
    check('포탈 ' + p.id + ' → ' + p.to + ' 도착지 (' + p.arrive.x + ',' + p.arrive.y + ')',
      world.isWalkable(tw, p.arrive.x, p.arrive.y));
  }
}
for (const other of Object.keys(cfg.REGIONS)) {
  for (const p of cfg.REGIONS[other].portals || []) {
    if (p.to === key) {
      check('다른 지역 ' + other + ' → ' + key + ' 도착지 (' + p.arrive.x + ',' + p.arrive.y + ')',
        world.isWalkable(W, p.arrive.x, p.arrive.y));
    }
  }
}

// 3) 몬스터 구름 — 궤도 전체가 걸을 수 있고, 닻까지 길이 이어지는가
const mine = clouds.cloudsForMap(key);
for (const c of mine) {
  let bad = null;
  for (let i = 0; i < 72; i++) {
    const pt = clouds.cloudPosAt(c, (i / 72) * c.period);
    if (!world.isWalkable(W, pt.x, pt.y)) { bad = pt; break; }
  }
  check('구름 ' + c.id + ' 궤도 걸을 수 있음', !bad,
    bad ? '(' + bad.x.toFixed(1) + ',' + bad.y.toFixed(1) + ') 막힘' : null);
}

// 4) 건물 — 겹침·성벽 밖
const bs = W.buildings || [];
for (let i = 0; i < bs.length; i++) {
  for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i];
    const b = bs[j];
    const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    check('건물 겹침 없음 (' + a.x + ',' + a.y + ')-(' + b.x + ',' + b.y + ')', apart);
  }
  const b = bs[i];
  let blocked = 0;
  for (let y = b.y; y < b.y + b.h; y++) {
    for (let x = b.x; x < b.x + b.w; x++) if (W.grid[y * W.W + x] === T.BUILD) blocked++;
  }
  check('건물 (' + b.x + ',' + b.y + ') 발자국 BUILD ' + blocked + '/' + (b.w * b.h), blocked === b.w * b.h);
}

// 5) 연결성 — 스폰에서 걸어갈 수 있는 타일
const start = [Math.floor(region.spawn[0][0]), Math.floor(region.spawn[0][1])];
const seen = new Uint8Array(W.W * W.H);
const q = [start];
seen[start[1] * W.W + start[0]] = 1;
while (q.length) {
  const [x, y] = q.shift();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H) continue;
    const id = ny * W.W + nx;
    if (seen[id]) continue;
    if (!world.isWalkable(W, nx + 0.5, ny + 0.5)) continue;
    seen[id] = 1;
    q.push([nx, ny]);
  }
}
const reach = (x, y) => !!seen[Math.floor(y) * W.W + Math.floor(x)];

// POI: 포탈, 몬스터 닻, 성문, 그 밖에 지역 설정에 적힌 관심 지점
const pois = [];
for (const p of region.portals) pois.push(['포탈 ' + p.id, p.x, p.y]);
for (const c of mine) pois.push(['구름 ' + c.id, c.x, c.y]);
for (const g of (region.world.gates || [])) pois.push(['성문 ' + (g.label || ''), g.x, g.y + 1.5]);
for (const extra of (region.checkpoints || [])) pois.push([extra[0], extra[1], extra[2]]);
for (const [label, x, y] of pois) {
  if (!world.isWalkable(W, x, y)) { problems.push('POI ' + label + ' 자리가 막혀 있음'); continue; }
  check('길 이어짐 → ' + label + ' (' + x + ',' + y + ')', reach(x, y));
}

// 6) 요약
const counts = {};
for (const t of W.grid) counts[t] = (counts[t] || 0) + 1;
console.log('[' + key + '] ' + W.W + '×' + W.H + '  타일: 풀 ' + (counts[0] || 0) + ' · 흙 ' + (counts[1] || 0) +
  ' · 돌 ' + (counts[2] || 0) + ' · 물 ' + (counts[3] || 0) + ' · 건물 ' + (counts[4] || 0) +
  ' · 나무 ' + (counts[5] || 0) + ' · 바위 ' + (counts[6] || 0) + ' · 성벽 ' + (counts[7] || 0));
console.log('건물 ' + bs.length + '채 · 소품 ' + ((region.world.props || []).length) + '개 · 몬스터 ' + mine.length + '마리');
console.log('통행 가능 타일 ' + seen.reduce((a, b) => a + b, 0) + ' / 전체 ' + (W.W * W.H));
for (const o of ok) console.log('  ✓ ' + o);
for (const p of problems) console.log('  ✗ ' + p);
console.log(problems.length ? '실패 ' + problems.length + '건' : '모두 통과');
process.exit(problems.length ? 1 : 0);
