'use strict';
/* 후보 자리 검사 — node tools/mob_check.js village:47,5.5 village:84.5,33.5 ... */
const cfg = require('../public/config.js');
const world = require('../public/world.js');
const clouds = require('../public/clouds.js');
const REGIONS = cfg.REGIONS;
const [ORX, ORY] = (process.env.ORBIT || '2.2,1.5').split(',').map(Number);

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

const worlds = new Map();
for (const arg of process.argv.slice(2)) {
  const [mapId, xy] = arg.split(':');
  const [x, y] = xy.split(',').map(Number);
  if (!worlds.has(mapId)) {
    const R = REGIONS[mapId];
    const w = world.buildWorld(R);
    const spawn = R.spawn[0];
    worlds.set(mapId, { R, w, seen: bfsReach(w, spawn[0], spawn[1]), spawn });
  }
  const { R, w, seen, spawn } = worlds.get(mapId);
  let bad = 0;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const px = x + Math.cos(a) * ORX;
    const py = y + Math.sin(a) * ORY;
    if (!world.isWalkable(w, px, py)) bad++;
  }
  const inside = (nx, ny) => nx >= 0 && ny >= 0 && nx < w.W && ny < w.H && seen[ny * w.W + nx];
  const reach = inside(Math.floor(x), Math.floor(y));
  const dSpawn = Math.hypot(spawn[0] - x, spawn[1] - y).toFixed(1);
  const near = clouds.cloudsForMap(mapId)
    .map((c) => [c.id, Math.hypot(c.x - x, c.y - y).toFixed(1)])
    .filter((v) => Number(v[1]) < 5);
  console.log(mapId, x, y, 'orbitBad=' + bad, 'reach=' + reach, 'spawn=' + dSpawn, 'near=' + JSON.stringify(near));
}
