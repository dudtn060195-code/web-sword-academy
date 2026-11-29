#!/usr/bin/env node
/* NPC 배치 확인 — config.js의 NPCS를 지역 지도에 대 보고, 걸을 수 있는 자리인지 봅니다.
 *
 *   node tools/npc_place.js
 *
 * 보는 것
 *   · 그 자리가 걸을 수 있는가 (성벽·건물·나무·물·가구 위가 아닌가)
 *   · 다른 NPC와 1.1타일 안에 겹치지 않는가
 *   · 포탈(성문·문)을 막지 않는가 (포탈 반경 + 1.0 밖)
 *   · 혼자 설 수 있는가 — 사방 0.5타일 안이 걸을 수 있는가(끼어 있지 않은가)
 */
'use strict';
const path = require('path');
const cfg = require('../public/config.js');
const { buildWorld, isWalkable } = require('../public/world.js');

const worlds = {};
function worldOf(mapId) {
  if (!worlds[mapId]) worlds[mapId] = buildWorld(cfg.REGIONS[mapId]);
  return worlds[mapId];
}

let bad = 0;
for (const mapId of Object.keys(cfg.NPCS)) {
  const region = cfg.REGIONS[mapId];
  if (!region) { console.log('지역 없음:', mapId); bad++; continue; }
  const w = worldOf(mapId);
  const list = cfg.NPCS[mapId] || [];
  if (!list.length) continue;
  console.log('\n== ' + mapId + ' (' + region.name + ') ' + list.length + '명 — ' + w.W + 'x' + w.H);
  for (const npc of list) {
    const notes = [];
    const walk = isWalkable(w, npc.x, npc.y);
    if (!walk) notes.push('✗ 걸을 수 없음');
    // 사방이 트였는가
    const open = [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].filter(([dx, dy]) => isWalkable(w, npc.x + dx, npc.y + dy)).length;
    if (walk && open < 2) notes.push('△ 사방 막힘 ' + open + '/4');
    for (const p of cfg.portalsOf(mapId)) {
      const d = Math.hypot(npc.x - p.x, npc.y - p.y);
      if (d < (p.r || 1) + 1.0) notes.push('✗ 포탈 ' + p.id + ' ' + d.toFixed(1) + '타일');
    }
    for (const other of list) {
      if (other === npc) continue;
      const d = Math.hypot(npc.x - other.x, npc.y - other.y);
      if (d < 1.1) notes.push('✗ ' + other.id + '와 ' + d.toFixed(1) + '타일');
    }
    if (notes.some((n) => n.startsWith('✗'))) bad++;
    const tile = w.grid[Math.floor(npc.y) * w.W + Math.floor(npc.x)];
    const pad = npc.id.length < 16 ? npc.id + ' '.repeat(16 - npc.id.length) : npc.id;
    console.log('  ' + pad + ' (' + npc.x.toFixed(1) + ',' + npc.y.toFixed(1) + ') 타일' + tile + '  ' + (notes.join(' · ') || 'ok'));
  }
}
console.log('\n%s', bad ? '✗ 고칠 자리 ' + bad + '개' : '✓ 모두 걸을 수 있는 자리');
process.exit(bad ? 1 : 0);
