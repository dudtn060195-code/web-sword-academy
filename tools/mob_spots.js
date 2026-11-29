'use strict';
/* 몬스터 자리 후보 찾기 — 구름 궤도가 모두 걸을 수 있는 자리를 골라 줍니다.
 *   node tools/mob_spots.js            (모든 사냥터)
 *   node tools/mob_spots.js plains     (지역 하나)
 */
const cfg = require('../public/config.js');
const world = require('../public/world.js');
const clouds = require('../public/clouds.js');

const REGIONS = cfg.REGIONS;
const MAPS = process.argv[2] ? process.argv[2].split(',') : ['village', 'plains', 'forest', 'swamp', 'canyon', 'frost_peak', 'frozen_ruins'];

function bfsReach(w, sx, sy) {
  const seen = new Uint8Array(w.W * w.H);
  const q = [[Math.round(sx), Math.round(sy)]];
  const key = (x, y) => y * w.W + x;
  seen[key(q[0][0], q[0][1])] = 1;
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H) continue;
      const k = key(nx, ny);
      if (seen[k]) continue;
      if (!world.tileWalkable(w, nx, ny)) continue;
      seen[k] = 1;
      q.push([nx, ny]);
    }
  }
  return seen;
}

for (const mapId of MAPS) {
  const R = REGIONS[mapId];
  const w = world.buildWorld(R);
  const spawn = R.spawn[0];
  const seen = bfsReach(w, spawn[0], spawn[1]);
  const existing = clouds.cloudsForMap(mapId);
  const portals = (R.portals || []).map((p) => p.arrive || p.gate || p);

  const okOrbit = (x, y, rx, ry, period, phase) => {
    for (let i = 0; i < 72; i++) {
      const a = ((i / 72) * period / period) * Math.PI * 2 + phase;
      const px = x + Math.cos(a) * rx;
      const py = y + Math.sin(a) * ry;
      if (!world.isWalkable(w, px, py)) return false;
    }
    return true;
  };

  const cands = [];
  for (let y = 3; y < w.H - 3; y += 1) {
    for (let x = 3; x < w.W - 3; x += 1) {
      if (!world.tileWalkable(w, x, y)) continue;
      if (!seen[y * w.W + x]) continue;
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (existing.some((c) => Math.hypot(c.x - cx, c.y - cy) < 5)) continue;
      if (Math.hypot(spawn[0] - cx, spawn[1] - cy) < 8) continue;
      if (portals.some((p) => p && Math.hypot(p.x - cx, p.y - cy) < 5)) continue;
      if (!okOrbit(cx, cy, 2.2, 1.5, 1, 0)) continue;
      cands.push([cx, cy]);
    }
  }
  // 서로 멀리 떨어진 후보 몇 개 — 결정적으로 고르기 위해 정렬 후 간격 두고 뽑습니다
  const picked = [];
  for (const c of cands) {
    if (picked.length >= Number(process.env.PICK || 6)) break;
    if (picked.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 6)) continue;
    picked.push(c);
  }
  console.log(mapId, '기존', existing.length, '후보', cands.length, '→', picked.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' | '));
}
