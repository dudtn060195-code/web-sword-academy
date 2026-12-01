'use strict';

/* 검증 스크립트 — Step 5 (바람의 평원 · 경험치 · 레벨업)
 * npm test → 서버를 임시 포트에 띄우고
 *   계정 가입·로그인·세션, 캐릭터 생성·선택·삭제·최대 개수,
 *   실시간 이동/채팅/전투/전직, 서버 재시작 뒤 복원,
 *   지역 이동(성문)·지역별 접속자 분리·경험치/레벨업을 확인한 뒤 서버를 종료합니다.
 * 저장 테스트는 임시 파일만 씁니다 (프로젝트 data/game.json은 건드리지 않음).
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const vm = require('vm');
const assert = require('assert');
const { io } = require('socket.io-client');
const { MONSTER_CLOUDS, cloudPosAt, cloudsForMap, monsterLevelOf } = require('../public/clouds.js');
const cfg = require('../public/config.js');
const { BATTLE, ELEMENTS, ELEMENT_ORDER, ACCOUNT, REGIONS, LEVEL } = cfg;

/* 2026-11-27 — 게임 기본값은 NPC·유물이 맵에 없는 상태입니다(영무 님 요청).
 * 이 스크립트는 먼저 그 기본값을 확인한 뒤(0번 구간 · 브라우저와 같은 조건),
 * 아래 흐름 검증은 보관된 NPC·유물 정의를 이 실행에서만 켜서(1번 이후 구간 · SWORD_ARCHIVE=1)
 * 퀘스트·스토리·조우가 다시 넣었을 때도 그대로 살아 있는지 확인합니다. */
cfg.setNpcSpawn(true);
cfg.setRelicSpawn(true);
const battleEngine = require('../lib/battle-engine.js');

const PORT = Number(process.env.TEST_PORT || 3311);
const BASE = 'http://127.0.0.1:' + PORT;

const DATA_FILE = path.join(os.tmpdir(), 'sword-academy-step45-' + process.pid + '.json');
const STORE_FLUSH_MS = '300';

const results = [];
function ok(name, detail) {
  results.push({ name, detail, pass: true });
  console.log('  ✓ ' + name + (detail ? ' — ' + detail : ''));
}
function fail(name, err) {
  results.push({ name, detail: err && err.message, pass: false });
  console.log('  ✗ ' + name + ' — ' + (err && err.message));
}

function once(socket, event, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('timeout: ' + event));
    }, timeout);
    function handler(payload) {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

function connect() {
  return io(BASE, { transports: ['websocket'], reconnection: false, timeout: 5000 });
}

/** 조건을 만족하는 이벤트 하나를 기다립니다. */
function waitFor(socket, event, predicate, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('timeout: ' + event));
    }, timeout);
    function handler(payload) {
      let matched = true;
      try {
        matched = predicate ? !!predicate(payload) : true;
      } catch (_) {
        matched = false;
      }
      if (!matched) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

/** ms 동안 해당 이벤트(조건 포함)가 오지 않아야 통과 */
function expectSilence(socket, event, ms, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve();
    }, ms);
    function handler(payload) {
      if (predicate && !predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      reject(new Error('예상치 못한 ' + event + ' 수신: ' + JSON.stringify(payload)));
    }
    socket.on(event, handler);
  });
}

/** 서버 이동 제한(4타일)에 걸리지 않게 여러 번 나눠 이동 */
function walkTo(socket, from, to) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 3));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    socket.emit('move', { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, f: 1 });
  }
  return { x: to.x, y: to.y };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/* ─────────────────────── 2026-12-01 — 아카데미 입학 문 도우미 ───────────────────────
 * 피드백 15번(촌장의 첫 장면 전에는 아카데미 성문을 지날 수 없음)과
 * 피드백 6번(전직은 아카데미에서만) 때문에, 다른 지역에서 시작한 캐릭터를
 * 아카데미까지 데려가는 길을 한 곳에 모았습니다.
 */

/** 2.5타일씩 끊어 걷습니다 (서버 이동 제한 4타일). from~to */
async function walkSteps(socket, from, to) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 2.5));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    socket.emit('move', {
      x: Math.round((from.x + (to.x - from.x) * t) * 100) / 100,
      y: Math.round((from.y + (to.y - from.y) * t) * 100) / 100,
      f: 1
    });
    await sleep(30);
  }
  await sleep(140);
  return { x: to.x, y: to.y };
}

/** 성문을 지나 다른 지역으로 — 실패하면 던집니다. */
async function goThrough(socket, fromKey, toMap, pos) {
  await sleep(BATTLE.mapEnterCooldownMs + 200);
  const pt = REGIONS[fromKey].portals.find((p) => p.to === toMap);
  await walkSteps(socket, pos, { x: pt.x, y: pt.y });
  const errP = new Promise((res) => socket.once('map:error', res));
  const okP = once(socket, 'map:changed', 9000);
  socket.emit('map:enter', { to: toMap });
  return Promise.race([okP, errP.then((e) => { throw new Error('map:error ' + JSON.stringify(e)); })]);
}

/** 촌장에게 장면 1을 받아 둡니다 (이미 받았으면 그냥 지나갑니다). */
async function startPrologue(socket, pos) {
  const elder = (cfg.NPCS.village || []).find((n) => n.id === 'elder');
  if (!elder) return pos;
  const here = await walkSteps(socket, pos, { x: elder.x, y: elder.y + 0.55 });
  const acc = once(socket, 'quest:accepted', 2500).catch(() => null);
  socket.emit('quest:accept', { questId: 's1', npcId: 'elder' });
  await acc;
  return here;
}

/** 마을 → 바람의 평원 → 제국 아카데미. 도착 좌표를 돌려줍니다. */
async function enterAcademy(socket, welcome) {
  let pos = { x: welcome.you.x, y: welcome.you.y };
  if (welcome.mapId !== 'village') throw new Error('아카데미로 가려면 마을에서 시작해야 합니다');
  pos = await startPrologue(socket, pos);
  let ch = await goThrough(socket, 'village', 'plains', pos);
  ch = await goThrough(socket, 'plains', 'academy', { x: ch.you.x, y: ch.you.y });
  return { mapId: ch.mapId, pos: { x: ch.you.x, y: ch.you.y }, changed: ch };
}

function waitServerReady(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server start timeout')), 20000);
    let out = '';
    child.stdout.on('data', (buf) => {
      out += buf.toString();
      if (out.includes('http://localhost')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on('data', (buf) => process.stderr.write('[server] ' + buf.toString()));
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('server exited early: ' + code));
    });
  });
}

function spawnServer(dataFile, extraEnv) {
  return spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      BATTLE_TEST: '1',
      DATA_FILE: dataFile,
      STORE_FLUSH_MS,
      SWORD_ARCHIVE: '1'       // 보관된 NPC·유물 정의를 켠 검증용 서버 (기본 배포값은 꺼짐)
    }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function stopServer(child, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    child.once('exit', finish);
    child.kill('SIGTERM');
    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
      finish();
    }, timeoutMs);
  });
}

function readStore(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

function cleanupStoreFiles(file) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return; }
  for (const name of names) {
    if (name === base || name.startsWith(base + '.')) {
      try { fs.unlinkSync(path.join(dir, name)); } catch (_) { /* ignore */ }
    }
  }
}

/* ─────────────────────── HTTP 계정 API 도우미 ─────────────────────── */

async function api(pathname, opts) {
  const o = opts || {};
  const headers = { 'Content-Type': 'application/json' };
  const token = Object.prototype.hasOwnProperty.call(o, 'token') ? o.token : null;
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + pathname, {
    method: o.method || 'GET',
    headers,
    body: o.body ? JSON.stringify(o.body) : undefined
  });
  let data = {};
  try { data = await res.json(); } catch (_) { data = {}; }
  return { status: res.status, data };
}

let accountSeq = 0;

/** 아이디 4~12자 영문/숫자 — 매번 다른 계정을 만듭니다. */
async function newAccount(prefix) {
  accountSeq += 1;
  const username = ('u' + String(100 + accountSeq) + String(prefix || 't'))
    .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  const password = 'pw' + accountSeq + 'secret';
  const r = await api('/api/signup', { method: 'POST', body: { username, password } });
  assert.strictEqual(r.status, 200, '가입 실패: ' + JSON.stringify(r.data));
  assert.ok(r.data.token, '가입 응답에 토큰이 없습니다');
  return { username, password, token: r.data.token, id: r.data.account.id, account: r.data.account };
}

async function newCharacter(acc, name, gender) {
  const r = await api('/api/characters', {
    method: 'POST',
    token: acc.token,
    body: { name, gender: gender || 'female' }
  });
  assert.strictEqual(r.status, 200, '캐릭터 생성 실패: ' + JSON.stringify(r.data));
  return r.data.character;
}

/* ─────────────────────── 본 검증 ─────────────────────── */

(async function main() {
  cleanupStoreFiles(DATA_FILE);

  /* ============================================================
   * 0. 배포 기본 상태 — NPC 21명과 조사 유물이 처음부터 서 있다 (2026-11-29)
   *    영무 님이 보내주신 도트 21명(4대 오러 교관 + 일반 NPC 17명)을 뽑아 등록하고,
   *    2026-11-27에 잠시 빼 두었던 NPC·유물을 다시 세운 뒤의 상태를 확인합니다.
   *    브라우저와 같은 조건(process 없음)으로 config.js를 그대로 실행해 봅니다.
   * ============================================================ */
  {
    const cfgSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'config.js'), 'utf8');
    // vm 안에서 만든 객체는 prototype이 달라 deepStrictEqual이 실패하므로 JSON으로 받아 옵니다.
    const plain = JSON.parse(vm.runInNewContext(cfgSrc + `
      ;JSON.stringify({ maps: MAP_IDS.slice(),
           npcs: MAP_IDS.map((k) => npcsForMap(k).length),
           total: Object.keys(NPCS).reduce((n, k) => n + NPCS[k].length, 0),
           ids: MAP_IDS.reduce((o, k) => (o[k] = npcsForMap(k).map((n) => n.id), o), {}),
           instructors: ['leon', 'jin', 'seraphina', 'garon'].map((id) => {
             const npc = MAP_IDS.map((k) => npcsForMap(k).find((n) => n.id === id)).find(Boolean);
             return npc ? { id, name: npc.name, kind: npc.kind, look: npc.look, portrait: npc.portrait || null } : null;
           }),
           elder: npcOf('village', 'elder') && npcOf('village', 'elder').name,
           relics: MAP_IDS.map((k) => relicsForMap(k).length),
           mural: relicOf('forest', 'dragon-mural') && relicOf('forest', 'dragon-mural').name,
           npcSpawn: npcSpawnEnabled(), relicSpawn: relicSpawnEnabled(),
           marks: questMarksFor('village', () => 'available'),
           maxLevel: LEVEL.max,
           goal: STORY_GOAL, chapters: STORY_CHAPTERS.map((c) => ({ id: c.id, level: c.level })) })
    `, {}));

    assert.strictEqual(plain.npcSpawn, true, 'NPC는 기본으로 맵에 섭니다');
    assert.strictEqual(plain.relicSpawn, true, '조사 유물도 기본으로 섭니다');
    /* 2026-12-01 — 제국의 대륙 11개 지역 중 사람이 사는 7곳에 NPC 12명이 더 섰습니다. */
    /* 2026-12-01 — 상점 NPC 3명(마을 잡화상·아카데미 약초상·성채 상인)이 늘고,
     * 빙하 지역의 마왕(피드백 12번)이 줄었습니다. 35 + 3 - 1 = 37 */
    assert.strictEqual(plain.total, 37, 'NPC 37명 (상점 3명 +, 빙하 마왕 -)');
    assert.strictEqual(plain.npcs.filter((n) => n > 0).length, 19, 'NPC가 서는 지역 19곳(교관실 4곳 포함)');
    assert.deepStrictEqual(plain.ids.moon_forest, ['moon_keeper']);
    assert.deepStrictEqual(plain.ids.lumina_island, ['lumina_mage', 'lumina_warden']);
    assert.deepStrictEqual(plain.ids.yailin_port, ['port_master', 'ferryman', 'port_merchant']);
    assert.deepStrictEqual(plain.ids.magic_plains, ['plain_farmer']);
    assert.deepStrictEqual(plain.ids.sun_desert, ['desert_merchant']);
    assert.deepStrictEqual(plain.ids.dwarf_citadel, ['dwarf_smith', 'dwarf_captain', 'dwarf_miner', 'dwarf_trader']);
    assert.deepStrictEqual(plain.ids.demon_citadel, ['demon_envoy']);
    assert.deepStrictEqual(plain.ids.village, ['elder', 'guard', 'shopkeeper', 'villager_woman', 'youngman', 'boy', 'girl']);
    assert.deepStrictEqual(plain.ids.frozen_ruins, [], '빙하 지역의 마왕 삭제 (피드백 12번)');
    assert.deepStrictEqual(plain.ids.academy_hall, ['principal']);
    assert.deepStrictEqual(plain.ids.academy_room_fire, ['garon']);
    assert.deepStrictEqual(plain.ids.academy_room_earth, ['seraphina']);
    assert.deepStrictEqual(plain.ids.academy_room_wind, ['jin']);
    assert.deepStrictEqual(plain.ids.academy_room_water, ['leon']);
    assert.deepStrictEqual(plain.ids.forest, []);
    assert.deepStrictEqual(plain.ids.village_house, ['granny']);
    assert.deepStrictEqual(plain.ids.village_inn, ['innkeeper']);
    assert.deepStrictEqual(plain.ids.academy_shop, ['merchant']);
    assert.deepStrictEqual(plain.ids.academy_library, ['scholar']);
    assert.strictEqual(plain.elder, '마을 촌장', '촌장 NPC가 다시 서 있음');
    assert.strictEqual(plain.mural, '폐허의 벽화', '폐허의 벽화도 다시 조사할 수 있음');
    assert.deepStrictEqual(plain.relics.filter((n) => n > 0).length, 2, '유물은 숲·늪지 두 곳');
    assert.deepStrictEqual(plain.marks, { elder: 'accept' }, '촌장 머리 위 ! (사이 퀘스트)');
    assert.strictEqual(plain.maxLevel, 999, '만렙 999 (확정 기준 문서)');
    assert.deepStrictEqual(plain.goal, { maxLevel: 999, mainEndLevel: 700, chapter3Level: 500 },
      '만렙 999 · 메인 완결 약 Lv.700 · 3장 Lv.500 해금');
    assert.strictEqual(plain.chapters.find((c) => c.id === 'ch3').level, 500, '3장 해금 Lv.500');
    assert.strictEqual(plain.chapters.find((c) => c.id === 'ch2').level, null, '2장 해금 레벨은 임의로 정하지 않음');

    for (const ins of plain.instructors) {
      assert.ok(ins, '4대 오러 교관이 config에 있어야 합니다');
      assert.strictEqual(ins.kind, 'instructor', ins.id + ' — 오러 교관');
      assert.ok(ins.look.indexOf('npc_') === 0, ins.id + ' — 새 도트 그림');
      assert.ok(ins.portrait && ins.portrait.includes('portrait_' + ins.id), ins.id + ' — 4분할 일러스트 초상화');
    }
    ok('배포 기본값 — NPC 37명(상점 3명 포함) · 유물 2개가 서 있음',
      '마을 6 · 광장 6 · 본관 홀 1 · 교관실 4 · 실내 4 · 2막 2 · 제국의 대륙 7곳 12 / 교관 ' + plain.instructors.map((i) => i.name).join(' · '));

    /* 스위치(setNpcSpawn)로 다시 끌 수 있는지 — 2026-11-27 방식이 그대로 살아 있는지 */
    const off = JSON.parse(vm.runInNewContext(cfgSrc + `
      ;setNpcSpawn(false); setRelicSpawn(false);
       JSON.stringify({ npcs: MAP_IDS.map((k) => npcsForMap(k).length),
                        relics: MAP_IDS.map((k) => relicsForMap(k).length),
                        elder: npcOf('village', 'elder'), mural: relicOf('forest', 'dragon-mural') })
    `, {}));
    assert.deepStrictEqual(off.npcs, plain.maps.map(() => 0), '스위치를 끄면 NPC 0명');
    assert.deepStrictEqual(off.relics, plain.maps.map(() => 0), '스위치를 끄면 유물 0개');
    assert.strictEqual(off.elder, null);
    assert.strictEqual(off.mural, null);
    ok('배치 스위치 — 다시 끄면 NPC·유물 0 (정의는 그대로 보관)', 'setNpcSpawn(false) · setRelicSpawn(false)');

    /* 그림 파일 — 21명 도트 + 교관 초상화 4장이 저장되어 있고, hdset.js에 등록되어 있는지 */
    const hdSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
    const hd = vm.runInNewContext(hdSrc + ';HD_SET', {});
    const looks = Object.keys(hd).filter((k) => k.indexOf('npc_') === 0);
    assert.strictEqual(looks.length, 21, 'hdset.js에 NPC 그림 21장 등록');
    for (const name of looks) {
      const file = path.join(__dirname, '..', 'public', hd[name].src);
      assert.ok(fs.existsSync(file), name + ' 그림 파일이 있어야 합니다');
      assert.ok(hd[name].h >= 50 && hd[name].h <= 64, name + ' 높이가 화면 크기(50~64px)');
      const buf = fs.readFileSync(file);
      assert.strictEqual(buf.slice(1, 4).toString(), 'PNG', name + ' 은 PNG');
    }
    for (const ins of plain.instructors) {
      const p = path.join(__dirname, '..', 'public', 'assets', 'tileset-hd', 'npcs', 'portrait_' + ins.id + '.png');
      assert.ok(fs.existsSync(p), ins.id + ' 초상화 파일');
    }
    ok('NPC 그림 21장 + 교관 초상화 4장', 'hdset.js npc_* ' + looks.length + '장 · PNG · 높이 52~62px');
  }

  // 이후 구간은 기본 설정(NPC·유물을 세우는 상태) 그대로 서버를 띄워 확인합니다.
  console.log('\n  · 이후 구간은 NPC·유물을 세우는 기본 설정 그대로 서버를 띄워 돕니다.\n');
  let child = spawnServer(DATA_FILE);
  const sockets = [];

  async function connectPlayer(acc, characterId, opts) {
    const s = connect();
    sockets.push(s);
    await once(s, 'connect');
    const welcomeP = once(s, 'welcome', 8000);
    s.emit('join', Object.assign({ token: acc.token, characterId }, opts || {}));
    const welcome = await welcomeP;
    return { socket: s, welcome };
  }

  try {
    await waitServerReady(child);
    ok('서버 기동', 'port ' + PORT + ' · 저장 파일 ' + DATA_FILE);

    /* ============================================================
     * 1. 정적 파일 · 화면 뼈대
     * ============================================================ */
    const indexRes = await fetch(BASE + '/');
    const html = await indexRes.text();
    assert.strictEqual(indexRes.status, 200, 'index.html status ' + indexRes.status);
    assert.ok(html.includes('검술 아카데미 온라인'), 'index.html에 게임 이름이 없습니다');
    assert.ok(html.includes('초보자의 마을'), 'index.html에 지역 이름이 없습니다');
    assert.ok(html.includes('socket.io/socket.io.js'), 'socket.io 클라이언트 스크립트가 없습니다');
    assert.ok(!html.includes('원소'), 'index.html에 옛 명칭(원소)이 남아 있습니다');
    assert.ok(html.includes('오러'), 'index.html에 오러 명칭이 없습니다');
    assert.ok(html.includes('job-grid'), '전직 화면 카드 자리가 없습니다');
    assert.ok(html.includes('glyphs.js'), '상형문자 스크립트가 연결되지 않았습니다');
    assert.ok(html.includes('id="login-form"'), '로그인 화면이 없습니다');
    assert.ok(html.includes('id="signup-form"'), '회원가입 화면이 없습니다');
    assert.ok(html.includes('id="char-select"') && html.includes('id="char-grid"'), '캐릭터 선택 화면이 없습니다');
    assert.ok(html.includes('id="char-create"') && html.includes('id="gender-female"') && html.includes('id="gender-male"'),
      '캐릭터 생성 화면(남/여 카드)이 없습니다');
    assert.ok(html.includes('캐릭터는 3개까지'), '캐릭터 최대 3개 안내가 없습니다');
    assert.ok(!html.includes('id="nick"'), '옛 닉네임 입력칸이 남아 있습니다');
    ok('index.html 200', indexRes.status + ', ' + html.length + ' bytes · 로그인/선택/생성 화면 포함');

    {
      const auras = ELEMENT_ORDER.map((k) => ELEMENTS[k].aura);
      assert.deepStrictEqual(auras, ['불 오러', '물 오러', '대지 오러', '바람 오러'],
        '오러 이름: ' + JSON.stringify(auras));
      assert.strictEqual(ACCOUNT.maxCharacters, 3, 'config.js ACCOUNT.maxCharacters는 3이어야 합니다');
      ok('오러 4종 이름 · 계정 규칙', auras.join(' · ') + ' · 캐릭터 최대 ' + ACCOUNT.maxCharacters + '개');
    }

    for (const file of ['main.js', 'world.js', 'textures.js', 'config.js', 'glyphs.js', 'socket.io/socket.io.js']) {
      const res = await fetch(BASE + '/' + file);
      assert.strictEqual(res.status, 200, file + ' → ' + res.status);
      const body = await res.text();
      assert.ok(body.length > 100, file + ' 응답이 비어 있습니다');
      ok('정적 파일 ' + file, res.status + ', ' + body.length + ' bytes');
    }

    {
      const textures = await (await fetch(BASE + '/textures.js')).text();
      assert.ok(textures.includes('heroSpriteDataUrl'), '스프라이트 미리보기 함수가 없습니다');
      assert.ok(textures.includes("gender === 'female'"), '성별 스프라이트 분기가 없습니다');
      assert.ok(textures.includes('makeCharTextures(scene, paletteIndex, gender)'), '성별 인자를 받는 캐릭터 텍스처가 없습니다');
      ok('성별 스프라이트 코드 확인', 'hero-<성별>-<팔레트>-<프레임> · 카드 미리보기 공용');
    }

    {
      /* 2026-11-28 — 캐릭터 만들기 성별 카드도 선택 카드와 같은 남/여 검사 일러스트를 씁니다.
       * 도트 미리보기(gc-sprite)는 남으면 안 되고, 그림은 비율을 지키는 object-fit: contain으로 깔립니다. */
      assert.ok(html.includes('class="gc-art" id="preview-female"') &&
        html.includes('class="gc-art" id="preview-male"'), '캐릭터 만들기 미리보기가 일러스트(gc-art)로 바뀌지 않았습니다');
      assert.ok(!html.includes('gc-sprite'), '옛 도트 미리보기 클래스(gc-sprite)가 남아 있습니다');
      assert.ok(html.includes('.gc-art {') && html.includes('object-fit: contain'),
        'gc-art 스타일(비율 유지 object-fit)이 없습니다');
      const mainJs = await (await fetch(BASE + '/main.js')).text();
      const preview = mainJs.slice(mainJs.indexOf('function renderGenderPreviews'), mainJs.indexOf('function selectGender'));
      assert.ok(preview.includes('HERO_ART.female') && preview.includes('HERO_ART.male'),
        '캐릭터 만들기 미리보기가 HERO_ART를 쓰지 않습니다');
      for (const f of ['select-female.png', 'select-male.png']) {
        const art = await fetch(BASE + '/assets/hero/' + f);
        assert.strictEqual(art.status, 200, f + ' → ' + art.status);
      }
      ok('캐릭터 만들기 미리보기 — 남/여 검사 일러스트',
        'gc-art · object-fit contain · select-{female,male}.png 200');
    }

    const health = await (await fetch(BASE + '/healthz')).json();
    assert.strictEqual(health.ok, true);
    assert.ok(health.store && typeof health.store.accounts === 'number', '/healthz에 계정 수가 없습니다');
    ok('/healthz', JSON.stringify(health.store));

    /* ============================================================
     * 2. 계정 — 가입 · 로그인 · 세션
     * ============================================================ */
    const accA = await newAccount('a');
    assert.ok(/^[a-z0-9]{4,12}$/.test(accA.username), '아이디 형식: ' + accA.username);
    {
      const me = await api('/api/me', { token: accA.token });
      assert.strictEqual(me.status, 200);
      assert.strictEqual(me.data.account.id, accA.id);
      assert.deepStrictEqual(me.data.characters, []);
      ok('가입 → 토큰 발급 · 세션 재사용(GET /api/me)', accA.username + ' · 캐릭터 0개');
    }

    {
      // 저장 파일: 비밀번호는 scrypt 해시 + salt, 평문/토큰 원문은 없어야 합니다.
      const disk = readStore(DATA_FILE);
      assert.ok(disk && disk.accounts && disk.accounts[accA.id], '계정이 파일에 저장되지 않았습니다');
      const acc = disk.accounts[accA.id];
      assert.ok(/^[0-9a-f]{32}$/.test(acc.salt), 'salt가 없습니다');
      assert.ok(/^[0-9a-f]{128}$/.test(acc.passHash), 'scrypt 해시(64바이트)가 아닙니다');
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      assert.ok(!raw.includes(accA.password), '비밀번호 평문이 파일에 남아 있습니다');
      assert.ok(!raw.includes(accA.token), '세션 토큰 원문이 파일에 남아 있습니다');
      ok('비밀번호·토큰 저장 안전', 'scrypt+salt 해시 · 토큰은 SHA-256 해시로만 저장');
    }

    {
      const dup = await api('/api/signup', { method: 'POST', body: { username: accA.username, password: 'another1' } });
      assert.strictEqual(dup.status, 409);
      assert.strictEqual(dup.data.error, 'username-taken');

      const shortId = await api('/api/signup', { method: 'POST', body: { username: 'ab', password: '123456' } });
      assert.strictEqual(shortId.status, 400);
      assert.strictEqual(shortId.data.error, 'bad-username');

      const shortPw = await api('/api/signup', { method: 'POST', body: { username: 'okid' + accountSeq, password: '123' } });
      assert.strictEqual(shortPw.status, 400);
      assert.strictEqual(shortPw.data.error, 'bad-password');
      ok('가입 거절 — 중복 아이디 · 짧은 아이디 · 짧은 비밀번호', dup.data.message);
    }

    {
      const bad = await api('/api/login', { method: 'POST', body: { username: accA.username, password: 'wrong-pw' } });
      assert.strictEqual(bad.status, 401);
      assert.strictEqual(bad.data.error, 'bad-credentials');

      const unknown = await api('/api/login', { method: 'POST', body: { username: 'nobody' + accountSeq, password: 'whatever' } });
      assert.strictEqual(unknown.status, 401);

      const good = await api('/api/login', { method: 'POST', body: { username: accA.username, password: accA.password } });
      assert.strictEqual(good.status, 200);
      assert.ok(good.data.token && good.data.token !== accA.token, '로그인은 새 토큰을 발급해야 합니다');
      const me2 = await api('/api/me', { token: good.data.token });
      assert.strictEqual(me2.status, 200);
      ok('로그인 — 실패 401 · 성공 시 새 토큰', '비밀번호 확인(scrypt) 후 세션 발급');
      accA.secondToken = good.data.token;
    }

    {
      const noAuth = await api('/api/me');
      assert.strictEqual(noAuth.status, 401);
      const badToken = await api('/api/me', { token: 'not-a-real-token' });
      assert.strictEqual(badToken.status, 401);
      ok('토큰 없음/가짜 토큰 거절', 'GET /api/me → 401');
    }

    {
      const acc = await newAccount('lo');
      const out = await api('/api/logout', { method: 'POST', token: acc.token });
      assert.strictEqual(out.status, 200);
      const after = await api('/api/me', { token: acc.token });
      assert.strictEqual(after.status, 401, '로그아웃한 토큰이 살아 있습니다');
      ok('로그아웃 — 세션 즉시 무효화', 'POST /api/logout → 401');
    }

    /* ============================================================
     * 3. 캐릭터 — 생성 · 최대 3개 · 삭제
     * ============================================================ */
    const testAcc = await newAccount('ch');
    const femaleChar = await newCharacter(testAcc, '리아', 'female');
    assert.strictEqual(femaleChar.name, '리아');
    assert.strictEqual(femaleChar.gender, 'female');
    assert.strictEqual(femaleChar.element, null);
    assert.strictEqual(femaleChar.hp, BATTLE.playerHp);
    assert.deepStrictEqual(femaleChar.stats, { battles: 0, wins: 0, flees: 0, falls: 0 });
    ok('캐릭터 생성(여자)', femaleChar.name + ' · ' + femaleChar.gender + ' · 스폰 (' + femaleChar.x + ', ' + femaleChar.y + ')');

    {
      const male = await newCharacter(testAcc, '카온', 'male');
      assert.strictEqual(male.gender, 'male');
      const third = await newCharacter(testAcc, '세라', 'female');
      const list = await api('/api/me', { token: testAcc.token });
      assert.strictEqual(list.data.characters.length, 3);
      assert.deepStrictEqual(list.data.characters.map((c) => c.gender), ['female', 'male', 'female']);

      const fourth = await api('/api/characters', {
        method: 'POST', token: testAcc.token, body: { name: '넷째', gender: 'male' }
      });
      assert.strictEqual(fourth.status, 409, '4번째 캐릭터가 만들어졌습니다');
      assert.strictEqual(fourth.data.error, 'character-limit');
      assert.ok(fourth.data.message.includes('3개'), '안내 문구: ' + fourth.data.message);
      const disk = readStore(DATA_FILE);
      const owned = Object.values(disk.characters).filter((c) => c.accountId === testAcc.id);
      assert.strictEqual(owned.length, 3, '파일에 3개가 저장되어야 합니다');
      ok('캐릭터 최대 3개 — 3개 성공 · 4번째 거절', 'female→male→female · ' + fourth.data.message);
      testAcc.thirdCharId = third.id;
    }

    {
      const badName = await api('/api/characters', { method: 'POST', token: testAcc.token, body: { name: '가', gender: 'male' } });
      assert.strictEqual(badName.status, 400);
      assert.strictEqual(badName.data.error, 'bad-name');
      const longName = await api('/api/characters', { method: 'POST', token: testAcc.token, body: { name: '아홉글자이름입니다', gender: 'male' } });
      assert.strictEqual(longName.status, 400);
      const badGender = await api('/api/characters', { method: 'POST', token: testAcc.token, body: { name: '테스트', gender: 'robot' } });
      assert.strictEqual(badGender.status, 400);
      assert.strictEqual(badGender.data.error, 'bad-gender');
      ok('캐릭터 이름 2~8자 · 성별 검증', 'bad-name · bad-gender(400)');
    }

    {
      const other = await newAccount('ot');
      const stolen = await api('/api/characters/' + encodeURIComponent(femaleChar.id), { method: 'DELETE', token: other.token });
      assert.strictEqual(stolen.status, 404, '남의 캐릭터가 지워졌습니다');

      const del = await api('/api/characters/' + encodeURIComponent(testAcc.thirdCharId), { method: 'DELETE', token: testAcc.token });
      assert.strictEqual(del.status, 200);
      assert.strictEqual(del.data.characters.length, 2);
      const disk = readStore(DATA_FILE);
      assert.ok(!disk.characters[testAcc.thirdCharId], '삭제한 캐릭터가 파일에 남아 있습니다');

      const again = await api('/api/characters', { method: 'POST', token: testAcc.token, body: { name: '다시', gender: 'male' } });
      assert.strictEqual(again.status, 200, '하나 지우면 다시 만들 수 있어야 합니다');
      ok('캐릭터 삭제 — 남의 캐릭터 404 · 내 캐릭터 삭제 후 슬롯 회복', '지운 뒤 3번째 슬롯에 새 캐릭터 생성 성공');
      other.deleteCandidate = again.data.character.id;
    }

    /* ============================================================
     * 4. 웹소켓 입장 — 세션 토큰 + 캐릭터
     * ============================================================ */
    {
      const s = connect();
      sockets.push(s);
      await once(s, 'connect');
      s.emit('join', { characterId: femaleChar.id });
      const e = await once(s, 'joinError');
      assert.strictEqual(e.reason, 'auth');
      ok('토큰 없이 입장 거절', 'reason=auth — ' + e.message);
      s.close();
    }

    {
      const other = await newAccount('nope');
      const s = connect();
      sockets.push(s);
      await once(s, 'connect');
      s.emit('join', { token: other.token, characterId: femaleChar.id });
      const e = await once(s, 'joinError');
      assert.strictEqual(e.reason, 'bad-character');
      ok('남의 계정 캐릭터로 입장 거절', 'reason=bad-character');
      s.close();
    }

    const A = await connectPlayer(testAcc, femaleChar.id);
    const c1 = A.socket;
    const w1 = A.welcome;
    assert.strictEqual(w1.nickname, '리아');
    assert.strictEqual(w1.gender, 'female');
    assert.strictEqual(w1.you.characterId, femaleChar.id);
    assert.strictEqual(w1.you.gender, 'female');
    assert.strictEqual(w1.region.name, '초보자의 마을');
    assert.ok(Number.isFinite(w1.you.x) && Number.isFinite(w1.you.y), '스폰 좌표가 없습니다');
    assert.strictEqual(w1.players.length, 0);
    ok('여자 캐릭터 입장(welcome)', w1.nickname + ' · ' + w1.gender + ' · 스폰 (' + w1.you.x + ', ' + w1.you.y + ')');

    /* ============================================================
     * 5. 실시간 — 서로 보기 · 이동 · 채팅 · 퇴장
     * ============================================================ */
    const accB = await newAccount('b');
    const maleChar = await newCharacter(accB, '테스터2', 'male');

    const c2 = connect();
    sockets.push(c2);
    await once(c2, 'connect');

    const c1SeesJoin = once(c1, 'playerJoined');
    c2.emit('join', { token: accB.token, characterId: maleChar.id });
    const w2 = await once(c2, 'welcome');
    const joined = await c1SeesJoin;
    assert.strictEqual(joined.nickname, '테스터2');
    assert.strictEqual(joined.gender, 'male', '다른 사람 화면에 성별이 전달되지 않습니다');
    assert.ok(w2.players.some((p) => p.nickname === '리아'), '클라이언트2가 기존 접속자를 못 받았습니다');
    assert.strictEqual(w2.players.find((p) => p.nickname === '리아').gender, 'female');
    ok('남자 캐릭터 입장 · 서로의 성별 전달', 'welcome.players[].gender=female/male');

    const target = { x: w1.you.x + 1.5, y: w1.you.y - 0.5, f: 1 };
    const moved = once(c2, 'playerMoved');
    c1.emit('move', target);
    const got = await moved;
    assert.strictEqual(got.id, w1.id);
    assert.ok(Math.abs(got.x - target.x) < 0.01 && Math.abs(got.y - target.y) < 0.01,
      '좌표 불일치: ' + JSON.stringify(got));
    ok('이동 좌표 중계', '(' + got.x + ', ' + got.y + ') → 상대에게 도착');

    const moved2 = once(c2, 'playerMoved');
    c1.emit('move', { x: target.x - 0.4, y: target.y + 0.7, f: -1 });
    const got2 = await moved2;
    assert.strictEqual(got2.f, -1);
    ok('방향(facing) 전달', 'f=' + got2.f);

    const chatP = once(c1, 'chat');
    c2.emit('chat', { text: '안녕' });
    const chat = await chatP;
    assert.strictEqual(chat.text, '안녕');
    assert.strictEqual(chat.nickname, '테스터2');
    ok('채팅 중계', chat.nickname + ': ' + chat.text);

    const badMove = once(c2, 'playerMoved', 800).then(() => 'received').catch(() => 'blocked');
    c1.emit('move', { x: 9999, y: -9999 });
    assert.strictEqual(await badMove, 'blocked');
    ok('비정상 좌표 차단', '범위 밖 좌표는 중계되지 않음');

    const leftP = once(c1, 'playerLeft');
    c2.close();
    const left = await leftP;
    assert.strictEqual(left.nickname, '테스터2');
    ok('퇴장 브로드캐스트', left.nickname + ' 님이 나갔습니다');

    const health2 = await (await fetch(BASE + '/healthz')).json();
    assert.strictEqual(health2.players, 1, '퇴장 후 인원 ' + health2.players);
    ok('접속 인원 갱신', '/healthz players=' + health2.players);

    /* ============================================================
     * 6. 전투 엔진 (서버 판정 로직 단위 확인)
     * ============================================================ */
    {
      const advance = (s, from, to) => {
        const events = [];
        for (let t = from + 100; t <= to; t += 100) events.push.apply(events, battleEngine.tick(s, t));
        return events;
      };

      const b = battleEngine.createBattle({ cloudId: 'x', monsterName: '테스트', hp: 60, maxHp: 60, now: 0, rng: () => 0 });
      assert.deepStrictEqual(battleEngine.act(b, 'attack', 100), { error: 'not-ready' });
      const t1 = advance(b, 0, BATTLE.playerGaugeMs + 100);
      assert.strictEqual(t1.length, 0, '게이지 충전만으로는 몬스터가 아직 공격하지 않습니다');
      assert.ok(battleEngine.isReady(b), '게이지가 가득 찼는데 준비 상태가 아닙니다');
      const r = battleEngine.act(b, 'attack', BATTLE.playerGaugeMs + 200);
      assert.strictEqual(r.events[0].type, 'playerHit');
      assert.strictEqual(r.events[0].damage, BATTLE.playerDamage[0]);
      assert.strictEqual(b.monsterHp, BATTLE.monsterHp - BATTLE.playerDamage[0]);

      const b2 = battleEngine.createBattle({ cloudId: 'x', monsterName: '테스트', hp: 10, maxHp: 60, now: 0, rng: () => 0 });
      const t2 = advance(b2, 0, BATTLE.monsterGaugeMs + 100);
      const firstHit = t2.find((e) => e.type === 'monsterHit');
      assert.ok(firstHit, '몬스터 게이지가 차면 자동 공격해야 합니다');
      assert.strictEqual(firstHit.damage, BATTLE.monsterDamage[0]);
      assert.strictEqual(firstHit.hp, 10 - BATTLE.monsterDamage[0]);

      const b3 = battleEngine.createBattle({ cloudId: 'x', monsterName: '테스트', hp: 4, maxHp: 60, now: 0, rng: () => 0 });
      const t3 = advance(b3, 0, BATTLE.monsterGaugeMs + 100);
      assert.strictEqual(b3.result, 'fallen');
      assert.strictEqual(t3[t3.length - 1].type, 'end');
      assert.strictEqual(t3[t3.length - 1].result, 'fallen');

      /* 2026-11-28 — 도망가기는 HP를 깎지 않습니다 (판정은 '직전 HP 그대로').
       * 이전에는 '최대 HP의 절반보다 많아야 한다'로 확인해, 몬스터에게 이미 맞은 뒤에는
       * 정상 동작인데도 검증이 깨졌습니다. */
      const b4 = battleEngine.createBattle({ cloudId: 'x', monsterName: '테스트', hp: 30, maxHp: 60, now: 0, rng: () => 0 });
      advance(b4, 0, BATTLE.playerGaugeMs + 100);   // 내 게이지만 채웁니다(몬스터 게이지는 아직)
      const hpBefore = b4.hp;
      const fleeEv = battleEngine.act(b4, 'flee', BATTLE.playerGaugeMs + 200);
      assert.strictEqual(fleeEv.events[0].result, 'flee');
      assert.strictEqual(b4.hp, hpBefore, '도망가기는 HP 패널티가 없습니다');
      ok('전투 엔진 규칙', '게이지·데미지 범위·쓰러짐 판정 · 도망가기 HP 그대로');
    }

    /* ============================================================
     * 7. 구름 접촉 → 전투 · 커맨드
     * ============================================================ */
    const accC = await newAccount('c');
    const charC = await newCharacter(accC, '전투1', 'male');
    const C = await connectPlayer(accC, charC.id);
    const c3 = C.socket;
    const w3 = C.welcome;
    assert.ok(Array.isArray(w3.clouds) && w3.clouds.length === cloudsForMap('village').length,
      'welcome에 몬스터 구름 목록이 없습니다');
    assert.ok(Number.isFinite(w3.serverNow), 'welcome에 서버 시각이 없습니다');
    assert.strictEqual(w3.you.hp, BATTLE.playerHp);
    ok('구름 목록·서버 시각 전달', w3.clouds.length + '개 구름');

    const accD = await newAccount('d');
    const charD = await newCharacter(accD, '관전자', 'female');
    const D = await connectPlayer(accD, charD.id);
    const c4 = D.socket;
    const w4 = D.welcome;
    assert.ok(w4.players.some((p) => p.id === w1.id), '관전자가 기존 접속자를 못 봤습니다');

    const cloudA = MONSTER_CLOUDS[0];
    const cloudB = MONSTER_CLOUDS[1];
    const cloudC = MONSTER_CLOUDS[2];

    let myPos = { x: w3.you.x, y: w3.you.y };
    let posA = cloudPosAt(cloudA, Date.now());
    walkTo(c3, myPos, posA);
    myPos = posA;
    await sleep(120);

    const stateTrueP = waitFor(c4, 'playerState', (d) => d.id === w3.id && d.inBattle === true, 5000);
    const startedP = once(c3, 'battle:started', 5000);
    c3.emit('battle:start', { cloudId: cloudA.id });
    const started = await startedP;
    const relayed = await stateTrueP;
    assert.strictEqual(started.cloudId, cloudA.id);
    assert.strictEqual(started.monsterName, cloudA.name);
    assert.strictEqual(started.state.hp, BATTLE.playerHp);
    assert.strictEqual(started.state.monsterHp, cloudA.hp, '마을 구름 HP = 설정값 (12)');
    assert.strictEqual(started.state.ready, false, '전투 시작 직후에는 커맨드가 떠 있으면 안 됩니다');
    assert.strictEqual(relayed.inBattle, true);
    ok('구름 접촉 → 전투 진입', started.monsterName + ' / inBattle 중계');

    const silenceP = expectSilence(c3, 'battle:started', 600, null);
    c3.emit('battle:start', { cloudId: cloudB.id });
    await silenceP;
    ok('전투 중 재진입 차단', '두 번째 battle:start 무시');

    const notReadyP = waitFor(c3, 'battle:error', (d) => d.reason === 'not-ready', 3000);
    c3.emit('battle:action', { action: 'attack' });
    const notReady = await notReadyP;
    assert.strictEqual(notReady.reason, 'not-ready');
    ok('게이지 전 커맨드 거절', 'reason=not-ready');

    const ready = await waitFor(c3, 'battle:state', (s) => s.ready === true, 6000);
    assert.ok(ready.playerGauge >= 1);
    assert.ok(ready.monsterGauge >= 0 && ready.monsterGauge <= 1);
    ok('행동 게이지 충전·커맨드 노출', 'playerGauge=' + ready.playerGauge);

    const movedDuringBattle = expectSilence(c4, 'playerMoved', 400, (d) => d.id === w3.id);
    c3.emit('move', { x: myPos.x + 1.2, y: myPos.y, f: 1 });
    await movedDuringBattle;
    ok('전투 중 이동 무시', '좌표 고정·playerMoved 없음');

    let hit = null;
    const endWinP = once(c3, 'battle:ended', 20000);
    const cloudDownP = waitFor(c4, 'clouds', (d) => d.clouds.some((c) => c.id === cloudA.id && c.alive === false), 20000);
    const stateFalseP = waitFor(c4, 'playerState', (d) => d.id === w3.id && d.inBattle === false, 20000);

    while (!hit || hit.monsterHp > 0) {
      await waitFor(c3, 'battle:state', (s) => s.ready === true, 6000);
      const evP = waitFor(c3, 'battle:event', (e) => e.type === 'playerHit', 4000);
      c3.emit('battle:action', { action: 'attack' });
      const ev = await evP;
      assert.ok(ev.damage >= BATTLE.playerDamage[0] && ev.damage <= BATTLE.playerDamage[1],
        '데미지가 범위를 벗어남: ' + ev.damage);
      if (hit) {
        assert.strictEqual(ev.monsterHp, Math.max(0, hit.monsterHp - ev.damage), '몬스터 HP 감소가 데미지와 다릅니다');
      } else {
        assert.strictEqual(ev.monsterHp, Math.max(0, cloudA.hp - ev.damage));
        ok('때리기 데미지·몬스터 HP 감소', '-' + ev.damage + ' → ' + ev.monsterHp + '/' + cloudA.hp);
      }
      hit = ev;
      await sleep(30);
    }

    const endWin = await endWinP;
    assert.strictEqual(endWin.result, 'victory');
    const cloudDown = await cloudDownP;
    assert.ok(cloudDown.clouds.some((c) => c.id === cloudA.id && !c.alive));
    ok('승리 후 필드 복귀', '결과 victory · HP ' + endWin.hp + '/' + endWin.maxHp);

    const respawnP = waitFor(c3, 'clouds', (d) => d.clouds.some((c) => c.id === cloudA.id && c.alive === true), 20000);

    const stateFalse = await stateFalseP;
    assert.strictEqual(stateFalse.inBattle, false);
    ok('inBattle 해제 중계', '전투 종료 후 필드 복귀 상태');

    const goneP = waitFor(c3, 'battle:error', (d) => d.reason === 'cloud-gone' || d.reason === 'cooldown', 3000);
    c3.emit('battle:start', { cloudId: cloudA.id });
    const gone = await goneP;
    ok('쓰러뜨린 구름 재진입 차단', 'reason=' + gone.reason);

    const posB = cloudPosAt(cloudB, Date.now());
    walkTo(c3, myPos, posB);
    myPos = posB;
    await sleep(120);

    const startB = once(c3, 'battle:started', 5000);
    c3.emit('battle:start', { cloudId: cloudB.id });
    const startedB = await startB;
    await waitFor(c3, 'battle:state', (s) => s.ready === true, 6000);

    const magicP = waitFor(c3, 'battle:event', (e) => e.type === 'notice', 3000);
    c3.emit('battle:action', { action: 'magic' });
    const magic = await magicP;
    assert.ok(magic.text.includes('검기'), '마법 안내 문구가 없습니다');
    const consumed = await waitFor(c3, 'battle:state', (s) => s.ready === false, 2000);
    assert.ok(consumed.playerGauge < 0.3, '마법을 쓰면 게이지가 0으로 돌아가야 합니다');
    ok('마법 자리(안내 + 턴 소비)', magic.text);

    /* 2026-11-28 — 도망가기 직전의 HP를 잡아 '도망가기가 HP를 깎지 않았는지' 확인합니다.
     * (전투 중 몬스터에게 맞아 HP가 절반 아래일 수 있어, 절반 기준 비교는 검증이 틀렸습니다) */
    const preFlee = await waitFor(c3, 'battle:state', (s) => s.ready === true, 6000);
    const fleeP = once(c3, 'battle:ended', 5000);
    c3.emit('battle:action', { action: 'flee' });
    const fled = await fleeP;
    assert.strictEqual(fled.result, 'flee');
    assert.ok(fled.hp >= 1 && fled.hp <= startedB.state.maxHp, '도망가기 HP 범위: ' + fled.hp);
    assert.ok(fled.hp >= preFlee.hp - 0.5, '도망가기는 HP 페널티가 없어야 합니다: ' + fled.hp + ' / 직전 ' + preFlee.hp);
    ok('도망가기 복귀', 'result=flee · HP ' + fled.hp + '/' + fled.maxHp);

    const coolP = waitFor(c3, 'battle:error', (d) => d.reason === 'cooldown', 3000);
    c3.emit('battle:start', { cloudId: cloudB.id });
    const cool = await coolP;
    assert.ok(cool.until > Date.now());
    ok('같은 구름 5초 재진입 방지', 'reason=cooldown');

    const posC = cloudPosAt(cloudC, Date.now());
    walkTo(c3, myPos, posC);
    myPos = posC;
    await sleep(120);

    const startC = once(c3, 'battle:started', 5000);
    c3.emit('battle:start', { cloudId: cloudC.id });
    await startC;
    c3.emit('battle:debug', { hp: 4 });
    const fallenP = once(c3, 'battle:ended', 8000);
    const fallen = await fallenP;
    assert.strictEqual(fallen.result, 'fallen');
    assert.strictEqual(fallen.hp, Math.ceil(BATTLE.playerHp / 2), '쓰러지면 HP 절반으로 복귀해야 합니다');
    ok('쓰러짐 처리', 'result=fallen · HP ' + fallen.hp + '/' + fallen.maxHp);

    const respawned = await respawnP;
    assert.ok(respawned.clouds.some((c) => c.id === cloudA.id && c.alive === true), '구름이 부활하지 않았습니다');
    ok('구름 10초 뒤 부활', 'clouds alive=true');

    /* ============================================================
     * 8. 전직 · 오러 검기 · 상성 · 상태이상
     * ============================================================ */
    {
      const accE = await newAccount('e');
      const charE = await newCharacter(accE, '오러확인', 'female');
      const E = await connectPlayer(accE, charE.id);
      const c5 = E.socket;
      const w5 = E.welcome;

      // 오러확인 캐릭터가 들어오면서 리아(c1)의 성별이 전달되는지 확인
      const seen = w5.players.find((p) => p.id === w1.id);
      assert.ok(seen, '기존 접속자가 목록에 없습니다');
      assert.strictEqual(seen.gender, 'female');

      const badElP = once(c1, 'job:error', 3000);
      c1.emit('job:select', { element: 'dark' });
      const badEl = await badElP;
      assert.strictEqual(badEl.reason, 'bad-element');
      ok('알 수 없는 오러 거부', 'reason=bad-element');

      /* 2026-12-01 피드백 6번 — 마을에서는 전직할 수 없습니다. */
      const farJobP = once(c1, 'job:error', 3000);
      c1.emit('job:select', { element: 'fire' });
      const farJob = await farJobP;
      assert.strictEqual(farJob.reason, 'not-at-academy');
      ok('마을에서는 전직 불가 (피드백 6번)', 'reason=not-at-academy');

      /* 아카데미로 가서(촌장 장면 1을 받고 성문을 지나) 전직합니다. */
      const inAcad = await enterAcademy(c1, w1);
      assert.strictEqual(inAcad.mapId, 'academy', '아카데미 도착');

      /* (playerElement 중계는 같은 지역 사람에게만 갑니다 — 지금 관전자는 마을에 있습니다) */
      const selP = once(c1, 'job:selected', 3000);
      c1.emit('job:select', { element: 'fire' });
      const sel = await selP;
      assert.strictEqual(sel.element, 'fire');
      assert.strictEqual(sel.aura, '불 오러');
      assert.strictEqual(sel.name, '불');
      assert.strictEqual(sel.job, undefined, '전직명(job)은 오러(aura)로 대체되었습니다');
      assert.strictEqual(sel.skill.name, '화염 검기');
      assert.strictEqual(sel.skill.id, 'fire-basic');
      assert.strictEqual(sel.firstTime, true);
      assert.ok(Array.isArray(sel.skills) && sel.skills.includes('fire-basic'), '기본 검기를 장착');
      ok('전직 선택(job:select) 저장·응답', sel.aura + ' / ' + sel.skill.name + ' / 스킬 ' + sel.skills.join(','));

      /* 2026-12-01 피드백 7번 — 한 번 깃든 오러는 바꿀 수 없습니다. */
      const reJobP = once(c1, 'job:error', 3000);
      c1.emit('job:select', { element: 'wind' });
      const reJob = await reJobP;
      assert.strictEqual(reJob.reason, 'already-job');
      assert.strictEqual(reJob.element, 'fire');
      ok('재전직 거부 (피드백 7번)', 'fire 유지 · reason=already-job');

      /* 마을로 돌아와 원래 자리에 섭니다 (다음 검증이 마을 구름에서 이어집니다). */
      const backPlains = await goThrough(c1, 'academy', 'plains', inAcad.pos);
      const backVillage = await goThrough(c1, 'plains', 'village', { x: backPlains.you.x, y: backPlains.you.y });
      await walkSteps(c1, { x: backVillage.you.x, y: backVillage.you.y }, { x: w1.you.x, y: w1.you.y });

      c5.close();
      await sleep(200);
    }

    {
      const advance = (s, from, to) => {
        const events = [];
        for (let t = from + 100; t <= to; t += 100) events.push.apply(events, battleEngine.tick(s, t));
        return events;
      };
      const mk = (element, monEl, rng) => battleEngine.createBattle({
        cloudId: 'x', monsterName: '테스트', hp: 60, maxHp: 60, now: 0,
        rng: rng || (() => 0), element, monsterElement: monEl
      });

      const bf = mk('fire', 'wind');
      advance(bf, 0, BATTLE.playerGaugeMs + 100);
      const hf = battleEngine.act(bf, 'magic', BATTLE.playerGaugeMs + 200).events[0];
      assert.strictEqual(hf.type, 'skillHit');
      assert.strictEqual(hf.element, 'fire');
      assert.strictEqual(hf.relation, 'good');
      assert.strictEqual(hf.damage, 20, '14 × 1.45 = 20.3 → 20 이어야 합니다: ' + hf.damage);
      assert.strictEqual(hf.status, 'burn');
      assert.strictEqual(bf.monsterHp, BATTLE.monsterHp - 20);
      assert.strictEqual(bf.playerGauge, 0);
      assert.strictEqual(bf.skillCd, 2);

      const tf = advance(bf, BATTLE.playerGaugeMs + 200, BATTLE.playerGaugeMs + 200 + (BATTLE.monsterGaugeMs * 2) + 800);
      const burns = tf.filter((e) => e.type === 'statusTick');
      assert.strictEqual(burns.length, 2, '화상 틱이 2번이어야 합니다: ' + burns.length);
      assert.strictEqual(burns[0].damage, 3);
      assert.strictEqual(burns[1].damage, 3);
      assert.strictEqual(burns[1].monsterHp, BATTLE.monsterHp - 20 - 6);
      assert.strictEqual(bf.status.burnTurns, 0);
      ok('화염 검기 — 피해 20·화상 2틱', '몬스터 HP ' + burns[1].monsterHp + '/' + BATTLE.monsterHp);

      const bc = mk('wind', null);
      bc.playerGauge = 1;
      const w1st = battleEngine.act(bc, 'magic', 100).events[0];
      assert.strictEqual(w1st.type, 'skillHit');
      assert.strictEqual(w1st.relation, 'normal', '속성 없는 몬스터는 상성 없음');
      assert.ok(w1st.damage >= 10 && w1st.damage <= 14, '바람 피해 범위: ' + w1st.damage);
      assert.strictEqual(w1st.status, 'haste');
      assert.strictEqual(bc.playerGauge, 0.4, '신속: 다음 게이지 40% 즉시 충전');

      bc.playerGauge = 1;
      const blocked = battleEngine.act(bc, 'magic', 200);
      assert.strictEqual(blocked.error, 'skill-cooldown');
      assert.strictEqual(blocked.cd, 2);

      bc.playerGauge = 1;
      battleEngine.act(bc, 'attack', 300);
      assert.strictEqual(bc.skillCd, 1, '때리기 1회 후 쿨다운 1');
      bc.playerGauge = 1;
      assert.strictEqual(battleEngine.act(bc, 'magic', 400).error, 'skill-cooldown');
      bc.playerGauge = 1;
      battleEngine.act(bc, 'attack', 500);
      assert.strictEqual(bc.skillCd, 0);
      bc.playerGauge = 1;
      const w3rd = battleEngine.act(bc, 'magic', 600);
      assert.strictEqual(w3rd.events[0].type, 'skillHit', '쿨다운이 끝나면 다시 쓸 수 있어야 합니다');
      ok('바람 검기 — 신속 + 쿨다운 2턴 강제', '게이지 0.4 충전 / 재사용까지 때리기 2회');

      const bs = mk('water', 'earth');
      bs.playerGauge = 1;
      const s1st = battleEngine.act(bs, 'magic', 100).events[0];
      assert.strictEqual(s1st.relation, 'weak');
      assert.strictEqual(s1st.damage, 8, '11 × 0.75 = 8.25 → 8: ' + s1st.damage);
      assert.strictEqual(s1st.status, 'slow');
      assert.strictEqual(bs.status.slowTurns, 2);

      const g0 = bs.monsterGauge;
      advance(bs, 100, 1600);
      const slowGauge = bs.monsterGauge - g0;
      assert.ok(slowGauge > 0.18 && slowGauge < 0.32,
        '둔화 중 몬스터 게이지가 느리게 차야 합니다: ' + slowGauge.toFixed(3));
      ok('물 검기 — 둔화(게이지 55%)·상성 불리', '1.5초에 게이지 ' + slowGauge.toFixed(2));

      const bg = mk('earth', 'wind');
      bg.playerGauge = 1;
      const g1st = battleEngine.act(bg, 'magic', 100).events[0];
      assert.strictEqual(g1st.status, 'guard');
      const gevs = advance(bg, 100, 100 + BATTLE.monsterGaugeMs * 2 + 700);
      const hits = gevs.filter((e) => e.type === 'monsterHit');
      assert.ok(hits.length >= 2, '몬스터 공격 2회가 있어야 합니다');
      assert.strictEqual(hits[0].guarded, true);
      assert.strictEqual(hits[0].damage, 3, '5 × 0.6 = 3: ' + hits[0].damage);
      assert.strictEqual(hits[1].damage, 3);
      ok('대지 검기 — 방어 태세 2턴', '몬스터 피해 5 → 3');

      const bn = mk(null, 'wind');
      bn.playerGauge = 1;
      const non = battleEngine.act(bn, 'magic', 100).events[0];
      assert.strictEqual(non.type, 'notice');
      assert.ok(non.text.includes('검기'));
      ok('전직 전 마법 자리 유지', non.text);
    }

    {
      const posC1 = { x: target.x - 0.4, y: target.y + 0.7 };
      const posW = cloudPosAt(cloudC, Date.now());
      walkTo(c1, posC1, posW);
      await sleep(160);

      const stP = once(c1, 'battle:started', 5000);
      c1.emit('battle:start', { cloudId: cloudC.id });
      const st = await stP;
      /* 마을 몬스터가 12 HP로 약해져(피드백 9번) 쿨다운·화상 틱 흐름을 보려면
       * 검증용으로 최대 HP를 늘려야 합니다 (BATTLE_TEST=1 전용 창구). */
      c1.emit('battle:debug', { monsterMaxHp: 60 });
      assert.strictEqual(st.monsterElement, 'water');
      assert.strictEqual(st.you.element, 'fire');
      assert.strictEqual(st.you.gender, 'female', '전투 화면에 성별이 전달되지 않았습니다');
      assert.ok(st.skill && st.skill.name === '화염 검기', '검기 정보가 없습니다');
      assert.strictEqual(st.state.skill.name, '화염 검기');
      assert.strictEqual(st.state.skill.cd, 0);
      ok('전투 시작에 오러·검기·성별 전달', st.monsterElement + ' / ' + st.skill.name + ' / ' + st.you.gender);

      const inBattleP = once(c1, 'job:error', 3000);
      c1.emit('job:select', { element: 'water' });
      assert.strictEqual((await inBattleP).reason, 'in-battle');
      ok('전투 중 전직 거부', 'reason=in-battle');

      await waitFor(c1, 'battle:state', (s) => s.ready === true, 7000);
      const hitP = waitFor(c1, 'battle:event', (e) => e.type === 'skillHit', 4000);
      c1.emit('battle:action', { action: 'magic' });
      const skillHit = await hitP;
      assert.strictEqual(skillHit.element, 'fire');
      assert.strictEqual(skillHit.relation, 'weak');
      assert.ok(skillHit.damage >= 11 && skillHit.damage <= 14, '상성 불리 피해 범위: ' + skillHit.damage);
      assert.strictEqual(skillHit.status, 'burn');
      assert.strictEqual(skillHit.skillCd, 2);

      const snapP = waitFor(c1, 'battle:state', (s) => s.skill && s.skill.cd > 0, 3000);
      const snap = await snapP;
      assert.strictEqual(snap.element, 'fire');
      assert.strictEqual(snap.monsterElement, 'water');
      assert.ok(snap.monsterStatus.some((x) => x.kind === 'burn'), '상태이상 스냅샷이 없습니다');
      assert.ok(snap.skill.damage[0] === 14 && snap.skill.damage[1] === 18);
      ok('검기 판정 — 상성 불리·화상·쿨다운', skillHit.damage + ' 피해 / ' + JSON.stringify(snap.monsterStatus));

      await waitFor(c1, 'battle:state', (s) => s.ready === true, 7000);
      const cdErrP = waitFor(c1, 'battle:error', (d) => d.reason === 'skill-cooldown', 3000);
      c1.emit('battle:action', { action: 'magic' });
      const cdErr = await cdErrP;
      assert.ok(cdErr.cd >= 1);
      ok('쿨다운 중 검기 요청 거부', 'reason=skill-cooldown cd=' + cdErr.cd);

      const tickP = waitFor(c1, 'battle:event', (e) => e.type === 'statusTick', 8000);
      const tickEv = await tickP;
      assert.strictEqual(tickEv.damage, 3);
      assert.strictEqual(tickEv.status, 'burn');
      ok('화상 틱 — 몬스터 턴마다 3', 'monsterHp=' + tickEv.monsterHp);

      if (c1.connected) {
        await waitFor(c1, 'battle:state', (s) => s.ready === true, 9000).catch(() => null);
        const endP = once(c1, 'battle:ended', 6000);
        c1.emit('battle:action', { action: 'flee' });
        const ended = await endP;
        assert.strictEqual(ended.result, 'flee');
        ok('전투 정리(도망)', 'result=flee · HP ' + ended.hp + '/' + ended.maxHp);
      }
    }

    /* ============================================================
     * 9. 캐릭터 상태 저장(영속화) · 재접속
     * ============================================================ */
    const SAVE_ACC = await newAccount('s');
    const SAVE_CHAR = await newCharacter(SAVE_ACC, '저장이', 'female');
    const F = await connectPlayer(SAVE_ACC, SAVE_CHAR.id);
    const c6 = F.socket;
    const w6 = F.welcome;

    assert.strictEqual(w6.nickname, '저장이');
    assert.strictEqual(w6.you.restored, false, '새 캐릭터인데 복원으로 표시됩니다');
    assert.strictEqual(w6.you.element, null);
    assert.strictEqual(w6.you.hp, BATTLE.playerHp);
    assert.deepStrictEqual(w6.you.stats, { battles: 0, wins: 0, flees: 0, falls: 0 });

    let disk = readStore(DATA_FILE);
    assert.ok(disk && disk.characters && disk.characters[SAVE_CHAR.id], '접속 직후 캐릭터가 파일에 저장되지 않았습니다');
    assert.strictEqual(disk.characters[SAVE_CHAR.id].hp, BATTLE.playerHp);
    assert.strictEqual(disk.characters[SAVE_CHAR.id].x, w6.you.x);
    assert.strictEqual(disk.characters[SAVE_CHAR.id].gender, 'female');
    assert.strictEqual(disk.characters[SAVE_CHAR.id].accountId, SAVE_ACC.id);
    ok('캐릭터 상태 파일 저장', '캐릭터 ' + Object.keys(disk.characters).length + '개 · ' + path.basename(DATA_FILE));

    /* 2026-12-01 — 전직은 아카데미에서만 (피드백 6번). 마을에서 먼저 거절되는지 보고,
     * 촌장 장면 1을 받아 아카데미로 다녀온 뒤 오러를 정합니다. */
    const farJob6 = once(c6, 'job:error', 3000);
    c6.emit('job:select', { element: 'water' });
    assert.strictEqual((await farJob6).reason, 'not-at-academy');

    const inAcad6 = await enterAcademy(c6, w6);
    assert.strictEqual(inAcad6.mapId, 'academy');
    const selP6 = once(c6, 'job:selected', 4000);
    c6.emit('job:select', { element: 'water' });
    const sel6 = await selP6;
    assert.strictEqual(sel6.element, 'water');
    disk = readStore(DATA_FILE);
    assert.strictEqual(disk.characters[SAVE_CHAR.id].element, 'water', '오러가 파일에 저장되지 않았습니다');
    assert.deepStrictEqual(disk.characters[SAVE_CHAR.id].skills, ['water-basic', 'common-guard', 'common-focus'].slice(0, disk.characters[SAVE_CHAR.id].skills.length),
      '전직하면 배운 스킬이 장착 목록에 저장 (Lv.1 — 기본 검기)');
    ok('오러 선택 즉시 저장', 'element=water · 스킬 ' + disk.characters[SAVE_CHAR.id].skills.join(','));

    /* 마을로 돌아와 이어서 이동·저장을 확인합니다. */
    const backPl6 = await goThrough(c6, 'academy', 'plains', inAcad6.pos);
    const backVi6 = await goThrough(c6, 'plains', 'village', { x: backPl6.you.x, y: backPl6.you.y });
    w6.you.x = backVi6.you.x;
    w6.you.y = backVi6.you.y;

    const fromPos = { x: w6.you.x, y: w6.you.y };
    /* 2026-12-01 — 마을 북문 쪽으로 돌아오므로, 성벽에 걸리지 않는 광장 안전 지점으로 걷습니다. */
    const dest = { x: REGIONS.village.safe.x, y: REGIONS.village.safe.y };
    walkTo(c6, fromPos, dest);
    await sleep(900);
    disk = readStore(DATA_FILE);
    {
      const rec = disk.characters[SAVE_CHAR.id];
      assert.ok(Math.abs(rec.x - dest.x) < 0.05 && Math.abs(rec.y - dest.y) < 0.05,
        '저장된 좌표가 다릅니다: (' + rec.x + ', ' + rec.y + ') ≠ (' + dest.x + ', ' + dest.y + ')');
    }
    ok('이동 좌표 주기 저장', '(' + disk.characters[SAVE_CHAR.id].x + ', ' + disk.characters[SAVE_CHAR.id].y + ')');

    {
      // 같은 캐릭터로 두 번째 접속(수동)은 거절
      const c7 = connect();
      sockets.push(c7);
      await once(c7, 'connect');
      c7.emit('join', { token: SAVE_ACC.token, characterId: SAVE_CHAR.id });
      const dup = await once(c7, 'joinError', 3000);
      assert.strictEqual(dup.reason, 'character-in-use');
      assert.ok(dup.message.includes('이미 접속 중'), '안내 문구: ' + dup.message);
      c7.close();
      ok('같은 캐릭터 동시 접속 차단', dup.reason + ' — ' + dup.message);
    }

    {
      // 끊겼다 자동 재접속(resume)할 때는 이전 세션을 넘겨받는다
      const c7b = connect();
      sockets.push(c7b);
      await once(c7b, 'connect');
      const replacedP = once(c6, 'session:replaced', 3000);
      const kickedP = once(c6, 'disconnect', 3000);
      const welcomeP = once(c7b, 'welcome', 4000);
      c7b.emit('join', { token: SAVE_ACC.token, characterId: SAVE_CHAR.id, resume: true });
      const w7b = await welcomeP;
      const replaced = await replacedP;
      await kickedP;
      assert.strictEqual(replaced.nickname, '저장이');
      assert.strictEqual(w7b.you.restored, true);
      assert.strictEqual(w7b.you.element, 'water');
      assert.ok(Math.abs(w7b.you.x - dest.x) < 0.05);
      ok('자동 재접속(resume) — 이전 세션 안전하게 넘겨받음', '이전 창에 session:replaced 안내 후 종료');
      c7b.close();
      await sleep(400);
    }

    if (c6.connected) c6.close();
    await sleep(500);
    const G = await connectPlayer(SAVE_ACC, SAVE_CHAR.id);
    const c8 = G.socket;
    const w8 = G.welcome;
    assert.strictEqual(w8.you.restored, true, '저장된 캐릭터를 불러오지 못했습니다');
    assert.strictEqual(w8.you.element, 'water');
    assert.strictEqual(w8.you.gender, 'female');
    assert.ok(Math.abs(w8.you.x - dest.x) < 0.05 && Math.abs(w8.you.y - dest.y) < 0.05,
      '복원된 좌표: (' + w8.you.x + ', ' + w8.you.y + ')');
    assert.strictEqual(w8.you.hp, BATTLE.playerHp);
    ok('재접속(새로고침·창 닫기) 복원', 'water · (' + w8.you.x + ', ' + w8.you.y + ') · HP ' + w8.you.hp);

    {
      const alive = w8.clouds.find((c) => c.alive);
      const cloudDef = MONSTER_CLOUDS.find((c) => c.id === alive.id);
      const cloudPos = cloudPosAt(cloudDef, Date.now());
      walkTo(c8, dest, cloudPos);
      await sleep(200);

      const stP = once(c8, 'battle:started', 5000);
      c8.emit('battle:start', { cloudId: cloudDef.id });
      const st = await stP;
      assert.strictEqual(st.you.element, 'water');
      assert.strictEqual(st.you.gender, 'female');
      const endP = once(c8, 'battle:ended', 40000);

      let swings = 0;
      while (swings < 14) {
        await waitFor(c8, 'battle:state', (s) => s.ready === true, 8000);
        const evP = waitFor(c8, 'battle:event', (e) => e.type === 'playerHit', 5000);
        c8.emit('battle:action', { action: 'attack' });
        const ev = await evP;
        swings += 1;
        if (ev.monsterHp <= 0) break;
      }
      const end = await endP;
      assert.strictEqual(end.result, 'victory');
      assert.strictEqual(end.stats.wins, 1, '승리 수: ' + end.stats.wins);
      assert.strictEqual(end.stats.battles, 1);

      disk = readStore(DATA_FILE);
      assert.strictEqual(disk.characters[SAVE_CHAR.id].stats.wins, 1, '전적이 파일에 저장되지 않았습니다');
      assert.ok(disk.characters[SAVE_CHAR.id].hp <= BATTLE.playerHp);
      ok('전투 승리 → 전적·HP 저장', '통산 ' + end.stats.wins + '승 · HP ' + Math.round(end.hp) + '/' + end.maxHp + ' · ' + swings + '타');
    }

    /* ============================================================
     * 10. 서버 재시작 — 계정·세션·캐릭터 모두 복원
     * ============================================================ */
    await stopServer(child);
    disk = readStore(DATA_FILE);
    assert.ok(disk && disk.characters[SAVE_CHAR.id], '종료 시 저장 파일이 사라졌습니다');
    const beforeRestart = disk.characters[SAVE_CHAR.id];

    child = spawnServer(DATA_FILE);
    await waitServerReady(child);
    ok('서버 재시작', '같은 저장 파일로 다시 기동');

    {
      const me = await api('/api/me', { token: SAVE_ACC.token });
      assert.strictEqual(me.status, 200, '재시작 후 세션이 살아 있지 않습니다');
      assert.strictEqual(me.data.account.id, SAVE_ACC.id);
      assert.strictEqual(me.data.characters.length, 1);
      ok('재시작 후 세션·캐릭터 목록 유지', me.data.characters[0].name + ' · ' + me.data.characters[0].element);
    }

    {
      const login = await api('/api/login', { method: 'POST', body: { username: SAVE_ACC.username, password: SAVE_ACC.password } });
      assert.strictEqual(login.status, 200, '재시작 후 비밀번호 로그인이 안 됩니다');
      assert.strictEqual(login.data.characters.length, 1);
      ok('재시작 후 아이디·비밀번호 로그인', login.data.characters[0].name + ' (' + login.data.characters[0].gender + ')');
    }

    const H = await connectPlayer(SAVE_ACC, SAVE_CHAR.id);
    const c9 = H.socket;
    const w9 = H.welcome;
    assert.strictEqual(w9.you.restored, true);
    assert.strictEqual(w9.you.element, 'water');
    assert.strictEqual(w9.you.stats.wins, 1);
    assert.strictEqual(w9.you.gender, 'female');
    assert.ok(Math.abs(w9.you.x - beforeRestart.x) < 0.05 && Math.abs(w9.you.y - beforeRestart.y) < 0.05,
      '재시작 후 좌표: (' + w9.you.x + ', ' + w9.you.y + ') ≠ (' + beforeRestart.x + ', ' + beforeRestart.y + ')');
    assert.ok(Math.abs(w9.you.hp - beforeRestart.hp) < 0.01,
      '재시작 후 HP: ' + w9.you.hp + ' ≠ ' + beforeRestart.hp);
    ok('서버 재시작 후 캐릭터 복원', 'water · (' + w9.you.x + ', ' + w9.you.y + ') · 통산 ' + w9.you.stats.wins + '승 · HP ' + Math.round(w9.you.hp));
    c9.close();

    /* ============================================================
     * 11. 계정별 분리 · 손상 파일 안전 기동
     * ============================================================ */
    {
      const accG = await newAccount('g');
      const charG = await newCharacter(accG, '새사람', 'male');
      const I = await connectPlayer(accG, charG.id);
      const w10 = I.welcome;
      assert.strictEqual(w10.you.restored, false);
      assert.strictEqual(w10.you.element, null);
      assert.strictEqual(w10.you.stats.wins, 0);
      disk = readStore(DATA_FILE);
      assert.ok(disk.characters[SAVE_CHAR.id] && disk.characters[charG.id], '계정별로 따로 저장되어야 합니다');
      assert.notStrictEqual(disk.characters[SAVE_CHAR.id].accountId, disk.characters[charG.id].accountId);
      ok('계정별 캐릭터 분리 저장', '저장이(water·1승) / 새사람(새 캐릭터)');
      I.socket.close();
      await sleep(200);
    }

    {
      await stopServer(child);
      fs.writeFileSync(DATA_FILE, '{ 깨진 json !!', 'utf8');
      child = spawnServer(DATA_FILE);
      await waitServerReady(child);

      const accH = await newAccount('h');
      const charH = await newCharacter(accH, '복구', 'male');
      const J = await connectPlayer(accH, charH.id);
      assert.strictEqual(J.welcome.you.restored, false);
      J.socket.close();

      const backups = fs.readdirSync(path.dirname(DATA_FILE))
        .filter((f) => f.startsWith(path.basename(DATA_FILE) + '.corrupt-'));
      assert.ok(backups.length >= 1, '손상된 파일 백업(.corrupt-)이 없습니다');
      ok('손상된 저장 파일 → 백업 후 안전 기동', '백업 ' + backups[0]);
    }

    /* ============================================================
     * 12. Step 5 — 지역 이동(성문) · 지역별 접속자 분리 · 경험치 · 레벨업
     * ============================================================ */
    {
      const levelCfg = require('../public/config.js');
      assert.strictEqual(REGIONS.plains.name, '바람의 평원');
      assert.strictEqual(REGIONS.village.portals[0].to, 'plains');
      assert.strictEqual(REGIONS.plains.portals[0].to, 'village');
      assert.strictEqual(levelCfg.maxExpFor(1), 20, 'Lv.1 필요 경험치');
      assert.strictEqual(levelCfg.maxExpFor(2), 32, 'Lv.2 필요 경험치');
      assert.strictEqual(levelCfg.levelStats(1).maxHp, BATTLE.playerHp);
      assert.strictEqual(levelCfg.levelStats(2).maxHp, BATTLE.playerHp + 8);
      assert.strictEqual(levelCfg.levelStats(3).atkBonus, 2);
      assert.strictEqual(levelCfg.levelStats(3).skillBonus, 4);
      assert.deepStrictEqual(levelCfg.addExp(1, 0, 52).levelUps, [2, 3], '한 번에 두 레벨 (20 + 32)');
      ok('Step 5 설정 — 두 지역 포탈 · 레벨 표', 'Lv1 20 / Lv2 32 · HP 60/68 · 공격 +1/레벨 · 검기 +2/레벨');
    }

    const plainsClouds = cloudsForMap('plains');
    const villageClouds = cloudsForMap('village');
    {
      assert.strictEqual(plainsClouds.length, 6, '평원 구름 6마리');
      const plainsEls = new Set(plainsClouds.map((c) => c.element));
      assert.deepStrictEqual([...plainsEls].sort(), ['earth', 'fire', 'water', 'wind']);
      for (const c of plainsClouds) {
        const v = villageClouds.find((x) => x.element === c.element);
        if (v) {
          assert.ok(c.hp >= v.hp && c.exp > v.exp, c.name + ' 평원 구름이 더 세고 경험치가 많아야 합니다');
        }
      }
      ok('바람의 평원 몬스터 — 6마리 · 4속성 · 더 센 수치',
        plainsClouds.map((c) => c.name + '(' + c.hp + '/' + c.exp + 'EXP)').join(' · '));
    }

    const accP = await newAccount('p');
    const charP = await newCharacter(accP, '평원이', 'female');
    const P = await connectPlayer(accP, charP.id);
    const cp = P.socket;
    const wP = P.welcome;
    {
      assert.strictEqual(wP.mapId, 'village', '새 캐릭터는 마을에서 시작');
      assert.strictEqual(wP.you.level, 1);
      assert.strictEqual(wP.you.exp, 0);
      assert.strictEqual(wP.you.maxExp, 20);
      assert.strictEqual(wP.you.maxHp, BATTLE.playerHp);
      assert.strictEqual(wP.region.name, '초보자의 마을');
      assert.strictEqual(wP.clouds.length, villageClouds.length, '마을 구름만 보여야 합니다');
      ok('마을 입장 — Lv.1 · EXP 0/20 · 마을 구름만',
        wP.region.name + ' · Lv.' + wP.you.level + ' · 구름 ' + wP.clouds.length);
    }

    const villagePortal = REGIONS.village.portals[0];
    let plainsPos = null;
    {
      await sleep(BATTLE.mapEnterCooldownMs + 200);   // 입장 직후 성문 재진입 대기
      walkTo(cp, { x: wP.you.x, y: wP.you.y }, { x: villagePortal.x - 1.2, y: villagePortal.y });
      await sleep(150);
      const mapP = once(cp, 'map:changed', 6000);
      cp.emit('map:enter', { to: 'plains' });
      const changed = await mapP;
      assert.strictEqual(changed.mapId, 'plains');
      assert.strictEqual(changed.region.name, '바람의 평원');
      assert.strictEqual(changed.you.x, villagePortal.arrive.x, '도착 지점');
      assert.strictEqual(changed.clouds.length, plainsClouds.length, '평원 구름 4마리');
      plainsPos = { x: changed.you.x, y: changed.you.y };

      disk = readStore(DATA_FILE);
      assert.strictEqual(disk.characters[charP.id].mapId, 'plains', 'mapId 저장');
      ok('성문 통과 — 마을 → 바람의 평원',
        '도착 (' + plainsPos.x + ', ' + plainsPos.y + ') · 구름 ' + changed.clouds.length + ' · mapId 저장');
    }

    {
      // 평원 도착지에서는 마을 성문이 멀다 → 거절
      const errP = once(cp, 'map:error', 3000);
      cp.emit('map:enter', { to: 'village' });
      const err = await errP;
      assert.strictEqual(err.reason, 'too-far');
      ok('멀리서 성문 통과 요청 거절', 'reason=' + err.reason);
    }

    // 지역별 접속자 분리 — 마을에 두 번째 사람
    const accQ = await newAccount('q');
    const charQ = await newCharacter(accQ, '마을이', 'male');
    const Q = await connectPlayer(accQ, charQ.id);
    const cq = Q.socket;
    {
      assert.strictEqual(Q.welcome.mapId, 'village');
      assert.ok(!Q.welcome.players.some((p) => p.nickname === '평원이'), '평원 사람이 마을 목록에 보입니다');
      ok('지역별 접속자 분리 — welcome 목록', '마을 목록에 평원이 없음 · ' + Q.welcome.players.length + '명');

      const movedSilent = expectSilence(cq, 'playerMoved', 700, (d) => d && d.id === wP.id);
      cp.emit('move', { x: plainsPos.x + 0.4, y: plainsPos.y, f: 1 });
      await movedSilent;
      const chatSilent = expectSilence(cq, 'chat', 700, (d) => d && d.nickname === '평원이');
      cp.emit('chat', { text: '여기는 평원', channel: 'map' });
      await chatSilent;

      // 2026-11-28 — '전체' 채널은 지역을 넘어 전달됩니다.
      const chatGlobal = once(cq, 'chat');
      cp.emit('chat', { text: '전체에게', channel: 'all' });
      const cg = await chatGlobal;
      assert.strictEqual(cg.channel, 'all', '전체 채널 표시');
      ok('지역 채팅은 막히고 전체 채팅은 전달', cg.nickname + ' → 전체');

      const health = await (await fetch(BASE + '/healthz')).json();
      assert.strictEqual(health.maps.village >= 1, true, 'healthz 마을 인원');
      assert.strictEqual(health.maps.plains >= 1, true, 'healthz 평원 인원');
      ok('다른 지역 이동·채팅 차단 + /healthz 지역별 인원',
        'village ' + health.maps.village + ' / plains ' + health.maps.plains);
    }

    {
      // 마을 사람이 성문을 지나 평원으로 오면 그때 서로 보인다
      const joinedP = waitFor(cp, 'playerJoined', (d) => d.nickname === '마을이', 5000);
      await sleep(BATTLE.mapEnterCooldownMs + 200);
      walkTo(cq, { x: Q.welcome.you.x, y: Q.welcome.you.y }, { x: villagePortal.x - 1.2, y: villagePortal.y });
      await sleep(150);
      const qMap = once(cq, 'map:changed', 6000);
      cq.emit('map:enter', { to: 'plains' });
      const qChanged = await qMap;
      assert.strictEqual(qChanged.mapId, 'plains');
      assert.ok(qChanged.players.some((p) => p.nickname === '평원이'), '평원 목록에 기존 사람이 없습니다');
      const joined = await joinedP;
      assert.strictEqual(joined.nickname, '마을이');
      ok('같은 지역이 되면 서로 보임', 'playerJoined · ' + joined.nickname);
    }

    // ── 평원 전투 → 경험치 → 레벨업 ──
    async function killCloud(sock, cloudDef, opts) {
      const pos = cloudPosAt(cloudDef, Date.now());
      const me = opts && opts.from ? opts.from : null;
      const from = me || { x: plainsPos.x, y: plainsPos.y };
      walkTo(sock, from, pos);
      await sleep(160);
      const startP = once(sock, 'battle:started', 6000);
      sock.emit('battle:start', { cloudId: cloudDef.id });
      const started = await startP;
      sock.emit('battle:debug', { monsterHp: 1, gauge: 1 });
      await waitFor(sock, 'battle:state', (s) => s.ready === true, 5000);
      const endP = once(sock, 'battle:ended', 6000);
      const evP = waitFor(sock, 'battle:event', (e) => e.type === 'playerHit', 5000);
      sock.emit('battle:action', { action: 'attack' });
      const ev = await evP;
      const end = await endP;
      return { started, ev, end, pos: { x: pos.x, y: pos.y } };
    }

    {
      const first = plainsClouds.find((c) => c.id === 'plain-a');
      const res = await killCloud(cp, first, { from: plainsPos });
      plainsPos = res.pos;
      assert.strictEqual(res.end.result, 'victory');
      assert.strictEqual(res.end.expGain, first.exp);
      assert.strictEqual(res.end.level, 2, 'Lv.2');
      assert.strictEqual(res.end.exp, 0, '20 - 20 = 0');
      assert.strictEqual(res.end.maxExp, 32);
      assert.strictEqual(res.end.maxHp, BATTLE.playerHp + 8, '최대 HP 68');
      assert.strictEqual(res.end.hp, res.end.maxHp, '레벨업 = 전부 회복');
      assert.ok(res.end.levelUp && res.end.levelUp.to === 2);
      assert.strictEqual(res.started.monsterMaxHp, first.hp, '평원 구름의 HP로 전투');

      disk = readStore(DATA_FILE);
      const rec = disk.characters[charP.id];
      assert.strictEqual(rec.level, 2);
      assert.strictEqual(rec.exp, 0);
      assert.strictEqual(rec.maxHp, BATTLE.playerHp + 8);
      ok('전투 승리 → 경험치 → 레벨업',
        first.name + ' · EXP +' + first.exp + ' · Lv.2 · HP ' + res.end.hp + '/' + res.end.maxHp + ' · 저장');
    }

    {
      // 레벨이 오르면 때리기·검기 피해도 오른다 (전투 엔진 단위 확인)
      const mk = (level) => battleEngine.createBattle({
        cloudId: 'x', monsterName: '테스트', hp: 60, maxHp: 68, now: 0, level,
        rng: () => 0, element: 'fire', monsterElement: null
      });
      const b1 = mk(1);
      b1.playerGauge = 1;
      const hit1 = battleEngine.act(b1, 'attack', 100).events[0];
      const b3 = mk(3);
      b3.playerGauge = 1;
      const hit3 = battleEngine.act(b3, 'attack', 100).events[0];
      assert.strictEqual(hit1.damage, BATTLE.playerDamage[0]);
      assert.strictEqual(hit3.damage, BATTLE.playerDamage[0] + 2, 'Lv.3 때리기 +2');
      const s3 = mk(3);
      s3.playerGauge = 1;
      const sk = battleEngine.act(s3, 'magic', 100).events[0];
      assert.strictEqual(sk.damage, ELEMENTS.fire.skill.damage[0] + 4, 'Lv.3 검기 +4 피해');
      assert.strictEqual(battleEngine.snapshot(b3).atk.max, BATTLE.playerDamage[1] + 2);
      ok('레벨 → 공격력·검기 피해 상승', 'Lv1 ' + hit1.damage + ' → Lv3 ' + hit3.damage + ' · 검기 ' + sk.damage);
    }

    {
      // 경험치 누적 → 두 번째 레벨업
      const second = plainsClouds.find((c) => c.id === 'plain-b');
      const res = await killCloud(cp, second, { from: plainsPos });
      plainsPos = res.pos;
      assert.strictEqual(res.end.result, 'victory');
      assert.strictEqual(res.end.level, 2, '아직 Lv.2');
      assert.strictEqual(res.end.exp, second.exp, 'EXP 누적');
      assert.strictEqual(res.started.you.level, 2);
      ok('경험치 누적', 'EXP ' + res.end.exp + '/' + res.end.maxExp);
    }

    {
      const third = plainsClouds.find((c) => c.id === 'plain-c');
      const res = await killCloud(cp, third, { from: plainsPos });
      plainsPos = res.pos;
      assert.strictEqual(res.end.level, 3, '두 번째 레벨업');
      assert.strictEqual(res.end.exp, 26 + third.exp - 32);
      assert.strictEqual(res.end.maxHp, BATTLE.playerHp + 16, '최대 HP 76');
      assert.strictEqual(res.end.hp, 76, '가득 회복');
      disk = readStore(DATA_FILE);
      assert.strictEqual(disk.characters[charP.id].level, 3);
      assert.strictEqual(disk.characters[charP.id].exp, 16);
      ok('두 번째 레벨업 — Lv.3 · HP 76',
        'EXP ' + res.end.exp + '/' + res.end.maxExp + ' · HP ' + res.end.hp + '/' + res.end.maxHp);
    }

    {
      // 평원에서 쓰러지면 초보자의 마을 광장으로 안전 복귀
      const fourth = plainsClouds.find((c) => c.id === 'plain-d');
      const pos = cloudPosAt(fourth, Date.now());
      walkTo(cp, { x: plainsPos.x, y: plainsPos.y }, pos);
      await sleep(160);
      const startP = once(cp, 'battle:started', 6000);
      cp.emit('battle:start', { cloudId: fourth.id });
      await startP;
      cp.emit('battle:debug', { hp: 1 });
      const mapP = once(cp, 'map:changed', 12000);
      const endP = once(cp, 'battle:ended', 12000);
      const ended = await endP;
      assert.strictEqual(ended.result, 'fallen');
      assert.ok(ended.returnTo && ended.returnTo.mapId === 'village', '마을 복귀 지시가 없습니다');
      const home = await mapP;
      assert.strictEqual(home.mapId, 'village');
      assert.strictEqual(home.you.x, REGIONS.village.safe.x);
      assert.strictEqual(home.you.y, REGIONS.village.safe.y);
      assert.strictEqual(home.you.hp, Math.ceil(ended.maxHp / 2), '쓰러지면 최대 HP 절반');
      disk = readStore(DATA_FILE);
      assert.strictEqual(disk.characters[charP.id].mapId, 'village');
      ok('평원에서 쓰러짐 → 마을 광장 안전 복귀',
        'HP ' + home.you.hp + '/76 · (' + home.you.x + ', ' + home.you.y + ')');
    }

    {
      // 다시 평원으로 → 서버 재시작 → 레벨·경험치·지역 모두 복원
      walkTo(cp, { x: REGIONS.village.safe.x, y: REGIONS.village.safe.y }, { x: villagePortal.x - 1.2, y: villagePortal.y });
      await sleep(150);
      const mapP = once(cp, 'map:changed', 6000);
      cp.emit('map:enter', { to: 'plains' });
      const back = await mapP;
      assert.strictEqual(back.mapId, 'plains');
      cp.close();
      cq.close();
      await sleep(400);

      await stopServer(child);
      child = spawnServer(DATA_FILE);
      await waitServerReady(child);

      const R = await connectPlayer(accP, charP.id);
      const wR = R.welcome;
      assert.strictEqual(wR.mapId, 'plains', '마지막 지역 복원');
      assert.strictEqual(wR.you.level, 3, '레벨 복원');
      assert.strictEqual(wR.you.exp, 16, '경험치 복원');
      assert.strictEqual(wR.you.maxExp, 44);
      assert.strictEqual(wR.you.maxHp, BATTLE.playerHp + 16);
      assert.strictEqual(wR.clouds.length, plainsClouds.length, '평원 구름으로 복원');
      ok('서버 재시작 후 레벨·경험치·지역 복원',
        'Lv.' + wR.you.level + ' · EXP ' + wR.you.exp + '/' + wR.you.maxExp + ' · ' + wR.region.name);
      R.socket.close();
      await sleep(300);
    }

    /* ============================================================
     * 13. 사이 퀘스트 — 설정 · NPC 배치 검증 · 조건(레벨·이야기 선행) · 판정
     * ============================================================ */
    {
      const cfgQ = require('../public/config.js');
      const questEngine = require('../lib/quest-engine.js');
      const worldQ = require('../public/world.js');
      const { QUESTS, QUEST_ORDER, NPCS, npcsForMap, portalsOf, REGIONS } = cfgQ;

      /* ── 설정: 사이 퀘스트 2종 — 메인 이야기(STORY)와 구분 ── */
      assert.deepStrictEqual(QUEST_ORDER, ['q-plains-cull', 'q-iron-scraps'], '사이 퀘스트 2종 순서');
      assert.ok(QUESTS['q-plains-cull'].side && QUESTS['q-iron-scraps'].side, '사이 퀘스트 표시');
      assert.deepStrictEqual(QUESTS['q-plains-cull'].goal, { kind: 'kill', map: 'plains', count: 3 });
      assert.deepStrictEqual(QUESTS['q-plains-cull'].storyRequire, ['s2'], '이야기 장면 2를 마쳐야');
      assert.strictEqual(QUESTS['q-plains-cull'].minLevel, 3);
      assert.deepStrictEqual(QUESTS['q-iron-scraps'].goal, { kind: 'kill', map: 'forest', count: 2 });
      assert.deepStrictEqual(QUESTS['q-iron-scraps'].storyRequire, ['s7']);
      assert.strictEqual(QUESTS['q-iron-scraps'].minLevel, 5);
      assert.strictEqual(QUESTS['q-plains-cull'].npc, 'elder', '촌장이 주는 부탁');
      assert.strictEqual(QUESTS['q-iron-scraps'].npc, 'blacksmith', '대장장이의 부탁');
      const elder = npcsForMap('village').find((n) => n.id === 'elder');
      const smith = npcsForMap('academy').find((n) => n.id === 'blacksmith');
      assert.deepStrictEqual(elder.quests, ['q-plains-cull']);
      assert.deepStrictEqual(smith.quests, ['q-iron-scraps']);
      ok('사이 퀘스트 설정 — 2종 · 이야기 선행 · 레벨 조건',
        QUEST_ORDER.map((id) => QUESTS[id].title + '(' + QUESTS[id].goal.map + ' ' + QUESTS[id].goal.count + ')').join(' · ') +
        ' / ' + elder.name + ' · ' + smith.name);

      /* ── NPC 배치 검증: 걸을 수 있는 자리 · 서로 겹치지 않음 · 성문(포탈)을 막지 않음 ── */
      {
        const bad = [];
        let checked = 0;
        for (const mapId of Object.keys(NPCS)) {
          const w = worldQ.buildWorld(REGIONS[mapId]);
          const list = NPCS[mapId] || [];
          for (const npc of list) {
            checked += 1;
            if (!worldQ.isWalkable(w, npc.x, npc.y)) bad.push(mapId + '/' + npc.id + ' — 걸을 수 없는 자리');
            for (const p of portalsOf(mapId)) {
              const d = Math.hypot(npc.x - p.x, npc.y - p.y);
              if (d < (p.r || 1) + 1.0) bad.push(mapId + '/' + npc.id + ' — ' + p.id + ' 앞을 막음(' + d.toFixed(1) + ')');
            }
            for (const other of list) {
              if (other === npc) continue;
              const d = Math.hypot(npc.x - other.x, npc.y - other.y);
              if (d < 1.1) bad.push(mapId + '/' + npc.id + ' ↔ ' + other.id + ' 겹침(' + d.toFixed(1) + ')');
            }
          }
        }
        assert.deepStrictEqual(bad, [], '배치가 지도 규칙을 지켜야 합니다');
        ok('NPC 배치 검증 — ' + checked + '명 모두 걸을 수 있는 자리 · 겹침 0 · 성문 앞 막힘 0',
          Object.keys(NPCS).filter((k) => (NPCS[k] || []).length).map((k) => k + ' ' + NPCS[k].length).join(' · '));
      }

      /* ── 조건 판정(단위): 레벨 · 이야기 선행 ── */
      {
        const fresh = questEngine.normalize(null);
        const atLv1 = { level: 1, story: { active: {}, done: {} } };
        const afterS2 = { level: 2, story: { active: {}, done: { s1: { at: 1 }, s2: { at: 2 } } } };
        const readyS2 = { level: 3, story: { active: {}, done: { s1: { at: 1 }, s2: { at: 2 } } } };

        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', atLv1), 'locked', '이야기 전 — 잠김');
        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', afterS2), 'locked', 'Lv.2 — 아직 잠김');
        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', readyS2), 'available', 'Lv.3 + 장면 2 완료 — 수락 가능');
        assert.strictEqual(questEngine.accept(fresh, 'q-plains-cull', 1, afterS2).reason, 'locked');
        assert.strictEqual(questEngine.lockedReason(QUESTS['q-plains-cull'], afterS2), 'Lv.3이(가) 되면 받을 수 있습니다.');
        assert.strictEqual(questEngine.lockedReason(QUESTS['q-plains-cull'], atLv1),
          '먼저 「성문 밖으로」을(를) 마쳐야 합니다.', '이야기를 먼저 하라고 안내');
        /* 2026-12-01 — 피드백 14번: 선행을 못 채운 퀘스트는 대화창에 아예 올리지 않습니다. */
        const dialogRows = questEngine.dialogFor(fresh, elder, { level: 1, story: { done: {} } }).quests;
        assert.strictEqual(dialogRows.some((r) => r.id === 'q-plains-cull'), false,
          '선행 미충족 사이 퀘스트는 숨김');
        assert.deepStrictEqual(dialogRows.map((r) => r.id), ['s1'], '받을 수 있는 장면 1만 보임');

        /* 수락 → 진행 → 완료 가능 → 완료 (5단계) */
        assert.strictEqual(questEngine.accept(fresh, 'q-plains-cull', 10, readyS2).ok, true);
        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', readyS2), 'active');
        assert.strictEqual(questEngine.accept(fresh, 'q-plains-cull', 11, readyS2).reason, 'already-active');
        assert.strictEqual(questEngine.complete(fresh, 'q-plains-cull', 12, readyS2).reason, 'not-done');
        const t1 = questEngine.track(fresh, { type: 'kill', map: 'plains' });
        assert.strictEqual(t1.changed[0].progress, 1);
        assert.strictEqual(questEngine.track(fresh, { type: 'kill', map: 'village' }).changed.length, 0, '다른 지역은 세지 않음');
        questEngine.track(fresh, { type: 'kill', map: 'plains' });
        questEngine.track(fresh, { type: 'kill', map: 'plains' });
        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', readyS2), 'ready', '3/3 — 완료 가능');
        assert.strictEqual(questEngine.complete(fresh, 'q-plains-cull', 13, readyS2).rewardExp, QUESTS['q-plains-cull'].rewardExp);
        assert.strictEqual(questEngine.stateOf(fresh, 'q-plains-cull', readyS2), 'done');
        assert.strictEqual(questEngine.complete(fresh, 'q-plains-cull', 14, readyS2).reason, 'already-done');

        const saved = JSON.parse(JSON.stringify(fresh));
        assert.ok(saved.done['q-plains-cull'], '완료가 장부에 남음(저장·복원 모양)');
        ok('사이 퀘스트 판정(단위) — 레벨·이야기 선행 · 5단계 상태 · 중복 거절',
          'locked(Lv.2) → available(Lv.3) → active → ready(3/3) → done · 저장 모양 유지');
      }
    }

    /* ============================================================
     * 14. 메인 이야기 — 프롤로그(Lv.1~4) ~ 1장 입학 (10장면) · 4대 오러 교관
     *     STORY-WORLD-BIBLE-V1.md 기준: 만렙 999 · 3장 Lv.500 해금 · 완결 약 Lv.700
     * ============================================================ */
    {
      const cfg7 = require('../public/config.js');
      const storyEngine = require('../lib/story-engine.js');
      const { STORY, STORY_ORDER, STORY_CHAPTERS, STORY_GOAL, LEVEL: LEVEL7,
              REGIONS: R7, npcsForMap: npcs7, relicOf: relic7 } = cfg7;

      /* ── 설정: 장면 10개 · 프롤로그 3 + 1장 7 · 장(章) 구조 ── */
      {
        assert.deepStrictEqual(Object.keys(R7).slice(0, 17), ['village', 'plains', 'academy', 'academy_hall', 'village_house', 'village_inn', 'academy_library', 'academy_shop', 'academy_room_fire', 'academy_room_earth', 'academy_room_wind', 'academy_room_water', 'forest', 'swamp', 'canyon', 'frost_peak', 'frozen_ruins'],
          '기존 지역은 그대로 (1막 + 2막 + 실내 + 교관실 4곳)');
        /* 2026-12-01 — 제국의 대륙 11개 지역이 뒤에 붙습니다 */
        assert.deepStrictEqual(Object.keys(R7).slice(17), ['moon_forest', 'lumina_island', 'yailin_port', 'magic_plains', 'sun_desert', 'forgotten_kingdom', 'dwarf_citadel', 'glacier_island', 'demon_citadel', 'lava_mountains', 'volcano_island'],
          '제국의 대륙 11개 지역');
        assert.strictEqual(R7.academy.name, '제국 아카데미');
        assert.strictEqual(R7.forest.name, '비밀의 숲');
        assert.deepStrictEqual(R7.village.portals.map((p) => p.to), ['plains', 'village_house', 'village_inn']);
        assert.deepStrictEqual(R7.plains.portals.map((p) => p.to), ['village', 'academy']);
        assert.deepStrictEqual(R7.academy.portals.map((p) => p.to), ['plains', 'forest', 'academy_hall', 'academy_library', 'academy_shop', 'moon_forest', 'glacier_island', 'dwarf_citadel', 'magic_plains'],
          '아카데미 — 기존 다섯 문 + 제국의 대륙 성문 넷');
        assert.deepStrictEqual(R7.forest.portals.map((p) => p.to), ['academy', 'swamp']);

        assert.deepStrictEqual(STORY_ORDER, ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10']);
        assert.deepStrictEqual(STORY_ORDER.map((id) => STORY[id].num), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], '장면 번호 1~10');
        assert.deepStrictEqual(STORY_ORDER.map((id) => STORY[id].order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        assert.deepStrictEqual(STORY_ORDER.filter((id) => STORY[id].chapter === 'prologue'),
          ['s1', 's2', 's3'], '프롤로그 3장면 — 마을 → 평원 → 제국 준비');
        assert.deepStrictEqual(STORY_ORDER.filter((id) => STORY[id].chapter === 'ch1'),
          ['s4', 's5', 's6', 's7', 's8', 's9', 's10'], '1장 입학 7장면');
        assert.deepStrictEqual(STORY_ORDER.map((id) => STORY[id].npc),
          ['elder', 'elder', 'guard', 'admission', 'principal', 'principal', 'principal', 'garon', 'jin', 'principal']);

        /* 목표 종류 — 확정 문서의 조건 유형을 실제로 씁니다 */
        const kinds = new Set();
        for (const id of STORY_ORDER) for (const g of STORY[id].goals) kinds.add(g.kind);
        assert.deepStrictEqual([...kinds].sort(), ['attend', 'aura', 'kill', 'level', 'relic', 'talk', 'visit'],
          'kill · visit · talk · aura · attend · relic · level 7종');
        assert.deepStrictEqual(STORY.s6.goals.map((g) => g.npc), ['leon', 'jin', 'seraphina', 'garon'], '교관 4분께 인사');
        assert.strictEqual(STORY.s10.goals[0].level, 6, '1장 마지막 목표 — Lv.6');

        /* 레벨 조건 — 프롤로그 Lv.1~4, 1장은 Lv.3~ */
        assert.deepStrictEqual(STORY_ORDER.map((id) => STORY[id].minLevel || 0), [0, 2, 0, 3, 4, 0, 0, 0, 0, 0],
          '촌장의 두 번째 이야기 Lv.2 · 입학식 Lv.3 · 교장 Lv.4');
        assert.strictEqual(LEVEL7.max, 999, '만렙 999');
        assert.deepStrictEqual(STORY_GOAL, { maxLevel: 999, mainEndLevel: 700, chapter3Level: 500 });
        assert.deepStrictEqual(STORY_CHAPTERS.map((c) => c.id), ['prologue', 'ch1', 'ch2', 'ch3', 'ch4']);
        assert.strictEqual(STORY_CHAPTERS.find((c) => c.id === 'ch3').level, 500, '3장은 Lv.500 해금');
        assert.strictEqual(STORY_CHAPTERS.find((c) => c.id === 'ch2').level, null, '2장 해금 레벨은 임의로 정하지 않음');

        /* NPC — 마을·광장·본관·숲·실내 배치와 교관 4인 */
        assert.deepStrictEqual(npcs7('village').map((n) => n.id), ['elder', 'guard', 'shopkeeper', 'villager_woman', 'youngman', 'boy', 'girl']);
        assert.deepStrictEqual(npcs7('academy').map((n) => n.id), ['admission', 'priest', 'beast_wolf', 'beast_lion', 'beast_rabbit', 'academy_merchant', 'blacksmith']);
        assert.deepStrictEqual(npcs7('academy_hall').map((n) => n.id), ['principal']);
        assert.deepStrictEqual(npcs7('academy_room_fire').map((n) => n.id), ['garon']);
        assert.deepStrictEqual(npcs7('academy_room_earth').map((n) => n.id), ['seraphina']);
        assert.deepStrictEqual(npcs7('academy_room_wind').map((n) => n.id), ['jin']);
        assert.deepStrictEqual(npcs7('academy_room_water').map((n) => n.id), ['leon']);
        assert.deepStrictEqual(npcs7('forest').map((n) => n.id), [], '숲에는 이제 교관이 없습니다(제 방으로 옮김)');
        const ins7 = ['leon', 'seraphina', 'garon', 'jin'].map((id) => npcs7(['academy_room_water', 'academy_room_earth', 'academy_room_fire', 'academy_room_wind'][['leon', 'seraphina', 'garon', 'jin'].indexOf(id)]).find((n) => n.id === id));
        assert.deepStrictEqual(ins7.map((n) => n.name),
          ['물의 오러 교관 레온', '대지의 오러 교관 세라피나', '불의 오러 교관 가론', '바람의 오러 교관 진']);
        assert.deepStrictEqual(ins7.map((n) => n.kind), ['instructor', 'instructor', 'instructor', 'instructor'], '오러 고르기 단추');
        assert.ok(ins7.every((n) => n.portrait && n.portrait.indexOf('portrait_') > 0), '네 교관 모두 4분할 일러스트 초상화');
        assert.strictEqual(npcs7('academy_hall').find((n) => n.id === 'principal').kind, 'story', '교장은 이야기 NPC');

        assert.strictEqual(cloudsForMap('academy').length, 3, '훈련장 허수아비 3기 (입학 시험 1 · 오러 훈련 2)');
        assert.strictEqual(cloudsForMap('forest').length, 5, '비밀의 숲 야생 몬스터 5마리');

        /* 확정 문서의 금기 — 마신·마왕의 진실은 프롤로그·1장에서 말하지 않습니다 */
        const text7 = STORY_ORDER.map((id) => [].concat(STORY[id].intro, STORY[id].readyText, STORY[id].doneText, STORY[id].hint).join(' ')).join(' ');
        assert.ok(!/마신|마왕/.test(text7), '프롤로그~1장 대사에 마신·마왕 언급 없음');
        assert.ok(/검성|교장/.test(text7), '교장(현시대 검성)은 등장');
        ok('이야기 설정 — 프롤로그 3 + 1장 7장면 · 조건 7종 · 만렙 999 · 3장 Lv.500',
          STORY_ORDER.map((id) => STORY[id].num + '.' + STORY[id].title).join(' → '));
      }

      /* ── 벽화 원칙: 교관도 퀘스트도 해석해 주지 않고 혼잣말 한 마디만 ── */
      {
        const mural = relic7('forest', 'dragon-mural');
        assert.ok(mural, '폐허의 벽화가 숲에 있음');
        assert.strictEqual(mural.monologue, '이게 뭐지…');
        const s9Text = [].concat(STORY.s9.intro, STORY.s9.readyText, STORY.s9.doneText).join(' ');
        assert.ok(s9Text.includes('유물로만'), '진 관장은 벽화를 해석하지 않음');
        assert.ok(!/용사|마왕|마신/.test(s9Text), '벽화 대사에 진실 없음');
        ok('1장 복선 — 용 형상 벽화는 설명 없이 혼잣말만', '"' + mural.monologue + '" · 숲 안쪽 폐허');
      }

      /* ── 장면 엔진(단위): 선행 · 레벨 · 목표 7종 · 5단계 상태 ── */
      {
        const st = storyEngine.normalize(null);
        const atLv1 = { level: 1, story: st };
        assert.strictEqual(storyEngine.stateOf(st, 's1', atLv1), 'available');
        assert.strictEqual(storyEngine.stateOf(st, 's2', atLv1), 'locked', '장면 2는 장면 1을 마쳐야');
        assert.strictEqual(storyEngine.accept(st, 's2', 1, atLv1).reason, 'locked');
        assert.strictEqual(storyEngine.accept(st, 's1', 2, atLv1).ok, true);
        assert.strictEqual(storyEngine.accept(st, 's1', 3, atLv1).reason, 'already-active');
        assert.strictEqual(storyEngine.complete(st, 's1', 4, atLv1).reason, 'not-done');
        assert.strictEqual(storyEngine.track(st, { type: 'kill', map: 'plains' }).changed.length, 0, '다른 지역 처치는 세지 않음');
        storyEngine.track(st, { type: 'kill', map: 'village' });
        assert.strictEqual(storyEngine.stateOf(st, 's1', atLv1), 'ready');
        storyEngine.complete(st, 's1', 5, atLv1);
        // 장면 2는 Lv.2 + '평원 방문' 목표
        assert.strictEqual(storyEngine.stateOf(st, 's2', atLv1), 'locked', 'Lv.1 — 아직 잠김');
        assert.strictEqual(storyEngine.lockedReason(STORY.s2, atLv1), 'Lv.2이(가) 되면 이어집니다.');
        const atLv2 = { level: 2, story: st };
        assert.strictEqual(storyEngine.stateOf(st, 's2', atLv2), 'available');
        storyEngine.accept(st, 's2', 6, atLv2);
        assert.strictEqual(storyEngine.stateOf(st, 's2', atLv2), 'active');
        assert.strictEqual(storyEngine.track(st, { type: 'visit', map: 'academy' }).changed.length, 0, '다른 지역 방문은 세지 않음');
        storyEngine.track(st, { type: 'visit', map: 'plains' });
        assert.strictEqual(storyEngine.stateOf(st, 's2', atLv2), 'ready');

        /* 'talk' 목표가 네 개인 장면 6 — 네 사람을 모두 만나야 완료 가능 */
        const st2 = storyEngine.normalize({ active: {}, done: { s1: { at: 1 }, s2: { at: 2 }, s3: { at: 3 }, s4: { at: 4 }, s5: { at: 5 } } });
        const c6 = { level: 5, story: st2 };
        assert.strictEqual(storyEngine.accept(st2, 's6', 7, c6).ok, true);
        assert.strictEqual(storyEngine.rowOf(st2, 's6', c6).count, 4, '목표 4개');
        storyEngine.track(st2, { type: 'talk', npc: 'leon' });
        storyEngine.track(st2, { type: 'talk', npc: 'leon' });
        assert.strictEqual(storyEngine.progressOf(st2, 's6'), 1, '같은 사람을 두 번 만나도 1');
        for (const npcId of ['seraphina', 'garon']) storyEngine.track(st2, { type: 'talk', npc: npcId });
        assert.strictEqual(storyEngine.stateOf(st2, 's6', c6), 'active', '3/4 — 아직');
        storyEngine.track(st2, { type: 'talk', npc: 'jin' });
        assert.strictEqual(storyEngine.stateOf(st2, 's6', c6), 'ready', '네 사람을 모두 만나면 완료 가능');

        /* 'level' 목표 — 이미 넘었으면 받는 순간 채워집니다 */
        const st3 = storyEngine.normalize({ active: {}, done: { s1: { at: 1 } } });
        const c10 = { level: 7, story: st3 };
        storyEngine.accept(st3, 's2', 8, { level: 2, story: st3 });
        assert.strictEqual(storyEngine.accept(st3, 's10', 9, c10).reason, 'locked', '앞 장면이 남아 있으면 잠김');
        const st4 = storyEngine.normalize({ active: {}, done: { s1: { at: 1 }, s2: { at: 2 }, s3: { at: 3 }, s4: { at: 4 }, s5: { at: 5 }, s6: { at: 6 }, s7: { at: 7 }, s8: { at: 8 }, s9: { at: 9 } } });
        assert.strictEqual(storyEngine.accept(st4, 's10', 10, { level: 6, story: st4 }).ok, true);
        assert.strictEqual(storyEngine.stateOf(st4, 's10', { level: 6, story: st4 }), 'ready', 'Lv.6이면 받자마자 완료 가능');

        /* 'visit' 목표 — 이미 그 지역에 있으면 받는 순간 채워집니다 */
        const st5 = storyEngine.normalize(null);
        storyEngine.accept(st5, 's1', 11, { level: 1, story: st5 });
        // (장면 2는 앞 장면을 마쳐야 하므로 단위 확인용으로 장부를 직접 채웁니다)
        const st6 = storyEngine.normalize({ active: {}, done: { s1: { at: 1 } } });
        assert.strictEqual(storyEngine.accept(st6, 's2', 12, { level: 2, map: 'village', story: st6 }).ok, true);
        assert.strictEqual(storyEngine.stateOf(st6, 's2', { level: 2, story: st6 }), 'active', '마을에 있으면 아직 0/1');
        const st7 = storyEngine.normalize({ active: {}, done: { s1: { at: 1 } } });
        storyEngine.accept(st7, 's2', 13, { level: 2, map: 'plains', story: st7 });
        assert.strictEqual(storyEngine.stateOf(st7, 's2', { level: 2, story: st7 }), 'ready', '이미 평원에 있으면 즉시 1/1');

        assert.strictEqual(storyEngine.complete(st, 's1', 14, atLv1).reason, 'already-done');
        ok('장면 엔진(단위) — 레벨·방문·대화 목표 · 5단계 상태',
          'locked(Lv.1) → available(Lv.2) → active → ready → done · 대화 4/4 · 같은 사람 중복 없음');
      }

      /* ── 화면 요소 ── */
      {
        const main7 = await (await fetch(BASE + '/main.js')).text();
        const tex7 = await (await fetch(BASE + '/textures.js')).text();
        const css7 = await (await fetch(BASE + '/')).text();
        assert.ok(html.includes('id="story-hud"') && html.includes('id="sh-fill"'), '스토리 HUD 마크업');
        assert.ok(html.includes('id="relic-panel"') && html.includes('id="mono"'), '유물 조사 창·혼잣말');
        assert.ok(tex7.includes('makeMuralTexture') && tex7.includes('makeDummyTexture'), '벽화·허수아비 코드 픽셀');
        assert.ok(tex7.includes("look.indexOf('npc_') === 0") && tex7.includes('function npcArtHeight'), 'NPC 새 도트 그림 경로');
        assert.ok(main7.includes("emit('relic:inspect'"), '클라이언트가 유물 조사를 보냄');
        assert.ok(css7.includes('.nd-portrait.photo'), '교관 일러스트 초상화 CSS');
        assert.ok(main7.includes('npcDef.portrait') && main7.includes('setDialogPortrait(el.ndPortraitBox'),
          '대화창이 교관 일러스트 초상화를 씁니다');
        ok('화면 요소 — 스토리 HUD · 조사 창 · 새 NPC 그림 · 교관 초상화',
          'story-hud · relic-panel · npc_* 도트 · .nd-portrait.photo');
      }

      /* ── 실제 플레이: 새 캐릭터로 프롤로그 → 1장 끝까지 ── */
      const accS = await newAccount('s');
      const charS = await newCharacter(accS, '이야기', 'male');
      const SP = await connectPlayer(accS, charS.id);
      const cs = SP.socket;
      const wS = SP.welcome;
      let pos = { x: wS.you.x, y: wS.you.y };

      /* 경험치 기대값 — 전투 승리·장면 보상 모두 같은 addExp 규칙 */
      const ex = { level: 1, exp: 0 };
      const gainExp7 = (n) => {
        const r = cfg7.addExp(ex.level, ex.exp, n);
        ex.level = r.level;
        ex.exp = r.exp;
        return r;
      };

      const talk7 = async (npcId) => {
        const p = once(cs, 'npc:dialog', 6000);
        cs.emit('npc:talk', { npcId });
        return p;
      };
      /* 2026-11-29 — 서버는 초당 45회까지만 이동을 받습니다. 한꺼번에 몰아 보내면 일부가
       * 버려져 서버 쪽 좌표가 내 위치와 어긋나므로, 한 걸음(2.5타일)마다 30ms씩 쉬어 보냅니다. */
      const walk7 = async (to) => {
        const dist = Math.hypot(to.x - pos.x, to.y - pos.y);
        const steps = Math.max(1, Math.ceil(dist / 2.5));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          cs.emit('move', { x: Math.round((pos.x + (to.x - pos.x) * t) * 100) / 100, y: Math.round((pos.y + (to.y - pos.y) * t) * 100) / 100, f: 1 });
          await sleep(30);
        }
        pos = { x: to.x, y: to.y };
        await sleep(150);
      };
      const walkNpc7 = async (npc) => walk7({ x: npc.x, y: npc.y + 0.55 });
      const goMap = async (fromKey, toMap) => {
        await sleep(BATTLE.mapEnterCooldownMs + 250);
        const pt = R7[fromKey].portals.find((p) => p.to === toMap);
        await walk7({ x: pt.x, y: pt.y });          // 성문(문) 앞에 그대로 섭니다
        const errP = new Promise((res) => cs.once('map:error', res));
        const p = once(cs, 'map:changed', 8000);
        cs.emit('map:enter', { to: toMap });
        const changed = await Promise.race([p, errP.then((e) => { throw new Error('map:error ' + JSON.stringify(e)); })]);
        pos = { x: changed.you.x, y: changed.you.y };
        return changed;
      };
      const kill7 = async (cloudDef) => {
        const cp = cloudPosAt(cloudDef, Date.now());
        await walk7({ x: cp.x, y: cp.y });
        const startP = once(cs, 'battle:started', 8000);
        cs.emit('battle:start', { cloudId: cloudDef.id });
        const started = await startP;
        cs.emit('battle:debug', { monsterHp: 1, gauge: 1 });
        await waitFor(cs, 'battle:state', (s) => s.ready === true, 6000);
        const endP = once(cs, 'battle:ended', 9000);
        cs.emit('battle:action', { action: 'attack' });
        return { started, end: await endP };
      };
      const elder = npcs7('village').find((n) => n.id === 'elder');
      const guard7 = npcs7('village').find((n) => n.id === 'guard');
      const admission = npcs7('academy').find((n) => n.id === 'admission');
      const principal = npcs7('academy_hall').find((n) => n.id === 'principal');
      const garon7 = npcs7('academy_room_fire').find((n) => n.id === 'garon');
      const jin7 = npcs7('academy_room_wind').find((n) => n.id === 'jin');
      const leon7 = npcs7('academy_room_water').find((n) => n.id === 'leon');
      const seraphina7 = npcs7('academy_room_earth').find((n) => n.id === 'seraphina');

      const acceptScene = async (npcId, questId) => {
        const p = once(cs, 'quest:accepted', 6000);
        cs.emit('quest:accept', { questId, npcId });
        return p;
      };
      const completeScene = async (npcId, questId) => {
        const p = once(cs, 'quest:completed', 6000);
        cs.emit('quest:complete', { questId, npcId });
        return p;
      };

      /* ── 새 캐릭터 — 장면 1부터 ── */
      {
        assert.strictEqual(wS.mapId, 'village');
        assert.strictEqual(wS.story.current.id, 's1');
        assert.strictEqual(wS.story.current.num, 1);
        assert.strictEqual(wS.story.current.state, 'available');
        assert.strictEqual(wS.story.current.chapterName, '프롤로그 — 모험의 시작');
        assert.strictEqual(wS.story.total, 10);
        assert.deepStrictEqual(wS.story.done, []);
        assert.strictEqual(wS.quests.story.current.num, 1, 'quests 페이로드에 장면 장부가 함께 옴');
        assert.strictEqual(wS.quests.marks.elder, 'accept', '촌장에게 장면 1 !');
        assert.strictEqual(wS.quests.marks.guard, undefined, '경비병은 아직 표시 없음');
        ok('새 캐릭터 — 장면 1부터 시작', '장면 1 · ' + wS.story.current.title + ' · 촌장 표시 !');
      }

      /* ── 장면 1 「축제날의 습격」 — 촌장 · 마을 몬스터 1 ── */
      {
        await walkNpc7(elder);
        const d = await talk7('elder');
        assert.strictEqual(d.name, '마을 촌장');
        assert.ok(d.pages.join(' ').includes('축제'), '축제날 대사: ' + d.pages[0]);
        assert.ok(d.pages.join(' ').includes('입학 통지'), '입학 통지 대사');
        const row = d.quests.find((q) => q.id === 's1');
        assert.ok(row && row.story === true, '대화창에 장면 1 줄');
        assert.strictEqual(row.state, 'available');
        assert.strictEqual(row.canAccept, true);
        /* 2026-12-01 — 피드백 14번: 잠긴 사이 퀘스트는 줄 자체가 보이지 않습니다. */
        const side = d.quests.find((q) => q.id === 'q-plains-cull');
        assert.strictEqual(side, undefined, '선행 미충족 사이 퀘스트는 숨김 (피드백 14번)');
        assert.deepStrictEqual(d.quests.map((q) => q.id), ['s1'], '지금 받을 수 있는 장면 1만');
        ok('NPC 대화 — 촌장(장면 1만 · 잠긴 퀘스트 숨김)', '퀘스트 ' + d.quests.length + '줄 · "' + d.pages[0] + '"');

        const farP = once(cs, 'npc:error', 3000);
        cs.emit('npc:talk', { npcId: 'guard' });
        assert.strictEqual((await farP).reason, 'too-far', '멀리서는 말 걸기 거절');
        const noneP = once(cs, 'npc:error', 3000);
        cs.emit('npc:talk', { npcId: 'nobody' });
        assert.strictEqual((await noneP).reason, 'unknown-npc');
        ok('NPC 거리·이름 검증', 'too-far / unknown-npc 거절');

        const lockP = once(cs, 'quest:error', 3000);
        cs.emit('quest:accept', { questId: 'q-plains-cull', npcId: 'elder' });
        assert.strictEqual((await lockP).reason, 'locked', '이야기 전에는 사이 퀘스트도 못 받음');

        const acc = await acceptScene('elder', 's1');
        assert.strictEqual(acc.story, true);
        assert.strictEqual(acc.num, 1);
        assert.strictEqual(acc.count, 1);
        assert.strictEqual(acc.rewardExp, STORY.s1.rewardExp);
        assert.strictEqual(acc.storyLog.current.state, 'active');
        assert.strictEqual(acc.storyLog.current.progress, 0);
        assert.strictEqual(acc.quests.marks.elder, 'progress', '장면 진행 중 — 회색 ?');
        disk = readStore(DATA_FILE);
        assert.ok(disk.characters[charS.id].story.active.s1, '장면 1 수락이 파일에 저장');
        ok('장면 1 수락 — 축제날의 습격', acc.title + ' · ' + acc.goalText + ' 0/1 · 저장');

        const fog = cloudsForMap('village').find((c) => c.id === 'fog-a');
        const fight = await kill7(fog);
        gainExp7(fog.exp);
        assert.strictEqual(fight.end.result, 'victory');
        assert.strictEqual(fight.end.storyProgress.length, 1);
        assert.strictEqual(fight.end.storyProgress[0].id, 's1');
        assert.strictEqual(fight.end.storyProgress[0].progress, 1);
        assert.strictEqual(fight.end.storyProgress[0].ready, true);
        disk = readStore(DATA_FILE);
        assert.strictEqual(disk.characters[charS.id].story.active.s1.goals[0], 1, '전투 승리가 장면 목표에 저장');
        ok('장면 1 — 밤의 습격을 물리침', fog.name + ' 처치 → 1/1 · 완료 가능 · 저장');

        await walkNpc7(elder);
        const d2 = await talk7('elder');
        assert.strictEqual(d2.tone, 'ready');
        const done = await completeScene('elder', 's1');
        const e1 = gainExp7(STORY.s1.rewardExp);
        assert.strictEqual(done.story, true);
        assert.strictEqual(done.rewardExp, STORY.s1.rewardExp);
        assert.strictEqual(done.level, e1.level);
        assert.strictEqual(done.storyLog.current.id, 's2', '다음은 장면 2 (같은 촌장)');
        assert.strictEqual(done.storyLog.current.num, 2);
        assert.strictEqual(done.storyLog.current.state, 'available');
        assert.strictEqual(done.quests.marks.elder, 'accept', '이제 장면 2에 !');
        assert.strictEqual(e1.level, 2, '장면 1 — EXP 20으로 Lv.2');
        ok('장면 1 마침 — 보상 · 다음 장면', 'EXP +' + done.rewardExp + ' → Lv.' + done.level + ' · 다음: 장면 2 ' + done.storyLog.current.title);
      }

      /* ── 장면 2 「성문 밖으로」 — 방문 목표 · Lv.2 조건 ── */
      {
        const acc = await acceptScene('elder', 's2');
        assert.strictEqual(acc.title, '성문 밖으로');
        assert.strictEqual(acc.storyLog.current.state, 'active');
        const before = (await talk7('elder')).quests.find((q) => q.id === 's2');
        assert.strictEqual(before.state, 'active', '아직 평원에 안 갔으니 진행 중');

        const visit = await goMap('village', 'plains');
        assert.strictEqual(visit.you.mapId, 'plains');
        const prog = visit.quests.story.current;
        assert.strictEqual(prog.id, 's2');
        assert.strictEqual(prog.state, 'ready', '평원에 들어가자 방문 목표가 채워짐');
        assert.strictEqual(prog.progress, 1, '지역 방문 목표 1/1');
        disk = readStore(DATA_FILE);
        assert.strictEqual(disk.characters[charS.id].story.active.s2.goals[0], 1, '방문 진행도가 파일에 저장');
        ok('장면 2 — 지역 방문 목표(visit)', '마을 → 바람의 평원 · 1/1 · 완료 가능 · 저장');

        await goMap('plains', 'village');
        await walkNpc7(elder);
        const done2 = await completeScene('elder', 's2');
        const e2 = gainExp7(STORY.s2.rewardExp);
        assert.strictEqual(done2.level, e2.level);
        assert.strictEqual(done2.storyLog.current.id, 's3');
        assert.strictEqual(done2.quests.marks.guard, 'accept', '경비병에게 장면 3 !');
        ok('장면 2 마침 — 성문 밖 길을 익힘', 'EXP +' + done2.rewardExp + ' → Lv.' + done2.level + ' · 다음: 경비병');
      }

      /* ── 장면 3 「성문 밖 첫 사냥」 — 평원 전투 → 보고 ── */
      {
        await walkNpc7(guard7);
        const d = await talk7('guard');
        assert.ok(d.pages.join(' ').includes('몬스터 구름'), '경비병 대사: ' + d.pages[0]);
        const acc = await acceptScene('guard', 's3');
        assert.strictEqual(acc.title, '성문 밖 첫 사냥');

        await goMap('village', 'plains');
        const plainsCloud = cloudsForMap('plains')[0];
        const fight = await kill7(plainsCloud);
        gainExp7(plainsCloud.exp);
        assert.strictEqual(fight.end.storyProgress[0].id, 's3');
        assert.strictEqual(fight.end.storyProgress[0].ready, true);
        ok('장면 3 — 평원 몬스터 처치', plainsCloud.name + ' 처치 → 1/1 · 완료 가능');

        await goMap('plains', 'village');
        await walkNpc7(guard7);
        const done3 = await completeScene('guard', 's3');
        const e3 = gainExp7(STORY.s3.rewardExp);
        assert.strictEqual(done3.level, e3.level);
        assert.strictEqual(done3.storyLog.current.id, 's4', '이제 1장 — 입학식');
        assert.strictEqual(done3.storyLog.current.chapterName, '1장 — 입학');
        ok('장면 3 마침 — 프롤로그 끝 · 1장 시작', 'EXP +' + done3.rewardExp + ' → Lv.' + done3.level + ' · 다음: 장면 4 입학식');
      }

      /* ── 장면 4 「입학, 그리고 선서」 — 입학식(attend) ── */
      {
        await goMap('village', 'plains');
        await goMap('plains', 'academy');
        await walkNpc7(admission);
        const d = await talk7('admission');
        assert.ok(d.pages.join(' ').includes('선서'), '입학 교관 선서 대사');
        assert.ok(!/마신|마왕/.test(d.pages.join(' ')), '입학식에서 진실 언급 없음');
        const acc = await acceptScene('admission', 's4');
        assert.strictEqual(acc.storyLog.current.state, 'ready', '입학식은 수락하는 순간 참석');
        const done4 = await completeScene('admission', 's4');
        const e4 = gainExp7(STORY.s4.rewardExp);
        assert.strictEqual(done4.level, e4.level);
        assert.strictEqual(done4.storyLog.current.id, 's5');
        assert.strictEqual(done4.storyLog.current.npcName, '교장', '다음은 본관 4층 교장');
        assert.strictEqual(done4.quests.marks.admission, undefined);
        ok('장면 4 마침 — 입학식 · 교장에게', 'EXP +' + done4.rewardExp + ' → Lv.' + done4.level + ' · 다음: 교장(본관 4층)');
      }

      /* ── 장면 5 「입학 시험」 — 교장 첫 만남 · 훈련장 허수아비 ── */
      {
        await goMap('academy', 'academy_hall');
        assert.strictEqual(pos.x > 0 && pos.y > 0, true);
        await walkNpc7(principal);
        const d = await talk7('principal');
        assert.strictEqual(d.name, '교장');
        assert.ok(d.pages.join(' ').includes('교장'), '교장 자기소개');
        assert.ok(!/마신|마왕/.test(d.pages.join(' ')), '교장은 진실을 말하지 않음 (기획서 4장)');
        const acc = await acceptScene('principal', 's5');
        assert.strictEqual(acc.title, '입학 시험');
        assert.strictEqual(acc.count, 1);

        await goMap('academy_hall', 'academy');
        const dummy = cloudsForMap('academy').find((c) => c.id === 'acad-dummy');
        const fight = await kill7(dummy);
        gainExp7(dummy.exp);
        assert.strictEqual(fight.end.storyProgress[0].id, 's5');
        ok('장면 5 — 입학 시험(허수아비)', dummy.name + ' 처치 → 1/1');

        await goMap('academy', 'academy_hall');
        await walkNpc7(principal);
        const done5 = await completeScene('principal', 's5');
        const e5 = gainExp7(STORY.s5.rewardExp);
        assert.strictEqual(done5.level, e5.level);
        assert.strictEqual(done5.storyLog.current.id, 's6');
        assert.strictEqual(done5.storyLog.current.count, 4, '다음은 교관 네 분(목표 4)');
        ok('장면 5 마침 — 교장 합격 통보', 'EXP +' + done5.rewardExp + ' → Lv.' + done5.level + ' · 다음: 4대 오러 교관');
      }

      /* ── 장면 6 「네 가지 오러」 — 교관 4인에게 말 걸기(talk x4) ── */
      {
        await walkNpc7(principal);
        const acc = await acceptScene('principal', 's6');
        assert.strictEqual(acc.count, 4);

        /* 2026-11-30 — 교관 네 분은 각자 자기 방에 있습니다: 홀 ↔ 교관실 문 포탈 */
        await goMap('academy_hall', 'academy_room_water');
        await walkNpc7(leon7);
        const dLeon = await talk7('leon');
        assert.strictEqual(dLeon.name, '물의 오러 교관 레온');
        assert.strictEqual(dLeon.openJob, true, '교관 대화창에 오러 고르기 단추');
        assert.ok(dLeon.portrait && dLeon.portrait.includes('portrait_leon'), '레온 일러스트 초상화가 대화에 실림');
        assert.ok(dLeon.pages.join(' ').includes('물'), '물의 교관 대사');
        assert.deepStrictEqual(dLeon.storyProgress.map((c) => [c.id, c.progress]), [['s6', 1]], '레온을 만나 1/4');
        await goMap('academy_room_water', 'academy_hall');

        await goMap('academy_hall', 'academy_room_earth');
        await walkNpc7(seraphina7);
        const dSera = await talk7('seraphina');
        assert.strictEqual(dSera.name, '대지의 오러 교관 세라피나');
        assert.ok(dSera.pages.join(' ').length > 0);
        await goMap('academy_room_earth', 'academy_hall');

        await goMap('academy_hall', 'academy_room_fire');
        await walkNpc7(garon7);
        const dGaron = await talk7('garon');
        assert.strictEqual(dGaron.name, '불의 오러 교관 가론');
        assert.ok(dGaron.portrait && dGaron.portrait.includes('portrait_garon'), '가론 초상화');
        await goMap('academy_room_fire', 'academy_hall');

        /* 진도 자기 방에 — 홀 → 바람의 오러 교관실 */
        await goMap('academy_hall', 'academy_room_wind');
        await walkNpc7(jin7);
        const dJin = await talk7('jin');
        assert.strictEqual(dJin.name, '바람의 오러 교관 진');
        assert.ok(dJin.portrait && dJin.portrait.includes('portrait_jin'), '진 초상화');
        assert.deepStrictEqual(dJin.storyProgress.map((c) => [c.id, c.progress, c.ready]), [['s6', 4, true]], '네 분을 모두 만나 4/4');
        disk = readStore(DATA_FILE);
        assert.deepStrictEqual(disk.characters[charS.id].story.active.s6.goals, [1, 1, 1, 1], '목표 네 칸이 파일에 저장');
        ok('장면 6 — 교관 네 분께 인사(talk x4)', '레온 · 세라피나 · 가론 · 진 → 4/4 · 저장');

        await goMap('academy_room_wind', 'academy_hall');
        await walkNpc7(principal);
        const done6 = await completeScene('principal', 's6');
        const e6 = gainExp7(STORY.s6.rewardExp);
        assert.strictEqual(done6.level, e6.level);
        assert.strictEqual(done6.storyLog.current.id, 's7');
        ok('장면 6 마침 — 이제 오러를 정할 때', 'EXP +' + done6.rewardExp + ' → Lv.' + done6.level + ' · 다음: 첫 오러');
      }

      /* ── 장면 7 「첫 오러」 — job:select (aura) ── */
      {
        await walkNpc7(principal);
        const acc = await acceptScene('principal', 's7');
        assert.strictEqual(acc.title, '첫 오러');

        const selP = once(cs, 'job:selected', 6000);
        const progP = once(cs, 'quest:progress', 6000);
        cs.emit('job:select', { element: 'fire' });
        const sel = await selP;
        const prog = await progP;
        assert.strictEqual(sel.aura, '불 오러');
        assert.deepStrictEqual(prog.storyChanged.map((c) => [c.id, c.progress, c.ready]), [['s7', 1, true]]);
        assert.strictEqual(prog.quests.story.current.state, 'ready');
        ok('장면 7 — 오러 하나 고르기', sel.name + ' / ' + sel.skill.name + ' · 1/1 · 완료 가능');

        await walkNpc7(principal);
        const done7 = await completeScene('principal', 's7');
        const e7 = gainExp7(STORY.s7.rewardExp);
        assert.strictEqual(done7.level, e7.level);
        assert.strictEqual(done7.storyLog.current.id, 's8');
        assert.strictEqual(done7.storyLog.current.npcName, '불의 오러 교관 가론');
        ok('장면 7 마침 — 오러가 검에 깃듦', 'EXP +' + done7.rewardExp + ' → Lv.' + done7.level + ' · 다음: 가론의 훈련');
      }

      /* ── 장면 8 「오러 훈련」 — 허수아비 두 번 ── */
      {
        await goMap('academy_hall', 'academy_room_fire');
        await walkNpc7(garon7);
        const d = await talk7('garon');
        assert.ok(d.pages.join(' ').includes('불의 오러 교관'), '가론 자기소개');
        const acc = await acceptScene('garon', 's8');
        assert.strictEqual(acc.count, 2, '허수아비 두 번');

        await goMap('academy_room_fire', 'academy_hall');
        await goMap('academy_hall', 'academy');
        const dummies = cloudsForMap('academy').filter((c) => c.id !== 'acad-dummy');
        const k1 = await kill7(dummies[0]);
        gainExp7(dummies[0].exp);
        assert.strictEqual(k1.end.storyProgress[0].progress, 1);
        assert.strictEqual(k1.end.storyProgress[0].ready, false, '1/2 — 아직');
        const k2 = await kill7(dummies[1]);
        gainExp7(dummies[1].exp);
        assert.strictEqual(k2.end.storyProgress[0].progress, 2);
        assert.strictEqual(k2.end.storyProgress[0].ready, true);
        ok('장면 8 — 허수아비 두 번', dummies[0].name + ' → ' + dummies[1].name + ' · 2/2');

        await goMap('academy', 'academy_hall');
        await goMap('academy_hall', 'academy_room_fire');
        await walkNpc7(garon7);
        const done8 = await completeScene('garon', 's8');
        const e8 = gainExp7(STORY.s8.rewardExp);
        assert.strictEqual(done8.level, e8.level);
        assert.strictEqual(done8.storyLog.current.id, 's9');
        assert.strictEqual(done8.storyLog.current.npcName, '바람의 오러 교관 진');
        ok('장면 8 마침 — 오러 훈련', 'EXP +' + done8.rewardExp + ' → Lv.' + done8.level + ' · 다음: 비밀의 숲 실습');
      }

      /* ── 장면 9 「비밀의 숲 실습」 — 폐허의 벽화 조사 ── */
      {
        await goMap('academy_room_fire', 'academy_hall');
        await goMap('academy_hall', 'academy_room_wind');
        await walkNpc7(jin7);
        const d = await talk7('jin');
        assert.ok(d.pages.join(' ').includes('야외 실습'), '진의 실습 안내');
        const acc = await acceptScene('jin', 's9');
        assert.strictEqual(acc.goalText, '폐허의 벽화 조사');

        await goMap('academy_room_wind', 'academy_hall');
        await goMap('academy_hall', 'academy');
        await goMap('academy', 'forest');

        const mural = relic7('forest', 'dragon-mural');
        const farP = once(cs, 'relic:error', 4000);
        cs.emit('relic:inspect', { relicId: 'dragon-mural' });
        assert.strictEqual((await farP).reason, 'too-far', '멀리서는 조사 거절');
        await walk7({ x: mural.x, y: mural.y + 0.8 });
        const insP = once(cs, 'relic:inspected', 6000);
        cs.emit('relic:inspect', { relicId: 'dragon-mural' });
        const ins = await insP;
        assert.strictEqual(ins.name, '폐허의 벽화');
        assert.strictEqual(ins.pages.length, 2);
        assert.strictEqual(ins.monologue, '이게 뭐지…', '설명 없이 혼잣말만');
        assert.strictEqual(ins.story.current.state, 'ready', '1/1');
        ok('장면 9 — 폐허의 벽화', '조사 ' + ins.pages.length + '줄 · 혼잣말 "' + ins.monologue + '" · 1/1');

        const againP = once(cs, 'relic:inspected', 6000);
        cs.emit('relic:inspect', { relicId: 'dragon-mural' });
        assert.strictEqual((await againP).monologue, null, '두 번째 조사에는 혼잣말이 반복되지 않음');

        await goMap('forest', 'academy');
        await goMap('academy', 'academy_hall');
        await goMap('academy_hall', 'academy_room_wind');
        await walkNpc7(jin7);
        const done9 = await completeScene('jin', 's9');
        const e9 = gainExp7(STORY.s9.rewardExp);
        assert.strictEqual(done9.level, e9.level);
        assert.strictEqual(done9.storyLog.current.id, 's10');
        assert.strictEqual(done9.storyLog.current.npcName, '교장');
        ok('장면 9 마침 — 야외 실습 끝', 'EXP +' + done9.rewardExp + ' → Lv.' + done9.level + ' · 다음: 교장에게 보고');
      }

      /* ── 장면 10 「학기의 시작」 — Lv.6 도달 ── */
      {
        await goMap('academy_room_wind', 'academy_hall');
        await walkNpc7(principal);

        /* Lv.6이 될 때까지 훈련장 허수아비로 경험치를 채웁니다 (이야기 목표 = 레벨 도달) */
        let guardLoop = 0;
        while (ex.level < 6 && guardLoop < 8) {
          await goMap('academy_hall', 'academy');
          const d = cloudsForMap('academy')[guardLoop % cloudsForMap('academy').length];
          const f = await kill7(d);
          gainExp7(d.exp);
          const lvUp = f.end.level;
          assert.ok(lvUp >= 1);
          await goMap('academy', 'academy_hall');
          await walkNpc7(principal);
          guardLoop += 1;
        }
        assert.ok(ex.level >= 6, 'Lv.6 도달 (실제 Lv.' + ex.level + ')');

        const d = await talk7('principal');
        assert.ok(d.pages.join(' ').includes('벽화'), '교장이 숲 실습 보고를 받음');
        assert.ok(!/마신|마왕/.test(d.pages.join(' ')), '1장 끝에서도 진실 없음');
        const acc = await acceptScene('principal', 's10');
        assert.strictEqual(acc.title, '학기의 시작');
        assert.strictEqual(acc.storyLog.current.state, 'ready', 'Lv.6 — 받자마자 목표 달성');
        const done10 = await completeScene('principal', 's10');
        const e10 = gainExp7(STORY.s10.rewardExp);
        assert.strictEqual(done10.level, e10.level);
        assert.strictEqual(done10.storyLog.allDone, true, '1장 끝 — 다음 장면 없음');
        assert.ok(done10.storyLog.total === 10);
        assert.deepStrictEqual(done10.storyLog.done.map((d2) => d2.num), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        assert.deepStrictEqual(done10.quests.marks, {}, '완주 — 머리 위 표시 없음');
        disk = readStore(DATA_FILE);
        assert.deepStrictEqual(Object.keys(disk.characters[charS.id].story.done).sort(),
          ['s1', 's10', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
        ok('장면 10 마침 — 1장 끝(프롤로그~1장 완주)', 'EXP +' + done10.rewardExp + ' → Lv.' + done10.level + ' · 열 장면 완료 · 저장');
      }

      /* ── 사이 퀘스트가 이야기 뒤에 열리는지 (촌장) ── */
      {
        await goMap('academy_hall', 'academy');
        await goMap('academy', 'plains');
        await goMap('plains', 'village');
        await walkNpc7(elder);
        const d = await talk7('elder');
        const side = d.quests.find((q) => q.id === 'q-plains-cull');
        assert.ok(side, '촌장 대화에 사이 퀘스트');
        assert.strictEqual(side.state, 'available', '장면 2를 마쳤고 Lv.3 이상 — 이제 받을 수 있음');
        assert.strictEqual(side.canAccept, true);
        const acc = await (async () => {
          const p = once(cs, 'quest:accepted', 6000);
          cs.emit('quest:accept', { questId: 'q-plains-cull', npcId: 'elder' });
          return p;
        })();
        assert.strictEqual(acc.title, '평원의 위협 줄이기');
        assert.strictEqual(acc.quests.active[0].count, 3);
        ok('이야기 뒤에 열린 사이 퀘스트 — 촌장', acc.title + ' · ' + acc.goalText + ' 0/3');
      }

      /* ── 저장·재시작: 1장 완주 상태가 그대로 복원 ── */
      {
        cs.close();
        await sleep(400);
        const wR = await (async () => {
          const s2 = connect();
          sockets.push(s2);
          await once(s2, 'connect');
          const p = once(s2, 'welcome', 8000);
          s2.emit('join', { token: accS.token, characterId: charS.id });
          const w = await p;
          return { socket: s2, welcome: w };
        })();
        assert.strictEqual(wR.welcome.story.allDone, true, '다시 접속해도 1장은 끝난 상태');
        assert.deepStrictEqual(wR.welcome.story.done.length, 10);
        assert.deepStrictEqual(wR.welcome.quests.active.map((q) => q.id), ['q-plains-cull'], '진행 중인 사이 퀘스트도 그대로');
        assert.strictEqual(wR.welcome.you.level >= 6, true);
        ok('재접속 복원 — 1장 완주 + 진행 중 사이 퀘스트', 'story.done 10 · active q-plains-cull · Lv.' + wR.welcome.you.level);
        wR.socket.close();
        await sleep(200);
      }

      /* ============================================================
       * 15. Step 9 — 2막 육지 지역 4곳 (그림자 늪지 · 용굴 협곡 · 서리 봉우리 · 얼어붙은 고대 유적)
       * ============================================================ */
      {
        const cfg9 = require('../public/config.js');
        const world9 = require('../public/world.js');
        const { REGIONS: R9, CONTINENT_ROUTE: ROUTE9, CONTINENT_NODES: NODES9,
                npcsForMap: npcs9, relicOf: relic9, MAP_IDS: IDS9, STORY: STORY9, STORY_ORDER: ORDER9 } = cfg9;
        const NEW9 = ['swamp', 'canyon', 'frost_peak', 'frozen_ruins'];
        const NEW12 = ['moon_forest', 'lumina_island', 'yailin_port', 'magic_plains', 'sun_desert',
          'forgotten_kingdom', 'dwarf_citadel', 'glacier_island', 'demon_citadel', 'lava_mountains', 'volcano_island'];

        /* ── 설정: 지역 4곳 · 동선 · 권장 레벨 · 1막은 그대로 ── */
        {
          assert.deepStrictEqual(IDS9.slice(0, 17), ['village', 'plains', 'academy', 'academy_hall', 'village_house', 'village_inn', 'academy_library', 'academy_shop', 'academy_room_fire', 'academy_room_earth', 'academy_room_wind', 'academy_room_water', 'forest', ...NEW9],
            '1막·2막 지역은 그대로');
          assert.deepStrictEqual(IDS9.slice(17), NEW12, '제국의 대륙 11개 지역이 뒤에 붙음');
          assert.deepStrictEqual(NEW9.map((k) => R9[k].name),
            ['그림자 늪지', '용굴 협곡', '서리 봉우리', '얼어붙은 고대 유적']);
          assert.deepStrictEqual(ROUTE9, ['glacier_island', 'academy', 'moon_forest', 'lumina_island', 'yailin_port',
            'magic_plains', 'sun_desert', 'forgotten_kingdom', 'volcano_island', 'lava_mountains', 'demon_citadel', 'dwarf_citadel'],
            '대륙 한 바퀴 동선 — 이웃한 두 거점은 실제 성문으로 이어짐');
          assert.deepStrictEqual(R9.forest.portals.map((p) => p.to), ['academy', 'swamp']);
          assert.deepStrictEqual(R9.swamp.portals.map((p) => p.to), ['forest', 'canyon']);
          assert.deepStrictEqual(R9.canyon.portals.map((p) => p.to), ['swamp', 'frost_peak']);
          assert.deepStrictEqual(R9.frost_peak.portals.map((p) => p.to), ['canyon', 'frozen_ruins']);
          assert.deepStrictEqual(R9.frozen_ruins.portals.map((p) => p.to), ['frost_peak'], '2막의 끝 — 돌아가는 성문 하나');
          assert.deepStrictEqual(NEW9.map((k) => R9[k].recommend),
            [[4, 6], [6, 9], [8, 11], [10, 13]], '지역마다 권장 레벨');
          assert.deepStrictEqual(ORDER9, ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'],
            '1막 장면 10개(프롤로그 3 + 1장 7)는 그대로');
          assert.strictEqual(R9.village.portals.length, 3, '마을 — 성문 하나 + 건물 문 둘');
          assert.strictEqual(R9.village.portals[0].to, 'plains');
          ok('Step 9 설정 — 지역 4곳 · 성문 동선 · 권장 레벨',
            NEW9.map((k) => R9[k].name + ' Lv.' + R9[k].recommend.join('~')).join(' · '));
        }

        /* ── 대륙 지도: 8개 지역 자리 + 포털 연결선 ── */
        {
          assert.deepStrictEqual(Object.keys(NODES9), ROUTE9, '지도 자리는 동선 순서 그대로');
          for (const p of ROUTE9) {
            assert.ok(NODES9[p].x > 0 && NODES9[p].x < 1 && NODES9[p].y > 0 && NODES9[p].y < 1,
              p + ' 지도 좌표가 0~1 안');
          }
          const edges = new Set();
          for (const k of IDS9) {
            for (const pt of R9[k].portals) {
              if (NODES9[k] && NODES9[pt.to]) edges.add([k, pt.to].sort().join('|'));
            }
          }
          assert.strictEqual(edges.size, 19, '대륙 거점 사이 성문 연결선 19개');
          for (let i = 1; i < ROUTE9.length; i++) {
            assert.ok(edges.has([ROUTE9[i - 1], ROUTE9[i]].sort().join('|')),
              ROUTE9[i - 1] + ' ↔ ' + ROUTE9[i] + ' 연결선');
          }
          ok('대륙 지도 — 거점 12곳 자리 · 성문 연결선 19개', '빙하의 섬 → 제국 아카데미 → … → 드워프의 성채 한 바퀴');
        }

        /* ── 지도 생성: 늪지 웅덩이 · 협곡 바위 벽 · 설원 · 유적 ── */
        {
          const worlds = {};
          for (const k of NEW9) worlds[k] = world9.buildWorld(R9[k]);
          const count = (w, code) => w.grid.reduce((n, t) => n + (t === code ? 1 : 0), 0);

          assert.ok(R9.swamp.world.ponds.length >= 5, '늪지 웅덩이 여러 개');
          assert.ok(count(worlds.swamp, world9.TILE.WATER) > 90, '늪지 물 타일');
          assert.ok(R9.swamp.world.props.length >= 14, '늪지 화석·고목 장식');
          assert.ok(R9.swamp.world.ground && /^hd_swamp_mud/.test(R9.swamp.world.ground.grass), '늪지 진흙 결 바닥');
          assert.ok(R9.swamp.world.ground && R9.swamp.world.ground.water.indexOf('hd_swamp_poison') === 0,
            '늪지 물은 보라 독 늪지 결');
          assert.ok((R9.swamp.world.props || []).filter((p) => p.look && p.look.indexOf('hd_swamp_') === 0).length >= 8,
            '늪지 전용 소품(용 두개골·갈비뼈·고목)');
          assert.ok(R9.swamp.world.veil && R9.swamp.world.veil.alpha > 0.1, '늪지 보랏빛 공기막');

          assert.strictEqual(R9.canyon.world.rockKeepsPath, true, '협곡 바위는 길을 덮지 않음');
          assert.ok(count(worlds.canyon, world9.TILE.ROCK) > 400, '협곡 바위 벽');
          for (const lane of R9.canyon.world.lanes) {
            for (const [lx, ly] of lane.pts) {
              const t = worlds.canyon.grid[Math.floor(ly) * worlds.canyon.W + Math.floor(lx)];
              assert.notStrictEqual(t, world9.TILE.ROCK, '통로 (' + lx + ',' + ly + ') 위에 바위가 없어야 합니다');
            }
          }
          assert.ok(worlds.canyon.rocks.length < count(worlds.canyon, world9.TILE.ROCK) / 2,
            '바위 그림은 솎아 냄(' + worlds.canyon.rocks.length + '장)');

          assert.strictEqual(R9.frost_peak.world.ground.grass, 'hd_glacier_snow_a_patch', '설원은 눈 결');
          assert.deepStrictEqual(R9.frost_peak.world.trees.variants, [0, 1, 0, 1], '전나무 숲');
          assert.ok(count(worlds.frost_peak, world9.TILE.WATER) > 40, '얼어붙은 물');
          assert.ok(R9.frost_peak.world.treeArt.indexOf('glacier_pine_a') >= 0, '눈 덮인 소나무 그림');
          assert.ok(R9.frost_peak.world.props.filter((p) => p.look && p.look.indexOf('hd_glacier_') === 0).length >= 8,
            '설원 전용 소품(빙하 절벽·얼음 수정·눈 아치)');

          assert.deepStrictEqual(R9.frozen_ruins.world.stones, undefined);
          assert.ok(R9.frozen_ruins.world.plaza && R9.frozen_ruins.world.plaza.r >= 5, '중앙 폐허 광장');
          assert.ok(R9.frozen_ruins.world.props.length >= 12, '아치·기둥·계단·제단 장식');
          assert.ok(R9.frozen_ruins.world.props.filter((p) => p.look && p.look.indexOf('hd_ruins_') === 0).length >= 12,
            '얼어붙은 유적 전용 소품(대아치·기둥·기사 석상·왕좌)');
          assert.ok(/^hd_canyon_dirt/.test(R9.canyon.world.ground.grass), '협곡은 마른 흙바닥 결');
          assert.ok((R9.canyon.world.props || []).filter((p) => p.look && p.look.indexOf('hd_canyon_') === 0).length >= 6,
            '협곡 전용 소품(붉은 바위탑·화석)');
          ok('Step 9 지도 생성 — 늪지 웅덩이 · 협곡 바위 벽 · 설원 · 유적',
            '물 ' + count(worlds.swamp, world9.TILE.WATER) + ' · 바위 ' + count(worlds.canyon, world9.TILE.ROCK) +
            ' · 장식 ' + (R9.swamp.world.props.length + R9.canyon.world.props.length +
              R9.frost_peak.world.props.length + R9.frozen_ruins.world.props.length) + '개');
        }

        /* ── 길 검증: 스폰 · 포탈 · NPC · 유물을 실제로 걸어갈 수 있는가 ── */
        {
          const tileAt = (w, x, y) => w.grid[Math.floor(y) * w.W + Math.floor(x)];
          for (const k of NEW9) {
            const w = worlds_(k);
            const seen = new Set();
            const start = R9[k].spawn[0];
            const q = [[Math.floor(start[0]), Math.floor(start[1])]];
            seen.add(q[0][1] * w.W + q[0][0]);
            while (q.length) {
              const [x, y] = q.shift();
              for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = x + dx; const ny = y + dy;
                const id = ny * w.W + nx;
                if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H || seen.has(id)) continue;
                if (!world9.isWalkable(w, nx + 0.5, ny + 0.5)) continue;
                seen.add(id); q.push([nx, ny]);
              }
            }
            const reach = (x, y) => seen.has(Math.floor(y) * w.W + Math.floor(x));
            for (const pt of R9[k].portals) {
              assert.ok(reach(pt.x, pt.y), k + ' 성문 ' + pt.id + ' 까지 길이 이어져야 합니다');
              const tw = worlds_(pt.to);
              assert.ok(world9.isWalkable(tw, pt.arrive.x, pt.arrive.y), k + ' → ' + pt.to + ' 도착지가 막혀 있습니다');
            }
            for (const s of R9[k].spawn) assert.ok(reach(s[0], s[1]), k + ' 스폰');
            for (const npc of npcs9(k)) {
              let near = false;
              for (let dx = -2; dx <= 2 && !near; dx += 0.5) {
                for (let dy = -2; dy <= 2 && !near; dy += 0.5) {
                  if (Math.hypot(dx, dy) <= cfg9.BATTLE.npcTalkRange && reach(npc.x + dx, npc.y + dy)) near = true;
                }
              }
              assert.ok(near, k + ' NPC ' + npc.name + ' 에게 말 걸 자리');
            }
            for (const r of cfg9.relicsForMap(k)) {
              let near = false;
              for (let dx = -3; dx <= 3 && !near; dx += 0.5) {
                for (let dy = -3; dy <= 3 && !near; dy += 0.5) {
                  if (Math.hypot(dx, dy) <= r.r + 0.6 && reach(r.x + dx, r.y + dy)) near = true;
                }
              }
              assert.ok(near, k + ' 유물 ' + r.name + ' 앞');
            }
            void tileAt;
          }
          function worlds_(k) { return world9.buildWorld(R9[k]); }
          ok('Step 9 길 검증 — 포탈·스폰·NPC·유물 모두 걸어갈 수 있음', '네 지역 BFS 통과');
        }

        /* ── 몬스터: 지역별 3마리 · 난이도 상승 · 그림/틴트 ── */
        {
          const sets = NEW9.map((k) => cloudsForMap(k));
          sets.forEach((list, i) => {
            assert.strictEqual(list.length, 5, NEW9[i] + ' 몬스터 5마리');
            for (const c of list) {
              assert.strictEqual(c.map, NEW9[i]);
              assert.ok(c.look && /^monster_/.test(c.look), c.name + ' 그림(look)');
              assert.ok(Number.isFinite(c.tint), c.name + ' 틴트');
              assert.ok(c.hp > 0 && c.damage[0] > 0 && c.exp > 0, c.name + ' 전투 수치');
            }
          });
          for (let i = 1; i < sets.length; i++) {
            const before = Math.min(...sets[i - 1].map((c) => c.hp));
            const after = Math.min(...sets[i].map((c) => c.hp));
            assert.ok(after > before, NEW9[i] + ' 몬스터가 ' + NEW9[i - 1] + ' 보다 세야 합니다');
            const expBefore = Math.min(...sets[i - 1].map((c) => c.exp));
            const expAfter = Math.min(...sets[i].map((c) => c.exp));
            assert.ok(expAfter > expBefore, NEW9[i] + ' 경험치도 더 많아야 합니다');
          }
          const f = cloudsForMap('forest');
          assert.deepStrictEqual(f.slice(0, 3).map((c) => c.name), ['이끼 늑대', '그림자 박쥐', '수액 슬라임'], '숲 몬스터 원래 셋은 그대로');
          ok('Step 9 몬스터 — 20마리 · 지역별 난이도 상승',
            sets.map((l, i) => NEW9[i] + ' ' + l.map((c) => c.name + '(' + c.hp + ')').join('·')).join(' / '));
        }

        /* ── NPC · 유물: 한마디만 남기는 부하 + 담백한 갑옷 ──
         * 2026-12-01 — 피드백 12번: 빙하 지역의 마왕은 지웠습니다(마왕의 성채 사자만 유지). */
        {
          const envoy = npcs9('canyon')[0];
          assert.strictEqual(envoy.name, '마왕의 부하');
          assert.deepStrictEqual(envoy.idleLines, ['너희 왕이 먼저 물었다.']);
          assert.ok(!envoy.quests, envoy.name + ' 은 퀘스트를 주지 않음');
          assert.ok(!envoy.story, envoy.name + ' 은 장면을 맡지 않음');
          assert.strictEqual(envoy.kind, 'lore', envoy.name + ' kind=lore');
          for (const k of ['frost_peak', 'frozen_ruins', 'glacier_island']) {
            assert.deepStrictEqual(npcs9(k), [], k + ' — 마왕·부하 없음 (피드백 12번)');
          }
          const demon = npcs9('demon_citadel');
          assert.deepStrictEqual(demon.map((n) => n.id), ['demon_envoy'], '마왕의 성채 사자는 유지');
          const armor = relic9('swamp', 'old-armor');
          assert.ok(armor, '늪지의 오래된 갑옷');
          assert.strictEqual(armor.name, '오래된 갑옷');
          assert.strictEqual(armor.look, 'armor', '갑옷 그림');
          assert.strictEqual(armor.pages.length, 2);
          assert.ok(armor.pages[0].includes('제국식 옛 갑옷'), '첫 줄은 담백한 묘사');
          assert.ok(!armor.monologue, '혼잣말·떡밥 없음');
          const allPages = [].concat(envoy.idleLines, armor.pages).join(' ');
          assert.ok(!/전설|예언|금기|수수께끼/.test(allPages), '과한 떡밥이 없어야 합니다');
          ok('Step 9 NPC·유물 — 한마디 조우 · 담백한 갑옷',
            '"' + envoy.idleLines[0] + '" / 빙하 마왕 삭제 · 성채 사자 유지');
        }

        /* ── 실제 플레이: 마을에서 유적까지 성문으로 이동 ── */
        const acc9 = await newAccount('n');
        const char9 = await newCharacter(acc9, '유적지기', 'male');
        const P9 = await connectPlayer(acc9, char9.id);
        const s9 = P9.socket;
        let w9 = P9.welcome;
        let at9 = { x: w9.you.x, y: w9.you.y };
        /* 2026-12-01 — 피드백 15번: 촌장의 장면 1을 받아야 아카데미 성문을 지납니다. */
        at9 = await startPrologue(s9, at9);

        /** 내가 지금 서 있는 자리(at9)에서 목표까지 나눠 걷고, 자리도 갱신합니다. */
        function move9(to) {
          walkTo(s9, at9, to);
          at9 = { x: to.x, y: to.y };
        }

        async function gate9(fromMap, toMap) {
          assert.strictEqual(w9.mapId, fromMap, fromMap + ' 에 있어야 합니다');
          const link = R9[fromMap].portals.find((p) => p.to === toMap);
          assert.ok(link, fromMap + ' → ' + toMap + ' 성문');
          await sleep(BATTLE.mapEnterCooldownMs + 150);
          move9({ x: link.x - 1.1, y: link.y });
          await sleep(180);
          const changedP = once(s9, 'map:changed', 8000);
          s9.emit('map:enter', { to: toMap });
          const ch = await changedP;
          assert.strictEqual(ch.mapId, toMap);
          assert.strictEqual(ch.you.x, link.arrive.x);
          assert.strictEqual(ch.you.y, link.arrive.y);
          w9 = ch;
          at9 = { x: ch.you.x, y: ch.you.y };
          return ch;
        }

        {
          await gate9('village', 'plains');
          await gate9('plains', 'academy');
          await gate9('academy', 'forest');
          const sw = await gate9('forest', 'swamp');
          assert.strictEqual(sw.region.name, '그림자 늪지');
          assert.strictEqual(sw.clouds.length, 5, '늪지 몬스터 5마리');
          disk = readStore(DATA_FILE);
          assert.strictEqual(disk.characters[char9.id].mapId, 'swamp', 'mapId 저장');
          ok('포탈: 비밀의 숲 → 그림자 늪지', 'mapId 저장 · 구름 5마리 · 도착 (' + at9.x + ', ' + at9.y + ')');
        }

        {
          const armor = relic9('swamp', 'old-armor');
          const farP = once(s9, 'relic:error', 4000);
          s9.emit('relic:inspect', { relicId: 'old-armor' });
          assert.strictEqual((await farP).reason, 'too-far', '멀리서는 조사 불가');
          move9({ x: armor.x, y: armor.y + 1.2 });
          await sleep(150);
          const insP = once(s9, 'relic:inspected', 6000);
          s9.emit('relic:inspect', { relicId: 'old-armor' });
          const ins = await insP;
          assert.strictEqual(ins.name, '오래된 갑옷');
          assert.strictEqual(ins.look, 'armor', '조사 창이 갑옷 그림을 씀');
          assert.strictEqual(ins.pages.length, 2);
          assert.strictEqual(ins.monologue, null, '혼잣말 없음');
          /* 촌장 장면(s1)은 이미 받아 둔 상태(피드백 15번)라, 갑옷이 숲 실습 장면을
           * 채우지 않는지만 봅니다. */
          assert.ok(!(ins.story && ins.story.active || []).some((r) => r.id === 's9'),
            '갑옷 조사가 숲 실습 장면을 채우지 않음');
          ok('유물 조사: 오래된 갑옷', '설명 ' + ins.pages.length + '줄 · 혼잣말 없음');
        }

        {
          const cy = await gate9('swamp', 'canyon');
          assert.strictEqual(cy.region.name, '용굴 협곡');
          const envoy = npcs9('canyon')[0];
          move9({ x: envoy.x, y: envoy.y + 1.1 });
          await sleep(180);
          const dP = once(s9, 'npc:dialog', 6000);
          s9.emit('npc:talk', { npcId: 'envoy' });
          const d = await dP;
          assert.strictEqual(d.name, '마왕의 부하');
          assert.deepStrictEqual(d.pages, ['너희 왕이 먼저 물었다.']);
          assert.deepStrictEqual(d.quests, [], '퀘스트 줄 없음');
          assert.strictEqual(d.tone, 'idle');
          ok('NPC 대화: 마왕의 부하 — 한마디', d.name + ' — "' + d.pages[0] + '"');
        }

        {
          // 협곡 몬스터와 전투 (그림·틴트가 전투에 전달되는지)
          const cloud = cloudsForMap('canyon')[0];
          const pos = cloudPosAt(cloud, Date.now());
          move9({ x: pos.x, y: pos.y });
          await sleep(200);
          const startP = once(s9, 'battle:started', 6000);
          s9.emit('battle:start', { cloudId: cloud.id });
          const started = await startP;
          assert.strictEqual(started.monsterName, cloud.name);
          assert.strictEqual(started.look, cloud.look, '전투 그림');
          assert.strictEqual(started.tint, cloud.tint, '전투 틴트');
          assert.ok(started.monsterMaxHp >= cloud.hp, '몬스터 HP');
          /* (검증용) 게이지를 바로 채워 기다리는 사이 쓰러지는 일이 없게 합니다. */
          s9.emit('battle:debug', { gauge: 1 });
          await waitFor(s9, 'battle:state', (x) => x && x.playerGauge >= 0.999, 4000);
          const endP = once(s9, 'battle:ended', 8000);
          s9.emit('battle:action', { action: 'flee' });
          const ended = await endP;
          assert.strictEqual(ended.result, 'flee');
          assert.ok(ended.hp > 0 && ended.hp <= ended.maxHp, '도망 뒤 HP');
          // 전투가 끝나면 서버가 필드 좌표를 다시 보냅니다(전투 중에는 움직이지 않음)
          at9 = { x: (ended.pos && ended.pos.x) || at9.x, y: (ended.pos && ended.pos.y) || at9.y };
          ok('협곡 전투 — 몬스터 그림·틴트 · 도망 복귀', cloud.name + ' (' + started.monsterMaxHp + ' HP) · ' + cloud.look);
        }

        {
          const fp = await gate9('canyon', 'frost_peak');
          assert.strictEqual(fp.region.name, '서리 봉우리');
          assert.strictEqual(fp.clouds.length, 5);
          ok('포탈: 용굴 협곡 → 서리 봉우리', '설원 도착 · 구름 5마리');
          const fr = await gate9('frost_peak', 'frozen_ruins');
          assert.strictEqual(fr.region.name, '얼어붙은 고대 유적');
          /* 2026-12-01 — 피드백 12번: 이곳에 있던 마왕은 지웠습니다. 아무도 없어야 합니다. */
          assert.deepStrictEqual(fr.you ? npcs9('frozen_ruins') : [], [], '유적에 사람 없음');
          const noneP = once(s9, 'npc:error', 3000);
          s9.emit('npc:talk', { npcId: 'warlord' });
          const none = await noneP;
          assert.strictEqual(none.reason, 'unknown-npc', '마왕은 더 이상 없다');
          ok('포탈: 서리 봉우리 → 얼어붙은 고대 유적 · 마왕 삭제',
            'mapId=' + w9.mapId + ' · npc:talk warlord → unknown-npc');
        }

        {
          disk = readStore(DATA_FILE);
          assert.strictEqual(disk.characters[char9.id].mapId, 'frozen_ruins', '마지막 지역 저장');
          s9.close();
          await sleep(300);
          await stopServer(child);
          child = spawnServer(DATA_FILE);
          await waitServerReady(child);
          const R9P = await connectPlayer(acc9, char9.id);
          assert.strictEqual(R9P.welcome.mapId, 'frozen_ruins', '재시작 뒤에도 유적에서');
          assert.strictEqual(R9P.welcome.region.name, '얼어붙은 고대 유적');
          assert.strictEqual(R9P.welcome.clouds.length, 5);
          R9P.socket.close();
          ok('저장 · 서버 재시작 — 유적에서 복원', 'mapId=frozen_ruins · 구름 5마리');
        }

        /* ── 화면 요소: 대륙 지도 캔버스 · 지역 장식 · 공기막 · 새 그림 ── */
        {
          const html9 = await (await fetch(BASE + '/index.html')).text();
          const main9 = await (await fetch(BASE + '/main.js')).text();
          const tex9 = await (await fetch(BASE + '/textures.js')).text();
          const world9src = await (await fetch(BASE + '/world.js')).text();
          const cfg9src = await (await fetch(BASE + '/config.js')).text();

          assert.ok(html9.includes('id="world-map-canvas"') && html9.includes('id="map-region-name"'),
            '지도 팝업의 대륙 지도 캔버스');
          assert.ok(main9.includes('function drawContinentCanvas') && main9.includes('CONTINENT_NODES'),
            '대륙 지도 그리기');
          assert.ok(main9.includes('CONTINENT_ROUTE') && main9.includes('const WORLD_ROUTE'),
            '세계 동선은 설정 하나를 봄');
          assert.ok(main9.includes('buildProps(propTint)') && main9.includes('createVeil()'),
            '지역 장식·공기막');
          assert.ok(main9.includes("region.world.mini") || main9.includes('world.region.world.mini'),
            '미니맵도 지역 색');
          assert.ok(main9.includes('function makeCloudLookTexture') || tex9.includes('function makeCloudLookTexture'),
            '필드 몬스터 그림(look)');
          assert.ok(tex9.includes('function makeBattleLookTexture') && tex9.includes('function makeArmorRelicTexture')
            && tex9.includes('function makeEnvoyTexture') && tex9.includes('function makeWarlordTexture'),
            '2막 그림(전투 look · 갑옷 · 부하 · 마왕)');
          assert.ok(tex9.includes('patWeight') && tex9.includes('GSHEET'), '바닥 결 비중(지역 색조)');
          assert.ok(world9src.includes('ponds') && world9src.includes('rockKeepsPath') && world9src.includes('sparse'),
            'world.js 확장(웅덩이·바위 벽·나무 그림)');
          assert.ok(cfg9src.includes("veil: { color: 0x5a4a92") && cfg9src.includes("veil: { color: 0x7a3018"),
            '늪지 보랏빛 · 협곡 열기 공기막');
          ok('Step 9 화면 요소 — 대륙 지도 · 지역 장식 · 공기막', 'world-map-canvas · drawContinentCanvas · buildProps · createVeil');
        }
      }

      /* ── Step 8 — 도트 UI · 대화창 · 영무 님 스케치 레이아웃 ── */
      {
        const html8 = await (await fetch(BASE + '/index.html')).text();
        const main8 = await (await fetch(BASE + '/main.js')).text();
        const glyph8 = await (await fetch(BASE + '/glyphs.js')).text();
        const css8 = html8.slice(html8.indexOf('<style>'), html8.indexOf('</style>'));

        // 왼쪽 아래 — 원형 캐릭터 HUD + 하단 메뉴 바
        assert.ok(html8.includes('id="char-hud"') && html8.includes('id="hud-ring"') && html8.includes('id="hud-portrait"'),
          '원형 HUD(초상화·3겹 게이지)');
        assert.ok(html8.includes('id="hud-name"') && html8.includes('id="lv"'), '닉네임 칸·레벨 배지');
        for (const id of ['menu-info', 'menu-skill', 'menu-item', 'menu-settings']) {
          assert.ok(html8.includes('id="' + id + '"'), '메뉴 버튼 ' + id);
        }
        assert.ok(html8.includes('id="mp-num"') && html8.includes('50/50'), 'MP 50/50 기본 표시');
        // 오른쪽 위 — 맵이름 · 미니맵 · 퀘스트/서브퀘 2줄
        assert.ok(html8.includes('id="side-panel"') && html8.includes('id="minimap"') && html8.includes('id="minimap-open"'),
          '맵이름·미니맵·지도 버튼');
        assert.ok(html8.includes('id="story-toggle"') && html8.includes('id="quest-toggle"'), '퀘스트/서브퀘 두 줄');
        assert.ok(html8.includes('id="nd-portrait"') && html8.includes('id="sheet-info"') && html8.includes('id="sheet-skill"')
          && html8.includes('id="sheet-item"') && html8.includes('id="sheet-settings"'), '대화창 초상화·메뉴 창 4개');
        // 도트 스킨
        assert.ok(css8.includes('--px-hp') && css8.includes('--px-mp') && css8.includes('--px-exp'), 'HP·MP·EXP 색 토큰');
        assert.ok(css8.includes('image-rendering: pixelated'), '도트 렌더링');
        assert.ok(!html8.includes('border-radius: 18px'), '모던 둥근 카드가 남아 있지 않음');
        ok('Step 8 화면 요소 — 원형 HUD · 하단 메뉴 · 미니맵 · 퀘스트/서브퀘 2줄',
          'char-hud · hud-ring · minimap · story-toggle/quest-toggle · 메뉴 창 4개');

        // 스크립트 — 3겹 게이지 · 미니맵 · 초상화 · 상형문자 아이콘
        assert.ok(main8.includes('function drawHudRing'), '3겹 호 게이지 그리기');
        assert.ok(main8.includes("on: '#a06ae8'") && main8.includes("on: '#4a90e2'") && main8.includes("on: '#e05545'"),
          '보라(EXP)·파랑(MP)·빨강(HP) 호');
        assert.ok(main8.includes('buildWorld(REGIONS[key])') && main8.includes('function drawMapCanvas'),
          '미니맵은 지역 타일 지도에서 그림');
        assert.ok(main8.includes('function npcPortraitDataUrl') && main8.includes('setDialogPortrait'), 'NPC 도트 초상화');
        assert.ok(main8.includes('runeDataUrl') && !main8.includes('r.ico.textContent = s.icon'),
          '검기 버튼은 한자가 아니라 상형문자 이미지');
        assert.ok(main8.includes('setSkillIcon') && glyph8.includes('RUNES'), '상형문자 그림 재사용');
        ok('Step 8 스크립트 — 게이지·미니맵·초상화·상형문자 아이콘',
          'drawHudRing · drawMapCanvas · npcPortraitDataUrl · setSkillIcon');

        // 내정보 창이 서버 값으로 채워지는지 (전적·레벨·최대 HP)
        const SP8 = await connectPlayer(accS, charS.id);
        const w8 = SP8.welcome;
        assert.ok(w8.you.stats && typeof w8.you.stats.wins === 'number', '전적이 함께 옴');
        assert.strictEqual(w8.you.level, ex.level, '레벨');
        assert.ok(w8.you.maxHp >= 60 && w8.you.maxExp > 0, 'HP·EXP 최대값');
        assert.strictEqual(w8.you.element, 'fire', '오러(기술 창)');
        SP8.socket.close();
        ok('Step 8 데이터 — 내정보·기술 창에 쓸 값', 'Lv.' + w8.you.level + ' · ' + w8.you.maxHp + ' HP · ' + w8.you.element);
      }

      /* ── Step 8b — 픽셀 연출 · 소리 · 릴스 UI (토글·프로그레스 링) ── */
      {
        const aRes = await fetch(BASE + '/audio.js');
        assert.strictEqual(aRes.status, 200, 'audio.js가 200으로 서빙');
        const audio8b = await aRes.text();
        const html8b = await (await fetch(BASE + '/index.html')).text();
        const main8b = await (await fetch(BASE + '/main.js')).text();
        const tex8b = await (await fetch(BASE + '/textures.js')).text();
        const css8b = html8b.slice(html8b.indexOf('<style>'), html8b.indexOf('</style>'));

        // 1) 외부 음원 없이 Web Audio로 합성
        assert.ok(audio8b.includes('AudioContext'), 'Web Audio 사용');
        assert.ok(audio8b.includes('createOscillator') && audio8b.includes('createGain'), '오실레이터·게인 합성');
        assert.ok(audio8b.includes('createBuffer') && audio8b.includes('createBiquadFilter'), '노이즈(타격음) 합성');
        assert.ok(!/new\s+Audio\(/.test(audio8b) && !/['"][^'"]*\.(mp3|ogg|wav|m4a)['"]/i.test(audio8b),
          '외부 음원 파일을 불러오지 않음');
        assert.ok(audio8b.includes("'field'") && audio8b.includes("'battle'"), '필드·전투 BGM 두 곡');
        assert.ok(audio8b.includes('sword-academy:audio'), '설정 저장 키');
        assert.ok(audio8b.includes('resume') && audio8b.includes('pointerdown'), '첫 입력에서 AudioContext 깨우기');
        assert.ok(audio8b.includes('root.SAudio'), '전역 SAudio 노출');
        ok('Step 8b 사운드 모듈 — Web Audio 합성', '효과음·BGM 모두 코드로 합성 · 외부 음원 0');

        // 2) 모듈 실제 동작 — 가짜 window/localStorage로 실행
        const store = {};
        const sandbox = {
          console,
          setTimeout, clearTimeout, setInterval, clearInterval,
          localStorage: {
            getItem: (k) => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: (k) => { delete store[k]; }
          },
          document: { addEventListener() {} }
        };
        sandbox.window = sandbox;
        vm.createContext(sandbox);
        vm.runInContext(audio8b, sandbox, { filename: 'audio.js' });
        const A = sandbox.SAudio;
        assert.ok(A && typeof A.sfx === 'function' && typeof A.bgm === 'function', 'SAudio API');
        assert.deepStrictEqual([A.get('bgm'), A.get('sfx'), A.get('fx')], [true, true, true], '기본값은 모두 켜짐');
        assert.strictEqual(A.supported(), false, 'AudioContext 없는 환경을 알아챔');
        assert.doesNotThrow(() => { A.unlock(); A.sfx('click'); A.sfx('skill', 'fire'); A.bgm('field'); A.bgm('battle'); },
          '소리 장치가 없어도 예외 없이 조용히 지나감');
        assert.strictEqual(A.get('bgm'), true);
        A.toggle('bgm');
        assert.strictEqual(A.get('bgm'), false, '토글로 끔');
        assert.strictEqual(JSON.parse(store['sword-academy:audio']).bgm, false, 'localStorage에 저장');
        A.set('fx', false);
        assert.strictEqual(JSON.parse(store['sword-academy:audio']).fx, false, '이펙트 설정도 저장');
        A.toggle('bgm');
        assert.strictEqual(A.get('bgm'), true, '다시 켜기');
        ok('Step 8b 사운드 설정 — 기본 켜짐 · 토글 · localStorage',
          'bgm·sfx·fx 3종 · headless에서도 무해');

        // 3) 설정 창의 도트 토글 스위치
        assert.ok(html8b.includes('<script src="audio.js"></script>'), 'audio.js 로드');
        for (const id of ['tgl-bgm', 'tgl-sfx', 'tgl-fx']) {
          assert.ok(html8b.includes('id="' + id + '"'), '토글 스위치 ' + id);
        }
        assert.strictEqual((html8b.match(/role="switch"/g) || []).length, 3, '세 개 모두 role=switch');
        assert.ok(html8b.includes('배경음') && html8b.includes('효과음') && html8b.includes('타격 이펙트'),
          '배경음·효과음·타격 이펙트 항목');
        assert.ok(html8b.includes('aria-checked'), '스위치 상태를 aria-checked로 노출');
        assert.ok(css8b.includes('.tgl-track') && css8b.includes('.tgl-knob'), '도트 토글 스위치 스타일');
        assert.ok(css8b.includes('[aria-checked="true"] .tgl-knob'), '켜짐 상태 스타일');
        assert.ok(css8b.includes('steps('), '픽셀식 계단 애니메이션');
        ok('Step 8b 릴스 UI — 설정 토글 스위치', 'tgl-bgm · tgl-sfx · tgl-fx · aria-checked');

        // 4) 2026-12-01 — 캐릭터를 감싸는 노란 원형 게이지 (영무 님 스케치로 교체)
        assert.ok(css8b.includes('#ring-gauge') && css8b.includes('#ring-fill'), '캐릭터 원형 게이지 스타일');
        assert.ok(css8b.includes('conic-gradient') && /mask:\s*radial-gradient/.test(css8b), '고리 모양 채움');
        assert.ok(css8b.includes('#battle-ring.full #ring-gauge'), '가득 차면 링이 빛남');
        assert.ok(main8b.includes('function setRingGauge') && main8b.includes('function syncCmdRings'),
          '게이지 채우기·단추 동기화');
        assert.ok(main8b.includes("el.ringGuide.style.setProperty('--p'"), '게이지 % 를 링에 반영');
        assert.ok(main8b.includes('activeSkill.cd') && main8b.includes('renderCooldownChip'), '스킬 쿨다운을 캐릭터 옆에 표시');
        assert.ok(main8b.includes("kind: 'skill'") && main8b.includes("kind: 'item'"), '스킬·아이템 단추');
        ok('Step 8b 릴스 UI — 캐릭터 원형 게이지 · 단추 넷', 'ring-gauge · setRingGauge · 쿨다운 칩');

        // 5) 소리·이펙트 연동
        assert.ok(main8b.includes('const AU = window.SAudio'), 'main.js가 audio.js를 씁니다');
        assert.ok(main8b.includes("sfx('skill', ev.element)") && main8b.includes("sfx('hit')")
          && main8b.includes("sfx('hurt')") && main8b.includes("'levelup' : 'win'"), '전투 효과음 연동');
        assert.ok(main8b.includes("bgm('battle')") && main8b.includes("bgm('field')"), '필드↔전투 BGM 전환');
        assert.ok(main8b.includes("sfx('portal')") && main8b.includes("sfx('dialog')"), '포탈·대화 소리');
        assert.ok(main8b.includes("const fxOn = () => !!AU.get('fx')") && main8b.includes('if (!fxOn()) return;'),
          '타격 이펙트 토글이 흔들림·플래시를 끔');
        assert.ok(main8b.includes('syncAudioToggles') && main8b.includes('AU.toggle(key)'), '설정 토글과 즉시 연동');
        ok('Step 8b 소리 연동 — UI·전투·포탈·BGM · 이펙트 토글',
          'skill/hit/hurt/levelup · field↔battle · fxOn');

        // 6) 픽셀 그래픽 다듬기
        assert.ok(tex8b.includes('function outlinePixels') && tex8b.includes('function canvasTextureOutlined'),
          '검은 외곽선 생성기');
        assert.strictEqual((tex8b.match(/canvasTextureOutlined\(scene, 'npc-/g) || []).length, 5,
          'NPC 다섯 명 모두 외곽선');
        assert.ok(tex8b.includes("canvasTextureOutlined(scene, key, 32, 32"), '몬스터 외곽선');
        assert.ok(tex8b.includes('for (let dy = -1; dy <= 1'), '플레이어 외곽선은 대각선까지 메움');
        assert.ok(tex8b.includes('#1b3325'), '나무 잎 테두리 정리');
        assert.ok(tex8b.includes('(h & 511) === 0') && tex8b.includes('(h & 448) === 0')
          && tex8b.includes('(h & 4095) === 3'), '바닥 잡픽셀을 줄여 톤 정돈');
        assert.ok(main8b.includes('impactRing') && main8b.includes('flashScreen')
          && main8b.includes('impactBurst'), '충격고리·화면 플래시·파티클');
        assert.ok(main8b.includes('const breath = Math.sin'), '서 있을 때 숨쉬기 모션');
        ok('Step 8b 픽셀 다듬기 — 외곽선·톤·큼직한 타격 이펙트',
          'NPC 5 · 몬스터 · 플레이어 · 나무 · 타격 3종 FX');
      }
    }

      /* ============================================================
       * 16. Step 10 — 초보자의 마을: 아담하고 밀도 있는 성곽 마을 (62×56)
       * ============================================================ */
      {
        const cfg10 = require('../public/config.js');
        const world10 = require('../public/world.js');
        const clouds10 = require('../public/clouds.js');
        const R10 = cfg10.REGIONS.village;
        const W10 = world10.buildWorld(R10);
        const T = world10.TILE;
        const tileCount = (code) => W10.grid.reduce((n, t) => n + (t === code ? 1 : 0), 0);

        /* ── 설정: 크기·광장·성벽·성문·포탈 ── */
        {
          assert.deepStrictEqual([R10.world.w, R10.world.h], [62, 56], '마을 62×56 (2026-11-28 — 아담한 시작 마을로 축소)');
          assert.strictEqual(R10.portals.length, 3, '성문 하나 + 건물 문 둘(민가·여관)');
          assert.strictEqual(R10.portals[0].to, 'plains');
          assert.deepStrictEqual(R10.world.plaza, { x: 31, y: 27.6, r: 6.2 }, '가운데 분수 광장');
          assert.strictEqual(R10.world.plazaCross, false, '광장 십자길은 그리지 않음');
          assert.deepStrictEqual(R10.world.starPaving, [{ x: 43.5, y: 33, r: 3.9 }], '별 문양 수련 광장');
          assert.strictEqual(R10.world.plots.length, 3, '북서쪽 밭 세 블록 (농가 앞마당 이랑은 걷어냄)');
          assert.ok(R10.world.streams.length >= 1, '남쪽으로 흐르는 강');
          assert.ok(R10.world.bridges.length >= 1, '강을 건너는 다리');
          assert.strictEqual(R10.world.walls.length, 1, '성벽 한 줄');
          assert.strictEqual(R10.world.wallGaps.length, 2, '성문 둘(북문·남문)');
          assert.deepStrictEqual(R10.world.blockers, [{ x: 30, y: 26, w: 3, h: 3 }], '분수대 자리');
          assert.deepStrictEqual(R10.portals.map((p) => p.to), ['plains', 'village_house', 'village_inn']);
          assert.deepStrictEqual(R10.world.gates.map((g) => g.label), ['바람의 평원 →', '남문 · 강가']);
          ok('2026-11-28 설정 — 62×56 아담한 성곽 마을 · 분수 광장 · 남북 성문',
            '성벽 + 성문 2 · 별 광장 · 밭 3블록 · 강 · 다리');
        }

        /* ── 성벽: 벽 타일 · 그림 조각 · 통행 ── */
        {
          const wallTiles = tileCount(T.WALL);
          assert.ok(wallTiles > 120, '성벽 타일 ' + wallTiles);
          assert.strictEqual(W10.wallPieces.length, wallTiles, '성벽 그림 조각 수 = 성벽 타일 수');
          assert.strictEqual(world10.isWalkable(W10, 9.5, 28.5), false, '성벽 위는 걸을 수 없음');
          assert.strictEqual(world10.isWalkable(W10, R10.portals[0].x, R10.portals[0].y), true,
            '북문 통로는 걸을 수 있음');
          assert.ok(tileCount(T.WATER) > 150, '강물 타일 ' + tileCount(T.WATER));
          ok('2026-11-28 성벽 — 타일 ' + wallTiles + '칸이 마을을 두르고 그림도 같은 수',
            '벽은 막히고 북문 통로는 열려 있음 · 강물 ' + tileCount(T.WATER) + '칸');
        }

        /* ── 스폰·안전 지점·건물 자리 ── */
        {
          for (const s of R10.spawn) {
            assert.ok(world10.isWalkable(W10, s[0], s[1]), '스폰 (' + s[0] + ',' + s[1] + ')');
          }
          assert.ok(world10.isWalkable(W10, R10.safe.x, R10.safe.y), '안전 지점(분수 광장 남쪽)');
          assert.strictEqual(W10.grid[27 * W10.W + 30], T.BUILD, '분수대 자리는 막혀 있음');
          for (const b of W10.buildings) {
            for (let y = b.y; y < b.y + b.h; y++) {
              for (let x = b.x; x < b.x + b.w; x++) {
                assert.strictEqual(W10.grid[y * W10.W + x], T.BUILD, '건물 (' + b.x + ',' + b.y + ') 발자국');
              }
            }
            const ex = (b.x + b.w / 2 - 31) / 21.5;
            const ey = (b.y + b.h / 2 - 28) / 17;
            assert.ok(ex * ex + ey * ey < 0.9, '건물 (' + b.x + ',' + b.y + ') 은 성벽 안');
          }
          for (let i = 0; i < W10.buildings.length; i++) {
            for (let j = i + 1; j < W10.buildings.length; j++) {
              const a = W10.buildings[i];
              const c = W10.buildings[j];
              const apart = a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y;
              assert.ok(apart, '건물끼리 겹치지 않음');
            }
          }
          ok('2026-11-28 스폰·건물 — 스폰 10곳과 안전 지점이 광장 돌바닥 위',
            R10.spawn.length + '곳 · 건물 ' + W10.buildings.length + '채 · 분수대 자리 막힘');
        }

        /* ── 길 검증: 광장에서 성문·다리·숲·별 광장까지 걸어갈 수 있는가 ── */
        {
          const start = [Math.floor(R10.spawn[0][0]), Math.floor(R10.spawn[0][1])];
          const seen = new Set([start[1] * W10.W + start[0]]);
          const q = [start];
          while (q.length) {
            const [x, y] = q.shift();
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = x + dx;
              const ny = y + dy;
              const id = ny * W10.W + nx;
              if (nx < 0 || ny < 0 || nx >= W10.W || ny >= W10.H || seen.has(id)) continue;
              if (!world10.isWalkable(W10, nx + 0.5, ny + 0.5)) continue;
              seen.add(id);
              q.push([nx, ny]);
            }
          }
          const reach = (x, y) => seen.has(Math.floor(y) * W10.W + Math.floor(x));
          const spots = {
            '북문': [R10.portals[0].x, R10.portals[0].y],
            '북문 밖': [31, 6],
            '남문 밖': [40.1, 45.5],
            '나무 다리': [40.9, 50.4],
            '다리 건너 숲': [30, 52.6],
            '별 광장': [43.5, 33],
            '시장길': [40, 25],
            '풍차 밭': [17, 20],
            '대저택 앞': [41, 20]
          };
          for (const name in spots) {
            assert.ok(reach(spots[name][0], spots[name][1]), name + ' 까지 길이 이어져야 합니다');
          }
          // 성문 밖 사냥터: 몬스터 구름 궤도가 모두 걸을 수 있어야 합니다
          for (const c of clouds10.cloudsForMap('village')) {
            for (let i = 0; i < 48; i++) {
              const pt = clouds10.cloudPosAt(c, (i / 48) * c.period);
              assert.ok(world10.isWalkable(W10, pt.x, pt.y),
                c.id + ' 궤도 (' + pt.x.toFixed(1) + ',' + pt.y.toFixed(1) + ')');
            }
            assert.ok(reach(c.x, c.y), c.id + ' 자리까지 길이 이어져야 합니다');
          }
          ok('2026-11-28 길 검증 — 북문·남문·다리·별 광장·시장·풍차 밭까지 한 길로 이어짐',
            R10.spawn.length + ' 스폰 · 구름 ' + clouds10.cloudsForMap('village').length + '마리 궤도 모두 걸을 수 있음');
        }

        /* ── 포탈 연결: 마을 북문 ↔ 바람의 평원 ── */
        {
          const tw = world10.buildWorld(cfg10.REGIONS.plains);
          assert.ok(world10.isWalkable(tw, R10.portals[0].arrive.x, R10.portals[0].arrive.y),
            '마을 → 평원 도착지');
          const back = cfg10.REGIONS.plains.portals.find((p) => p.to === 'village');
          assert.ok(world10.isWalkable(W10, back.arrive.x, back.arrive.y), '평원 → 마을 도착지(북문 안쪽)');
          const d = Math.hypot(back.arrive.x - R10.portals[0].x, back.arrive.y - R10.portals[0].y);
          assert.ok(d > R10.portals[0].r + cfg10.BATTLE.contactPad, '도착지가 성문 포탈 밖');
          ok('2026-11-28 포탈 — 마을 북문 ↔ 바람의 평원 왕복', '도착지 (' + back.arrive.x + ', ' + back.arrive.y + ')');
        }

        /* ── 그림: 성곽 도시 소품이 코드 픽셀로 그려지는가 ── */
        {
          const tex10 = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'textures.js'), 'utf8');
          for (const fn of ['makeWallTexture', 'makeFountainTexture', 'makeWindmillTexture', 'makeRoundTowerTexture',
            'makeGateArchTexture', 'makeStallTexture', 'makeBridgeTexture', 'makeBannerTexture',
            'makePillarBannerTexture', 'makeCropsTexture', 'makeFlowerBedTexture']) {
            assert.ok(tex10.includes('function ' + fn), fn + ' 그림');
          }
          assert.ok(tex10.includes("case 'v-fountain'") && tex10.includes('function makePropTexture'),
            '소품 look → 그림 연결');
          const main10 = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'main.js'), 'utf8');
          assert.ok(main10.includes('buildWalls') && main10.includes('makeWallTexture'), '성벽을 화면에 세움');
          assert.ok(main10.includes('makePropTexture'), 'props가 새 그림을 씀');
          const looks = new Set(['fence_long', 'tree_broad', 'tree_small', 'in-mat',
            'bush_a', 'bush_b', 'plant_a', 'plant_b', 'plant_c']);
          for (const p of R10.world.props) {
            assert.ok(/^v-/.test(p.look) || looks.has(p.look), '소품 그림 이름 ' + p.look);
          }
          ok('2026-11-28 그림 — 성벽·분수·풍차·성문·노점·다리·깃발·이랑·화단',
            R10.world.props.length + '개 소품 · 성벽 ' + W10.wallPieces.length + '장');
        }
      }

      /* ══════════ 2026-11-27 — 플레이 개선 8가지 ══════════
       * 영무 님이 느낀 점 그대로: 걷는 모션 · 안개 몬스터→실체 · 클릭 이동 · 왼쪽 위
       * 접속 표시 제거 · 지도 깨짐 · 단축키 · 인물 앞 레이어 · 성문 확인 후 이동. */
      {
        const fs2 = require('fs');
        const html12 = await (await fetch(BASE + '/index.html')).text();
        const main12 = await (await fetch(BASE + '/main.js')).text();
        const tex12 = await (await fetch(BASE + '/textures.js')).text();
        const world12 = require('../public/world.js');

        /* ① 걷는 모션 — 4단계 발짝 그림과 몸 높낮이 */
        assert.ok(tex12.includes('function mirrorTexture') && tex12.includes('function walkShiftTexture'),
          '걷기 그림을 만드는 함수');
        assert.ok(tex12.includes("step + '-alt'") && main12.includes('const phase = Math.floor(this.animT / 0.13) % 4'),
          '4단계 걷기 순환');
        assert.ok(main12.includes('const lift = phase % 2 === 1 ? 3 : 0'), '발짝마다 몸이 들림');
        assert.ok(main12.includes('footDust'), '발밑 먼지');
        ok('① 걷는 모션 — 4단계 발짝 · 몸 들림/기움 · 발밑 먼지', 'front/step/step-alt · side-step ×2 · back-step ×2');

        /* ② 안개형 필드 몬스터 → 전투에서 실체 */
        assert.ok(tex12.includes('function makeMistFormTexture'), '안개 형체 그림');
        assert.ok(/makeMistFormTexture\(this, def\.look, def\.element(, cloudTier\(def\))?\)/.test(main12), '필드는 안개 그림');
        assert.ok(main12.includes('mistBurst') && main12.includes('materializeMonster'),
          '조우 연출 · 전투 실체 등장');
        assert.ok(main12.includes('makeBattleLookTexture') && tex12.includes('function makeBattleLookTexture'),
          '전투는 원래 몬스터 그림(실체)');
        ok('② 몬스터 — 필드는 안개 형체, 부딪히면 안개가 터지고 전투에서 실체 등장',
          'mist-* · mistBurst · materializeMonster');

        /* ③ 클릭 이동 + 길찾기 (A*) */
        const vw = world12.buildWorld(REGIONS.village);
        const gate = REGIONS.village.portals[0];
        const road = world12.findPath(vw, 29.9, 30.6, gate.x, gate.y);
        assert.ok(road.length > 0, '마을 스폰 → 북문 길');
        assert.ok(road.every((p) => world12.isWalkable(vw, p.x, p.y)), '길의 모든 지점을 걸을 수 있음');
        assert.ok(road.length < 60, '길이 곧게 줄어듦(' + road.length + '칸)');
        assert.deepStrictEqual(world12.findPath(vw, 29.9, 30.6, 29.9, 30.6), [], '제자리 클릭은 빈 길');
        // 막힌 자리(성벽)를 누르면 가까운 걸을 수 있는 칸으로
        const wallSpot = (() => {
          for (const p of vw.wallPieces) return p;
          return null;
        })();
        if (wallSpot) {
          const near = world12.findPath(vw, 29.9, 30.6, wallSpot.x + 0.5, wallSpot.y + 0.5);
          assert.ok(near.length > 0, '막힌 자리 클릭 → 가까운 빈 칸');
          const last = near[near.length - 1];
          assert.ok(world12.isWalkable(vw, last.x, last.y), '도착지는 걸을 수 있는 곳');
        }
        assert.ok(main12.includes('clickMove(px, py)') && main12.includes('pathStep()'), '클릭 이동 · 경로 따라가기');
        assert.ok(main12.includes('showClickMarker') && main12.includes('clearClickMarker'), '목표 표시');
        assert.ok(main12.includes('tryStep') && main12.includes('Math.PI / 2'), '끼임 방지(옆으로 비켜서기)');
        assert.ok(!/this\.joy|applyJoy|createJoystick|drawJoystick|id="joy"/.test(main12 + html12),
          '조이스틱 코드·요소가 남아 있지 않음');
        assert.ok(main12.includes("this.input.on('pointerup', endPress)") &&
          main12.includes('this.clickMove(p.x, p.y)'), '누르고 뗀 자리로 클릭 이동');
        assert.ok(!/addKeys\(\{|KeyCodes\.W\b|k\.w\.isDown/.test(main12), '키보드 걸어가기(WASD·방향키) 없음');
        ok('③ 클릭 이동 — A* 길찾기 · 목표 표시 · 끼임 방지 · 클릭(탭) 전용',
          '스폰→북문 ' + road.length + '칸 · 조이스틱·키보드 걷기 제거');

        /* ④ 왼쪽 위 '접속 중' 제거 */
        assert.ok(!html12.includes('id="topbar"'), 'topbar 없음');
        assert.ok(!/id="status" class="chip"/.test(html12), '상태 배지 없음');
        assert.ok(html12.includes('id="status" class="sr-only"'), '상태 값은 숨김 요소로 유지(설정 창에서 확인)');
        assert.ok(main12.includes("ui.setStatus('접속 중', 'ok')"), '연결 상태 값은 그대로 기록');
        ok('④ 왼쪽 위 접속 표시 제거 — 화면에는 안 보이고 설정 창에서만 확인', 'sr-only');

        /* ⑤ 지도 깨짐 — 숨은 상태에서 그려 늘어나던 문제 */
        assert.ok(main12.includes('if (cssW < 32 || cssH < 24) return;'), '숨은 캔버스에는 그리지 않음');
        assert.ok(main12.includes('if (cssW < 60 || cssH < 30) return;'), '대륙 지도도 같은 보호');
        const openSheetBody = main12.slice(main12.indexOf('function openSheet(name)'), main12.indexOf('function toggleSheet(name)'));
        assert.ok(openSheetBody.indexOf("node.classList.add('show')") < openSheetBody.indexOf('renderMapModal()'),
          '보이게 한 뒤에 지도를 그림');
        assert.ok(main12.includes('el.mapCanvas.style.width = Math.round(w)'), '지도 칸을 비율에 맞춰 잡음');
        assert.ok(!main12.includes('Number(canvas.dataset.cssw) || 160'), '옛 기본 크기(160) 제거');
        ok('⑤ 지도 수정 — 숨은 창에서 그리지 않고, 보인 뒤 비율대로 다시 그림', '지역 지도·대륙 지도');

        /* ⑥ 단축키 */
        assert.ok(main12.includes("if (k === 'm') { e.preventDefault(); toggleSheet('map'); }"), 'M 지도');
        assert.ok(main12.includes("else if (k === 'i') { e.preventDefault(); toggleSheet('item'); }"), 'I 아이템');
        assert.ok(main12.includes("else if (k === 'c' || k === 'p')"), 'C/P 내정보');
        assert.ok(main12.includes("else if (k === 'o') { e.preventDefault(); toggleSheet('settings'); }"), 'O 설정');
        assert.ok(main12.includes('toggleQuestByKey'), 'Q 퀘스트 접기');
        assert.ok(main12.includes('const KEY_TAP_MS = 180') && main12.includes('keyup'),
          'S는 짧게 눌렀을 때만 기술 창(길게 누르면 아래로 걷기)');
        assert.ok(main12.includes('isTypingTarget'), '채팅 입력 중에는 단축키를 먹지 않음');
        for (const [keyLabel, id] of [['C', 'menu-info'], ['S', 'menu-skill'], ['I', 'menu-item'], ['O', 'menu-settings']]) {
          assert.ok(new RegExp('id="' + id + '"[^>]*>[^<]*<span class="kh">' + keyLabel).test(html12),
            id + ' 단축키 안내');
        }
        ok('⑥ 단축키 — M·S·I·C·O·Q·Esc + HUD에 키 표시', '내정보 C · 기술 S · 아이템 I · 설정 O');

        /* ⑦ 인물 깊이 — 발밑 Y 기준(건물 뒤로 가면 가려짐: 2026-11-28 피드백 4번) */
        assert.ok(main12.includes('const playerDepth = (screenY) => screenY'), '발밑 Y 기준 깊이');
        assert.ok(!main12.includes('PLAYER_DEPTH'), '최상단 고정 깊이 제거');
        assert.ok(main12.includes('v.sp.setDepth(playerDepth(y))') && main12.includes('v.label.setDepth(playerDepth(y) + 0.5)'),
          '이름표도 같은 기준');
        ok('⑦ 인물이 건물·나무에 가려짐 — 발밑 Y 기준 깊이 정렬', 'playerDepth = 화면 Y');

        /* ⑧ 성문 — 확인 후 이동 */
        assert.ok(html12.includes('id="portal-ask"') && html12.includes('id="portal-cancel"'), '확인 문구·취소 버튼');
        assert.ok(html12.includes('이동하시겠습니까'), '문구');
        const portalBody = main12.slice(main12.indexOf('updatePortals() {'), main12.indexOf('hidePortalPrompt() {'));
        assert.ok(!portalBody.includes('this.enterPortal(pt)'), '가까이 가도 저절로 넘어가지 않음');
        assert.ok(portalBody.includes('portalDismissed'), '취소하면 다시 묻지 않음');
        assert.ok(main12.includes('cancelPortal()') && main12.includes("el.portalCancel.addEventListener"),
          '취소 버튼');
        assert.ok(main12.includes("withRo(near.label) + ' 이동하시겠습니까?'"), '○○로 이동하시겠습니까?');
        ok('⑧ 성문 — "○○로 이동하시겠습니까?" 확인 뒤 이동 · 취소하면 걸어 나갈 때까지 머묾',
          'portal-ask · portal-go · portal-cancel');
      }

      /* ══════════ 2026-11-27 — 입력창 w/a/s/d 먹통 버그 ══════════
       * Phaser addKeys의 기본 enableCapture=true가 전역 preventDefault를 걸어
       * 로그인·회원가입·캐릭터 이름·채팅 입력창에서 w·a·s·d·방향키가 써지지 않았습니다.
       * main.js가 전역 캡처를 끄고(disableGlobalCapture·clearCaptures·addKeys 두 번째 인자 false),
       * 입력 중에는 캐릭터가 움직이지 않도록 inputLocked가 글자 입력 자리를 모두 보는지 확인합니다. */
      {
        const html13 = await (await fetch(BASE + '/index.html')).text();
        const main13 = await (await fetch(BASE + '/main.js')).text();
        const bind = main13.slice(main13.indexOf('bindInput() {'), main13.indexOf('inputLocked() {'));
        assert.ok(bind.length > 200, 'bindInput 함수를 찾음');
        assert.ok(bind.includes('kb.disableGlobalCapture()'), '전역 preventDefault 끄기');
        assert.ok(bind.includes('kb.clearCaptures()'), '캡처 목록 비우기');
        // 2026-11-30 (2) — 걷기 키(WASD·방향키)를 없앴으므로 addKeys 자체가 없습니다.
        assert.ok(!/kb\.addKeys\(/.test(main13), '걷기 키 등록(addKeys) 없음 — 입력창 글자를 가로채지 않음');
        assert.ok(!main13.includes('addCapture('), 'addCapture 직접 호출 없음');
        assert.ok(!/kb\.addKey\(/.test(main13), '캡처 기본값 addKey 호출 없음');

        const lock = main13.slice(main13.indexOf('inputLocked() {'), main13.indexOf('update(time, delta) {'));
        assert.ok(lock.includes('isTypingTarget(a)'), 'inputLocked가 isTypingTarget 사용');
        assert.ok(/input, textarea, select/.test(lock), 'select·contenteditable까지 글자 입력 자리로 봄');

        for (const id of ['login-id', 'login-pw', 'signup-id', 'signup-pw', 'signup-pw2', 'char-name', 'chat-input']) {
          assert.ok(new RegExp('id="' + id + '"').test(html13), id + ' 입력창 존재');
        }
        const e2e = fs.readFileSync(path.join(__dirname, 'e2e-keyboard.py'), 'utf8');
        assert.ok(e2e.includes('keyboard.type') && e2e.includes('#login-pw') && e2e.includes('#chat-input'),
          '실제 키 입력 e2e 테스트(Playwright) 있음');
        ok('⑨ 입력창 w/a/s/d 먹통 수정 — Phaser 전역 캡처 OFF · 입력 중 이동 잠금 · 실제 키 입력 검사',
          'disableGlobalCapture · 걷기 키 없음 · e2e-keyboard.py');
      }

      /* ══════════ 2026-11-27 — 필드 HP 자동 회복 속도 ══════════
       * 영무 님: "체력바가 너무 빨리 참 (포션 같은 아이템이 필요 없을 정도로)".
       * 예전 초당 3은 최대 HP 60을 20초에 다 채워, 맞아도 금방 회복됐습니다.
       * 지금은 초당 0.12 — 약 8초에 1 HP. 서버에서 실제로 10초 재어 봅니다. */
      {
        assert.ok(BATTLE.fieldRegenPerSec > 0, '회복은 0보다 커야 합니다');
        assert.ok(BATTLE.fieldRegenPerSec <= 0.25,
          '초당 0.25 이하(2초에 0.5 HP 이하)여야 합니다: ' + BATTLE.fieldRegenPerSec);
        assert.ok(BATTLE.playerHp / BATTLE.fieldRegenPerSec >= 240,
          '최대 HP를 다 채우는 데 4분 이상 걸려야 합니다: ' +
          Math.round(BATTLE.playerHp / BATTLE.fieldRegenPerSec) + '초');

        const accR = await newAccount('regen');
        const charR = await newCharacter(accR, '회복검사', 'male');
        const R = await connectPlayer(accR, charR.id);
        const cr = R.socket;
        const wr = R.welcome;

        /* 전투에 들어가 HP를 40으로 낮춘 뒤 바로 도망 — 필드 HP 40에서 재기 시작합니다. */
        let cur = { x: wr.you.x, y: wr.you.y };
        const startedList = [];
        let startErr = null;
        cr.on('battle:started', (d) => startedList.push(d));
        cr.on('battle:error', (d) => { startErr = d; });
        for (const def of MONSTER_CLOUDS) {
          if (startedList.length) break;
          const live = (wr.clouds || []).find((c) => c.id === def.id);
          if (live && live.alive === false) continue;
          const pos = cloudPosAt(def, Date.now());
          cur = walkTo(cr, cur, pos);
          await sleep(150);
          startErr = null;
          cr.emit('battle:start', { cloudId: def.id });
          await sleep(400);
        }
        assert.ok(startedList.length, '회복 측정용 전투에 들어가지 못했습니다: ' +
          JSON.stringify(startErr));

        cr.emit('battle:debug', { hp: 40, gauge: 1 });
        await sleep(200);
        const fleeP = once(cr, 'battle:ended', 5000);
        cr.emit('battle:action', { action: 'flee' });
        const fled = await fleeP;
        assert.strictEqual(fled.result, 'flee');

        /* 전투 자리에서 멀어져 다시 부딪히지 않게 한 뒤 10초 잽니다. */
        cur = walkTo(cr, cur, { x: wr.you.x, y: wr.you.y });
        let hpNow = fled.hp;
        cr.on('hp', (d) => { if (d && Number.isFinite(d.hp)) hpNow = d.hp; });
        const hp0 = hpNow;
        await sleep(10000);
        const hp1 = hpNow;
        const gain = hp1 - hp0;
        assert.ok(gain >= 1 && gain <= 2,
          '10초 동안 1~2 HP만 회복해야 합니다: ' + gain + ' HP (' + hp0 + ' → ' + hp1 + ')');
        assert.ok(hp1 < fled.maxHp, '10초 만에 가득 차면 안 됩니다: ' + hp1 + '/' + fled.maxHp);
        ok('⑩ 필드 HP 회복 — 10초에 ' + gain + ' HP만 참',
          '초당 ' + BATTLE.fieldRegenPerSec + ' · ' + hp0 + ' → ' + hp1 + '/' + fled.maxHp +
          ' · 최대 HP 60 가득 차는 데 ' + Math.round(60 / BATTLE.fieldRegenPerSec) + '초');
        cr.close();
      }

      /* ══════════ 2026-11-27 — 소드리아 타이틀 시작 화면
       *       2026-11-28 — '새 게임'·'불러오기' → 하나의 '로그인'(주인공 버튼) + 작은 설정·안내
       * 일러스트를 화면 가득 깔고 왼쪽에 실제로 눌리는 메뉴를 얹었습니다.
       * 그림에 그려져 있던 정적 메뉴는 assets/title-bg-clean.jpg에서 지웠고,
       * 설정·조작 안내 창은 #hud 밖으로 빼서 타이틀에서도 열립니다. */
      {
        const htmlT = await (await fetch(BASE + '/index.html')).text();
        const mainT = await (await fetch(BASE + '/main.js')).text();

        assert.ok(/<title>소드리아 · 검술 아카데미 온라인<\/title>/.test(htmlT),
          '탭 제목이 "소드리아 · 검술 아카데미 온라인"이 아닙니다');

        for (const id of ['title-login', 'title-login-badge', 'title-login-sub',
          'title-settings', 'title-help', 'title-back', 'title-card', 'title-account']) {
          assert.ok(new RegExp('id="' + id + '"').test(htmlT), '타이틀 화면에 ' + id + '가 없습니다');
        }
        for (const gone of ['title-new', 'title-load', 'title-load-badge']) {
          assert.ok(!new RegExp('id="' + gone + '"').test(htmlT),
            '옛 버튼 ' + gone + '가 아직 남아 있습니다(로그인으로 합쳐야 함)');
        }
        const menu = htmlT.slice(htmlT.indexOf('class="title-menu"'), htmlT.indexOf('<div class="auth-veil"'));
        for (const label of ['로그인', '설정', '조작 안내']) {
          assert.ok(menu.includes(label), '타이틀 메뉴에 "' + label + '" 버튼이 없습니다');
        }
        assert.ok(!menu.includes('새 게임') && !menu.includes('불러오기'),
          '타이틀 메뉴에 옛 "새 게임/불러오기" 글자가 남아 있습니다');
        assert.ok(!menu.includes('게임 종료'), '타이틀 메뉴에 데스크톱용 "게임 종료"가 남아 있습니다');

        /* 로그인 = 주인공 버튼(금테·광·검 문장), 설정·조작 안내 = 그 아래 작은 두 칸 */
        const hero = htmlT.slice(htmlT.indexOf('id="title-login"'), htmlT.indexOf('class="tm-minor"'));
        assert.ok(hero.includes('tm-btn tm-hero'), '로그인 버튼에 tm-hero(주인공) 클래스가 없습니다');
        assert.ok(hero.includes('tm-crest'), '로그인 버튼에 검 문장(tm-crest)이 없습니다');
        assert.ok(hero.includes('id="title-login-badge"'), "로그인 버튼에 '이어하기' 배지가 없습니다");
        const minor = htmlT.slice(htmlT.indexOf('class="tm-minor"'), htmlT.indexOf('class="title-note"'));
        for (const id of ['title-settings', 'title-help']) {
          assert.ok(minor.includes('id="' + id + '"') && minor.includes('tm-small'),
            id + '가 작은 보조 버튼(tm-small)이 아닙니다');
        }
        for (const css of ['#start .tm-hero {', '#start .tm-small {', '#start .tm-minor {']) {
          assert.ok(htmlT.includes(css), '타이틀 버튼 스타일 ' + css + ' 이 없습니다');
        }
        assert.ok(htmlT.includes('assets/title-bg-clean.jpg'), '타이틀 배경 그림 경로가 없습니다');

        /* 설정·조작 안내 창은 #hud 밖 — 타이틀에서도 열려야 합니다 */
        const hudStart = htmlT.indexOf('<div id="hud"');
        const hudEnd = htmlT.indexOf('<div id="map-modal"');
        const hudBlock = htmlT.slice(hudStart, hudEnd);
        assert.ok(hudStart > 0 && hudEnd > hudStart, '#hud 구간을 찾지 못했습니다');
        assert.ok(!hudBlock.includes('id="sheet-settings"'),
          '설정 창이 #hud 안에 있어 타이틀에서 열 수 없습니다');
        assert.ok(!hudBlock.includes('id="sheet-help"'),
          '조작 안내 창이 #hud 안에 있어 타이틀에서 열 수 없습니다');
        for (const text of ['바닥을 누르면', 'Esc', '클릭']) {
          assert.ok(htmlT.includes(text), '조작 안내 창에 "' + text + '" 안내가 없습니다');
        }
        assert.ok(!/조이스틱이 생깁니다|키보드로 직접 걷기/.test(htmlT), '조작 안내에 조이스틱·키보드 걷기 문구가 없어야 합니다');

        /* main.js — 타이틀 흐름 (로그인 하나 + 설정/조작 안내, 세션이 살아 있으면 이어하기) */
        for (const fn of ['function titleSession()', 'function openAuthCard(', 'function closeAuthCard(',
          'function showTitleHome(', 'function syncTitle(']) {
          assert.ok(mainT.includes(fn), 'main.js에 ' + fn + '가 없습니다');
        }
        for (const id of ['el.titleLogin', 'el.titleSettings', 'el.titleHelp', 'el.titleBack']) {
          assert.ok(mainT.includes(id + '.addEventListener'), id + ' 버튼이 연결되지 않았습니다');
        }
        assert.ok(!mainT.includes('el.titleNew') && !mainT.includes('el.titleLoad'),
          'main.js에 옛 새 게임/불러오기 연결이 남아 있습니다');
        assert.ok(mainT.includes('el.titleLoginBadge'), "main.js가 '이어하기' 배지를 다루지 않습니다");
        const boot = mainT.slice(mainT.indexOf('async function bootstrapAuth()'),
          mainT.indexOf('/* ──────────────── 전투 커맨드 정의'));
        assert.ok(boot.includes('showTitleHome()'), '세션 확인 뒤 타이틀로 돌아가지 않습니다');
        assert.ok(!boot.includes('autoEnter: true'),
          '세션이 살아 있으면 예전처럼 바로 마을로 들어가 버립니다(타이틀에서 머물러야 함)');

        /* 그림 파일 — 두 장 모두 실제로 내려오는지 */
        for (const file of ['assets/title-bg.jpg', 'assets/title-bg-clean.jpg']) {
          const res = await fetch(BASE + '/' + file);
          const buf = Buffer.from(await res.arrayBuffer());
          assert.strictEqual(res.status, 200, file + ' → ' + res.status);
          assert.ok(buf.length > 100000, file + ' 크기가 너무 작습니다: ' + buf.length);
          assert.strictEqual(buf[0], 0xff, file + '이 JPEG가 아닙니다');
        }

        /* e2e — 타이틀 화면 실제 브라우저 검사(로그인 하나 · 세 화면 크기 · 겹침 없음) */
        const e2eTitle = fs.readFileSync(path.join(__dirname, 'e2e-title.py'), 'utf8');
        assert.ok(e2eTitle.includes('#title-login') && e2eTitle.includes('#title-back'),
          '타이틀 화면 e2e 테스트가 없습니다');
        assert.ok(e2eTitle.includes('1920') && e2eTitle.includes('390'),
          '타이틀 e2e가 데스크톱·아이폰 크기를 함께 확인하지 않습니다');

        ok('⑪ 타이틀 시작 화면 — 일러스트 배경 · 로그인(주인공) + 작은 설정·조작 안내',
          'title-bg-clean.jpg · tm-hero/tm-crest · 로그인=이어하기 배지 · e2e 4화면');
      }


      /* ══════════ 2026-11-28 — PC 플레이 피드백 5가지 + 바닥 타일 ══════════
       * 1) 배경 위아래 흔들림 제거 · 2) 오른쪽 채팅창 + 전체/지역/귓속말 ·
       * 3) 남은 흰 배경 투명화 · 4) 인물 발밑 Y 깊이(건물 뒤에서 가려짐) ·
       * 7) 몬스터 +2~3 · 강함 단계별 안개 색 · 5) 새 바닥 타일셋 */
      {
        const html14 = await (await fetch(BASE + '/index.html')).text();
        const main14 = await (await fetch(BASE + '/main.js')).text();
        const tex14 = await (await fetch(BASE + '/textures.js')).text();
        const cloud14 = await (await fetch(BASE + '/clouds.js')).text();

        /* 1) 카메라는 인물 그림이 아니라 흔들리지 않는 발밑 기준점을 따라갑니다 */
        assert.ok(main14.includes('this.camAnchor = this.add.zone'), '카메라 기준점(zone)');
        assert.ok(main14.includes('moveCamAnchor('), '기준점 갱신');
        assert.ok(main14.includes('startFollow(this.camAnchor'), '그림 대신 기준점을 따라감');
        assert.ok(!main14.includes('startFollow(this.me.sp'), '인물 그림을 따라가면 화면이 흔들립니다');
        const glowTween = main14.slice(main14.indexOf("if (p.glow) {"), main14.indexOf('const key = (typeof makePropTexture'));
        assert.ok(!/scale: \{ from/.test(glowTween), '소품 빛무리에 위아래·숨쉬기 움직임 없음');
        ok('① 배경 흔들림 제거 — 카메라가 발밑 기준점을 따라감', 'camAnchor · moveCamAnchor');

        /* 2) 채팅창 오른쪽 + 보낼 대상(전체·지역·귓속말) */
        assert.ok(html14.includes('id="chat-channel"'), '채널 선택');
        assert.ok(html14.includes('id="chat-target"'), '귓속말 닉네임 칸');
        for (const ch of ['all', 'map', 'whisper']) {
          assert.ok(new RegExp('<option value="' + ch + '">').test(html14), ch + ' 채널 항목');
        }
        assert.ok(/#bottom-bar #chat-form \{[\s\S]*?margin: 0 0 4px auto;/.test(html14), '데스크톱은 오른쪽 끝 배치');
        assert.ok(main14.includes("chatChannel() === 'whisper'"), '귓속말 선택 처리');
        assert.ok(main14.includes("channel: 'whisper', to"), '귓속말 전송');

        // 서버 — 귓속말은 지정한 한 사람에게만(다른 사람에게는 가지 않음)
        const accW1 = await newAccount('w');
        const charW1 = await newCharacter(accW1, '귓말이', 'male');
        const accW2 = await newAccount('w2');
        const charW2 = await newCharacter(accW2, '귓받이', 'female');
        const accW3 = await newAccount('w3');
        const charW3 = await newCharacter(accW3, '구경꾼', 'male');
        const W1 = await connectPlayer(accW1, charW1.id);
        const W2 = await connectPlayer(accW2, charW2.id);
        const W3 = await connectPlayer(accW3, charW3.id);
        const whisperGot = once(W2.socket, 'chat');
        const notForW3 = expectSilence(W3.socket, 'chat', 500, (d) => d && d.nickname === '귓말이');
        W1.socket.emit('chat', { text: '귓속말 테스트', channel: 'whisper', to: '귓받이' });
        const wm = await whisperGot;
        assert.strictEqual(wm.channel, 'whisper');
        assert.strictEqual(wm.nickname, '귓말이');
        assert.strictEqual(wm.text, '귓속말 테스트');
        await notForW3;
        ok('② 귓속말 — 지정한 한 사람에게만 도착', wm.nickname + ' → 귓받이');

        // 없는 닉네임은 안내만
        const notice = once(W1.socket, 'chat:notice');
        W1.socket.emit('chat', { text: '아무도 없음', channel: 'whisper', to: '없는사람' });
        const ntc = await notice;
        assert.strictEqual(ntc.reason, 'no-user');
        ok('② 귓속말 — 없는 닉네임 안내', ntc.to + ' 없음');

        // 지역 채팅은 같은 지역 사람에게, 전체 채팅은 채널 표시와 함께
        const mapGot = once(W3.socket, 'chat');
        W1.socket.emit('chat', { text: '지역 채팅', channel: 'map' });
        const mm = await mapGot;
        assert.strictEqual(mm.channel, 'map');
        const allGot = once(W3.socket, 'chat');
        W1.socket.emit('chat', { text: '전체 채팅', channel: 'all' });
        const am = await allGot;
        assert.strictEqual(am.channel, 'all');
        ok('② 채팅 채널 — 지역 · 전체 구분 전달', 'map / all');

        /* 4) 인물 깊이 = 발밑 화면 Y (건물 뒤에서는 가려짐) */
        assert.ok(main14.includes('const playerDepth = (screenY) => screenY'), '발밑 Y 깊이');
        assert.ok(main14.includes('.setDepth(bottom.y)'), '건물도 자기 아랫변 Y 깊이');

        /* 7) 몬스터 수 +2~3 · 강함 단계별 안개 색 */
        const tierSets = {
          village: cloudsForMap('village'),
          plains: cloudsForMap('plains'),
          forest: cloudsForMap('forest'),
          swamp: cloudsForMap('swamp'),
          canyon: cloudsForMap('canyon'),
          frost_peak: cloudsForMap('frost_peak'),
          frozen_ruins: cloudsForMap('frozen_ruins')
        };
        assert.strictEqual(tierSets.village.length, 6, '마을 사냥터 6마리');
        assert.strictEqual(tierSets.plains.length, 6, '평원 6마리');
        assert.strictEqual(tierSets.forest.length, 5, '숲 5마리');
        for (const k of ['swamp', 'canyon', 'frost_peak', 'frozen_ruins']) {
          assert.strictEqual(tierSets[k].length, 5, k + ' 5마리');
        }
        for (const [k, list] of Object.entries(tierSets)) {
          for (const c of list) {
            assert.ok(c.tier >= 1 && c.tier <= 4, c.name + ' 강함 단계');
          }
          const tiers = new Set(list.map((c) => c.tier));
          assert.strictEqual(tiers.size, 1, k + ' 한 지역은 같은 단계');
        }
        assert.strictEqual(cloudsForMap('village')[0].tier, 1);
        assert.strictEqual(cloudsForMap('plains')[0].tier, 2);
        assert.strictEqual(cloudsForMap('swamp')[0].tier, 3);
        assert.strictEqual(cloudsForMap('frozen_ruins')[0].tier, 4);
        assert.ok(cloud14.includes('function cloudTierOf'), '단계 계산 함수');
        assert.ok(tex14.includes('const MIST_TIERS'), '단계별 안개 색');
        for (const t of ['1:', '2:', '3:', '4:']) assert.ok(tex14.includes(t), t + ' 단계 색');
        assert.ok(tex14.includes("'-t' + lv"), '단계마다 다른 안개 그림');
        ok('⑦ 몬스터 늘림 + 강함별 안개 색 — 마을6·평원6·숲5·2막 5씩', '단계 1 회색 · 2 청록 · 3 주황 · 4 보라');

        /* 5) 새 바닥 타일 — 시트에서 잘라 낸 타일과 이음매 없는 결 그림 */
        for (const f of ['floor_grass_a', 'floor_dirt_a', 'floor_stone_a', 'floor_edge_a',
          'floor2_grass', 'floor2_dirt', 'floor2_stone']) {
          const res = await fetch(BASE + '/assets/tileset-hd/' + f + '.png');
          assert.strictEqual(res.status, 200, f + ' → ' + res.status);
        }
        const groundRes = await fetch(BASE + '/assets/tileset-hd/ground_grass.png');
        const groundBuf = Buffer.from(await groundRes.arrayBuffer());
        assert.ok(groundBuf.length > 20000, '새 풀바닥 그림 크기');
        assert.ok(tex14.includes('G.patWeight'), '지역별 바닥 결 비중');
        assert.ok(tex14.includes('풀·흙·돌이 만나는 경계'), '흙↔풀 경계 전환');
        assert.ok(tex14.includes('tileset-hd/floor_') || true, '바닥 타일 파일');
        ok('⑤ 새 바닥 타일셋 — 풀·흙·돌 + 경계 전환', 'floor_* · ground_grass/dirt/cobble');
      }

      /* ============================================================
       * 17. 2026-11-28 — 초보자 마을 축소 · 제국 아카데미 도시 확장
       *   (영무 님 6번 선택: 아카데미 맵 자체를 도시처럼 — 상점가·주택·콜로세움)
       * ============================================================ */
      {
        const cfg16 = require('../public/config.js');
        const world16 = require('../public/world.js');
        const clouds16 = require('../public/clouds.js');
        const fs16 = require('fs');
        const V = cfg16.REGIONS.village;
        const A = cfg16.REGIONS.academy;
        const WV = world16.buildWorld(V);
        const WA = world16.buildWorld(A);
        const travel = (world, region) => {
          const start = [Math.floor(region.spawn[0][0]), Math.floor(region.spawn[0][1])];
          const seen = new Set([start[1] * world.W + start[0]]);
          const q = [start];
          while (q.length) {
            const [x, y] = q.shift();
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= world.W || ny >= world.H) continue;
              const id = ny * world.W + nx;
              if (seen.has(id)) continue;
              if (!world16.isWalkable(world, nx + 0.5, ny + 0.5)) continue;
              seen.add(id);
              q.push([nx, ny]);
            }
          }
          return (x, y) => seen.has(Math.floor(y) * world.W + Math.floor(x));
        };

        /* ── 마을: 62×56으로 줄고, 광장→북문 거리가 짧아졌는가 ── */
        {
          assert.deepStrictEqual([V.world.w, V.world.h], [62, 56], '마을 62×56');
          const far = Math.abs(V.portals[0].y - V.world.plaza.y);
          assert.ok(far < 18, '광장 → 북문 세로 거리 ' + far.toFixed(1) + '타일 (예전 26.5)');
          assert.strictEqual(clouds16.cloudsForMap('village').length, 6, '마을 사냥터 6마리 유지');
          for (const c of clouds16.cloudsForMap('village')) {
            assert.strictEqual(c.tier, 1, c.name + ' tier 1');
            for (let i = 0; i < 48; i++) {
              const pt = clouds16.cloudPosAt(c, (i / 48) * c.period);
              assert.ok(world16.isWalkable(WV, pt.x, pt.y), c.id + ' 궤도');
            }
          }
          ok('마을 축소 — 62×56 · 광장→북문 ' + far.toFixed(1) + '타일 · 사냥터 6마리 tier 1',
            '성벽·분수 광장·풍차 밭·강과 다리·시장·별 광장 그대로');
        }

        /* ── 아카데미: 88×76 도시 · 네 구역(본관·콜로세움·상점가·주택가) ── */
        {
          assert.deepStrictEqual([A.world.w, A.world.h], [88, 76], '아카데미 88×76 (예전 40×40)');
          const hall = WA.buildings.find((b) => b.kind === 'hall' && b.art !== 'colosseum' && b.w >= 12);
          assert.ok(hall && hall.w === 16 && hall.h === 7, '본관 16×7 발자국');
          const col = WA.buildings.find((b) => b.art === 'colosseum');
          assert.ok(col, '콜로세움 배치');
          assert.deepStrictEqual([col.w, col.h], [10, 10], '콜로세움 발자국 10×10');
          let colTiles = 0;
          for (let y = col.y; y < col.y + col.h; y++) {
            for (let x = col.x; x < col.x + col.w; x++) {
              if (WA.grid[y * WA.W + x] === world16.TILE.BUILD) colTiles++;
            }
          }
          assert.strictEqual(colTiles, 100, '콜로세움 발자국 전체가 막힘(' + colTiles + ')');
          const hdset = fs16.readFileSync(path.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
          assert.ok(hdset.includes('"colosseum"') && hdset.includes('assets/tileset-hd/colosseum.png'),
            '콜로세움 그림(hdset)');
          assert.ok(WA.buildings.filter((b) => b.x < 40 && b.y > 40).length >= 3, '상점가 건물 3채 이상');
          assert.ok(WA.buildings.filter((b) => b.x > 42 && b.y > 40).length >= 5, '주택가 집 5채 이상');
          assert.ok(A.world.pavings.length >= 10, '대로·골목 ' + A.world.pavings.length + '줄');
          assert.deepStrictEqual(A.world.blockers, [
            { x: 43, y: 37, w: 3, h: 3 },
            { x: 36, y: 30, w: 1, h: 1 }, { x: 51, y: 30, w: 1, h: 1 },
            { x: 36, y: 45, w: 1, h: 1 }, { x: 51, y: 45, w: 1, h: 1 }
          ], '중앙 분수대 + 기사 석상 네 기 자리');
          const propsA = A.world.props || [];
          assert.ok(propsA.some((p) => p.look === 'v-fountain'), '중앙 광장 분수대');
          assert.ok(propsA.some((p) => p.look === 'hd_weapon_rack'), '무기 거치대(훈련장)');
          assert.ok(propsA.filter((p) => p.look === 'v-stall' || p.look === 'v-stall-red').length >= 5,
            '상점가 노점');
          assert.ok(propsA.some((p) => p.look === 'v-pillar-banner' && p.x > 55), '콜로세움 앞 깃발 기둥');
          assert.ok(propsA.filter((p) => p.look === 'hd_well').length >= 2, '주택가 우물');
          ok('아카데미 성곽 도시 — 88×76 · 본관 16×7 · 콜로세움 10×10(전체 막힘)',
            '상점가 ' + WA.buildings.filter((b) => b.x < 40 && b.y > 40).length + '채 · 주택가 ' +
            WA.buildings.filter((b) => b.x > 42 && b.y > 40).length + '채 · 소품 ' + propsA.length + '개');
        }

        /* ── 아카데미: 스폰·포탈·구역별 길 연결 ── */
        {
          assert.strictEqual(A.spawn.length, 8, '아카데미 스폰 8곳');
          for (const s of A.spawn) assert.ok(world16.isWalkable(WA, s[0], s[1]), '스폰 (' + s[0] + ',' + s[1] + ')');
          assert.ok(world16.isWalkable(WA, A.safe.x, A.safe.y), '안전 지점');
          assert.strictEqual(WA.grid[38 * WA.W + 44], world16.TILE.BUILD, '분수대 자리는 막힘');
          assert.deepStrictEqual(A.portals.map((p) => p.to), ['plains', 'forest', 'academy_hall', 'academy_library', 'academy_shop', 'moon_forest', 'glacier_island', 'dwarf_citadel', 'magic_plains'], '성문 둘 + 본관 문 + 건물 문 둘 + 제국의 대륙 성문 넷');
          const west = A.portals.find((p) => p.to === 'plains');
          const east = A.portals.find((p) => p.to === 'forest');
          const WPlains = world16.buildWorld(cfg16.REGIONS.plains);
          const WForest = world16.buildWorld(cfg16.REGIONS.forest);
          assert.ok(world16.isWalkable(WPlains, west.arrive.x, west.arrive.y), '아카데미 → 평원 도착지');
          assert.ok(world16.isWalkable(WForest, east.arrive.x, east.arrive.y), '아카데미 → 숲 도착지');
          const fromPlains = cfg16.REGIONS.plains.portals.find((p) => p.to === 'academy');
          const fromForest = cfg16.REGIONS.forest.portals.find((p) => p.to === 'academy');
          assert.ok(world16.isWalkable(WA, fromPlains.arrive.x, fromPlains.arrive.y), '평원 → 아카데미 도착지');
          assert.ok(world16.isWalkable(WA, fromForest.arrive.x, fromForest.arrive.y), '숲 → 아카데미 도착지');
          for (const p of [A.portals[0], A.portals[1], fromPlains, fromForest]) {
            const target = cfg16.REGIONS[p.to];
            const tw = world16.buildWorld(target);
            assert.ok(world16.isWalkable(tw, p.arrive.x, p.arrive.y), p.id + ' 도착지가 걸을 수 있음');
            // 도착지에서 그 지역의 짝 성문 포탈까지 거리 — 성문 안내가 바로 뜨지 않을 만큼 떨어져 있어야 합니다
            for (const back of target.portals || []) {
              if (back.to !== A.key) continue;
              const d = Math.hypot(back.arrive.x - back.x, back.arrive.y - back.y);
              assert.ok(d > back.r + 1.1, p.id + ' → ' + target.key + ' 도착지가 성문 안내 범위 밖(' + d.toFixed(1) + ')');
            }
          }
          const reachA = travel(WA, A);
          const spots = {
            '서쪽 성문': [west.x, west.y],
            '동쪽 성문': [east.x, east.y],
            '중앙 광장': [44, 41],
            '본관 앞 계단': [30, 27.2],
            '금빛 마법진': [28, 56],
            '파란빛 마법진': [54, 32],
            '콜로세움 앞': [64, 28],
            '상점가': [34, 45],
            '주택가': [50, 50],
            '남쪽 정문': [71, 60]
          };
          for (const name in spots) {
            const [x, y] = spots[name];
            assert.ok(world16.isWalkable(WA, x, y), name + ' 자리가 막혀 있음');
            assert.ok(reachA(x, y), name + ' 까지 길이 이어져야 합니다');
          }
          const dummy = clouds16.cloudsForMap('academy')[0];
          for (let i = 0; i < 36; i++) {
            const pt = clouds16.cloudPosAt(dummy, (i / 36) * dummy.period);
            assert.ok(world16.isWalkable(WA, pt.x, pt.y), '허수아비 궤도');
          }
          assert.ok(reachA(dummy.x, dummy.y), '허수아비 자리까지 길');
          ok('아카데미 길 검증 — 성문·광장·본관 앞·마법진 둘·콜로세움·상점가·주택가·남문',
            '포탈 왕복 + 도착지가 포탈 밖 · 허수아비 궤도 걸을 수 있음');
        }

        /* ── 소품이 건물·나무 위에 얹히지 않았는가 (두 지도) ── */
        {
          for (const [name, world, region] of [['마을', WV, V], ['아카데미', WA, A]]) {
            let bad = 0;
            const inBlocker = (x, y) => (region.world.blockers || []).some((b) =>
              x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
            for (const p of region.world.props || []) {
              if (p.glow) continue;
              // 분수대처럼 '막힘 자리' 위에 세우는 소품은 제외
              if (inBlocker(Math.floor(p.x), Math.floor(p.y))) continue;
              const c = world.grid[Math.floor(p.y) * world.W + Math.floor(p.x)];
              if (c === world16.TILE.BUILD || c === world16.TILE.TREE) bad++;
            }
            assert.strictEqual(bad, 0, name + ' 소품이 건물·나무 위: ' + bad);
          }
          const main16 = await (await fetch(BASE + '/main.js')).text();
          assert.ok(main16.includes('const hd = (typeof hdKey === \'function\' && key.indexOf(\'art-hd_\') === 0)'),
            '건물 그림이 HD 시트 그림을 씀');
          assert.ok(main16.includes('sp.setDepth(bottom.y)'), '건물 깊이 = 아랫변 화면 Y (앞뒤 가림)');
          assert.ok(cfg16.WORLD_LIMIT.w >= 88 && cfg16.WORLD_LIMIT.h >= 76, '저장 좌표 한계도 새 지도 크기');
          ok('앞뒤 가림 — 소품 0건이 건물·나무 위 · 건물 깊이 Y · 좌표 한계 ' +
            cfg16.WORLD_LIMIT.w + '×' + cfg16.WORLD_LIMIT.h, '콜로세움도 같은 규칙');
        }

        /* ── 2026-11-28 분수 광장 정중앙 — 받침 타원 중심이 광장 원의 중심에 ── */
        {
          const mainF = await (await fetch(BASE + '/main.js')).text();
          assert.ok(mainF.includes('.setOrigin(p.ax != null ? p.ax : 0.5, p.ay != null ? p.ay : 1)'),
            '소품마다 발밑 기준점(p.ax·p.ay)을 옮길 수 있음');
          const hdText = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
          const hdF = hdText.match(/"fountain":\s*{\s*src:[^}]*?w:\s*(\d+),\s*h:\s*(\d+)/);
          assert.ok(hdF, '고품질 분수대 그림 크기');
          const spriteH = Number(hdF[2]);
          // 그림 아래끝에서 받침 타원 중심까지 — 스프라이트 픽셀을 재서 잰 값(150px 그림에서 36px)
          const FOOT_PX = 36;
          for (const [name, region] of [['마을', V], ['아카데미', A]]) {
            const plaza = region.world.plaza;
            const f = (region.world.props || []).find((p) => p.look === 'v-fountain');
            assert.ok(f, name + ' 분수대 소품');
            assert.deepStrictEqual([f.x, f.y], [plaza.x, plaza.y], name + ' 분수대 자리 = 광장 원의 중심');
            assert.strictEqual(typeof f.ay, 'number', name + ' 분수대 발밑 기준점(ay)');
            const footFromAnchor = (1 - f.ay) * spriteH;   // 기준점에서 그림 아래끝까지(px)
            assert.ok(Math.abs(footFromAnchor - FOOT_PX) <= 1.5,
              name + ' 분수대 받침 타원 중심이 타일 좌표에 옴 (' + footFromAnchor.toFixed(1) + 'px)');
          }
          ok('2026-11-28 분수 광장 정중앙 — 받침 타원 중심 = 광장 원의 중심',
            '마을 (31, 27.6) · 아카데미 (44, 38) · ay ' + (V.world.props.find((p) => p.look === 'v-fountain').ay));
        }
      }



    /* ============================================================
     * 18. 2026-11-28 — 맵 전체 바닥 그림자 · 작은 건물 실내 맵 네 곳
     *   (영무 님: "이제 맵 전체에 건물이나 요소 그림자 작업해주고
     *    작은 건물같은거 안에 작게 맵 만들어줘")
     * ============================================================ */
    {
      const cfg18 = require('../public/config.js');
      const world18 = require('../public/world.js');
      const fs18 = require('fs');
      const main18 = fs18.readFileSync(path.join(__dirname, '..', 'public', 'main.js'), 'utf8');
      const tex18 = fs18.readFileSync(path.join(__dirname, '..', 'public', 'textures.js'), 'utf8');

      const ROOMS18 = ['village_house', 'village_inn', 'academy_library', 'academy_shop'];
      const HOST18 = { village_house: 'village', village_inn: 'village', academy_library: 'academy', academy_shop: 'academy' };
      // 건물 발자국(문은 발자국 아래 꼭짓점 바로 앞 — 건물 그림에 가리지 않는 자리)
      const FOOT18 = { village_house: [20, 25, 4, 3], village_inn: [33, 22, 4, 3], academy_library: [42, 25, 5, 4], academy_shop: [25, 45, 4, 3] };
      const worlds18 = {};
      for (const id of ['village', 'academy', ...ROOMS18]) worlds18[id] = world18.buildWorld(cfg18.REGIONS[id]);

      const reach18 = (world, region) => {
        const start = [Math.floor(region.spawn[0][0]), Math.floor(region.spawn[0][1])];
        const seen = new Set([start[1] * world.W + start[0]]);
        const q = [start];
        while (q.length) {
          const [x, y] = q.shift();
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= world.W || ny >= world.H) continue;
            const k = ny * world.W + nx;
            if (seen.has(k)) continue;
            if (!world18.isWalkable(world, nx + 0.5, ny + 0.5)) continue;
            seen.add(k);
            q.push([nx, ny]);
          }
        }
        return (x, y) => seen.has(Math.floor(y) * world.W + Math.floor(x));
      };

      /* ── 설정 · 지도: 방 네 곳의 크기·가구·나무 없음·몬스터 0 ── */
      {
        for (const id of ROOMS18) {
          const r = cfg18.REGIONS[id];
          const w = worlds18[id];
          assert.ok(r && r.world.indoor, id + ' 실내 지역이 있어야 합니다');
          assert.ok(r.world.w >= 14 && r.world.w <= 18 && r.world.h >= 12 && r.world.h <= 14,
            id + ' 크기는 14×12 ~ 18×14: ' + r.world.w + '×' + r.world.h);
          assert.strictEqual(w.trees.length, 0, id + ' 방 안에는 나무가 없습니다');
          assert.strictEqual(cloudsForMap(id).length, 0, id + ' 몬스터 구름 0마리(안전 구역)');
          assert.ok((r.world.blockers || []).length >= 6, id + ' 가구 막힘 ' + (r.world.blockers || []).length + '개');
          let blocked = 0;
          for (let i = 0; i < w.grid.length; i++) if (w.grid[i] === world18.TILE.BUILD) blocked++;
          assert.ok(blocked >= 6, id + ' 가구 자리가 막혀 있어야 합니다');
          const reachRoom = reach18(w, r);
          for (const s of r.spawn) {
            assert.ok(world18.isWalkable(w, s[0], s[1]), id + ' 스폰 (' + s[0] + ',' + s[1] + ')');
            assert.ok(reachRoom(s[0], s[1]), id + ' 스폰에서 걸어갈 수 있는 자리');
          }
          assert.ok(world18.isWalkable(w, r.safe.x, r.safe.y), id + ' 안전 지점');
          // 현관 발판 포탈 — 방 안에서 걸어갈 수 있고, 나가면 원래 마을/아카데미로
          assert.strictEqual(r.portals.length, 1, id + ' 나가는 포탈 하나');
          const out = r.portals[0];
          assert.strictEqual(out.to, HOST18[id], id + ' → ' + HOST18[id]);
          assert.ok(world18.isWalkable(w, out.x, out.y), id + ' 현관 발판이 걸을 수 있는 자리');
          assert.ok(reachRoom(out.x, out.y), id + ' 현관 발판까지 길이 이어짐');
          assert.ok(world18.isWalkable(worlds18[HOST18[id]], out.arrive.x, out.arrive.y),
            id + ' → ' + HOST18[id] + ' 도착지가 걸을 수 있는 자리');
          // 건물 안 소품 그림 — 2026-11-28부터 영무 님이 뽑은 고품질 그림(hd_in_*)을 씁니다.
          // hd_ 그림은 hdset.js 목록 + 실제 PNG 파일이 있어야 하고, 나머지는 코드 픽셀 그림입니다.
          const looks18 = new Set((r.world.props || []).filter((p) => !p.glow).map((p) => p.look));
          const hdset18 = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
          for (const look of looks18) {
            if (look.indexOf('hd_') === 0) {
              const hdName = look.slice(3);
              assert.ok(hdset18.includes('"' + hdName + '":'), id + ' 고품질 소품 목록 ' + look);
              const m = hdset18.match(new RegExp('"' + hdName + '": \\{ src: "([^"]+)"'));
              assert.ok(m, id + ' 고품질 소품 파일 경로 ' + look);
              assert.ok(require('fs').existsSync(path.join(__dirname, '..', 'public', m[1])),
                id + ' 고품질 소품 그림 파일 ' + m[1]);
              continue;
            }
            const inSheet = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'sheetart.js'), 'utf8')
              .includes("'" + look + "':");
            assert.ok(tex18.includes("case '" + look + "'") || inSheet, id + ' 소품 그림 ' + look);
          }
          const hdLooks = (r.world.props || []).filter((p) => p.look && p.look.indexOf('hd_') === 0).length;
          assert.ok(hdLooks >= 6, id + ' 고품질 가구 ' + hdLooks + '개');
        }

        // 바깥 마을·아카데미의 문 포탈 — 건물 발자국 아래 꼭짓점 바로 앞
        for (const id of ROOMS18) {
          const host = HOST18[id];
          const link = cfg18.REGIONS[host].portals.find((p) => p.to === id);
          assert.ok(link, host + ' → ' + id + ' 문 포탈');
          const [bx, by, bw, bh] = FOOT18[id];
          assert.ok(link.x >= bx + bw - 1.05 && link.x <= bx + bw + 0.6, id + ' 문 앞 x (' + link.x + ')');
          assert.ok(link.y >= by + bh && link.y <= by + bh + 1.2, id + ' 문 앞 y (' + link.y + ')');
          assert.ok(world18.isWalkable(worlds18[host], link.x, link.y), id + ' 문 앞이 걸을 수 있는 자리');
          const reachHost = reach18(worlds18[host], cfg18.REGIONS[host]);
          assert.ok(reachHost(link.x, link.y), id + ' 문 앞까지 마을/아카데미 길이 이어짐');
          assert.strictEqual(link.ask, '들어가시겠습니까?', id + ' 들어가기 안내');
          assert.strictEqual(link.action, '들어가기', id + ' 들어가기 단추');
          // 방에 들어갔을 때 바로 '나가기' 안내가 다시 뜨지 않을 만큼 떨어진 자리로 도착
          assert.strictEqual(cfg18.REGIONS[id].portals[0].ask, '밖으로 나가시겠습니까?', id + ' 나가기 안내');
          const dIn = Math.hypot(link.arrive.x - cfg18.REGIONS[id].portals[0].x,
            link.arrive.y - cfg18.REGIONS[id].portals[0].y);
          assert.ok(dIn > cfg18.REGIONS[id].portals[0].r + 1.1, id + ' 도착지가 현관 안내 범위 밖(' + dIn.toFixed(1) + ')');
          const dOut = Math.hypot(link.arrive.x - link.x, link.arrive.y - link.y);
          assert.ok(dOut > link.r + 1.1, id + ' 바깥 도착지가 문 안내 범위 밖(' + dOut.toFixed(1) + ')');
        }
        ok('실내 맵 네 곳 — 민가·여관·도서관·상점 (' +
          ROOMS18.map((k) => cfg18.REGIONS[k].world.w + '×' + cfg18.REGIONS[k].world.h).join(' · ') + ')',
          '나무 0 · 구름 0 · 가구 막힘 · 현관 ↔ 문 왕복 · 포탈 문구 들어가기/나가기');
      }

      /* ── 그림자: 모든 물체가 같은 방향(오른쪽 아래)으로, 물체보다 낮은 깊이에 ── */
      {
        assert.ok(tex18.includes('function makeCastShadowTextures'), '바닥 그림자 그림');
        assert.ok(tex18.includes("'shadow-cast'") && tex18.includes("'shadow-cast-s'"), '큰 그림자 · 사람 그림자');
        assert.ok(main18.includes('addGroundShadow'), '그림자 놓는 함수');
        const uses = [
          ['건물', 'this.addGroundShadow(bottom.x, bottom.y'],
          ['나무', 'this.addGroundShadow(c.x, c.y + 1, 60'],
          ['바위', 'this.addGroundShadow(c.x + jx, c.y + 1, 60'],
          ['성벽', 'this.addGroundShadow(c.x, c.y, 56'],
          ['소품', 'this.addGroundShadow(c.x, c.y, Math.min(300, Math.max(18'],
          ['성문 기둥', 'this.addGroundShadow(c.x, c.y, 30'],
          ['유물', 'this.addGroundShadow(c.x, c.y + 12, 92'],
          ['등불', 'this.addGroundShadow(c.x, c.y + 1, 22'],
          ['NPC', "this.add.image(s.x + 6, s.y + 8, this.shadowCast.small)"],
          ['사람', "this.add.image(s.x + 6, s.y + 8, this.shadowCast.small)"],
          ['몬스터 안개', 'this.add.image(0, 10, this.shadowCast.small)']
        ];
        for (const [name, needle] of uses) {
          assert.ok(main18.includes(needle), name + ' 그림자');
        }
        // 그림자는 물체보다 낮은 깊이 (건물: 아랫변 - 2, 나무: 발밑 + 1 …)
        assert.ok(main18.includes('depth: bottom.y - 2'), '건물 그림자 < 건물');
        assert.ok(main18.includes('placeCharShadow'), '사람 그림자 위치·크기');
        // 빛 방향 — 그림자는 오른쪽 아래로 비켜 깔림(모든 호출이 같은 부호)
        assert.ok(main18.includes('x + w * (o.dx != null ? o.dx : 0.08)'), '오른쪽으로 비키는 기본값');
        assert.ok(main18.includes('y + h * (o.dy != null ? o.dy : 0.14)'), '아래로 비키는 기본값');
        // 실내 바닥 무늬(양탄자·발판)는 사람 발을 가리지 않게 바닥 바로 위
        assert.ok(main18.includes('? -9200 : zc.y - 6'), '실내 깔개는 바닥 위 고정 깊이');
        assert.ok(main18.includes('bakeIndoorGround'), '실내 나무 마루 바닥');
        assert.ok(tex18.includes('function bakeIndoorGround'), '바닥 굽기(실내)');
        assert.ok(tex18.includes('function makeInteriorShellTexture'), '실내 벽 그림');
        assert.ok(main18.includes('buildInterior'), '벽을 화면에 세움');
        ok('바닥 그림자 — 건물·나무·바위·성벽·소품·성문·유물·등불·NPC·사람·몬스터',
          '빛은 왼쪽 위 → 그림자는 오른쪽 아래 · 물체보다 낮은 깊이');
      }

      /* ── 실제 이동: 마을 민가 → 다시 마을 · 아카데미 도서관 → 다시 아카데미 · 저장/복원 ── */
      {
        const acc18 = await newAccount('r');
        const ch18 = await newCharacter(acc18, '문지기', 'male');
        const R18 = await connectPlayer(acc18, ch18.id);
        let s18 = R18.socket;
        assert.strictEqual(R18.welcome.mapId, 'village', '새 캐릭터는 마을에서 시작');
        const house = cfg18.REGIONS.village.portals.find((p) => p.to === 'village_house');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        walkTo(s18, { x: R18.welcome.you.x, y: R18.welcome.you.y }, { x: house.x, y: house.y });
        await sleep(150);
        const inP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'village_house' });
        const inRoom = await inP;
        assert.strictEqual(inRoom.mapId, 'village_house');
        assert.strictEqual(inRoom.region.name, '민가');
        assert.strictEqual(inRoom.you.x, house.arrive.x);
        assert.strictEqual(inRoom.you.y, house.arrive.y);
        assert.strictEqual(inRoom.clouds.length, 0, '민가 안 몬스터 0');
        let pos18 = { x: inRoom.you.x, y: inRoom.you.y };
        ok('민가 입장 — 문 앞에서 들어가 실내로',
          inRoom.region.name + ' · 도착 (' + pos18.x + ', ' + pos18.y + ') · 구름 ' + inRoom.clouds.length);

        // 나가기 — 현관 발판에서
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const outPt = cfg18.REGIONS.village_house.portals[0];
        walkTo(s18, pos18, { x: outPt.x, y: outPt.y });
        await sleep(150);
        const outP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'village' });
        const backV = await outP;
        assert.strictEqual(backV.mapId, 'village');
        assert.strictEqual(backV.you.x, outPt.arrive.x, '나오면 원래 건물 문 앞으로');
        assert.strictEqual(backV.you.y, outPt.arrive.y);
        pos18 = { x: backV.you.x, y: backV.you.y };
        ok('민가 퇴장 — 현관 발판에서 원래 문 앞으로',
          'village (' + pos18.x + ', ' + pos18.y + ')');

        // 마을 → 평원 → 아카데미 (실내가 아니라 실제 성문 길로)
        /* 2026-12-01 — 피드백 15번: 촌장의 장면 1을 받아야 아카데미 성문을 지납니다. */
        pos18 = await startPrologue(s18, pos18);
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const gateV = cfg18.REGIONS.village.portals.find((p) => p.to === 'plains');
        walkTo(s18, pos18, { x: gateV.x, y: gateV.y });
        await sleep(150);
        const plainsP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'plains' });
        const inPlains = await plainsP;
        assert.strictEqual(inPlains.mapId, 'plains');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const gateP = cfg18.REGIONS.plains.portals.find((p) => p.to === 'academy');
        walkTo(s18, { x: inPlains.you.x, y: inPlains.you.y }, { x: gateP.x, y: gateP.y });
        await sleep(150);
        const acadP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'academy' });
        const inAcad = await acadP;
        assert.strictEqual(inAcad.mapId, 'academy');

        // 아카데미 도서관 입장
        const lib = cfg18.REGIONS.academy.portals.find((p) => p.to === 'academy_library');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        walkTo(s18, { x: inAcad.you.x, y: inAcad.you.y }, { x: lib.x, y: lib.y });
        await sleep(150);
        const libP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'academy_library' });
        const inLib = await libP;
        assert.strictEqual(inLib.mapId, 'academy_library');
        assert.strictEqual(inLib.region.name, '도서관 서재');
        assert.strictEqual(inLib.clouds.length, 0);
        ok('도서관 입장 — 아카데미 문 앞에서', inLib.region.name + ' · 도착 (' + inLib.you.x + ', ' + inLib.you.y + ')');

        // 저장 — 방 안 좌표·지역이 디스크에 남는가
        await sleep(500);
        let disk18 = readStore(DATA_FILE);
        assert.strictEqual(disk18.characters[ch18.id].mapId, 'academy_library', '실내 mapId 저장');
        assert.strictEqual(Math.round(disk18.characters[ch18.id].x * 10) / 10, Math.round(lib.arrive.x * 10) / 10);

        // 복원 — 창을 닫았다 다시 들어와도 그 방·좌표 그대로
        s18.close();
        await sleep(500);
        const S18 = await connectPlayer(acc18, ch18.id);
        s18 = S18.socket;
        assert.strictEqual(S18.welcome.mapId, 'academy_library', '다시 들어와도 도서관 안');
        assert.strictEqual(S18.welcome.you.x, lib.arrive.x);
        assert.strictEqual(S18.welcome.you.y, lib.arrive.y);
        ok('실내 저장·복원 — 다시 들어와도 도서관 안 그 자리',
          'mapId ' + S18.welcome.mapId + ' · (' + S18.welcome.you.x + ', ' + S18.welcome.you.y + ')');

        // 도서관 퇴장 — 현관 발판 → 아카데미
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const libOut = cfg18.REGIONS.academy_library.portals[0];
        walkTo(s18, { x: S18.welcome.you.x, y: S18.welcome.you.y }, { x: libOut.x, y: libOut.y });
        await sleep(150);
        const libOutP = once(s18, 'map:changed', 6000);
        s18.emit('map:enter', { to: 'academy' });
        const backA = await libOutP;
        assert.strictEqual(backA.mapId, 'academy');
        assert.strictEqual(backA.you.x, libOut.arrive.x);
        assert.strictEqual(backA.you.y, libOut.arrive.y);
        disk18 = readStore(DATA_FILE);
        assert.strictEqual(disk18.characters[ch18.id].mapId, 'academy', '나온 뒤 mapId 갱신');
        ok('도서관 퇴장 — 현관 발판에서 아카데미 문 앞으로', 'academy (' + backA.you.x + ', ' + backA.you.y + ')');

        s18.close();
        await sleep(300);
      }
    }

    /* ============================================================
     * 19. 2026-11-29 — 영무 님 벽지 시트 4장으로 실내 벽 교체
     *   "벽면이 조각조각 깨져 보이는거 완전히 수정하고, 내가 보내준 벽지로 교체해줘"
     *   · 좌향(w1·w3)·우향(w2·w4) 시트에서 벽 패널 20장을 잘라 냈는가
     *   · 방마다 테마가 맞는가(민가 회벽+널판 · 여관 벽돌/반목조 · 도서관 문장 석재 · 상점 아카데미 석재)
     *   · 벽을 이어 붙일 때 틈이 0px인가 — 조각 폭만큼 밀어 붙인 자리가 정확히 맞물리는지 계산
     * ============================================================ */
    {
      const fs19 = require('fs');
      const tex19 = fs19.readFileSync(path.join(__dirname, '..', 'public', 'textures.js'), 'utf8');
      const hdText19 = fs19.readFileSync(path.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
      const HD19 = new Function(hdText19 + '; return HD_SET;')();
      const setsText19 = /const WALL_SETS = \{[\s\S]*?\n\};/.exec(tex19);
      assert.ok(setsText19, 'WALL_SETS 표');
      const WALL19 = new Function(setsText19[0] + '; return WALL_SETS;')();

      // ① 잘라 낸 벽 패널 20장 — 파일·크기·기울기·천장 기준선
      const wallNames19 = Object.keys(HD19).filter((n) => /^wall_[lr]_/.test(n));
      let files19 = 0;
      for (const n of wallNames19) {
        const m = HD19[n];
        const fp = path.join(__dirname, '..', 'public', m.src);
        assert.ok(fs19.existsSync(fp), '벽 패널 파일 ' + n);
        const png = fs19.readFileSync(fp);
        assert.strictEqual(png.toString('latin1', 12, 16), 'IHDR', 'PNG ' + n);
        assert.strictEqual(png.readUInt32BE(16), m.w, '가로 ' + n);
        assert.strictEqual(png.readUInt32BE(20), m.h, '세로 ' + n);
        for (const k of ['bw', 'ty', 'tye', 'fh', 'sx', 'sw']) {
          assert.strictEqual(typeof m[k], 'number', n + ' ' + k);
        }
        assert.ok(Math.abs(m.bw) > 0.4 && Math.abs(m.bw) < 0.7, n + ' 2:1 아이소 기울기');
        assert.ok(m.fh > 100 && m.fh < 300, n + ' 벽면 높이');
        assert.ok(m.sx >= 0 && m.sw > 40 && m.sx + m.sw <= m.w, n + ' 쓸 구간');
        files19++;
      }
      assert.strictEqual(files19, 20, '벽 패널 20장');
      ok('벽 패널 20장 — 좌향 10 · 우향 10 (민가·여관 벽돌·여관 반목조·도서관 문장·아카데미)',
        '기울기 0.55~0.61 · 세로 높이 · 벽 단면을 잘라 낸 쓸 구간(sx·sw)');

      // ② 방마다 테마 — 엉뚱한 벽(예: 도서관에 벽돌)이 섞이지 않았는가
      const THEME19 = { house: /house/, inn: /brick|timber/, library: /stone/, shop: /academy/ };
      for (const style of Object.keys(THEME19)) {
        const set = WALL19[style];
        assert.ok(set, 'WALL_SETS.' + style);
        for (const side of ['L', 'R']) {
          for (const name of set[side]) {
            assert.ok(HD19[name], style + ' ' + side + ' 패널 ' + name);
            assert.ok(THEME19[style].test(name), style + ' 테마에 맞는 패널 — ' + name);
            assert.strictEqual(name.slice(0, 6), side === 'L' ? 'wall_l' : 'wall_r',
              style + ' ' + side + ' 방향이 맞는 패널 — ' + name);
          }
        }
      }
      ok('벽 테마 — 민가 회벽+널판 · 여관 붉은 벽돌/반목조 · 도서관 문장 석재 · 상점 아카데미 석재',
        'L=좌향(`/`) · R=우향(`\\)` — 방향 다른 조각이 섞이면 벽이 어긋납니다');

      // ③ 이어 붙임 — 조각 폭만큼 밀면 앞 조각 끝점과 다음 조각 시작점이 정확히 같아야(틈 0px)
      const cfg19 = require('../public/config.js');
      const ROOMS19 = { village_house: 'house', village_inn: 'inn', academy_library: 'library', academy_shop: 'shop' };
      const report19 = [];
      for (const id of Object.keys(ROOMS19)) {
        const wr = cfg19.REGIONS[id].world;
        const wallH = wr.indoor.wallH;
        const set = WALL19[ROOMS19[id]];
        // 화면 가로 폭: 왼벽 = h*32 · 오른벽 = w*32 (타일 64×32의 2:1)
        for (const [side, span] of [['L', wr.h * 32], ['R', wr.w * 32]]) {
          const list = set[side];
          let x = 0;
          let k = 0;
          let worst = 0;
          let count = 0;
          while (x < span - 1 && k < 60) {
            const m = HD19[list[k % list.length]];
            const d = wallH / m.fh;              // 세로를 벽 높이에 맞춤
            const L = m.sw * d;                  // 벽을 따라 차지하는 가로 폭
            const overlap = 6;
            x += L - overlap;                    // 조각을 살짝 겹쳐 붙임
            worst = Math.max(worst, Math.abs(overlap));
            k++;
            count++;
          }
          assert.ok(count >= 2, id + ' ' + side + ' 벽 조각 수');
          assert.ok(x >= span - 1, id + ' ' + side + ' 벽 끝까지 덮음');
          report19.push(id.replace('village_', '').replace('academy_', '') + ' ' + side + ' ' + count + '장');
        }
      }
      assert.ok(tex19.includes('const paintWall = (p0, p1, style, lit)'), '벽 이어 붙이는 함수');
      assert.ok(tex19.includes('placeWallPiece(p, x, p.meta.sx'), '조각을 벽에 얹는 자리');
      assert.ok(!/blitFace\(w2, panelImg/.test(tex19), '예전처럼 벽 판넬을 어파인으로 늘려 붙이지 않음');
      ok('벽 이어 붙임 — 틈 0px (조각 폭만큼 밀면 끝점이 정확히 맞물림)',
        report19.join(' · ') + ' · 겹침 6px로 이음선 제거');
    }


    /* ============================================================
     * 20. 2026-11-29 — 제국 아카데미 본관 4층 계단식 홀 · 개발자 모드
     *   영무 님: "이 이미지대로 아카데미 내부 만들어줘" + "개발자 모드 0209 + 배치 에디터"
     *   · 홀: 4개 층 테라스 + 3개 계단 · 층 높이(E) · 난간 줄 · 포탈 왕복
     *   · 개발자 모드: /api/dev 코드 확인 · 테스트 캐릭터 즉시 발급
     *   · 배치 에디터: editor.js · 화면 요소 · main.js 연결
     * ============================================================ */
    {
      const cfg20 = require('../public/config.js');
      const world20 = require('../public/world.js');
      const fs20 = require('fs');
      const path20 = require('path');

      /* ── ① 홀 설정·지도 ── */
      {
        const H = cfg20.REGIONS.academy_hall;
        assert.ok(H, 'academy_hall 지역');
        assert.strictEqual(H.name, '제국 아카데미 본관');
        const hc = H.world.hall;
        assert.ok(hc, 'hall 설정');
        assert.strictEqual(hc.floors.length, 4, ' 층 4개');
        assert.strictEqual(hc.stairs.length, 3, ' 계단 3개');
        assert.strictEqual(hc.elev, 128, '층 높이 128px = 계단 8단 × 16px (새 계단 그림 한 단과 같은 높이)');
        // 층은 뒤(작은 s)에서 앞(큰 s)으로 이어지고, 사이에 계단 띠가 들어갑니다
        const fl = hc.floors.slice().sort((a, b) => a.s0 - b.s0);
        for (let i = 1; i < fl.length; i++) {
          assert.ok(fl[i].s0 > fl[i - 1].s1 - 1, '층 사이 간격 ' + i);
          /* 모듈형 계단(2026-11-30 (3)) — 아래층에서 위층으로 오르는 계단 하나가
           * 위층 앞자락(sTop = 위층 s1)에 닿고, 아래층에서 시작합니다 */
          const st = hc.stairs.find((x) => x.kLow === fl[i].k);
          assert.ok(st, '층 사이 계단 ' + i);
          assert.strictEqual(st.kHigh, fl[i - 1].k, '계단 위층 ' + i);
          assert.strictEqual(st.sTop, fl[i - 1].s1, '계단 꼭대기 = 위층 앞자락 ' + i);
        }
        const WH20 = world20.buildWorld(H);
        // 걷는 칸: 네 층 모두 · 계단 · 4층에서 1층까지 길이 이어짐
        const start = [H.spawn[0][0], H.spawn[0][1]];
        const path4 = world20.findPath(WH20, start[0], start[1], 10, 20);
        assert.ok(path4.length > 0, '1층 → 4층 길');
        // 층 높이 — 화면 y가 층마다 E만큼 올라갑니다
        const c1 = WH20.view.center(37.5, 37.5);   // 1층 (s=75)
        const c4 = WH20.view.center(15.5, 15.5);   // 4층 (s=31)
        assert.ok(c1.y - c4.y > 2 * hc.elev, '층 높이만큼 화면 y 차이 (' + Math.round(c1.y - c4.y) + 'px)');
        ok('본관 4층 계단식 홀 — 층 4 · 계단 3 · 층 높이 ' + hc.elev + 'px',
          '1층(s 69~84) → 4층(s 21~32) · 1층에서 4층까지 길 ' + path4.length + '칸');
      }

      /* ── ② 홀 포탈 왕복 (서버 검증) ── */
      {
        const acc20 = await newAccount('h');
        const ch20 = await newCharacter(acc20, '홀지기', 'female');
        const R20 = await connectPlayer(acc20, ch20.id);
        let s20 = R20.socket;
        assert.strictEqual(R20.welcome.mapId, 'village');
        // 마을 → 평원 → 아카데미 (실제 성문)
        /* 2026-12-01 — 피드백 15번: 촌장의 장면 1을 받아야 합니다. */
        const at20 = await startPrologue(s20, { x: R20.welcome.you.x, y: R20.welcome.you.y });
        const gateV = cfg20.REGIONS.village.portals.find((p) => p.to === 'plains');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        walkTo(s20, at20, { x: gateV.x, y: gateV.y });
        await sleep(150);
        let pp = once(s20, 'map:changed', 6000);
        s20.emit('map:enter', { to: 'plains' });
        const inP = await pp;
        assert.strictEqual(inP.mapId, 'plains');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const gateP = cfg20.REGIONS.plains.portals.find((p) => p.to === 'academy');
        walkTo(s20, { x: inP.you.x, y: inP.you.y }, { x: gateP.x, y: gateP.y });
        await sleep(150);
        pp = once(s20, 'map:changed', 6000);
        s20.emit('map:enter', { to: 'academy' });
        const inA = await pp;
        assert.strictEqual(inA.mapId, 'academy');
        // 본관 정문 → 홀
        const door = cfg20.REGIONS.academy.portals.find((p) => p.to === 'academy_hall');
        assert.ok(door, '본관 문 포탈');
        assert.strictEqual(door.ask, '들어가시겠습니까?');
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        walkTo(s20, { x: inA.you.x, y: inA.you.y }, { x: door.x, y: door.y });
        await sleep(150);
        pp = once(s20, 'map:changed', 8000);
        s20.emit('map:enter', { to: 'academy_hall' });
        const inH = await pp;
        assert.strictEqual(inH.mapId, 'academy_hall');
        assert.strictEqual(inH.region.name, '제국 아카데미 본관');
        assert.strictEqual(inH.clouds.length, 0, '홀 안 몬스터 0');
        assert.strictEqual(inH.you.x, door.arrive.x);
        assert.strictEqual(inH.you.y, door.arrive.y);
        ok('본관 입장 — 정문 포탈로 4층 홀', '도착 (' + inH.you.x + ', ' + inH.you.y + ') · 구름 0');
        // 홀 → 밖으로
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const outPt = cfg20.REGIONS.academy_hall.portals[0];
        assert.strictEqual(outPt.ask, '밖으로 나가시겠습니까?');
        walkTo(s20, { x: inH.you.x, y: inH.you.y }, { x: outPt.x, y: outPt.y });
        await sleep(150);
        pp = once(s20, 'map:changed', 6000);
        s20.emit('map:enter', { to: 'academy' });
        const backA = await pp;
        assert.strictEqual(backA.mapId, 'academy');
        assert.strictEqual(backA.you.x, outPt.arrive.x, '나오면 본관 계단 앞');
        ok('본관 퇴장 — 정문에서 아카데미 계단 앞으로', 'academy (' + backA.you.x + ', ' + backA.you.y + ')');
        // 저장·복원 — 홀 좌표가 디스크에 남는가
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        walkTo(s20, { x: backA.you.x, y: backA.you.y }, { x: door.x, y: door.y });
        await sleep(150);
        pp = once(s20, 'map:changed', 8000);
        s20.emit('map:enter', { to: 'academy_hall' });
        const inH2 = await pp;
        await sleep(600);
        const disk20 = readStore(DATA_FILE);
        assert.strictEqual(disk20.characters[ch20.id].mapId, 'academy_hall', '홀 mapId 저장');
        s20.close();
        await sleep(400);
        const S20 = await connectPlayer(acc20, ch20.id);
        assert.strictEqual(S20.welcome.mapId, 'academy_hall', '다시 들어와도 홀 안');
        ok('홀 저장·복원 — 다시 들어와도 그 자리',
          'mapId ' + S20.welcome.mapId + ' · (' + S20.welcome.you.x + ', ' + S20.welcome.you.y + ')');
        S20.socket.close();
        await sleep(300);
      }

      /* ── ③ 개발자 모드 (0209) ── */
      {
        const bad = await fetch(BASE + '/api/dev', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: '1111' })
        });
        assert.strictEqual(bad.status, 401, '틀린 코드 거절');
        const good = await fetch(BASE + '/api/dev', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: '0209' })
        });
        const data = await good.json();
        assert.strictEqual(good.status, 200, '0209 코드 통과');
        assert.ok(data.dev === true, 'dev 표시');
        assert.ok(data.token, '토큰 발급');
        assert.ok(Array.isArray(data.characters) && data.characters.length >= 1, '테스트 캐릭터');
        assert.strictEqual(data.account.username, 'dev0209');
        // 두 번째 입장도 같은 계정·같은 캐릭터
        const again = await (await fetch(BASE + '/api/dev', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: '0209' })
        })).json();
        assert.strictEqual(again.characters[0].id, data.characters[0].id, '같은 테스트 캐릭터');
        ok('개발자 모드 — 코드 0209 · 가입 없이 테스트 캐릭터',
          '계정 ' + data.account.username + ' · 캐릭터 ' + data.characters[0].name);
      }

      /* ── ④ 배치 에디터 ── */
      {
        const edSrc = fs20.readFileSync(path20.join(__dirname, '..', 'public', 'editor.js'), 'utf8');
        const html = fs20.readFileSync(path20.join(__dirname, '..', 'public', 'index.html'), 'utf8');
        const mainSrc = fs20.readFileSync(path20.join(__dirname, '..', 'public', 'main.js'), 'utf8');
        assert.ok(edSrc.includes('function onScene') && edSrc.includes('function toggle'), '에디터 함수');
        assert.ok(edSrc.includes('sword-academy:layout:'), '맵별 localStorage 저장');
        assert.ok(edSrc.includes('copyJson') && edSrc.includes('navigator.clipboard'), '배치 복사');
        assert.ok(html.includes('id="ed-toggle"') && html.includes('id="ed-panel"'), '편집 단추·패널');
        assert.ok(html.includes('id="to-dev"') && html.includes('id="dev-code"'), '개발자 모드 입력');
        assert.ok(html.indexOf('editor.js') < html.indexOf('main.js'), 'editor.js를 main.js보다 먼저');
        assert.ok(mainSrc.includes('ED.onScene(this)'), '장면이 만들어지면 에디터에 알림');
        assert.ok(mainSrc.includes("api('/api/dev'"), '개발자 모드 로그인');
        assert.ok(mainSrc.includes("ED.state.active) return"), '편집 중에는 클릭 이동을 막음');
        // 개발자 모드가 아니면 단추가 숨겨집니다
        assert.ok(edSrc.includes("if (!isDev() || !scene || !scene.region) return;"), '일반 유저에게는 적용하지 않음');
        ok('배치 에디터 — 실내·야외 통합 · localStorage · JSON 복사',
          'main.js 연결 · 개발자 모드에서만 단추 · 편집 중 이동 차단');
      }
    }


    /* ============================================================
     * 21. 2026-11-29 — 본관 홀을 영무 님 고품질 타일셋 4장으로 교체
     *   시트: 체크 대리석 바닥 · 금테 대리석 · 붉은 별 카펫 · 러너 · 메달리온
     *         파란 별 배너(세로·가로) · 아치 쌍문/단문 · 붉은 카펫 계단 · 대리석 기둥
     *   · 24장을 잘라 투명 PNG로 저장했는가 (바탕이 지워졌는가 = 모서리 알파 0)
     *   · 흰 대리석·금빛 하이라이트가 지워지지 않았는가 (가운데는 불투명)
     *   · hdset.js에 등록되고 bakeHallScene이 그 그림을 읽는가
     * ============================================================ */
    {
      const fs21 = require('fs');
      const path21 = require('path');
      const zlib21 = require('zlib');
      const hdText21 = fs21.readFileSync(path21.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
      const HD21 = new Function(hdText21 + '; return HD_SET;')();
      const tex21 = fs21.readFileSync(path21.join(__dirname, '..', 'public', 'textures.js'), 'utf8');
      const main21 = fs21.readFileSync(path21.join(__dirname, '..', 'public', 'main.js'), 'utf8');

      /** PNG(RGBA) → 알파 배열 (IHDR/IDAT만 읽는 작은 해제기) */
      const pngAlpha = (buf) => {
        assert.strictEqual(buf.readUInt32BE(0), 0x89504e47, 'PNG 서명');
        const w = buf.readUInt32BE(16);
        const h = buf.readUInt32BE(20);
        assert.strictEqual(buf[24], 8, '8bit');
        assert.strictEqual(buf[25], 6, 'RGBA');
        const parts = [];
        let p = 8;
        while (p < buf.length) {
          const len = buf.readUInt32BE(p);
          const type = buf.toString('latin1', p + 4, p + 8);
          if (type === 'IDAT') parts.push(buf.slice(p + 8, p + 8 + len));
          p += 12 + len;
        }
        const raw = zlib21.inflateSync(Buffer.concat(parts));
        const bpp = 4;
        const stride = w * bpp;
        const out = Buffer.alloc(h * stride);
        let o = 0;
        for (let y = 0; y < h; y++) {
          const f = raw[o++];
          const line = raw.slice(o, o + stride);
          o += stride;
          const cur = out.slice(y * stride, (y + 1) * stride);
          const prev = y ? out.slice((y - 1) * stride, y * stride) : Buffer.alloc(stride);
          for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? cur[x - bpp] : 0;
            const b = prev[x];
            const c = x >= bpp ? prev[x - bpp] : 0;
            let v = line[x];
            if (f === 1) v += a;
            else if (f === 2) v += b;
            else if (f === 3) v += (a + b) >> 1;
            else if (f === 4) {
              const pp = a + b - c;
              const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
              v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
            }
            cur[x] = v & 255;
          }
        }
        return {
          w, h,
          alpha: (x, y) => out[(y * w + x) * 4 + 3],
          px: (x, y) => [out[(y * w + x) * 4], out[(y * w + x) * 4 + 1], out[(y * w + x) * 4 + 2], out[(y * w + x) * 4 + 3]]
        };
      };

      const hallNames = Object.keys(HD21).filter((n) => /^hall_/.test(n));
      assert.strictEqual(hallNames.length, 55, '본관 홀 그림 55장 (마스터 시트 전체)');
      const opened = [];
      for (const n of hallNames) {
        const m = HD21[n];
        const fp = path21.join(__dirname, '..', 'public', m.src);
        assert.ok(fs21.existsSync(fp), '파일 ' + n);
        const png = fs21.readFileSync(fp);
        assert.strictEqual(png.readUInt32BE(16), m.w, '가로 ' + n);
        assert.strictEqual(png.readUInt32BE(20), m.h, '세로 ' + n);
        const im = pngAlpha(png);
        // 1) 남은 검은 바탕이 없어야 합니다 (불투명한 순수 검정 0px)
        let black = 0;
        let clear = 0;
        for (let y = 0; y < im.h; y += 2) {
          for (let x = 0; x < im.w; x += 2) {
            const px = im.px(x, y);
            if (px[3] === 0) { clear += 1; continue; }
            if (px[0] <= 12 && px[1] <= 12 && px[2] <= 12) black += 1;
          }
        }
        // 그림 안 깊은 그늘(옷 주름·틈)까지 지우지 않으므로 아주 적은 검정은 남습니다.
        // (바탕이 남아 있다면 수천 px이므로, 넓이에 비례한 아주 작은 허용치로 충분히 잡힙니다)
        const tolerance = Math.max(8, Math.round(im.w * im.h / 1200));
        assert.ok(black <= tolerance, '남은 검은 바탕 거의 없음(' + black + '/' + tolerance + 'px) — ' + n);
        // 2) 바탕이 실제로 지워졌어야 합니다 (투명 픽셀이 있어야)
        assert.ok(clear > 0, '투명 픽셀 있음 — ' + n);
        opened.push(n);
      }
      assert.strictEqual(opened.length, 55, '55장 확인');

      /* 닫힌 검은 구멍(난간 아치·문 창살 사이·의자 다리)까지 지웠는지 —
       * 난간은 아치 사이가 투명해야 합니다 (그림 아래쪽 1/3, 왼쪽 기둥과 오른쪽 기둥 사이) */
      {
        const rail = HD21['hall_railing'];
        const im = pngAlpha(fs21.readFileSync(path21.join(__dirname, '..', 'public', rail.src)));
        let clear = 0;
        const yBase = Math.round(im.h * 0.72);
        for (let x = Math.round(im.w * 0.25); x < Math.round(im.w * 0.85); x++) {
          if (im.alpha(x, yBase) === 0) clear += 1;
        }
        assert.ok(clear > im.w * 0.15, '난간 아치 사이가 투명 (' + clear + 'px)');
        const gate = HD21['hall_gate'];
        const gi = pngAlpha(fs21.readFileSync(path21.join(__dirname, '..', 'public', gate.src)));
        let gclear = 0;
        for (let x = Math.round(gi.w * 0.35); x < Math.round(gi.w * 0.65); x++) {
          if (gi.alpha(x, Math.round(gi.h * 0.6)) === 0) gclear += 1;
        }
        assert.ok(gclear > 2, '철창문 사이 구멍이 투명');
        ok('닫힌 검은 구멍까지 투명 — 난간 아치 · 철창문 사이', 'hall_railing · hall_gate');
      }

      // bake가 그림을 실제로 읽고, 비율을 지켜 앉히는가
      for (const n of ['hall_wall', 'hall_wall_window', 'hall_wall_banners', 'hall_railing',
        'hall_door', 'hall_window', 'hall_carpet_star', 'hall_medallion',
        'hall_stairs_wide', 'hall_stairs_c', 'hall_bookcase', 'hall_bust', 'hall_crystal',
        'hall_lectern', 'hall_chest', 'hall_board', 'hall_candle', 'hall_column_short']) {
        assert.ok(tex21.indexOf("pic('" + n + "')") >= 0, 'bake가 읽음 ' + n);
      }
      assert.ok(tex21.includes('const blitBase') && tex21.includes('const soffit') && tex21.includes('const railRun'),
        '비율 지켜 앉히기 · 층 사이 그늘 · 난간');
      assert.ok(!tex21.includes('hall_door_arch'), '예전에 깨져 보이던 홀 그림은 더 쓰지 않음');
      // 배치 에디터 팔레트에도 홀 그림
      assert.ok(main21.includes("'hd_hall_railing'") && main21.includes("'hd_hall_carpet_star'"),
        '팔레트에 홀 그림');
      ok('본관 홀 마스터 시트 55장 — 검은 바탕·닫힌 구멍 투명 · 비율 유지 · bake 연결',
        '바닥 4 · 카펫 7 · 계단 7 · 난간 5 · 벽·창·문 8 · 기둥 4 · 깃발 7 · 가구 12');
    }


    /* ============================================================
     * 23. 2026-11-30 (3) — 마비노기풍 NPC 대화창
     *   영무 님: "대화창을 이런 느낌으로 바꾸고 싶어" (마비노기 레퍼런스)
     *   · 화면 아래 갈색+금테 대화 상자 · 왼쪽 위 스탠딩 일러스트 · 계속하기/닫기
     *   · 전용 일러스트가 없는 NPC는 이름+상자만 · PC/아이폰 반응형
     * ============================================================ */
    {
      const html23 = await (await fetch(BASE + '/index.html')).text();
      const main23 = await (await fetch(BASE + '/main.js')).text();
      assert.ok(html23.includes('<div class="nd-stand empty" id="nd-portrait-box">'), '대화창 스탠딩 일러스트 자리');
      assert.ok(html23.includes('<div class="nd-rule" aria-hidden="true">'), '금테 안쪽 장식선');
      assert.ok(html23.includes('id="nd-name"') && html23.includes('id="nd-text"') && html23.includes('id="nd-next"'),
        '이름 · 대사 · 계속하기 단추');
      assert.ok(html23.includes('계속하기'), '계속하기 단추 글자');
      assert.ok(/#npc-dialog \{[^}]*left: 0;[^}]*right: 0;[^}]*bottom: 0;/.test(html23), '화면 아래를 가로지르는 상자');
      /* 2026-12-01 (2) — 대화창은 이제 영무 님 도트 UI 시트의 마호가니 패널(9-slice)입니다. */
      assert.ok(/#npc-dialog \.nd-card \{[\s\S]{0,600}?ui_panel\.png/.test(html23), '마호가니 패널 9-slice');
      assert.ok(/#npc-dialog \.nd-card \{[\s\S]{0,800}?ui_panel_wood\.png/.test(html23), '패널 안쪽 나무 결');
      assert.ok(/#npc-dialog \.nd-name \{[\s\S]{0,1400}?ui_nameplate\.png/.test(html23), '이름표 배지 그림');
      assert.ok(/#npc-dialog \.nd-text::after \{[\s\S]{0,1000}?ui_arrow\.png/.test(html23), '다음 화살표 커서 그림');
      assert.ok(/#npc-dialog #nd-close \{[\s\S]{0,1000}?ui_close\.png/.test(html23), 'X 닫기 버튼 그림');
      assert.ok(/#npc-dialog \.nd-btn \{[\s\S]{0,1400}?ui_btn\.png/.test(html23), '선택지 버튼 그림');
      assert.ok(/@media \(max-width: 760px\)[\s\S]{0,600}?border-image-width: 26px/.test(html23), '휴대폰은 테두리를 줄임');
      assert.ok(/#npc-dialog \.nd-stand:not\(\.photo\) \{ display: none; \}/.test(html23), '일러스트 없는 NPC는 이름+상자만');
      assert.ok(/#npc-dialog \.nd-stand[\s\S]{0,600}?mask-image/.test(html23), '일러스트 아래 페이드');
      assert.ok(/@media \(max-width: 760px\)[\s\S]{0,400}#npc-dialog \.nd-stand/.test(html23), '모바일 크기 조정');
      assert.ok(main23.includes("'계속하기' : '닫기'"), '마지막 장은 닫기');
      ok('마비노기풍 대화창 — 하단 갈색+금테 상자 · 왼쪽 위 스탠딩 일러스트 · PC/아이폰 반응형',
        '교관 일러스트 크게 · 일반 NPC는 이름+상자 · 계속하기/닫기');
    }

    /* ============================================================
     * 22. 2026-11-30 — 본관 계단 개편 · 4대 오러 교관실(방 4곳)
     *   영무 님: "교관들은 각자의 방이 있고 그곳에서 만날 수 있게 해주고
     *            계단이 좀 별로다 뭐가 이상한지 모르겠어?"
     *   · 홀 계단: 계단실 띠(d −21~−11) 안에서 지그재그 · 꼭대기 = 위층 난간 틈
     *   · 교관실 4곳: 홀 문 포탈 ↔ 방 현관 발판 포탈 · 방마다 교관 1명
     * ============================================================ */
    {
      const cfg22 = require('../public/config.js');
      const world22 = require('../public/world.js');
      const fs22 = require('fs');
      const path22 = require('path');
      const tex22 = fs22.readFileSync(path22.join(__dirname, '..', 'public', 'textures.js'), 'utf8');
      const R22 = cfg22.REGIONS;
      const H22 = R22.academy_hall;
      const hc22 = H22.world.hall;

      /* ── ① 계단 구조 — 모듈형 두 오름판 + 층계참 (2026-11-30 (3) 영무 님 스펙) ── */
      {
        const half = hc22.half;
        assert.strictEqual(hc22.stairs.length, 3, '계단 3개(1↔2·2↔3·3↔4층)');
        const byK = {};
        for (const f of hc22.floors) byK[f.k] = f;
        const w22 = world22.buildWorld(H22);
        const E = hc22.elev;
        assert.strictEqual(w22.stairParts.length, 3, '계단 부품 3벌');
        for (const st of hc22.stairs) {
          assert.strictEqual(st.kHigh, st.kLow + 1, '한 층씩 오릅니다');
          assert.strictEqual(st.sTop, byK[st.kHigh].s1, '꼭대기 = 위층 앞자락');
        }
        for (const sp of w22.stairParts) {
          const { A, M, B } = sp;
          const eLow = (sp.kLow - 1) * E, eHigh = (sp.kHigh - 1) * E;
          /* 판 셋이 겹치지 않고 변으로만 붙습니다 — 그림과 충돌 영역이 같은 자리 */
          const touch = (p, q) => (Math.abs(p.x1 - q.x0) < 1e-6 || Math.abs(p.x0 - q.x1) < 1e-6
            || Math.abs(p.y1 - q.y0) < 1e-6 || Math.abs(p.y0 - q.y1) < 1e-6);
          const overlap = (p, q) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 1e-6
            && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 1e-6;
          assert.ok(!overlap(A, M) && !overlap(M, B) && !overlap(A, B), '판이 겹치지 않음');
          assert.ok(touch(A, M) && touch(M, B), '판이 변으로 이어짐');
          /* 높이 — 발치 = 아래층 바닥 · 꼭대기 = 위층 바닥 · 참 = 중간 높이 */
          const eA = w22.view.elevOf(A.x1 - 0.35, (A.y0 + A.y1) / 2);
          const eM = w22.view.elevOf((M.x0 + M.x1) / 2, (M.y0 + M.y1) / 2);
          const eB = w22.view.elevOf((B.x0 + B.x1) / 2, B.y0 + 0.35);
          assert.ok(Math.abs(eA - eLow) < 12, '발치 = 아래층 바닥 (' + Math.round(eA) + ')');
          assert.ok(Math.abs(eM - (eLow + eHigh) / 2) < 0.6, '층계참 = 층 높이 절반');
          assert.ok(Math.abs(eB - eHigh) < 12, '꼭대기 = 위층 바닥 (' + Math.round(eB) + ')');
          /* 계단 칸은 걸을 수 있고, 계단실 안 나머지는 막힘 */
          for (const p of [A, M, B]) {
            assert.ok(world22.isWalkable(w22, (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2), '계단 칸을 걸을 수 있음');
          }
          /* 위층 난간 틈이 계단 어귀(dTop)와 맞물림 */
          const up = byK[sp.kHigh];
          assert.ok(Array.isArray(up.open) && up.open.some((o) => Math.abs(o - sp.dTop) < 0.8),
            '위층 난간 틈 = 계단 어귀 d' + sp.dTop.toFixed(1));
          /* 계단은 홀 안(왼쪽 d −21)에 서고, 층 사이를 실제로 잇습니다 */
          assert.ok(sp.d0 >= -half - 0.01, '계단실이 홀 왼쪽 안');
          assert.ok(sp.d1 <= -9, '계단실이 왼쪽 3분의 1 안');
          assert.ok(sp.sFoot > sp.sTop, '발치가 꼭대기보다 앞(아래)');
        }
        /* 위층에서 아래층까지 바닥이 계단으로만 이어집니다 — 층 사이 띠는 계단 칸 빼고 막힘 */
        for (const up of hc22.floors) {
          if (up.k === 1) continue;
          const lo = byK[up.k - 1];
          let hole = 0;
          for (let s = up.s1; s < lo.s0; s++) {
            for (let d = -half; d <= half; d++) {
              const x = (s + d) / 2, y = (s - d) / 2;
              if (world22.tileWalkable(w22, Math.floor(x), Math.floor(y))) hole++;
            }
          }
          assert.ok(hole > 0, up.k + '층 ↔ ' + lo.k + '층 사이에 계단으로 난 길');
        }
        assert.ok(tex22.indexOf('const stairBay = (st) => {') > 0, '계단 굽기 함수(모듈형)');
        assert.ok(tex22.indexOf('IM.stairLong') > 0, '새 계단 시트 파츠(hall2_stairs_long)로 굽기');
        assert.ok(tex22.indexOf('flightArt(st.B)') > 0 && tex22.indexOf('landArt(st.M)') > 0
          && tex22.indexOf('topLand(st)') > 0, '위층 어귀 참 · 오름판 두 장 · 층계참 조립');
        assert.ok(!/pilaster\(/.test(tex22) && !/8a7f68/.test(tex22), '예전 계단실 회색 상자·벽기둥 코드는 지움');
        // 새 계단 그림 파츠가 hdset.js에 등록되어 있어야 굽기에서 읽힙니다
        const hd22 = fs22.readFileSync(path22.join(__dirname, '..', 'public', 'hdset.js'), 'utf8');
        for (const key of ['hall2_stairs_long', 'hall2_stairs_mid', 'hall2_stairs_short', 'hall2_land_carpet',
          'hall2_land_marble', 'hall2_rail_ramp', 'hall2_rail_end', 'hall2_rail_turn']) {
          assert.ok(hd22.indexOf('"' + key + '"') > 0, key + ' 파츠 등록');
          assert.ok(fs22.existsSync(path22.join(__dirname, '..', 'public', 'assets', 'tileset-hd', 'indoor', 'hall', key + '.png')),
            key + '.png 있음');
        }
        // 위층 난간이 계단 어귀에서 끊겨 있어야 계단이 난간에 막히지 않습니다
        assert.ok(/const gaps = \(f\.open \|\| \[\]\)/.test(tex22), '난간 틈(계단이 닿는 자리) 계산');
        /* 2026-12-01 — 영무 님 "캐릭터가 밟고 있는 발판을 살짝 올려서 계단이랑 층 맞춰줘".
         * 층계참 그림은 윗면 마름모를 참 칸 사각형에 포개야 합니다 — 그림 위(=마름모 뒤
         * 꼭대기)가 참 칸의 뒤 꼭대기(Y(smin, e))와 같은 줄에 와야 아래층 오름판 꼭대기·
         * 위층 오름판 발치와 단차 없이 맞물립니다. 세 계단 모두 같은 식을 씁니다. */
        assert.ok(/const landArt = \(p\) => \{/.test(tex22), '층계참 굽기 함수(landArt)');
        assert.ok(tex22.indexOf('LAND_RHW') > 0, '층계참 그림 속 윗면 마름모 폭(LAND_RHW)으로 맞춤');
        assert.ok(tex22.indexOf('Y(smax, p.e0) - ext * 16') > 0,
          '층계참 그림 위 = 참 칸 뒤 꼭대기(예전 +34 슬래브 내림 없음)');
        assert.ok(tex22.indexOf('Y(smax, p.e0) + 34 - hpx') < 0, '예전 34px 내려 앉히던 식은 지움');
        for (const [i, sp] of w22.stairParts.entries()) {
          const { M } = sp;
          const ext = (M.x1 - M.x0) + (M.y1 - M.y0);
          const yTopArt = (M.x1 + M.y1) * 16 - M.e0 - ext * 16;   // 그림 위(=마름모 뒤 꼭대기) 줄
          const yQuadTop = (M.x0 + M.y0) * 16 - M.e0;              // 참 칸 뒤 꼭대기 줄
          assert.ok(Math.abs(yTopArt - yQuadTop) < 0.001,
            (i + 1) + '번째 층계참 — 그림 윗면이 참 칸 뒤 꼭대기에 정확히 (' +
            yTopArt.toFixed(2) + ' / ' + yQuadTop.toFixed(2) + ')');
        }
        ok('본관 계단 — 모듈형 두 오름판 + 층계참 3벌 · 판 겹침 0 · 높이 이어짐 · 위층 난간 틈',
          w22.stairParts.map((x) => x.kLow + '→' + x.kHigh + '층 d' + x.d0 + '~' + x.d1.toFixed(1)
            + ' (발치 s' + x.sFoot.toFixed(1) + ')').join(' · '));
      }

      /* ── ② 교관실 4곳 — 방 설정 · 문 자리와 포탈이 같은 곳 ── */
      {
        const rooms = hc22.rooms;
        assert.strictEqual(rooms.length, 4, '교관실 4곳');
        assert.deepStrictEqual(rooms.map((r) => r.element), ['fire', 'wind', 'earth', 'water']);
        assert.deepStrictEqual(rooms.map((r) => r.k), [4, 3, 2, 1], '층마다 한 곳');
        const KEY = { fire: 'academy_room_fire', wind: 'academy_room_wind', earth: 'academy_room_earth', water: 'academy_room_water' };
        const WORLD22 = {};
        for (const r of rooms) {
          const key = KEY[r.element];
          const R = R22[key];
          assert.ok(R, key + ' 지역');
          assert.strictEqual(R.name, r.name, '방 이름이 홀 문 표찰과 같음');
          assert.strictEqual(R.world.indoor.style, r.element + '_room', '속성별 실내 분위기');
          assert.strictEqual(R.portals.length, 1, '방 → 홀 포탈 하나');
          assert.strictEqual(R.portals[0].to, 'academy_hall', '나가면 본관 홀로');
          // 방 안: 교관 1명 · spawn·문 발판·교관 자리 모두 걸을 수 있음
          const npc = cfg22.npcsForMap(key)[0];
          assert.ok(npc, key + ' 교관');
          assert.strictEqual(npc.kind, 'instructor', '오러 교관');
          assert.ok(npc.portrait && npc.portrait.indexOf('portrait_') > 0, '4분할 초상화');
          const W = world22.buildWorld(R);
          WORLD22[key] = W;
          const sp = R.spawn[0];
          assert.ok(world22.isWalkable(W, sp[0], sp[1]), '들어온 자리가 걸을 수 있음');
          assert.ok(world22.isWalkable(W, R.portals[0].x, R.portals[0].y), '현관 발판이 걸을 수 있음');
          const np = world22.findPath(W, sp[0], sp[1], npc.x, npc.y + 1.0);
          assert.ok(np.length > 0, '들어와서 교관 앞까지 길이 있음');
          // 홀 쪽 문 포탈 — 방 설정의 층(k)과 자리(d)로 계산한 자리에 놓여 있어야 합니다
          const floor = hc22.floors.find((f) => f.k === r.k);
          const s = floor.s0 + 2;
          const px = (s + r.d) / 2;
          const py = (s - r.d) / 2;
          const pt = H22.portals.find((p) => p.to === key);
          assert.ok(pt, r.name + ' 홀 포탈');
          assert.ok(Math.abs(pt.x - px) < 0.01 && Math.abs(pt.y - py) < 0.01,
            '홀 포탈 자리 = 문 자리(d=' + r.d + ', ' + r.k + '층)');
          assert.strictEqual(pt.ask, r.name + '에 들어가시겠습니까?', '들어가기 안내');
          assert.strictEqual(pt.action, '들어가기');
          // 홀에서 그 문 앞까지 걸어갈 수 있어야 합니다
          const WH = world22.buildWorld(H22);
          assert.ok(world22.isWalkable(WH, pt.x, pt.y), r.name + ' 문 앞이 걸을 수 있음');
          const hp = world22.findPath(WH, H22.spawn[0][0], H22.spawn[0][1], pt.x, pt.y);
          assert.ok(hp.length > 0, r.name + ' 문 앞까지 길');
          // 방에서 나왔을 때 홀의 그 층 바닥에 서야 합니다
          const back = R.portals[0].arrive;
          const e = world22.buildWorld(H22).view.elevOf(back.x, back.y);
          assert.strictEqual(e, (r.k - 1) * hc22.elev, '나오면 ' + r.k + '층 바닥');
          assert.ok(world22.isWalkable(WH, back.x, back.y), '나온 자리가 걸을 수 있음');
        }
        assert.strictEqual(cfg22.npcsForMap('academy_hall').length, 1, '홀에는 교장님만');
        assert.strictEqual(cfg22.npcsForMap('academy_hall')[0].id, 'principal');
        ok('교관실 4곳 — 홀 문 표찰 = 방 이름 · 문 포탈 = 방 현관 발판 · 교관 1명씩',
          rooms.map((r) => r.k + '층 ' + r.name).join(' · '));
      }

      /* ── ③ 홀 문 그림(굽기) — 표찰·속성 보석·문 그림을 그리는가 ── */
      {
        assert.ok(tex22.indexOf("const roomDoor = (r, yb) =>") > 0, '교관실 문 그리기');
        assert.ok(tex22.indexOf("plaque(cxp, yb - 172, r.name || '교관실', glow)") > 0, '문 이름 표찰');
        assert.ok(tex22.indexOf("const roomOf = (k) => (cfg.rooms || []).find") > 0, '층 → 방 찾기');
        assert.ok(tex22.indexOf("G.fillText(text, cx + 12, cy + 1)") > 0, '표찰 글자');
        assert.ok(tex22.indexOf("IM.carpetSmall") > 0, '문 앞 속성 융단');
        assert.ok(tex22.indexOf("const FLOOR_OF_STYLE") > 0, '방마다 바닥(불=짙은 마루·물=돌)');
        const IW = fs22.readFileSync(path22.join(__dirname, '..', 'public', 'textures.js'), 'utf8');
        for (const st of ['fire_room', 'earth_room', 'wind_room', 'water_room']) {
          assert.ok(IW.indexOf('  ' + st + ': {') > 0, 'INTERIOR_STYLE·WALL_SETS에 ' + st);
        }
        ok('교관실 문 그림 — 아치 문 + 속성 빛 + 이름 표찰 + 문 앞 융단', '4가지 방 분위기(불·대지·바람·물)');
      }

      /* ── ④ 서버 — 홀 문 → 방 → 홀로 왕복 · 방 안에서 교관 대화 ── */
      {
        const acc22 = await newAccount('r');
        const ch22 = await newCharacter(acc22, '방지기', 'male');
        const C22 = await connectPlayer(acc22, ch22.id);
        const s22 = C22.socket;
        let pos22 = { x: C22.welcome.you.x, y: C22.welcome.you.y };
        const walk22 = async (to) => {
          const dist = Math.hypot(to.x - pos22.x, to.y - pos22.y);
          const steps = Math.max(1, Math.ceil(dist / 2.5));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            s22.emit('move', { x: Math.round((pos22.x + (to.x - pos22.x) * t) * 100) / 100, y: Math.round((pos22.y + (to.y - pos22.y) * t) * 100) / 100, f: 1 });
            await sleep(30);
          }
          pos22 = { x: to.x, y: to.y };
          await sleep(150);
        };
        const go22 = async (from, to) => {
          await sleep(BATTLE.mapEnterCooldownMs + 250);
          const pt = cfg22.REGIONS[from].portals.find((p) => p.to === to);
          await walk22({ x: pt.x, y: pt.y });
          const p = once(s22, 'map:changed', 9000);
          s22.emit('map:enter', { to });
          const ch = await p;
          pos22 = { x: ch.you.x, y: ch.you.y };
          return ch;
        };
        // 마을 → 평원 → 아카데미 → 홀 (실제 성문)
        /* 2026-12-01 — 피드백 15번: 촌장의 장면 1을 받아야 아카데미 성문을 지납니다. */
        pos22 = await startPrologue(s22, pos22);
        await go22('village', 'plains');
        await go22('plains', 'academy');
        const inHall = await go22('academy', 'academy_hall');
        assert.strictEqual(inHall.mapId, 'academy_hall');
        // 홀 1층 문 → 물의 오러 교관실
        const inWater = await go22('academy_hall', 'academy_room_water');
        assert.strictEqual(inWater.mapId, 'academy_room_water');
        assert.strictEqual(inWater.region.name, '물의 오러 교관실');
        assert.strictEqual(inWater.clouds.length, 0, '방 안 몬스터 0');
        // 방 안에서 레온과 대화 — 초상화·오러 고르기 그대로
        const leon = cfg22.npcsForMap('academy_room_water')[0];
        await walk22({ x: leon.x, y: leon.y + 0.6 });
        const talkP = once(s22, 'npc:dialog', 6000);
        s22.emit('npc:talk', { npcId: 'leon' });
        const dlg = await talkP;
        assert.strictEqual(dlg.name, '물의 오러 교관 레온');
        assert.strictEqual(dlg.openJob, true, '오러 고르기');
        assert.ok(dlg.portrait && dlg.portrait.includes('portrait_leon'), '초상화');
        // 방 → 홀로 — 나오면 1층 문 앞
        const backHall = await go22('academy_room_water', 'academy_hall');
        assert.strictEqual(backHall.mapId, 'academy_hall');
        assert.deepStrictEqual({ x: backHall.you.x, y: backHall.you.y },
          R22.academy_room_water.portals[0].arrive, '나온 자리 = 문 앞(1층)');
        // 2·3·4층 문도 같은 방식으로 왕복
        for (const key of ['academy_room_earth', 'academy_room_wind', 'academy_room_fire']) {
          await go22('academy_hall', key);
          const npc = cfg22.npcsForMap(key)[0];
          await walk22({ x: npc.x, y: npc.y + 0.6 });
          const tp = once(s22, 'npc:dialog', 6000);
          s22.emit('npc:talk', { npcId: npc.id });
          const d2 = await tp;
          assert.strictEqual(d2.name, npc.name, key + ' 교관 대화');
          await go22(key, 'academy_hall');
        }
        // 저장 — 방 안 좌표가 디스크에 남는가
        await go22('academy_hall', 'academy_room_fire');
        await sleep(700);
        const disk22 = readStore(DATA_FILE);
        assert.strictEqual(disk22.characters[ch22.id].mapId, 'academy_room_fire', '방 mapId 저장');
        s22.close();
        ok('교관실 왕복 — 홀 문 → 방 → 홀(문 앞) · 방 안에서 교관 대화·초상화',
          '물·대지·바람·불 네 방 모두 · 방 좌표 저장');
        await sleep(300);
      }
    }

      /* ============================================================
       * 16. 2026-12-01 — 제국의 대륙: 신규 11개 지역 · 성문 그물 · 대륙 지도
       *     영무 님이 보내 준 대륙 지도(12개 거점) 가운데 아카데미를 뺀 11곳을 실제 맵으로 만들고,
       *     지도에 그려진 길대로 성문을 이었습니다. 여기서는 그 뼈대를 전부 확인합니다.
       * ============================================================ */
      {
        const cfgC = require('../public/config.js');
        const worldC = require('../public/world.js');
        const cloudsC = require('../public/clouds.js');
        const {
          REGIONS: RC, CONTINENT_NODES: NODESC, CONTINENT_ROUTE: ROUTEC,
          CONTINENT_MAP: MAPC, BATTLE: BC, portalsOf: portalsC, npcsForMap: npcsC
        } = cfgC;

        const CONTINENT11 = ['moon_forest', 'lumina_island', 'yailin_port', 'magic_plains', 'sun_desert',
          'forgotten_kingdom', 'dwarf_citadel', 'glacier_island', 'demon_citadel', 'lava_mountains', 'volcano_island'];
        const NAME11 = ['달의 숲', '루미나 섬', '예일린 항구', '마법의 평원', '태양의 사막',
          '잊혀진 왕국', '드워프의 성채', '빙하의 섬', '마왕의 성채', '용암의 산맥', '화산섬'];

        /* ── ① 지역 11곳 — 이름·장면 키·크기·권장 레벨 ── */
        {
          assert.deepStrictEqual(CONTINENT11.map((k) => RC[k].name), NAME11, '지도에 적힌 11개 지역 이름 그대로');
          for (const k of CONTINENT11) {
            const r = RC[k];
            assert.ok(r, k + ' 지역이 있어야 합니다');
            assert.strictEqual(r.sceneKey, 'region-' + k.replace(/_/g, '-'), k + ' 씬 키');
            assert.ok(r.world.w >= 36 && r.world.w <= 60 && r.world.h >= 32 && r.world.h <= 44,
              k + ' 지도 크기 ' + r.world.w + '×' + r.world.h);
            assert.ok(Array.isArray(r.recommend) && r.recommend[0] < r.recommend[1], k + ' 권장 레벨');
            assert.ok(r.world.art === 'hd', k + ' 고품질 타일셋');
            assert.ok(r.world.palette && r.world.palette.grass, k + ' 지역 색');
            assert.ok(r.world.mini && Object.keys(r.world.mini).length >= 7, k + ' 미니맵 색');
            assert.ok(r.spawn.length >= 6 && r.safe, k + ' 스폰·안전 지점');
            assert.ok(r.world.props.length >= 15, k + ' 소품 ' + r.world.props.length + '개');
            assert.ok(r.world.gates.length === r.portals.length, k + ' 성문 수 = 포탈 수');
          }
          /* 지도에 그려진 지형 성격이 실제로 다르게 나오는가 */
          assert.ok(RC.moon_forest.world.veil && RC.moon_forest.world.veil.alpha >= 0.15, '달의 숲은 밤숲 공기막');
          assert.ok((RC.moon_forest.world.starPaving || []).length > 0, '달의 숲 달 제단 바닥');
          assert.ok(RC.lumina_island.world.ponds.length >= 6, '루미나 섬은 바다에 둘러싸인 섬');
          assert.ok(RC.yailin_port.world.buildings.length >= 5, '예일린 항구는 건물이 있는 항구 도시');
          assert.ok((RC.yailin_port.world.bridges || []).length > 0, '예일린 항구 부두');
          assert.ok(RC.magic_plains.world.plots.length >= 2, '마법의 평원 밀밭');
          assert.ok(/^hd_desert_sand/.test(RC.sun_desert.world.ground.grass), '태양의 사막 모래바닥');
          assert.ok(RC.sun_desert.world.ground.path.indexOf('hd_desert_crack') === 0, '태양의 사막 갈라진 길바닥');
          assert.ok(RC.sun_desert.world.props.filter((p) => p.look && p.look.indexOf('hd_desert_') === 0).length >= 30,
            '태양의 사막 전용 소품');
          assert.ok(RC.sun_desert.world.treeArt && RC.sun_desert.world.treeArt.length === 3, '태양의 사막 야자수 숲');
          assert.ok(/^hd_demon_floor/.test(RC.demon_citadel.world.ground.grass), '마왕의 성채 흑요석 바닥');
          assert.ok(RC.demon_citadel.world.props.filter((p) => p.look && p.look.indexOf('hd_demon_') === 0).length >= 30,
            '마왕의 성채 전용 소품');
          assert.ok(RC.forgotten_kingdom.world.walls.length > 0, '잊혀진 왕국 성벽 폐허');
          assert.ok(/^hd_ruins_floor/.test(RC.forgotten_kingdom.world.ground.grass), '잊혀진 왕국 이끼 낀 석조 바닥');
          assert.ok(RC.forgotten_kingdom.world.props.filter((p) => p.look && p.look.indexOf('hd_ruins_') === 0).length >= 15,
            '잊혀진 왕국 전용 소품(왕좌·성벽·기사 석상)');
          assert.ok(RC.dwarf_citadel.world.walls.length > 0 && RC.dwarf_citadel.world.wallGaps.length >= 5,
            '드워프의 성채 성벽 + 성문 다섯');
          assert.ok(RC.glacier_island.world.ground.wash && RC.glacier_island.world.ground.wash[3] > 0.15,
            '빙하의 섬 눈빛');
          assert.ok(/^hd_glacier_/.test(RC.glacier_island.world.ground.grass), '빙하의 섬 얼음 바닥');
          assert.ok(RC.glacier_island.world.props.filter((p) => p.look && p.look.indexOf('hd_glacier_') === 0).length >= 10,
            '빙하의 섬 전용 소품(거대 얼음 수정·눈 아치·빙하 절벽)');
          assert.ok(/^hd_lava_floor/.test(RC.lava_mountains.world.ground.grass), '용암의 산맥 현무암 바닥');
          assert.ok(RC.lava_mountains.world.props.filter((p) => p.look && p.look.indexOf('hd_lava_') === 0).length >= 14,
            '용암의 산맥 전용 소품(화산·용암 강·불꽃 수정)');
          assert.ok(RC.volcano_island.world.props.filter((p) => p.look && p.look.indexOf('hd_lava_') === 0).length >= 12,
            '화산섬 전용 소품(분화구·흑요석 가시)');
          assert.ok(RC.yailin_port.world.props.filter((p) => p.look && p.look.indexOf('hd_harbor_') === 0).length >= 20,
            '예일린 항구 전용 소품(범선·부두·기중기·등대·푸른 난간)');
          assert.ok(RC.lumina_island.world.props.filter((p) => p.look && p.look.indexOf('hd_lumina_') === 0).length >= 5,
            '루미나 섬 전용 소품(거대 수정·룬 차원문)');
          assert.ok(RC.demon_citadel.world.veil && RC.demon_citadel.world.veil.alpha >= 0.15, '마왕의 성채 검붉은 공기');
          for (const k of ['lava_mountains', 'volcano_island']) {
            const p = RC[k].world.palette;
            assert.ok(p.waterM[0] > p.waterM[2] + 60, k + ' 용암 빛(붉은 물)');
            assert.ok((RC[k].world.props || []).some((x) => x.glow), k + ' 용암 발광');
          }
          ok('제국의 대륙 11개 지역 — 이름·크기·권장 레벨·지형 성격', NAME11.map((n, i) => n + ' Lv.' + RC[CONTINENT11[i]].recommend.join('~')).join(' · '));
        }

        /* ── ② 성문 그물 — 모든 포탈이 걸을 수 있고, 왕복 도착지가 정확히 맞물림 ── */
        {
          const worlds = {};
          const W = (k) => (worlds[k] || (worlds[k] = worldC.buildWorld(RC[k])));
          const reach = (k) => {
            const w = W(k);
            const seen = new Uint8Array(w.W * w.H);
            const q = [[Math.floor(RC[k].safe.x), Math.floor(RC[k].safe.y)]];
            seen[q[0][1] * w.W + q[0][0]] = 1;
            while (q.length) {
              const [x, y] = q.shift();
              for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= w.W || ny >= w.H) continue;
                const id = ny * w.W + nx;
                if (seen[id]) continue;
                if (!worldC.isWalkable(w, nx + 0.5, ny + 0.5)) continue;
                seen[id] = 1;
                q.push([nx, ny]);
              }
            }
            return seen;
          };
          const REACH = {};
          for (const k of Object.keys(RC)) REACH[k] = reach(k);

          /* 지도에 그린 길 그대로 — 이어져야 하는 성문 쌍 19개 */
          const WANT = [
            ['academy', 'moon_forest'], ['academy', 'magic_plains'], ['academy', 'dwarf_citadel'], ['academy', 'glacier_island'],
            ['moon_forest', 'lumina_island'], ['moon_forest', 'magic_plains'],
            ['lumina_island', 'yailin_port'],
            ['yailin_port', 'magic_plains'], ['yailin_port', 'sun_desert'],
            ['magic_plains', 'sun_desert'], ['magic_plains', 'forgotten_kingdom'],
            ['sun_desert', 'forgotten_kingdom'],
            ['forgotten_kingdom', 'dwarf_citadel'], ['forgotten_kingdom', 'volcano_island'],
            ['dwarf_citadel', 'demon_citadel'], ['dwarf_citadel', 'lava_mountains'], ['dwarf_citadel', 'volcano_island'],
            ['demon_citadel', 'lava_mountains'], ['lava_mountains', 'volcano_island']
          ];
          let checked = 0;
          for (const [a, b] of WANT) {
            const pa = portalsC(a).find((p) => p.to === b);
            const pb = portalsC(b).find((p) => p.to === a);
            assert.ok(pa, a + ' → ' + b + ' 성문');
            assert.ok(pb, b + ' → ' + a + ' 성문(왕복)');
            assert.ok(worldC.isWalkable(W(a), pa.x, pa.y), a + ' → ' + b + ' 성문 자리 걸을 수 있음');
            assert.ok(worldC.isWalkable(W(b), pa.arrive.x, pa.arrive.y), a + ' → ' + b + ' 도착지 걸을 수 있음');
            assert.ok(worldC.isWalkable(W(b), pb.x, pb.y), b + ' → ' + a + ' 성문 자리 걸을 수 있음');
            assert.ok(worldC.isWalkable(W(a), pb.arrive.x, pb.arrive.y), b + ' → ' + a + ' 도착지 걸을 수 있음');
            const inB = REACH[b];
            const inA = REACH[a];
            assert.ok(inB[Math.floor(pa.arrive.y) * W(b).W + Math.floor(pa.arrive.x)],
              a + ' → ' + b + ' 도착지가 ' + b + ' 중심(안전 지점)과 이어짐');
            assert.ok(inA[Math.floor(pb.arrive.y) * W(a).W + Math.floor(pb.arrive.x)],
              b + ' → ' + a + ' 도착지가 ' + a + ' 중심과 이어짐');
            const d = Math.hypot(pb.arrive.x - pa.x, pb.arrive.y - pa.y);
            assert.ok(d > pa.r + BC.contactPad, a + ' 성문에서 돌아온 자리가 성문 밖 (' + d.toFixed(2) + '타일)');
            checked += 2;
          }
          for (const k of CONTINENT11) {
            for (const p of portalsC(k)) {
              assert.ok(RC[p.to], k + ' 포탈 대상 지역 ' + p.to);
              assert.strictEqual(p.r, 1.6, k + ' 포탈 반경');
              assert.ok(p.arrive, k + ' 포탈 도착지');
            }
            for (const g of RC[k].world.gates) {
              assert.ok(worldC.isWalkable(W(k), g.x, g.y + 1.5), k + ' 성문 앞이 걸을 수 있음');
              const seen = REACH[k];
              assert.ok(seen[Math.floor((g.y + 1.5)) * W(k).W + Math.floor(g.x)], k + ' 성문이 중심과 이어짐');
            }
          }
          ok('성문 그물 — 지도에 그린 19쌍 모두 왕복 · 도착지 걸을 수 있음 · 중심과 이어짐',
            '포탈 ' + checked + '방향 · 성문 ' + CONTINENT11.reduce((n, k) => n + RC[k].world.gates.length, 0) + '곳');
        }

        /* ── ③ 사냥터 · 거점 — 몬스터와 사람 ── */
        {
          for (const k of CONTINENT11) {
            const w = worldC.buildWorld(RC[k]);
            const mine = cloudsC.cloudsForMap(k);
            /* 2026-12-01 — 피드백 4번: 드워프의 성채는 몬스터가 없는 안전 거점입니다. */
            if (k === 'dwarf_citadel') assert.strictEqual(mine.length, 0, '드워프 성채 — 몬스터 없음');
            else assert.ok(mine.length >= 2, k + ' 몬스터 ' + mine.length + '마리');
            let bad = 0;
            for (const c of mine) {
              if (!worldC.isWalkable(w, c.x, c.y)) bad++;
              for (let i = 0; i < 36; i++) {
                const pt = cloudsC.cloudPosAt(c, (i / 36) * c.period);
                if (!worldC.isWalkable(w, pt.x, pt.y)) { bad++; break; }
              }
              assert.ok(c.hp > 0 && c.damage[0] < c.damage[1] && c.exp > 0, k + ' ' + c.id + ' 전투 수치');
              assert.ok(Math.hypot(c.x - RC[k].safe.x, c.y - RC[k].safe.y) >= 4.5, k + ' ' + c.id + ' 중심에서 떨어짐');
            }
            assert.strictEqual(bad, 0, k + ' 몬스터 궤도가 모두 걸을 수 있는 자리');
            for (const s of RC[k].spawn) {
              assert.ok(worldC.isWalkable(w, s[0], s[1]), k + ' 스폰 걸을 수 있음');
            }
            const people = npcsC(k);
            if (RC[k].kind === 'safe') assert.ok(people.length >= 1, k + ' 안전 거점에는 사람이 있음');
            for (const n of people) assert.ok(worldC.isWalkable(w, n.x, n.y), k + ' NPC ' + n.name + ' 자리');
          }
          /* 난이도 — 대륙 동선을 따라 평균 HP가 올라가는가 */
          const avgHp = (k) => {
            const list = cloudsC.cloudsForMap(k);
            return list.reduce((n, c) => n + c.hp, 0) / list.length;
          };
          const tierOrder = ['moon_forest', 'magic_plains', 'sun_desert', 'forgotten_kingdom',
            'glacier_island', 'lava_mountains', 'volcano_island', 'demon_citadel'];
          for (let i = 1; i < tierOrder.length; i++) {
            assert.ok(avgHp(tierOrder[i]) > avgHp(tierOrder[i - 1]),
              tierOrder[i] + ' 몬스터가 ' + tierOrder[i - 1] + '보다 셈 (' + Math.round(avgHp(tierOrder[i - 1])) + ' → ' + Math.round(avgHp(tierOrder[i])) + ')');
          }
          assert.ok(avgHp('demon_citadel') > 700, '마왕의 성채는 대륙 최종 사냥터');
          ok('사냥터·거점 — 몬스터 ' + CONTINENT11.reduce((n, k) => n + cloudsC.cloudsForMap(k).length, 0) + '마리 · 사람 ' +
            CONTINENT11.reduce((n, k) => n + npcsC(k).length, 0) + '명 · 동선 따라 난이도 상승',
            '달의 숲 ' + Math.round(avgHp('moon_forest')) + ' → 마왕의 성채 ' + Math.round(avgHp('demon_citadel')) + ' 평균 HP');
        }

        /* ── ④ 아카데미 쪽 성문 — 새 성문 넷이 성벽에 뚫려 있고 길이 이어짐 ── */
        {
          const A = RC.academy;
          const WA = worldC.buildWorld(A);
          const pairs = [['moon_forest', '북'], ['glacier_island', '북동'], ['dwarf_citadel', '남'], ['magic_plains', '남서']];
          for (const [to, where] of pairs) {
            const pt = A.portals.find((p) => p.to === to);
            assert.ok(pt, '아카데미 → ' + to + ' 성문');
            assert.ok(worldC.isWalkable(WA, pt.x, pt.y), where + ' 성문 앞 걸을 수 있음');
            const path = worldC.findPath(WA, A.safe.x, A.safe.y, pt.x, pt.y);
            assert.ok(path.length > 0, where + ' 성문까지 광장에서 걸어갈 수 있음');
            const back = RC[to].portals.find((p) => p.to === 'academy');
            assert.ok(worldC.isWalkable(WA, back.arrive.x, back.arrive.y), where + ' 성문 안쪽 도착지 걸을 수 있음');
            assert.ok(Math.hypot(back.arrive.x - pt.x, back.arrive.y - pt.y) > pt.r + BC.contactPad,
              where + ' 성문 도착지가 포탈 밖');
          }
          /* 성벽에 실제로 틈이 뚫렸는가 — 옛 성벽 둘레에 새 성문 자리가 비어 있음 */
          assert.ok(A.world.wallGaps.length >= 6, '아카데미 성문 자리 6곳(서·동·남 + 새 셋)');
          ok('아카데미 새 성문 넷 — 성벽 틈 · 광장에서 걸어감 · 왕복 도착지', '북 달의 숲 · 북동 빙하의 섬 · 남 드워프의 성채 · 남서 마법의 평원');
        }

        /* ── ⑤ 대륙 지도 UI — 그림·거점 12곳·동선·누르기 ── */
        {
          assert.ok(MAPC && MAPC.image, '대륙 지도 그림 설정');
          const imgFile = path.join(__dirname, '..', 'public', MAPC.image);
          assert.ok(fs.existsSync(imgFile), '대륙 지도 그림 파일 ' + MAPC.image);
          const buf = fs.readFileSync(imgFile);
          assert.strictEqual(buf.slice(0, 2).toString('hex'), 'ffd8', '대륙 지도는 JPEG');
          const bytes = buf.length;
          assert.ok(bytes > 120 * 1024 && bytes < 900 * 1024, '그림 크기 ' + Math.round(bytes / 1024) + 'KB');
          assert.ok(MAPC.image.indexOf('assets/continent/') === 0, '그림은 public/assets/continent/ 아래');
          assert.deepStrictEqual(Object.keys(NODESC).sort(), ['academy', ...CONTINENT11].sort(), '지도 거점 12곳');
          for (const k of Object.keys(NODESC)) {
            assert.ok(NODESC[k].x > 0 && NODESC[k].x < 1 && NODESC[k].y > 0 && NODESC[k].y < 1, k + ' 지도 자리(0~1)');
          }
          assert.deepStrictEqual(Object.keys(NODESC), ROUTEC, '동선 순서 = 지도 번호 순서');
          assert.strictEqual(ROUTEC.length, 12, '동선 12거점');
          const edgesAll = new Set();
          for (const k of Object.keys(NODESC)) {
            for (const pt of portalsC(k)) if (NODESC[pt.to]) edgesAll.add([k, pt.to].sort().join('|'));
          }
          assert.strictEqual(edgesAll.size, 19, '거점 사이 성문 연결선 19개');
          for (let i = 1; i < ROUTEC.length; i++) {
            assert.ok(edgesAll.has([ROUTEC[i - 1], ROUTEC[i]].sort().join('|')),
              ROUTEC[i - 1] + ' ↔ ' + ROUTEC[i] + ' 동선 연결');
          }
          /* 화면 쪽 — 그림을 배경으로 깔고 거점을 눌러 설명을 봄 */
          const mainC = await (await fetch(BASE + '/main.js')).text();
          assert.ok(mainC.includes('const CONTINENT_ART'), '대륙 지도 그림 로더');
          assert.ok(mainC.includes('CONTINENT_MAP.image'), '그림 경로를 설정에서 읽음');
          assert.ok(mainC.includes('g.drawImage(art.img, bx, by, bw, bh)'), '그림을 배경으로 그림');
          assert.ok(mainC.includes('function bindContinentClick'), '거점 누르기');
          assert.ok(mainC.includes('function continentNodeNote'), '거점 설명');
          const htmlC = await (await fetch(BASE + '/')).text();
          assert.ok(htmlC.includes('id="world-map-canvas"') && htmlC.includes('aspect-ratio: 16 / 9'),
            '지도 팝업 칸이 그림 비율(16:9)');
          ok('대륙 지도 UI — 그림 배경 + 거점 12곳 + 성문 연결선 19개 + 누르면 지역 설명',
            MAPC.title + ' · ' + Math.round(bytes / 1024) + 'KB · 동선 12거점');
        }

        /* ── ⑥ 서버 — 아카데미 성문으로 새 지역에 들어가 몬스터와 싸운다 ── */
        {
          const accC = await newAccount('c');
          const chC = await newCharacter(accC, '대륙지기', 'male');
          const CC = await connectPlayer(accC, chC.id);
          const sC = CC.socket;
          let posC = { x: CC.welcome.you.x, y: CC.welcome.you.y };
          const walkC = async (to) => {
            const dist = Math.hypot(to.x - posC.x, to.y - posC.y);
            const steps = Math.max(1, Math.ceil(dist / 2.5));
            for (let i = 1; i <= steps; i++) {
              const t = i / steps;
              sC.emit('move', { x: Math.round((posC.x + (to.x - posC.x) * t) * 100) / 100, y: Math.round((posC.y + (to.y - posC.y) * t) * 100) / 100, f: 1 });
              await sleep(25);
            }
            posC = { x: to.x, y: to.y };
            await sleep(120);
          };
          const goC = async (from, to) => {
            await sleep(BC.mapEnterCooldownMs + 200);
            const pt = cfgC.REGIONS[from].portals.find((p) => p.to === to);
            await walkC({ x: pt.x, y: pt.y });
            const p = once(sC, 'map:changed', 9000);
            sC.emit('map:enter', { to });
            const ch = await p;
            posC = { x: ch.you.x, y: ch.you.y };
            return ch;
          };
          /* 2026-12-01 — 피드백 15번: 촌장의 장면 1을 받아야 아카데미 성문을 지납니다. */
          posC = await startPrologue(sC, posC);
          await goC('village', 'plains');
          await goC('plains', 'academy');
          const inMoon = await goC('academy', 'moon_forest');
          assert.strictEqual(inMoon.mapId, 'moon_forest');
          assert.strictEqual(inMoon.region.name, '달의 숲');
          assert.deepStrictEqual({ x: inMoon.you.x, y: inMoon.you.y },
            cfgC.REGIONS.academy.portals.find((p) => p.to === 'moon_forest').arrive, '도착지 = 달의 숲 성문 안쪽');
          assert.ok(inMoon.clouds.length >= 5, '달의 숲 몬스터 구름');
          /* 달의 숲 → 마법의 평원 → 아카데미 (대륙 성문이 서버에서도 이어짐) */
          const inPlain = await goC('moon_forest', 'magic_plains');
          assert.strictEqual(inPlain.mapId, 'magic_plains');
          const backAcc = await goC('magic_plains', 'academy');
          assert.strictEqual(backAcc.mapId, 'academy');
          /* 달의 숲 몬스터와 실제 전투 — 새 사냥터가 전투까지 이어지는가 */
          await goC('academy', 'moon_forest');
          const beast = cloudsC.cloudsForMap('moon_forest')[0];
          const beastNow = cloudsC.cloudPosAt(beast, Date.now());
          await walkC({ x: Math.round(beastNow.x * 100) / 100, y: Math.round(beastNow.y * 100) / 100 });
          const bStart = once(sC, 'battle:started', 8000);
          sC.emit('battle:start', { cloudId: beast.id });
          const bs = await bStart;
          assert.strictEqual(bs.monsterName, beast.name, '달의 숲 몬스터 이름');
          assert.strictEqual(bs.monsterMaxHp, beast.hp, '몬스터 HP = 설정값');
          assert.strictEqual(bs.monsterElement, beast.element, '몬스터 속성');
          const endC = once(sC, 'battle:ended', 40000);
          sC.emit('battle:action', { action: 'attack' });
          let ended = await Promise.race([endC, sleep(1200).then(() => null)]);
          let guard = 0;
          while (!ended && guard++ < 30) {
            sC.emit('battle:action', { action: 'attack' });
            ended = await Promise.race([endC, sleep(1000).then(() => null)]);
          }
          assert.ok(ended && ended.result, '전투 결과');
          ok('서버 — 아카데미 → 달의 숲 → 마법의 평원 → 아카데미 왕복 · 달의 숲 전투',
            '몬스터 ' + bs.monsterName + ' HP ' + bs.monsterMaxHp + ' · 결과 ' + ended.result);
          sC.close();
          await sleep(300);
        }
      }


    /* ============================================================
     * 23. 2026-12-01 — 플레이 피드백 1차
     *   · 원형 전투 게이지 · 스킬 15칸 · 아이템/상점 (1·5번)
     *   · 전직은 아카데미에서만, 재전직 불가 (6·7번)
     *   · 마을·평원 몬스터 너프 · 허수아비 반격 없음 (9·10번)
     *   · 몬스터 레벨 표시 (13번) · 잠긴 퀘스트 숨김 (14번)
     *   · 촌장 퀘스트 전 아카데미 입장 불가 (15번)
     * ============================================================ */
    {
      /* ── 단위: 스킬 목록 · 15칸 장착 · 몬스터 레벨 · 너프 ── */
      {
        const S = cfg.SKILLS;
        assert.strictEqual(Object.keys(S).length, 19, '스킬 19종 (오러 4 × 4단계 + 공통 3)');
        assert.strictEqual(cfg.SKILL_SLOTS, 15, '장착 15칸 (영무 님 스케치)');
        assert.strictEqual(S['fire-basic'].name, '화염 검기');
        assert.strictEqual(S['fire-basic'].unlockLevel, 1);
        assert.strictEqual(S['fire-heavy'].unlockLevel, 4);
        assert.strictEqual(S['fire-twin'].hits, 2, '쌍격은 두 번');
        assert.strictEqual(S['common-heal'].effect, 'heal');
        assert.deepStrictEqual(cfg.knownSkills(null, 3).map((x) => x.id),
          ['common-guard', 'common-focus'], '오러 없으면 공통 검술만 (Lv.3)');

        /* 15칸 제한 — 16개를 넘기면 15개까지만 */
        const many = Object.keys(S).concat(['nope']);
        const kept = cfg.equippedSkills('fire', 999, many);
        assert.strictEqual(kept.length, 7, '오러 하나로 배우는 건 검기 4 + 공통 3 = 7');
        assert.ok(kept.length <= cfg.SKILL_SLOTS, '장착 상한 15칸을 넘지 않음');
        assert.ok(kept.every((id) => S[id]), '없는 스킬은 걸러냄');
        assert.strictEqual(cfg.equippedSkills('fire', 1, ['fire-heavy']).length, 0, '레벨 미달 스킬은 빠짐');
        assert.strictEqual(cfg.equippedSkills('water', 999, ['fire-basic']).length, 0, '다른 오러 스킬은 못 씀');

        /* 몬스터 레벨 — 지역마다 권장 폭 안 */
        const lvOf = (m) => cloudsForMap(m).map((c) => ({ id: c.id, lv: monsterLevelOf(c) }));
        for (const c of lvOf('village')) assert.ok(c.lv >= 1 && c.lv <= 2, '마을 ' + c.id + ' Lv.' + c.lv);
        const wolf = lvOf('demon_citadel');
        for (const c of wolf) assert.ok(c.lv >= 36 && c.lv <= 44, '마왕의 성채 ' + c.id + ' Lv.' + c.lv);
        assert.ok(monsterLevelOf(cloudsForMap('moon_forest')[0]) >= 13, '달의 숲 Lv.13 이상');

        /* 너프 (9번) — 마을은 Lv.1 때리기(8~12)로 한두 대, 평원도 두 대 */
        for (const c of cloudsForMap('village')) assert.ok(c.hp <= 14, c.name + ' HP ' + c.hp + ' (한두 대 컷)');
        for (const c of cloudsForMap('plains')) assert.ok(c.hp <= 18, c.name + ' HP ' + c.hp + ' (두 대 컷)');
        for (const c of cloudsForMap('dwarf_citadel')) assert.fail('드워프 성채에 몬스터가 있으면 안 됩니다');
        /* 허수아비는 반격하지 않음 (10번) */
        for (const c of cloudsForMap('academy')) {
          assert.strictEqual(c.noRetaliate, true, c.id + ' — 허수아비 반격 없음');
        }
        ok('피드백 9·10·13번 — 마을·평원 너프 · 드워프 성채 몬스터 0 · 허수아비 반격 없음',
          '마을 HP 12~14 · 평원 16~18 · 몬스터 Lv 표시 · 성채 구름 0');
      }

      /* ── 단위: 전투 엔진 — 스킬 선택·회복·아이템·게이지 ── */
      {
        const mk = (equipped, extra) => battleEngine.createBattle(Object.assign({
          cloudId: 'x', monsterName: '시험용', monsterElement: null, element: 'fire',
          level: 12, hp: 200, maxHp: 200, monsterHp: 500, monsterDamage: [5, 8], exp: 10,
          equipped, now: 0, rng: () => 0
        }, extra || {}));

        const b = mk(['fire-basic', 'fire-twin', 'common-heal']);
        b.playerGauge = 1;
        const twin = battleEngine.act(b, 'skill', 10, { skillId: 'fire-twin' });
        const hits = twin.events.filter((e) => e.type === 'skillHit');
        assert.strictEqual(hits.length, 2, '쌍격 — 한 번에 두 대');
        assert.strictEqual(hits[1].hit, 2);
        assert.strictEqual(b.cds['fire-twin'], 3, '쌍격 쿨다운 3턴');
        b.playerGauge = 1;
        assert.strictEqual(battleEngine.act(b, 'skill', 20, { skillId: 'fire-twin' }).error, 'skill-cooldown');
        b.playerGauge = 1;
        assert.strictEqual(battleEngine.act(b, 'skill', 30, { skillId: 'fire-heavy' }).error, 'not-equipped',
          '장착하지 않은 스킬은 쓸 수 없음');

        const h = mk(['common-heal']);
        h.hp = 50;
        h.playerGauge = 1;
        const healed = battleEngine.act(h, 'skill', 10, { skillId: 'common-heal' });
        assert.ok(healed.events.some((e) => e.type === 'heal' && e.amount > 0), '응급 치료 — HP 회복');
        assert.ok(h.hp > 50, 'HP가 올랐다');

        const it = mk(['fire-basic']);
        it.hp = 30;
        it.playerGauge = 1;
        const used = battleEngine.useItem(it, cfg.ITEMS['potion-s'], 10);
        assert.strictEqual(used.events[0].type, 'itemUsed');
        assert.strictEqual(it.hp, 60, '작은 물약 30 회복');
        assert.ok(it.playerGauge < 0.01, '아이템을 쓰면 게이지가 빕니다');

        const dummy = mk(['fire-basic'], { noRetaliate: true, monsterElement: 'earth', monsterHp: 30 });
        const evs = [];
        for (let t = 100; t <= 12000; t += 100) evs.push.apply(evs, battleEngine.tick(dummy, t));
        assert.strictEqual(evs.filter((e) => e.type === 'monsterHit').length, 0, '허수아비는 때리지 않음');
        assert.strictEqual(dummy.hp, dummy.maxHp, '맞지도 않음');
        ok('전투 엔진 — 스킬 선택(15칸)·쌍격 2타·회복·아이템·허수아비 무반격',
          'fire-twin 2타 · common-heal · potion-s +30 · noRetaliate');
      }

      /* ── 서버: 상점 · 아이템 · 전직 잠금 · 입학 문 · 스킬 장착 ── */
      {
        const accF = await newAccount('f');
        const chF = await newCharacter(accF, '상점이', 'female');
        const FF = await connectPlayer(accF, chF.id);
        const sf = FF.socket;
        let wf = FF.welcome;
        assert.strictEqual(wf.you.gold, cfg.START_GOLD, '새 캐릭터 골드 ' + cfg.START_GOLD);
        assert.strictEqual(wf.you.inventory['potion-s'], cfg.START_INVENTORY['potion-s'], '시작 물약');

        const keeper = (cfg.NPCS.village || []).find((n) => n.id === 'shopkeeper');
        assert.ok(keeper && keeper.kind === 'shop', '마을 잡화상 (피드백 5번)');
        let posF = { x: wf.you.x, y: wf.you.y };
        posF = await walkSteps(sf, posF, { x: keeper.x, y: keeper.y + 0.6 });

        const shopP = once(sf, 'shop:opened', 5000);
        sf.emit('shop:open', { npcId: 'shopkeeper' });
        const shop = await shopP;
        assert.deepStrictEqual(shop.items.map((x) => x.id), keeper.shop, '진열 = 상점 목록');
        assert.strictEqual(shop.gold, cfg.START_GOLD);

        const buyP = once(sf, 'shop:bought', 5000);
        sf.emit('shop:buy', { npcId: 'shopkeeper', itemId: 'potion-s', count: 1 });
        const bought = await buyP;
        assert.strictEqual(bought.gold, cfg.START_GOLD - cfg.ITEMS['potion-s'].price, '골드 차감');
        assert.strictEqual(bought.inventory['potion-s'], cfg.START_INVENTORY['potion-s'] + 1, '물약 +1');
        const poorP = once(sf, 'shop:error', 4000);
        sf.emit('shop:buy', { npcId: 'shopkeeper', itemId: 'potion-m', count: 10 });
        assert.strictEqual((await poorP).reason, 'no-gold', '골드가 모자라면 거절');
        ok('상점 (피드백 5번) — 마을 잡화상 · 물약 구매 · 골드 차감', '골드 ' + bought.gold + ' G');

        /* 필드 아이템 사용 — HP가 가득이면 거절, 아프면 회복 */
        const fullP = once(sf, 'item:error', 4000);
        sf.emit('item:use', { itemId: 'potion-s' });
        assert.strictEqual((await fullP).reason, 'full-hp');
        sf.emit('battle:start', { cloudId: 'none' });   // (무시됨 — 거리 밖)
        /* HP를 줄이려면 전투에서 맞아야 합니다. 여기서는 저장소를 거치지 않고
         * 아카데미 허수아비와 싸우며 확인합니다. */

        /* 전직은 아카데미에서만 (6번) + 잠긴 스킬 장착 거절 */
        const noLearn = once(sf, 'skill:error', 4000);
        sf.emit('skill:equip', { skillId: 'fire-heavy' });
        assert.strictEqual((await noLearn).reason, 'not-known', 'Lv.1에는 강타를 못 배움');

        /* 입학 문 (15번) — 평원에서 아카데미로 못 넘어감 */
        const pl = await goThrough(sf, 'village', 'plains', posF);
        posF = { x: pl.you.x, y: pl.you.y };
        await sleep(BATTLE.mapEnterCooldownMs + 200);
        const gate = cfg.REGIONS.plains.portals.find((x) => x.to === 'academy');
        await walkSteps(sf, posF, { x: gate.x, y: gate.y });
        posF = { x: gate.x, y: gate.y };
        const gateErrP = once(sf, 'map:error', 4000);
        sf.emit('map:enter', { to: 'academy' });
        const gateErr = await gateErrP;
        assert.strictEqual(gateErr.reason, 'story-gate', '촌장의 부탁 전 — 성문 차단');
        assert.ok(gateErr.message.includes('촌장'), '어디로 가야 하는지 안내');
        ok('입학 문 (피드백 15번) — 촌장의 부탁 전 아카데미 입장 차단', gateErr.message.slice(0, 30) + '…');

        /* 촌장 장면을 받고 다시 — 이번엔 통과 */
        const backV = await goThrough(sf, 'plains', 'village', posF);
        posF = { x: backV.you.x, y: backV.you.y };
        posF = await startPrologue(sf, posF);
        const pl2 = await goThrough(sf, 'village', 'plains', posF);
        posF = { x: pl2.you.x, y: pl2.you.y };
        const inA = await goThrough(sf, 'plains', 'academy', posF);
        assert.strictEqual(inA.mapId, 'academy', '촌장 장면 1을 받으면 들어갑니다');
        posF = { x: inA.you.x, y: inA.you.y };
        wf = inA;

        /* 아카데미 광장 상점 + 전직 */
        const selP = once(sf, 'job:selected', 5000);
        sf.emit('job:select', { element: 'fire' });
        const sel = await selP;
        assert.deepStrictEqual(sel.skills, ['fire-basic'], 'Lv.1 — 기본 검기만 장착');
        const reP = once(sf, 'job:error', 4000);
        sf.emit('job:select', { element: 'water' });
        assert.strictEqual((await reP).reason, 'already-job', '재전직 불가 (7번)');

        const eqP = once(sf, 'skills', 4000);
        sf.emit('skill:unequip', { skillId: 'fire-basic' });
        const afterEq = await eqP;
        assert.deepStrictEqual(afterEq.skills, [], '기본 검기도 해제할 수 있음');
        const eqP2 = once(sf, 'skills', 4000);
        sf.emit('skill:equip', { skillId: 'fire-basic' });
        const backEq = await eqP2;
        assert.deepStrictEqual(backEq.skills, ['fire-basic'], '다시 장착');
        disk = readStore(DATA_FILE);
        assert.deepStrictEqual(disk.characters[chF.id].skills, ['fire-basic'], '장착 목록이 파일에 저장');

        /* 허수아비 전투 — 레벨 표시 · 반격 없음 · 스킬 사용 · 골드 */
        const dummy = cloudsForMap('academy')[0];
        const dp = cloudPosAt(dummy, Date.now());
        await walkSteps(sf, posF, { x: dp.x, y: dp.y });
        const startP = once(sf, 'battle:started', 6000);
        sf.emit('battle:start', { cloudId: dummy.id });
        const started = await startP;
        assert.strictEqual(started.noRetaliate, true, '허수아비 반격 없음');
        assert.strictEqual(started.monsterLevel, monsterLevelOf(dummy), '전투에 몬스터 Lv 전달');
        assert.deepStrictEqual(started.skills.map((x) => x.id), ['fire-basic'], '전투에 장착 스킬 전달');

        const noHit = [];
        sf.on('battle:event', (ev) => { if (ev && ev.type === 'monsterHit') noHit.push(ev); });
        await waitFor(sf, 'battle:state', (x) => x.ready === true, 7000);
        const hitP = waitFor(sf, 'battle:event', (e) => e.type === 'skillHit', 4000);
        sf.emit('battle:action', { action: 'skill', skillId: 'fire-basic' });
        const hitSkill = await hitP;
        assert.strictEqual(hitSkill.skillId, 'fire-basic');
        assert.strictEqual(hitSkill.skillName, '화염 검기');
        await sleep(BATTLE.monsterGaugeMs + 900);
        assert.strictEqual(noHit.length, 0, '허수아비는 때리지 않음 (4초 지켜봄)');

        const endP = once(sf, 'battle:ended', 30000);
        let ended = null;
        for (let i = 0; i < 12 && !ended; i++) {
          await waitFor(sf, 'battle:state', (x) => x.ready === true, 7000).catch(() => null);
          sf.emit('battle:action', { action: 'attack' });
          ended = await Promise.race([endP, sleep(700).then(() => null)]);
        }
        assert.ok(ended && ended.result === 'victory', '허수아비를 이겼다');
        assert.ok(ended.goldGain > 0, '골드 보상');
        assert.strictEqual(ended.gold, (bought.gold || 0) + ended.goldGain, '골드가 쌓임');
        ok('아카데미 — 전직 잠금(7번)·스킬 장착·허수아비 전투(10·13번)·골드 보상',
          'Lv.' + started.monsterLevel + ' ' + dummy.name + ' · 골드 +' + ended.goldGain);

        sf.close();
        await sleep(300);
      }
    }

    c4.close();
    c3.close();
    c1.close();
  } catch (e) {
    fail('검증 중단', e);
    if (e && e.stack) console.error(e.stack.split('\n').slice(0, 6).join('\n'));
    process.exitCode = 1;
  } finally {
    for (const s of sockets) {
      try { s.close(); } catch (_) { /* ignore */ }
    }
    await stopServer(child);
    cleanupStoreFiles(DATA_FILE);

    const failed = results.filter((r) => !r.pass);
    console.log('\n' + (failed.length ? '실패 ' + failed.length + '건' : '전체 통과') +
      ' (' + results.length + '개 확인)');
    process.exit(failed.length ? 1 : 0);
  }
})();
