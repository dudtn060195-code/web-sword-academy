#!/usr/bin/env node
/* 2026-11-28 — 실내 네 곳(민가·여관·도서관 서재·아카데미 상점) 배치 점검.
 * 스폰·안전 지점·현관 발판이 걸을 수 있는지, 스폰에서 발판까지 길이 이어지는지,
 * 가구 막힘이 그림과 크게 어긋나지 않는지 빠르게 봅니다. (npm test의 해당 구간과 같은 규칙)
 *
 *   node tools/indoor_check.js
 */
'use strict';

const path = require('path');
const cfg = require(path.join(__dirname, '..', 'public', 'config.js'));
const world = require(path.join(__dirname, '..', 'public', 'world.js'));

const ROOMS = ['village_house', 'village_inn', 'academy_library', 'academy_shop'];

function reach(w, region) {
  const seen = new Set();
  const q = [];
  const start = [Math.floor(region.spawn[0][0]), Math.floor(region.spawn[0][1])];
  seen.add(start[1] * w.W + start[0]);
  q.push(start);
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H) continue;
      const k = ny * w.W + nx;
      if (seen.has(k)) continue;
      if (!world.isWalkable(w, nx + 0.5, ny + 0.5)) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return (x, y) => seen.has(Math.floor(y) * w.W + Math.floor(x));
}

for (const id of ROOMS) {
  const r = cfg.REGIONS[id];
  const w = world.buildWorld(r);
  const can = reach(w, r);
  const out = [];
  const chk = (label, x, y) => {
    const walk = world.isWalkable(w, x, y);
    const reachable = can(x, y);
    out.push(`${label} (${x},${y}) ${walk ? '걸음' : '막힘'}${reachable ? '' : ' · 길없음'}`);
    return walk && reachable;
  };
  let okAll = true;
  r.spawn.forEach((s, i) => { if (!chk('스폰' + i, s[0], s[1])) okAll = false; });
  if (!chk('안전', r.safe.x, r.safe.y)) okAll = false;
  r.portals.forEach((p) => { if (!chk('발판:' + p.id, p.x, p.y)) okAll = false; });
  const blocks = (r.world.blockers || []).length;
  console.log(`${okAll ? '✓' : '✗'} ${id} ${r.world.w}×${r.world.h} · 막힘 ${blocks}개`);
  for (const line of out) console.log('   ' + line);
}
