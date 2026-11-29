#!/usr/bin/env node
/* 초보자 마을 소품 목록을 새 크기(62×56, 성벽 21.5×17 @ 31,28)로 옮겨 적습니다. */
'use strict';
const path = require('path');
const cfg = require(path.join(__dirname, '..', 'public', 'config.js'));
const old = cfg.REGIONS.village.world.props;
const CX = 47.5, CY = 42, NCX = 31, NCY = 28;
const SX = 21.5 / 34, SY = 17 / 28;
const r1 = (v) => Math.round(v * 10) / 10;
const out = [];
for (const p of old) {
  if (p.look === 'v-tower') continue;
  const x = r1(NCX + (p.x - CX) * SX);
  const y = r1(NCY + (p.y - CY) * SY);
  const extra = [];
  if (p.s != null && p.s !== 1) extra.push('s: ' + p.s);
  if (p.z != null) extra.push('z: ' + p.z);
  if (p.flat) extra.push('flat: true');
  if (p.flip) extra.push('flip: true');
  if (p.post != null) extra.push('post: ' + p.post);
  if (p.alpha != null) extra.push('alpha: ' + p.alpha);
  if (p.tint != null) extra.push('tint: ' + p.tint);
  out.push("        { look: '" + p.look + "', x: " + x + ", y: " + y + (extra.length ? ', ' + extra.join(', ') : '') + ' }');
}
console.log(out.join(',\n'));
console.log('/* 개수: ' + out.length + ' */');
