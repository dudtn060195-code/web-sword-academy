'use strict';

/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — 실시간 서버
 * 정적 파일(public/) 서빙 + 계정·캐릭터(HTTP) + 접속자 좌표 브로드캐스트 + 채팅
 * + Step 2: 몬스터 구름 접촉 → 전투 진행(서버 판정) · inBattle 중계
 * + Step 4: 계정·캐릭터·세션 저장 (lib/store/, 로컬 파일)
 * + Step 4.5: 로그인 · 캐릭터 생성/선택 · 남/여 캐릭터
 * + Step 5: 지역 두 곳(초보자의 마을 ↔ 바람의 평원) · 성문 이동 · 지역별 접속자 분리
 *           경험치·레벨업·스탯 성장 · 쓰러지면 마을 광장으로 안전 복귀
 * + Step 6: 마을 NPC 대화 · 퀘스트(수락·진행·완료·보상) · 서버가 진행도를 판정해 저장
 * + Step 7: 지역 두 곳 추가(제국 아카데미 · 비밀의 숲) · 스토리 장면 1→3→4→5
 *           (lib/story-engine.js) · 폐허 벽화 조사(relic:inspect) · 캐릭터에 story 저장
 * 실행: npm start  (기본 포트 3000, PORT 환경변수로 변경)
 * ------------------------------------------------------------------ */

const path = require('path');
const http = require('http');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const { Server } = require('socket.io');
const {
  REGIONS, DEFAULT_REGION_KEY, BATTLE, ELEMENTS, ACCOUNT, LEVEL,
  MAP_IDS, WORLD_LIMIT, portalsOf, regionInfo,
  levelStats, maxExpFor, addExp,
  QUESTS, npcOf,
  STORY, relicOf,
  /* 2026-12-01 — 스킬 15칸 · 아이템 · 상점 · 아카데미 입학 문 (피드백 1·5·6·7·9·15번) */
  SKILLS, SKILL_SLOTS, ITEMS, ITEM_SLOTS, START_GOLD, START_INVENTORY, GOLD_PER_EXP,
  SHOP_STOCK, knownSkills, equippedSkills, basicSkillId, portalBlockReason
} = require('./public/config.js');
const { MONSTER_CLOUDS, cloudsForMap, cloudPosAt, monsterLevelOf } = require('./public/clouds.js');
/* Step 10 — 저장된 좌표가 지형에 막혀 있으면(지도를 다시 그린 뒤 등) 안전한 자리로 옮깁니다. */
const { buildWorld, isWalkable } = require('./public/world.js');
const battle = require('./lib/battle-engine.js');
const questEngine = require('./lib/quest-engine.js');
const storyEngine = require('./lib/story-engine.js');
const { createStore, countCodeUnits, MAX_CHARACTERS, MIN_CHAR_NAME, MAX_CHAR_NAME, GENDERS } = require('./lib/store/index.js');

const REGION = REGIONS[DEFAULT_REGION_KEY];

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 60;
const MAX_CHAT = 80;
const MAX_CHARACTERS_PER_ACCOUNT = ACCOUNT.maxCharacters;   // config.js 단일 출처 (기본 3)
/* 2026-12-01 — 전직은 아카데미 안에서만 (피드백 6번).
 * 본관·교관실·도서관·상점까지 아카데미로 봅니다. */
const ACADEMY_MAPS = ['academy', 'academy_hall', 'academy_library', 'academy_shop',
  'academy_room_fire', 'academy_room_earth', 'academy_room_wind', 'academy_room_water'];

/** 상점 목록 — NPC가 파는 물건 id 배열 */
function shopStockOf(npc) {
  const list = (npc && Array.isArray(npc.shop)) ? npc.shop : (SHOP_STOCK[npc && npc.mapId] || SHOP_STOCK.village);
  return list.filter((id) => !!ITEMS[id]);
}

/** 장착 스킬 목록 정리 — 지금 레벨로 배운 것만 (최대 15칸) */
function equippedOf(p) {
  return equippedSkills(p.element, p.level, p.skills);
}

/** 새로 배운 스킬을 장착 목록 뒤에 채웁니다 (자리가 있으면) */
function autoEquipNew(p) {
  const known = knownSkills(p.element, p.level).map((x) => x.id);
  const have = new Set(p.skills || []);
  for (const id of known) {
    if (have.size >= SKILL_SLOTS) break;
    if (have.has(id)) continue;
    have.add(id);
    p.skills.push(id);
  }
}

/** 전투에 넘기는 장착 스킬 목록 */
function battleSkillsOf(p) {
  return equippedOf(p);
}

const MAX_STEP = 2;            // 한 번의 이동 메시지로 허용하는 최대 타일 거리
const MOVE_PER_SEC = 45;
const CHAT_PER_10SEC = 6;

/* ── 계정 규칙 ── */
const USERNAME_RE = /^[a-z0-9]{4,12}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 72;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;   // 30일
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const SIGNUP_PER_10MIN = 30;
const LOGIN_FAIL_PER_10MIN = 10;
/* ── Step 4 / 4.5 — 계정·캐릭터·세션 저장소 ──
 * 기본값은 이 폴더의 data/game.json (외부 DB 설치·키 필요 없음).
 * 테스트·임시 실행은 DATA_FILE로 다른 경로를 주면 실제 데이터를 건드리지 않습니다.
 *   STORE_KIND=memory 로 띄우면 디스크를 전혀 쓰지 않습니다. */
const STORE_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'game.json');
const store = createStore({
  kind: process.env.STORE_KIND || 'file',
  file: STORE_FILE,
  world: WORLD_LIMIT,                        // 지역 중 가장 큰 맵 기준으로 좌표를 정리
  maxHp: BATTLE.playerHp,
  maps: MAP_IDS,
  level: { maxLevel: LEVEL.max, hpPerLevel: LEVEL.hpPerLevel },
  maxCharacters: MAX_CHARACTERS_PER_ACCOUNT,
  flushMs: Number(process.env.STORE_FLUSH_MS) || 1000
});

const players = new Map();     // socket.id -> { id, accountId, characterId, nickname, gender, element, mapId, x, y, level, exp, ... }

/* ── Step 5 — 지역별 몬스터 구름 ──
 * cloudsByMap: mapId -> Map(cloudId -> 정의+상태)
 * 접속자·구름·채팅 모두 지역(room) 단위로만 오갑니다. */
const cloudsByMap = new Map();
for (const mapId of MAP_IDS) cloudsByMap.set(mapId, new Map());
for (const c of MONSTER_CLOUDS) {
  const mapId = cloudsByMap.has(c.map) ? c.map : DEFAULT_REGION_KEY;
  cloudsByMap.get(mapId).set(c.id, Object.assign({}, c, { map: mapId, alive: true, respawnAt: 0 }));
}
const clouds = cloudsByMap.get(DEFAULT_REGION_KEY);   // (하위 호환) 마을 구름

/** 지역 room 이름 */
function roomOf(mapId) {
  return 'map:' + (REGIONS[mapId] ? mapId : DEFAULT_REGION_KEY);
}

/** 2026-11-28 — 닉네임으로 접속자 찾기(귓속말). 대소문자·앞뒤 공백은 무시합니다. */
function findPlayerByNickname(nickname) {
  const want = String(nickname || '').trim().toLowerCase();
  if (!want) return null;
  for (const [socketId, player] of players) {
    if (String(player.nickname || '').trim().toLowerCase() === want) {
      return { socketId, player };
    }
  }
  return null;
}

function mapWorld(mapId) {
  const r = REGIONS[mapId] || REGIONS[DEFAULT_REGION_KEY];
  return r.world;
}

/* Step 10 — 지역 지도를 한 번만 만들어 두고 '걸을 수 있는 자리'인지 확인합니다. */
const builtWorlds = new Map();
function worldOf(mapId) {
  const key = REGIONS[mapId] ? mapId : DEFAULT_REGION_KEY;
  if (!builtWorlds.has(key)) builtWorlds.set(key, buildWorld(REGIONS[key]));
  return builtWorlds.get(key);
}

/** 저장된 좌표가 지금 지도에서 걸을 수 있는 자리인가 (성벽·건물·물·나무 위가 아닌가) */
function walkableAt(mapId, x, y) {
  const w = worldOf(mapId);
  return isWalkable(w, Number(x), Number(y));
}

/* ─────────────────────── 비밀번호 · 토큰 ─────────────────────── */

const scryptAsync = promisify(crypto.scrypt);

async function hashPassword(password, salt) {
  const buf = await scryptAsync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return buf.toString('hex');
}

/** 비밀번호 확인 — 해시 비교는 timingSafeEqual로 합니다. */
async function verifyPassword(password, account) {
  if (!account || !account.passHash || !account.salt) return false;
  const hash = await hashPassword(password, account.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(account.passHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function newSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('base64url');   // 43자
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function newId(prefix) {
  return prefix + crypto.randomBytes(8).toString('hex');
}

/** 로그·응답에 쓰는 계정 정보 (비밀번호·토큰은 절대 넣지 않습니다) */
function publicAccount(account) {
  if (!account) return null;
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    createdAt: account.createdAt,
    lastLoginAt: account.lastLoginAt
  };
}

/** 화면에 넘기는 캐릭터 정보 (계정 id는 숨깁니다) */
function publicCharacter(ch) {
  if (!ch) return null;
  return {
    id: ch.id,
    name: ch.name,
    gender: ch.gender,
    element: ch.element && ELEMENTS[ch.element] ? ch.element : null,
    mapId: ch.mapId || DEFAULT_REGION_KEY,
    x: ch.x,
    y: ch.y,
    level: ch.level || 1,
    exp: ch.exp || 0,
    maxExp: maxExpFor(ch.level || 1),
    hp: Math.round(ch.hp * 10) / 10,
    maxHp: ch.maxHp,
    quests: questEngine.normalize(ch.quests),
    story: storyEngine.snapshot(ch.story),
    gold: ch.gold || 0,
    inventory: ch.inventory || {},
    skills: Array.isArray(ch.skills) ? ch.skills.slice() : [],
    stats: ch.stats,
    createdAt: ch.createdAt,
    updatedAt: ch.updatedAt,
    lastSeenAt: ch.lastSeenAt
  };
}

function listCharacters(accountId) {
  return store.listCharacters(accountId).map(publicCharacter);
}

/* ─────────────────────── 간단한 시도 제한 ─────────────────────── */

const attempts = new Map();       // key -> [timestamp]

function allowAttempt(key, limit, windowMs) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    attempts.set(key, list);
    return false;
  }
  list.push(now);
  attempts.set(key, list);
  return true;
}

function clearAttempts(key) {
  attempts.delete(key);
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

/* ─────────────────────── HTTP ─────────────────────── */

const app = express();
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
  }
}));
app.use(express.json({ limit: '16kb' }));

function sendError(res, status, error, message) {
  res.status(status).json({ ok: false, error, message });
}

/** Authorization: Bearer <토큰> → { account, session } (req.auth) */
function attachAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  const token = m ? m[1].trim() : '';
  if (!token) return sendError(res, 401, 'unauthorized', '로그인이 필요합니다.');
  const hash = tokenHash(token);
  const session = store.getSession(hash);
  if (!session) return sendError(res, 401, 'unauthorized', '로그인이 만료되었습니다. 다시 로그인해 주세요.');
  const account = store.getAccount(session.accountId);
  if (!account) return sendError(res, 401, 'unauthorized', '계정을 찾을 수 없습니다. 다시 로그인해 주세요.');
  store.touchSession(hash);
  req.auth = { account, session, token, hash };
  next();
}

function readUsername(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function readPassword(value) {
  return typeof value === 'string' ? value : '';
}

app.post('/api/signup', async (req, res) => {
  try {
    const ip = clientIp(req);
    if (!allowAttempt('signup:' + ip, SIGNUP_PER_10MIN, 10 * 60 * 1000)) {
      return sendError(res, 429, 'too-many', '잠시 후 다시 시도해 주세요.');
    }
    const username = readUsername(req.body && req.body.username);
    const password = readPassword(req.body && req.body.password);
    if (!USERNAME_RE.test(username)) {
      return sendError(res, 400, 'bad-username', '아이디는 영문·숫자 4~12자로 정해 주세요.');
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return sendError(res, 400, 'bad-password', '비밀번호는 ' + PASSWORD_MIN + '자 이상으로 정해 주세요.');
    }
    if (store.hasUsername(username)) {
      return sendError(res, 409, 'username-taken', '이미 사용 중인 아이디입니다.');
    }

    const salt = newSalt();
    const passHash = await hashPassword(password, salt);
    let account;
    try {
      account = store.createAccount({
        id: newId('acc_'),
        username,
        displayName: username,
        passHash,
        salt,
        lastLoginAt: Date.now()
      });
    } catch (e) {
      if (e && e.code === 'username-taken') {
        return sendError(res, 409, 'username-taken', '이미 사용 중인 아이디입니다.');
      }
      throw e;
    }

    const token = newToken();
    store.createSession(tokenHash(token), { accountId: account.id, expiresAt: Date.now() + SESSION_TTL_MS });
    store.flush();

    console.log('[auth] 가입 — ' + account.username + ' (' + account.id + ')');
    res.json({ ok: true, token, account: publicAccount(account), characters: [] });
  } catch (e) {
    console.error('[auth] 가입 오류:', e && e.message ? e.message : e);
    sendError(res, 500, 'server', '가입에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const ip = clientIp(req);
    const username = readUsername(req.body && req.body.username);
    const password = readPassword(req.body && req.body.password);

    if (!allowAttempt('login:' + ip, 60, 10 * 60 * 1000) ||
        !allowAttempt('login-user:' + username, LOGIN_FAIL_PER_10MIN, 10 * 60 * 1000)) {
      return sendError(res, 429, 'too-many', '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.');
    }

    const account = store.getAccountByUsername(username);
    const okPassword = account ? await verifyPassword(password, account) : false;
    if (!account || !okPassword) {
      return sendError(res, 401, 'bad-credentials', '아이디 또는 비밀번호가 맞지 않습니다.');
    }

    store.touchLogin(account.id);
    const token = newToken();
    store.createSession(tokenHash(token), { accountId: account.id, expiresAt: Date.now() + SESSION_TTL_MS });
    store.flush();
    clearAttempts('login-user:' + username);

    console.log('[auth] 로그인 — ' + account.username + ' (' + account.id + ')');
    res.json({
      ok: true,
      token,
      account: publicAccount(store.getAccount(account.id)),
      characters: listCharacters(account.id)
    });
  } catch (e) {
    console.error('[auth] 로그인 오류:', e && e.message ? e.message : e);
    sendError(res, 500, 'server', '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }
});

/* ─────────────────────── 2026-11-29 — 개발자 모드 ───────────────────────
 * 타이틀 화면의 '개발자 모드'에 코드(기본 0209)를 넣으면, 가입·로그인 없이
 * 바로 테스트 캐릭터로 들어갑니다. 계정은 dev0209 하나만 쓰고, 그 계정에는
 * '개발자' 캐릭터를 하나 만들어 둡니다. 일반 로그인·가입 흐름은 손대지 않습니다.
 */
const DEV_CODE = process.env.DEV_CODE || '0209';
const DEV_USERNAME = 'dev0209';

app.post('/api/dev', async (req, res) => {
  try {
    const ip = clientIp(req);
    if (!allowAttempt('dev:' + ip, 20, 10 * 60 * 1000)) {
      return sendError(res, 429, 'too-many', '잠시 후 다시 시도해 주세요.');
    }
    const code = String((req.body && req.body.code) || '').trim();
    if (code !== DEV_CODE) {
      console.log('[dev] 코드 불일치 (' + ip + ')');
      return sendError(res, 401, 'bad-dev-code', '개발자 코드가 맞지 않습니다.');
    }

    let account = store.getAccountByUsername(DEV_USERNAME);
    if (!account) {
      const salt = newSalt();
      const passHash = await hashPassword(crypto.randomBytes(12).toString('hex'), salt);
      account = store.createAccount({
        id: newId('acc_'),
        username: DEV_USERNAME,
        displayName: '개발자 모드',
        passHash,
        salt,
        lastLoginAt: Date.now()
      });
      console.log('[dev] 테스트 계정 생성 — ' + account.username);
    }
    let chars = listCharacters(account.id);
    if (!chars.length) {
      const spawn = pickSpawn(DEFAULT_REGION_KEY);
      const ch = store.createCharacter(account.id, {
        id: newId('chr_'),
        name: '개발자',
        gender: 'male',
        element: null,
        mapId: DEFAULT_REGION_KEY,
        x: spawn.x,
        y: spawn.y,
        facing: 1,
        level: 12,
        exp: 0,
        hp: BATTLE.playerHp,
        maxHp: BATTLE.playerHp,
        stats: { battles: 0, wins: 0, flees: 0, falls: 0 }
      });
      chars = listCharacters(account.id);
      console.log('[dev] 테스트 캐릭터 생성 — ' + ch.name);
    }
    store.touchLogin(account.id);
    const token = newToken();
    store.createSession(tokenHash(token), { accountId: account.id, expiresAt: Date.now() + SESSION_TTL_MS });
    store.flush();

    console.log('[dev] 개발자 모드 입장 — ' + account.username);
    res.json({ ok: true, dev: true, token, account: publicAccount(store.getAccount(account.id)), characters: chars });
  } catch (e) {
    console.error('[dev] 오류:', e && e.message ? e.message : e);
    sendError(res, 500, 'server', '개발자 모드로 들어가지 못했습니다.');
  }
});

app.get('/api/me', attachAuth, (req, res) => {
  res.json({
    ok: true,
    account: publicAccount(req.auth.account),
    characters: listCharacters(req.auth.account.id)
  });
});

app.post('/api/logout', attachAuth, (req, res) => {
  store.deleteSession(req.auth.hash);
  store.flush();
  res.json({ ok: true });
});

app.post('/api/characters', attachAuth, (req, res) => {
  try {
    const account = req.auth.account;
    const name = req.body && typeof req.body.name === 'string' ? req.body.name : '';
    const gender = req.body && typeof req.body.gender === 'string' ? req.body.gender : '';
    const cleaned = name.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
    const len = countCodeUnits(cleaned);
    if (len < MIN_CHAR_NAME || len > MAX_CHAR_NAME) {
      return sendError(res, 400, 'bad-name',
        '캐릭터 이름은 ' + MIN_CHAR_NAME + '~' + MAX_CHAR_NAME + '자로 정해 주세요.');
    }
    if (!GENDERS.includes(gender)) {
      return sendError(res, 400, 'bad-gender', '남자·여자 중 하나를 골라 주세요.');
    }
    const owned = store.countCharacters(account.id);
    if (owned >= MAX_CHARACTERS_PER_ACCOUNT) {
      return sendError(res, 409, 'character-limit', '캐릭터는 ' + MAX_CHARACTERS_PER_ACCOUNT + '개까지 만들 수 있습니다.');
    }

    const spawn = pickSpawn(DEFAULT_REGION_KEY);
    const character = store.createCharacter(account.id, {
      id: newId('chr_'),
      name: cleaned,
      gender,
      element: null,
      mapId: DEFAULT_REGION_KEY,
      x: spawn.x,
      y: spawn.y,
      facing: 1,
      level: 1,
      exp: 0,
      hp: BATTLE.playerHp,
      maxHp: BATTLE.playerHp,
      gold: START_GOLD,
      inventory: Object.assign({}, START_INVENTORY),
      skills: [],
      stats: { battles: 0, wins: 0, flees: 0, falls: 0 }
    });
    store.flush();
    console.log('[char] ' + account.username + ' → ' + character.name + ' (' + character.gender + ')');
    res.json({ ok: true, character: publicCharacter(character), characters: listCharacters(account.id) });
  } catch (e) {
    if (e && e.code === 'character-limit') {
      return sendError(res, 409, 'character-limit', '캐릭터는 ' + MAX_CHARACTERS_PER_ACCOUNT + '개까지 만들 수 있습니다.');
    }
    console.error('[char] 생성 오류:', e && e.message ? e.message : e);
    sendError(res, 500, 'server', '캐릭터를 만들지 못했습니다.');
  }
});

app.delete('/api/characters/:id', attachAuth, (req, res) => {
  try {
    const account = req.auth.account;
    const id = String(req.params.id || '');
    const character = store.getCharacter(id);
    if (!character || character.accountId !== account.id) {
      return sendError(res, 404, 'no-character', '캐릭터를 찾을 수 없습니다.');
    }
    if (playerByCharacter(id)) {
      return sendError(res, 409, 'character-online', '지금 접속 중인 캐릭터는 지울 수 없습니다. 마을에서 나간 뒤 다시 시도해 주세요.');
    }
    store.deleteCharacter(id);
    store.flush();
    console.log('[char] ' + account.username + ' → ' + character.name + ' 삭제');
    res.json({ ok: true, deletedId: id, characters: listCharacters(account.id) });
  } catch (e) {
    console.error('[char] 삭제 오류:', e && e.message ? e.message : e);
    sendError(res, 500, 'server', '캐릭터를 지우지 못했습니다.');
  }
});

app.get('/healthz', (_req, res) => {
  let battling = 0;
  const maps = {};
  for (const mapId of MAP_IDS) maps[mapId] = 0;
  for (const p of players.values()) {
    if (p.inBattle) battling += 1;
    if (maps[p.mapId] != null) maps[p.mapId] += 1;
  }
  res.json({
    ok: true,
    region: REGION.key,
    players: players.size,
    battling,
    maps,
    uptime: Math.round(process.uptime()),
    store: {
      kind: store.kind,
      accounts: store.size(),
      characters: store.characterCount(),
      sessions: store.sessionCount(),
      writes: store.counters.writes,
      lastWriteAt: store.counters.lastWriteAt
    }
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 20000,
  pingTimeout: 25000,
  cors: { origin: '*' }
});

/* ─────────────────────── helpers ─────────────────────── */

function cleanChat(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT);
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** 아직 붐비지 않은 스폰 지점 고르기 (같은 지역 안에서만) */
function pickSpawn(mapId) {
  const region = REGIONS[mapId] || REGIONS[DEFAULT_REGION_KEY];
  const spawns = region.spawn;
  let best = spawns[0];
  let bestScore = -1;
  for (const s of spawns) {
    let nearest = Infinity;
    for (const p of players.values()) {
      if (p.mapId !== region.key) continue;
      const d = Math.hypot(p.x - s[0], p.y - s[1]);
      if (d < nearest) nearest = d;
    }
    if (nearest > bestScore) {
      bestScore = nearest;
      best = s;
    }
  }
  return { x: best[0], y: best[1] };
}

/* ─────────────────────── 저장 (Step 4.5) ─────────────────────── */

/** 같은 캐릭터로 두 번 접속하는 것을 막습니다 (자동 재접속은 예외). */
function playerByCharacter(characterId) {
  for (const p of players.values()) if (p.characterId === characterId) return p;
  return null;
}

/**
 * 지금 캐릭터 상태(오러·위치·HP·전적·레벨·경험치·지역)를 저장소에 반영합니다.
 * flush=true면 이 자리에서 바로 디스크에 씁니다(접속·전직·전투 종료·지역 이동·접속 종료).
 * 이동은 메모리에만 반영하고 저장소가 1초마다 모아 씁니다.
 */
function saveCharacter(p, flush) {
  if (!p || !p.characterId) return null;
  const character = store.updateCharacter(p.characterId, {
    element: p.element,
    mapId: p.mapId,
    x: p.x,
    y: p.y,
    facing: p.facing,
    hp: p.hp,
    maxHp: p.maxHp,
    level: p.level,
    exp: p.exp,
    stats: p.stats,
    quests: p.quests,                 // Step 6 — 퀘스트 장부도 캐릭터에 함께 저장
    story: p.story,                   // Step 7 — 스토리 장면 장부(완료한 장면·진행도)
    gold: p.gold,                     // 2026-12-01 — 상점·아이템 (피드백 5번)
    inventory: p.inventory,
    skills: p.skills,
    lastSeenAt: Date.now()
  });
  if (flush) store.flush();
  return character;
}

function saveEveryone() {
  for (const p of players.values()) {
    try {
      saveCharacter(p, false);
    } catch (e) {
      console.error('[store] ' + p.nickname + ' 저장 실패:', e && e.message ? e.message : e);
    }
  }
  store.flush();
}

function bucket(socket) {
  if (!socket.data.rl) socket.data.rl = { move: { t: 0, n: 0 }, chat: [], battleStart: [], acts: [], talk: [] };
  if (!socket.data.rl.battleStart) socket.data.rl.battleStart = [];
  if (!socket.data.rl.acts) socket.data.rl.acts = [];
  if (!socket.data.rl.talk) socket.data.rl.talk = [];
  return socket.data.rl;
}

function allowMove(socket) {
  const rl = bucket(socket).move;
  const now = Date.now();
  if (now - rl.t > 1000) {
    rl.t = now;
    rl.n = 0;
  }
  rl.n += 1;
  return rl.n <= MOVE_PER_SEC;
}

function allowChat(socket) {
  const rl = bucket(socket);
  const now = Date.now();
  rl.chat = rl.chat.filter((t) => now - t < 10000);
  if (rl.chat.length >= CHAT_PER_10SEC) return false;
  rl.chat.push(now);
  return true;
}

/** 10초에 startPer10Sec 회까지 전투 진입 시도 허용 */
function allowBattleStart(socket) {
  const rl = bucket(socket);
  const now = Date.now();
  rl.battleStart = rl.battleStart.filter((t) => now - t < 10000);
  if (rl.battleStart.length >= BATTLE.startPer10Sec) return false;
  rl.battleStart.push(now);
  return true;
}

/** NPC 대화·퀘스트 요청 제한 (10초에 30회) */
function allowTalk(socket) {
  const rl = bucket(socket);
  const now = Date.now();
  rl.talk = rl.talk.filter((t) => now - t < 10000);
  if (rl.talk.length >= 30) return false;
  rl.talk.push(now);
  return true;
}

/** 커맨드 연타 제한 (초당 actionPerSec 회) */
function allowAction(socket) {
  const rl = bucket(socket);
  const now = Date.now();
  rl.acts = rl.acts.filter((t) => now - t < 1000);
  if (rl.acts.length >= BATTLE.actionPerSec) return false;
  rl.acts.push(now);
  return true;
}

/** 다른 사람에게 보여줄 플레이어 정보 (HP 같은 개인 값은 뺍니다) */
function publicPlayer(p) {
  return {
    id: p.id,
    characterId: p.characterId,
    nickname: p.nickname,
    gender: p.gender,
    element: p.element || null,
    level: p.level || 1,
    x: p.x,
    y: p.y,
    facing: p.facing,
    inBattle: p.inBattle
  };
}

/** 한 지역의 구름 상태 (클라이언트는 좌표를 시각으로 직접 계산합니다) */
function cloudSnapshot(mapId) {
  const map = cloudsByMap.get(mapId) || cloudsByMap.get(DEFAULT_REGION_KEY);
  const out = [];
  for (const c of map.values()) out.push({ id: c.id, alive: c.alive, respawnAt: c.respawnAt || 0 });
  return out;
}

function broadcastClouds(mapId) {
  io.to(roomOf(mapId)).emit('clouds', { clouds: cloudSnapshot(mapId), serverNow: Date.now() });
}

function broadcastPlayerState(p) {
  io.to(roomOf(p.mapId)).emit('playerState', { id: p.id, inBattle: p.inBattle });
}

/** 접속자 한 명을 화면에 넘기는 정보 (welcome · 지역 이동 공용) */
function selfPayload(p) {
  return {
    characterId: p.characterId,
    name: p.nickname,
    gender: p.gender,
    mapId: p.mapId,
    x: p.x,
    y: p.y,
    facing: p.facing,
    hp: Math.round(p.hp * 10) / 10,
    maxHp: p.maxHp,
    level: p.level,
    exp: p.exp,
    maxExp: maxExpFor(p.level),
    element: p.element || null,
    gold: p.gold || 0,
    inventory: Object.assign({}, p.inventory || {}),
    skills: Array.isArray(p.skills) ? p.skills.slice() : [],
    stats: p.stats
  };
}

/** 같은 지역에 있는 다른 접속자 목록 */
function sameMapPlayers(p) {
  const out = [];
  for (const other of players.values()) {
    if (other.id === p.id) continue;
    if (other.mapId !== p.mapId) continue;
    out.push(publicPlayer(other));
  }
  return out;
}

/* ─────────────────────── Step 6 — 퀘스트 ─────────────────────── */

/** 이 접속자에게 보낼 퀘스트 장부 + 지금 지역 NPC 표시 + 스토리 장면 장부 */
function questPayload(p) {
  const ctx = questCtx(p);
  const snap = questEngine.snapshot(p.quests, ctx);
  snap.marks = questEngine.marksOf(p.quests, p.mapId, p.story, p.level);
  snap.story = storyEngine.snapshot(p.story, ctx);      // Step 7 — HUD의 장면 줄
  snap.serverNow = Date.now();
  return snap;
}

/** 퀘스트 장부를 이 사람에게만 보냅니다 (다른 사람의 퀘스트는 개인 정보) */
function emitQuests(p) {
  const socket = io.sockets.sockets.get(p.id);
  if (socket) socket.emit('quests', questPayload(p));
}

/**
 * 퀘스트·장면 판정에 함께 넘기는 접속자 정보 (2026-11-29).
 *   level  지금 레벨 — minLevel 조건에 씁니다
 *   story  스토리 장부 — 사이 퀘스트의 storyRequire 조건에 씁니다
 */
function questCtx(p) {
  return { level: p.level, story: p.story, map: p.mapId };
}

/**
 * 진행 사건 하나를 퀘스트(Step 6)와 스토리 장면(Step 7)에 함께 반영하고,
 * 바뀐 게 있으면 바로 저장·중계합니다.
 *   { type: 'aura' }                      오러 선택
 *   { type: 'kill', map: 'plains' }       전투 승리
 *   { type: 'relic', relic: 'dragon-mural' } 벽화 조사
 *   { type: 'talk', npc: 'garon' }        그 사람에게 말 걸기
 *   { type: 'visit', map: 'academy' }     그 지역에 들어가기
 *   { type: 'level', level: 7 }           레벨 도달
 * 반환: { changed, questChanged, storyChanged }
 */
function progressEvents(p, event) {
  const q = questEngine.track(p.quests, event);
  const s = storyEngine.track(p.story, event);
  const changed = q.changed.concat(s.changed);
  if (changed.length) {
    saveCharacter(p, true);
    emitQuests(p);
    for (const c of changed) {
      console.log(`[progress] ${p.nickname} · ${c.title} ${c.progress}/${c.count}${c.ready ? ' — 완료 가능' : ''}`);
    }
  }
  return { changed, questChanged: q.changed, storyChanged: s.changed };
}

/**
 * 경험치를 주고 레벨업까지 처리합니다 (전투 승리·퀘스트 보상이 같은 규칙을 씁니다).
 * 반환: { gain, level, exp, maxExp, maxHp, levelUp }
 */
function grantExp(p, amount) {
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const beforeLevel = p.level;
  const beforeMaxHp = p.maxHp;
  const res = addExp(p.level, p.exp, gain);
  p.level = res.level;
  p.exp = res.exp;
  const st = levelStats(p.level);
  p.maxHp = st.maxHp;

  let levelUp = null;
  if (res.leveled) {
    p.hp = p.maxHp;                       // 레벨업 = 최대 HP 회복
    /* 2026-11-29 — '레벨 도달' 목표(장면 9: Lv.6)를 채웁니다. */
    progressEvents(p, { type: 'level', level: p.level, map: p.mapId });
    levelUp = {
      from: beforeLevel,
      to: p.level,
      levels: res.levelUps,
      maxHp: p.maxHp,
      maxHpBefore: beforeMaxHp,
      heal: p.hp
    };
  } else {
    p.hp = clamp(p.hp, 1, p.maxHp);
  }
  return { gain, level: p.level, exp: p.exp, maxExp: maxExpFor(p.level), maxHp: p.maxHp, levelUp };
}

/**
 * 입장·지역 이동 시 화면을 새로 그리는 데 필요한 모든 정보.
 * client의 RegionScene.onWelcome()이 그대로 받아 씁니다.
 */
function welcomePayload(p) {
  return {
    id: p.id,
    nickname: p.nickname,
    gender: p.gender,
    mapId: p.mapId,
    region: regionInfo(p.mapId),
    you: Object.assign(selfPayload(p), { restored: p.restored }),
    players: sameMapPlayers(p),
    clouds: cloudSnapshot(p.mapId),
    world: { w: mapWorld(p.mapId).w, h: mapWorld(p.mapId).h },
    quests: questPayload(p),
    story: storyEngine.snapshot(p.story, questCtx(p)),
    serverNow: Date.now()
  };
}

/* ─────────────────────── 전투 ─────────────────────── */

/**
 * Step 5 — 몬스터 구름의 수치(HP·공격·경험치)와 내 레벨을 전투에 넘김니다.
 * 마을 구름은 Lv.1 사냥감, 바람의 평원 구름은 더 세고 경험치도 더 많습니다.
 */
function startBattle(socket, p, cloud, now) {
  const lv = monsterLevelOf(cloud);
  p.battle = battle.createBattle({
    cloudId: cloud.id,
    monsterName: cloud.name,
    monsterLevel: lv,
    monsterElement: cloud.element,
    variant: cloud.variant || 0,
    noRetaliate: !!cloud.noRetaliate,      // 허수아비 (피드백 10번)
    element: p.element,
    level: p.level,
    hp: p.hp,
    maxHp: p.maxHp,
    equipped: equippedOf(p),
    monsterHp: cloud.hp,
    monsterDamage: cloud.damage,
    exp: cloud.exp,
    now
  });
  p.inBattle = true;

  const skill = battle.skillOf(p.battle);
  socket.emit('battle:started', {
    cloudId: cloud.id,
    monsterName: cloud.name,
    monsterLevel: lv,
    noRetaliate: !!cloud.noRetaliate,
    monsterElement: cloud.element,
    look: cloud.look || null,          // Step 7 — 훈련장 허수아비 그림 / Step 9 — 2막 몬스터 그림
    tint: cloud.tint == null ? null : cloud.tint,   // Step 9 — 늪기운·서리빛

    variant: cloud.variant || 0,
    monsterMaxHp: p.battle.monsterMaxHp,
    monsterExp: p.battle.exp,
    you: {
      name: p.nickname, gender: p.gender, hp: p.hp, maxHp: p.maxHp,
      element: p.element, level: p.level, exp: p.exp, maxExp: maxExpFor(p.level)
    },
    skill: skill ? { id: basicSkillId(p.element), name: skill.name, icon: skill.icon, damage: skill.damage, note: skill.note } : null,
    skills: battle.equippedList(p.battle),
    inventory: Object.assign({}, p.inventory || {}),
    gold: p.gold || 0,
    serverNow: now,
    state: battle.snapshot(p.battle)
  });
  broadcastPlayerState(p);
  console.log(`[battle] ${p.nickname}${p.element ? '(' + ELEMENTS[p.element].name + ')' : ''} → ${cloud.name} (${cloud.id})`);
}

function finishBattle(socket, p, result, now) {
  const b = p.battle;
  if (!b) return;
  p.battle = null;
  p.inBattle = false;
  p.cool[b.cloudId] = now + BATTLE.reenterCooldownMs;

  let expGain = 0;
  let goldGain = 0;
  let levelUp = null;

  if (result === 'fallen') {
    p.hp = Math.max(1, Math.ceil(b.maxHp / 2));
  } else {
    p.hp = clamp(b.hp, 1, b.maxHp);
  }

  if (result === 'victory') {
    const mapClouds = cloudsByMap.get(p.mapId);
    const c = mapClouds && mapClouds.get(b.cloudId);
    if (c) {
      c.alive = false;
      c.respawnAt = now + BATTLE.cloudRespawnMs;
      broadcastClouds(p.mapId);
    }

    /* Step 5 — 경험치 획득 → 필요 경험치를 채우면 레벨업(최대 HP 상승 + 전부 회복)
     * Step 6 — 같은 규칙을 퀘스트 보상도 쓰도록 grantExp()로 묶었습니다. */
    const grant = grantExp(p, b.exp || 0);
    expGain = grant.gain;
    levelUp = grant.levelUp;
    /* 2026-12-01 — 이긴 만큼 골드도 쌓입니다 (상점·포션, 피드백 5번). */
    goldGain = Math.max(1, Math.round((b.exp || 0) * GOLD_PER_EXP));
    p.gold = Math.min(999999999, (p.gold || 0) + goldGain);
    /* 레벨이 올라 새 스킬을 배웠으면 장착 칸이 남는 만큼 채워 둡니다. */
    if (grant.levelUp) autoEquipNew(p);
  }

  /* Step 4 — 전적을 세고 바로 저장합니다. */
  p.stats = p.stats || { battles: 0, wins: 0, flees: 0, falls: 0 };
  p.stats.battles += 1;
  if (result === 'victory') p.stats.wins += 1;
  else if (result === 'flee') p.stats.flees += 1;
  else if (result === 'fallen') p.stats.falls += 1;

  /* Step 6·7 — 이기는 순간 퀘스트·장면 진행도도 올라갑니다 (지역이 맞아야 함).
   * 저장보다 먼저 반영해 마지막 상태가 디스크에 남게 합니다. */
  const prog = result === 'victory'
    ? progressEvents(p, { type: 'kill', map: p.mapId })
    : { changed: [], questChanged: [], storyChanged: [] };
  const questProgress = prog.questChanged;
  const storyProgress = prog.storyChanged;

  /* Step 5 — 쓰러지면 초보자의 마을 광장으로 안전 복귀 */
  let returnTo = null;
  if (result === 'fallen' && p.mapId !== DEFAULT_REGION_KEY) {
    const home = REGIONS[DEFAULT_REGION_KEY];
    const safe = home.safe || { x: home.spawn[0][0], y: home.spawn[0][1] };
    returnTo = { mapId: DEFAULT_REGION_KEY, x: safe.x, y: safe.y };
  }

  const character = saveCharacter(p, true);

  socket.emit('battle:ended', {
    result,
    cloudId: b.cloudId,
    monsterName: b.monsterName,
    hp: p.hp,
    maxHp: p.maxHp,
    level: p.level,
    exp: p.exp,
    maxExp: maxExpFor(p.level),
    expGain,
    goldGain,
    gold: p.gold || 0,
    inventory: Object.assign({}, p.inventory || {}),
    skills: equippedOf(p),
    levelUp,
    stats: p.stats,
    questProgress,
    storyProgress,
    story: storyEngine.snapshot(p.story, questCtx(p)),
    returnTo,
    savedAt: character ? character.updatedAt : Date.now(),
    cooldownMs: BATTLE.reenterCooldownMs,
    serverNow: now
  });
  socket.emit('hp', { hp: p.hp, maxHp: p.maxHp });
  broadcastPlayerState(p);
  if (prog.changed.length) emitQuests(p);

  if (returnTo) {
    // 마지막에 지역을 바꿉니다(클라이언트는 결과 화면을 보여 준 뒤 마을로 넘어갑니다).
    enterMap(p, returnTo.mapId, { x: returnTo.x, y: returnTo.y }, now, { quiet: true });
  }

  console.log(`[battle] ${p.nickname} · ${b.monsterName} → ${result} (HP ${Math.round(p.hp)}/${p.maxHp} · 통산 ${p.stats.wins}승` +
    (expGain ? ' · EXP +' + expGain : '') +
    (levelUp ? ' · 레벨 업 Lv.' + levelUp.to : '') + ')');
}

/* ─────────────────────── 지역 이동 (Step 5) ─────────────────────── */

/**
 * 접속자를 다른 지역으로 옮깁니다.
 *  · 이전 지역 사람들에게는 playerLeft, 새 지역 사람들에게는 playerJoined
 *  · 본인에게는 map:changed (화면을 새 지역으로 다시 그릴 정보)
 *  · 좌표·도착지점은 서버가 정하고 바로 저장합니다.
 */
function enterMap(p, mapId, pos, now, opts) {
  const target = REGIONS[mapId];
  if (!target) return false;
  const socket = io.sockets.sockets.get(p.id);
  const from = p.mapId;
  if (from === mapId) return false;

  const spawn = pos || pickSpawn(mapId);
  p.battle = null;
  p.inBattle = false;
  p.mapId = mapId;
  p.x = clamp(Number(spawn.x), 0.3, target.world.w - 0.3);
  p.y = clamp(Number(spawn.y), 0.3, target.world.h - 0.3);
  p.facing = 1;
  p.mapCool = (now || Date.now()) + (opts && opts.quiet ? 0 : BATTLE.mapEnterCooldownMs);
  p.lastRegenAt = now || Date.now();

  if (socket) {
    socket.leave(roomOf(from));
    socket.join(roomOf(mapId));
    socket.broadcast.to(roomOf(from)).emit('playerLeft', { id: p.id, nickname: p.nickname });
    socket.broadcast.to(roomOf(mapId)).emit('playerJoined', publicPlayer(p));
  }

  saveCharacter(p, true);

  /* 2026-11-29 — '그 지역에 들어가기' 목표를 채웁니다(도착한 뒤에 반영 → 서버 장부에 저장). */
  progressEvents(p, { type: 'visit', map: mapId });

  if (socket) socket.emit('map:changed', welcomePayload(p));
  console.log(`[map] ${p.nickname} ${from} → ${mapId} (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  return true;
}

/* ─────────────────────── 접속 처리 ─────────────────────── */

io.on('connection', (socket) => {
  socket.data.player = null;

  socket.on('join', (payload) => {
    if (socket.data.player) return;

    /* Step 4.5 — 세션 토큰 + 캐릭터 id로 입장합니다. */
    const token = payload && typeof payload.token === 'string' ? payload.token : '';
    const session = token ? store.getSession(tokenHash(token)) : null;
    if (!session) {
      socket.emit('joinError', {
        reason: 'auth',
        message: '로그인이 필요합니다. 아이디와 비밀번호로 다시 로그인해 주세요.'
      });
      return;
    }
    const account = store.getAccount(session.accountId);
    if (!account) {
      socket.emit('joinError', { reason: 'auth', message: '계정을 찾을 수 없습니다. 다시 로그인해 주세요.' });
      return;
    }

    const characterId = payload && typeof payload.characterId === 'string' ? payload.characterId : '';
    const character = characterId ? store.getCharacter(characterId) : null;
    if (!character || character.accountId !== account.id) {
      socket.emit('joinError', {
        reason: 'bad-character',
        message: '그 캐릭터로는 들어갈 수 없습니다. 캐릭터를 다시 골라 주세요.'
      });
      return;
    }

    if (players.size >= MAX_PLAYERS) {
      socket.emit('joinError', { message: '접속 인원이 가득 찼습니다. 잠시 후 다시 시도해 주세요.' });
      return;
    }

    const nickname = character.name;

    // 같은 캐릭터로 두 번 접속하면 저장된 데이터가 섞입니다. 먼저 막습니다.
    //  다만 연결이 끊겨 자동 재접속하는 경우(resume)에는 이전 세션을 넘겨받습니다.
    const previous = playerByCharacter(character.id);
    if (previous) {
      const wantResume = !!(payload && payload.resume === true);
      if (!wantResume) {
        socket.emit('joinError', {
          reason: 'character-in-use',
          characterId: character.id,
          message: '이 캐릭터는 이미 접속 중입니다. 다른 캐릭터로 들어오거나 기존 창을 닫아 주세요.'
        });
        return;
      }
      const oldSocket = io.sockets.sockets.get(previous.id);
      if (oldSocket) {
        // '이어받았다'는 안내를 먼저 보내고 잠깐 뒤에 끊습니다(패킷 유실 방지).
        oldSocket.emit('session:replaced', { nickname });
        setTimeout(() => {
          try { oldSocket.disconnect(true); } catch (_) { /* ignore */ }
        }, 80);
      }
      players.delete(previous.id);
      socket.broadcast.emit('playerLeft', { id: previous.id, nickname });
      console.log(`[join] ${nickname} — 이전 접속(${previous.id})을 정리하고 자동 재접속을 받았습니다.`);
    }

    const now = Date.now();
    store.touchSession(tokenHash(token), now);
    // '한 번이라도 들어온 캐릭터'인지 — 생성 직후(lastSeenAt == createdAt)면 새 캐릭터입니다.
    const beforeJoin = store.getCharacter(character.id);
    const restored = !!(beforeJoin && beforeJoin.lastSeenAt > beforeJoin.createdAt);
    const updated = store.updateCharacter(character.id, { lastSeenAt: now });
    const element = updated.element && ELEMENTS[updated.element] ? updated.element : null;

    const player = {
      id: socket.id,
      accountId: account.id,
      characterId: character.id,
      nickname,
      gender: character.gender,
      element,
      mapId: REGIONS[updated.mapId] ? updated.mapId : DEFAULT_REGION_KEY,
      x: updated.x,
      y: updated.y,
      facing: updated.facing,
      level: updated.level || 1,
      exp: updated.exp || 0,
      hp: clamp(updated.hp, 1, updated.maxHp),
      maxHp: updated.maxHp,
      stats: updated.stats,
      quests: questEngine.normalize(updated.quests),   // Step 6 — 저장된 퀘스트 장부
      story: storyEngine.normalize(updated.story),     // Step 7 — 저장된 스토리 장면 장부
      /* 2026-12-01 — 골드·소지품·장착 스킬 (피드백 1·5번) */
      gold: Math.max(0, Number(updated.gold) || 0),
      inventory: Object.assign({}, updated.inventory || {}),
      skills: Array.isArray(updated.skills) ? updated.skills.slice(0, SKILL_SLOTS) : [],
      restored,
      inBattle: false,
      battle: null,
      cool: {},
      mapCool: now + BATTLE.mapEnterCooldownMs,
      lastRegenAt: now,
      lastHpSent: now
    };
    /* 2026-12-01 — 상점·아이템이 생기기 전 캐릭터에게는 시작 소지품을 한 번 챙겨 줍니다. */
    if (!player.gold && !Object.keys(player.inventory).length) {
      player.gold = START_GOLD;
      player.inventory = Object.assign({}, START_INVENTORY);
    }
    if (!player.skills.length && player.element) autoEquipNew(player);

    /* Step 10 — 지도를 다시 그리면서 저장된 자리가 막혔을 수 있습니다.
     * 그 자리에 그대로 세우면 플레이어가 벽 안에서 움직이지 못하므로, 그 지역의 스폰 자리로 옮깁니다. */
    if (!walkableAt(player.mapId, player.x, player.y)) {
      const spot = pickSpawn(player.mapId);
      console.log(`[map] ${player.nickname} 저장 좌표(${player.x.toFixed(1)}, ${player.y.toFixed(1)})가 막혀 있어 ` +
        `${player.mapId} 스폰(${spot.x}, ${spot.y})으로 옮깁니다`);
      player.x = spot.x;
      player.y = spot.y;
    }

    players.set(socket.id, player);
    socket.data.player = player;
    socket.join(roomOf(player.mapId));

    // 저장을 먼저 끝내고 welcome을 보냅니다 — 화면이 뜨는 순간 이미 저장되어 있습니다.
    saveCharacter(player, true);

    const welcome = welcomePayload(player);
    socket.emit('welcome', Object.assign(welcome, {
      account: publicAccount(account),
      character: publicCharacter(updated),
      you: Object.assign(welcome.you, {
        restored: player.restored,
        profile: {
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          lastSeenAt: updated.lastSeenAt
        }
      })
    }));

    socket.broadcast.to(roomOf(player.mapId)).emit('playerJoined', publicPlayer(player));
    console.log(`[join] ${nickname} (${socket.id}) · ${account.username} · ${player.mapId} · 현재 ${players.size}명` +
      (player.restored ? ' · 저장된 캐릭터 복원' : ' · 새 캐릭터'));
  });

  socket.on('move', (data) => {
    const p = socket.data.player;
    if (!p || p.inBattle) return;          // 전투 중에는 좌표를 고정
    if (!allowMove(socket)) return;

    const x = Number(data && data.x);
    const y = Number(data && data.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    // 순간이동 방지
    if (Math.hypot(x - p.x, y - p.y) > MAX_STEP * 2) return;

    const w = mapWorld(p.mapId);
    p.x = clamp(x, 0.3, w.w - 0.3);
    p.y = clamp(y, 0.3, w.h - 0.3);
    p.facing = (data && data.f === -1) ? -1 : 1;

    saveCharacter(p, false);               // Step 4 — 이동도 저장 (1초마다 모아 디스크로)
    socket.broadcast.to(roomOf(p.mapId)).emit('playerMoved', { id: p.id, x: p.x, y: p.y, f: p.facing });
  });

  /* ── 2026-11-28 — 채팅: 전체 / 지역 / 귓속말 ──
   *   all     접속한 모든 지역의 사람에게 (기본)
   *   map     같은 지역(room) 사람에게만
   *   whisper 지정한 닉네임 한 사람에게 — 어느 지역에 있든 전달합니다. */
  socket.on('chat', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (!allowChat(socket)) return;

    const text = cleanChat(data && data.text);
    if (!text) return;

    const raw = data && data.channel;
    const channel = (raw === 'map' || raw === 'whisper') ? raw : 'all';
    const base = { id: p.id, nickname: p.nickname, text, at: Date.now(), mapId: p.mapId };

    if (channel === 'whisper') {
      const to = String((data && data.to) || '').trim().slice(0, 12);
      if (!to) return;
      const hit = findPlayerByNickname(to);
      if (!hit) {
        socket.emit('chat:notice', { reason: 'no-user', to });
        return;
      }
      const payload = Object.assign({}, base, { channel: 'whisper', to: hit.player.nickname });
      socket.emit('chat', payload);                       // 보낸 사람(다른 창에서도 보이게)
      if (hit.socketId !== socket.id) io.to(hit.socketId).emit('chat', payload);
      return;
    }

    if (channel === 'map') {
      // Step 5 — 지역 채팅은 같은 지역 사람끼리만 오갑니다.
      io.to(roomOf(p.mapId)).emit('chat', Object.assign({}, base, { channel: 'map' }));
      return;
    }

    // 전체 — 지역이 달라도 모두에게
    io.emit('chat', Object.assign({}, base, { channel: 'all' }));
  });

  /* ── 1차 전직: 오러 선택(변경) ── */
  socket.on('job:select', (data) => {
    const p = socket.data.player;
    if (!p) return;

    const key = data && typeof data.element === 'string' ? data.element : '';
    if (!ELEMENTS[key]) {
      socket.emit('job:error', { reason: 'bad-element' });
      return;
    }
    if (p.inBattle) {
      socket.emit('job:error', { reason: 'in-battle' });
      return;
    }
    /* 2026-12-01 — 피드백 6번: 아카데미에 가야만 전직할 수 있습니다. */
    if (!ACADEMY_MAPS.includes(p.mapId)) {
      socket.emit('job:error', {
        reason: 'not-at-academy',
        message: '전직은 제국 아카데미에서만 할 수 있다. 아카데미의 오러 교관을 찾아가자.'
      });
      return;
    }
    /* 2026-12-01 — 피드백 7번: 한 번 전직하면 다른 오러로 바꿀 수 없습니다. */
    if (p.element) {
      socket.emit('job:error', {
        reason: 'already-job',
        element: p.element,
        message: '이미 ' + ELEMENTS[p.element].aura + '가 검에 깃들었다. 한 번 정한 오러는 바꿀 수 없다.'
      });
      return;
    }

    const before = p.element;
    p.element = key;
    const def = ELEMENTS[key];
    const skill = def.skill;

    /* 배운 스킬을 장착 목록에 채웁니다 (기본 검기 + 공통 검술). */
    p.skills = [];
    autoEquipNew(p);

    saveCharacter(p, true);                // Step 4 — 전직 결과를 바로 저장 (안내보다 먼저)

    socket.emit('job:selected', {
      element: key,
      name: def.name,
      aura: def.aura,
      className: def.className,
      skill: { id: basicSkillId(key), name: skill.name, icon: skill.icon, damage: skill.damage, note: skill.note },
      skills: equippedOf(p),
      changed: before !== key,
      firstTime: before === null,
      at: Date.now()
    });
    io.to(roomOf(p.mapId)).emit('playerElement', { id: p.id, nickname: p.nickname, element: key });
    console.log(`[job] ${p.nickname} → ${def.aura}${before ? ' [변경 ' + before + ']' : ''}`);

    /* Step 6·7 — '오러 하나 고르기' 퀘스트·장면 진행 (인원이 여러 명이어도 오러는 이 사람 것만) */
    const prog = progressEvents(p, { type: 'aura', element: key });
    if (prog.changed.length) {
      socket.emit('quest:progress', {
        changed: prog.questChanged,
        storyChanged: prog.storyChanged,
        quests: questPayload(p),
        serverNow: Date.now()
      });
    }
  });

  /* ══════════════ Step 6 — NPC 대화 · 퀘스트 ══════════════ */

  /** NPC에게 말 걸기 — 거리·지역을 서버가 확인한 뒤 대화창 내용을 만들어 보냅니다. */
  socket.on('npc:talk', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (!allowTalk(socket)) return;

    const npcId = data && typeof data.npcId === 'string' ? data.npcId : '';
    const npc = npcOf(p.mapId, npcId);
    if (!npc) {
      socket.emit('npc:error', { reason: 'unknown-npc', npcId });
      return;
    }
    if (p.inBattle) {
      socket.emit('npc:error', { reason: 'in-battle', npcId });
      return;
    }
    const dist = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (dist > BATTLE.npcTalkRange + 0.5) {
      socket.emit('npc:error', { reason: 'too-far', npcId });
      return;
    }

    /* 2026-11-29 — '그 사람에게 말 걸기' 목표(장면 5)를 먼저 반영하고, 그 결과가 반영된
     * 장부로 대화창을 만듭니다. (네 교관을 다 만나면 교장 대화가 '완료 가능'으로 바뀝니다) */
    const talkProg = progressEvents(p, { type: 'talk', npc: npcId, map: p.mapId });
    const dialog = questEngine.dialogFor(p.quests, npc, { element: p.element, story: p.story, level: p.level });
    socket.emit('npc:dialog', Object.assign(dialog, {
      mapId: p.mapId,
      questLog: questPayload(p),      // 퀘스트 장부(HUD) — 대화창의 quests(퀘스트 줄)와 다른 키
      storyProgress: talkProg.storyChanged,
      serverNow: Date.now()
    }));
  });

  /** 퀘스트 수락 — 이미 받은 퀘스트·선행 미충족·다른 NPC의 퀘스트는 거절 */
  socket.on('quest:accept', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (!allowTalk(socket)) return;
    if (p.inBattle) {
      socket.emit('quest:error', { reason: 'in-battle' });
      return;
    }

    const questId = data && typeof data.questId === 'string' ? data.questId : '';
    const npcId = data && typeof data.npcId === 'string' ? data.npcId : '';

    /* Step 7 — 스토리 장면은 QUESTS가 아니라 STORY에 있고, 장면 엔진이 판정합니다.
     * 대화창·버튼·보상 흐름은 퀘스트와 같습니다(클라이언트는 story 플래그로 문구만 바꿈). */
    if (STORY[questId]) {
      const scene = STORY[questId];
      const sceneNpc = npcOf(p.mapId, npcId);
      if (!sceneNpc || scene.npc !== npcId) {
        socket.emit('quest:error', { reason: 'wrong-npc', questId, npcId, story: true });
        return;
      }
      const sceneDist = Math.hypot(p.x - sceneNpc.x, p.y - sceneNpc.y);
      if (sceneDist > BATTLE.npcTalkRange + 0.5) {
        socket.emit('quest:error', { reason: 'too-far', questId, npcId, story: true });
        return;
      }
      const res = storyEngine.accept(p.story, questId, Date.now(), questCtx(p));
      if (!res.ok) {
        socket.emit('quest:error', Object.assign({ questId, npcId, title: scene.title, story: true }, res));
        return;
      }
      saveCharacter(p, true);
      socket.emit('quest:accepted', {
        ok: true,
        story: true,
        questId,
        num: scene.num,
        title: scene.title,
        scene: scene.scene,
        summary: scene.summary,
        goalText: scene.goalText,
        count: storyEngine.totalOf(scene),
        rewardExp: scene.rewardExp || 0,
        dialog: Object.assign(questEngine.dialogFor(p.quests, sceneNpc, { element: p.element, story: p.story, level: p.level }), { mapId: p.mapId }),
        quests: questPayload(p),
        storyLog: storyEngine.snapshot(p.story, questCtx(p)),
        serverNow: Date.now()
      });
      console.log(`[story] ${p.nickname} — 장면 ${scene.num} 시작: ${scene.title} (${sceneNpc.name})`);
      return;
    }

    const quest = QUESTS[questId];
    if (!quest) {
      socket.emit('quest:error', { reason: 'unknown-quest', questId });
      return;
    }
    const npc = npcOf(p.mapId, npcId);
    if (!npc || quest.npc !== npcId) {
      socket.emit('quest:error', { reason: 'wrong-npc', questId, npcId });
      return;
    }
    const dist = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (dist > BATTLE.npcTalkRange + 0.5) {
      socket.emit('quest:error', { reason: 'too-far', questId, npcId });
      return;
    }

    const res = questEngine.accept(p.quests, questId, Date.now(), questCtx(p));
    if (!res.ok) {
      socket.emit('quest:error', Object.assign({ questId, npcId }, res));
      return;
    }

    saveCharacter(p, true);
    socket.emit('quest:accepted', {
      ok: true,
      questId,
      title: quest.title,
      summary: quest.summary,
      goalText: quest.goalText,
      count: questEngine.goalCount(quest),
      rewardExp: quest.rewardExp || 0,
      dialog: Object.assign(questEngine.dialogFor(p.quests, npc, { element: p.element, story: p.story, level: p.level }), { mapId: p.mapId }),
      quests: questPayload(p),
      serverNow: Date.now()
    });
    console.log(`[quest] ${p.nickname} — 수락: ${quest.title} (${npc.name})`);
  });

  /** 퀘스트 완료 — 목표를 채웠을 때만 보상(경험치·레벨업)을 줍니다. */
  socket.on('quest:complete', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (!allowTalk(socket)) return;
    if (p.inBattle) {
      socket.emit('quest:error', { reason: 'in-battle' });
      return;
    }

    const questId = data && typeof data.questId === 'string' ? data.questId : '';
    const npcId = data && typeof data.npcId === 'string' ? data.npcId : '';

    /* Step 7 — 스토리 장면 마침 (보상은 퀘스트와 같은 grantExp 규칙) */
    if (STORY[questId]) {
      const scene = STORY[questId];
      const sceneNpc = npcOf(p.mapId, npcId);
      if (!sceneNpc || scene.npc !== npcId) {
        socket.emit('quest:error', { reason: 'wrong-npc', questId, npcId, story: true });
        return;
      }
      const sceneDist = Math.hypot(p.x - sceneNpc.x, p.y - sceneNpc.y);
      if (sceneDist > BATTLE.npcTalkRange + 0.5) {
        socket.emit('quest:error', { reason: 'too-far', questId, npcId, story: true });
        return;
      }
      const res = storyEngine.complete(p.story, questId, Date.now(), questCtx(p));
      if (!res.ok) {
        socket.emit('quest:error', Object.assign({ questId, npcId, title: scene.title, story: true }, res));
        return;
      }
      const grant = grantExp(p, res.rewardExp);
      saveCharacter(p, true);

      socket.emit('quest:completed', {
        ok: true,
        story: true,
        questId,
        num: res.num,
        title: res.title,
        rewardExp: grant.gain,
        level: grant.level,
        exp: grant.exp,
        maxExp: grant.maxExp,
        maxHp: grant.maxHp,
        hp: p.hp,
        levelUp: grant.levelUp,
        dialog: Object.assign(questEngine.dialogFor(p.quests, sceneNpc, { element: p.element, story: p.story, level: p.level }), { mapId: p.mapId }),
        quests: questPayload(p),
        storyLog: storyEngine.snapshot(p.story, questCtx(p)),
        serverNow: Date.now()
      });
      socket.emit('hp', { hp: p.hp, maxHp: p.maxHp });
      console.log(`[story] ${p.nickname} — 장면 ${scene.num} 마침: ${res.title} · EXP +${grant.gain}` +
        (grant.levelUp ? ' · 레벨 업 Lv.' + grant.level : '') + ' (' + sceneNpc.name + ')');
      return;
    }

    const quest = QUESTS[questId];
    if (!quest) {
      socket.emit('quest:error', { reason: 'unknown-quest', questId });
      return;
    }
    const npc = npcOf(p.mapId, npcId);
    if (!npc || quest.npc !== npcId) {
      socket.emit('quest:error', { reason: 'wrong-npc', questId, npcId });
      return;
    }
    const dist = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (dist > BATTLE.npcTalkRange + 0.5) {
      socket.emit('quest:error', { reason: 'too-far', questId, npcId });
      return;
    }

    const res = questEngine.complete(p.quests, questId, Date.now(), questCtx(p));
    if (!res.ok) {
      socket.emit('quest:error', Object.assign({ questId, npcId, title: quest.title }, res));
      return;
    }

    const grant = grantExp(p, res.rewardExp);
    saveCharacter(p, true);

    socket.emit('quest:completed', {
      ok: true,
      questId,
      title: res.title,
      rewardExp: grant.gain,
      level: grant.level,
      exp: grant.exp,
      maxExp: grant.maxExp,
      maxHp: grant.maxHp,
      hp: p.hp,
      levelUp: grant.levelUp,
      dialog: Object.assign(questEngine.dialogFor(p.quests, npc, { element: p.element, story: p.story, level: p.level }), { mapId: p.mapId }),
      quests: questPayload(p),
      serverNow: Date.now()
    });
    socket.emit('hp', { hp: p.hp, maxHp: p.maxHp });
    console.log(`[quest] ${p.nickname} — 완료: ${res.title} · EXP +${grant.gain}` +
      (grant.levelUp ? ' · 레벨 업 Lv.' + grant.level : '') + ' (' + npc.name + ')');
  });

  /* ══════════ Step 7 — 유물(벽화) 조사 ══════════
   * 폐허의 벽화 앞에서 조사하면 설명과 함께 장면 5 목표가 채워집니다.
   * 교관도 퀘스트도 벽화를 해석해 주지 않고, 주인공 혼자 한 마디만 남깁니다. */
  socket.on('relic:inspect', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (!allowTalk(socket)) return;
    if (p.inBattle) {
      socket.emit('relic:error', { reason: 'in-battle' });
      return;
    }

    const relicId = data && typeof data.relicId === 'string' ? data.relicId : '';
    const relic = relicOf(p.mapId, relicId);
    if (!relic) {
      socket.emit('relic:error', { reason: 'unknown-relic', relicId });
      return;
    }
    const dist = Math.hypot(p.x - relic.x, p.y - relic.y);
    if (dist > relic.r + 0.8) {
      socket.emit('relic:error', { reason: 'too-far', relicId });
      return;
    }

    const prog = progressEvents(p, { type: 'relic', relic: relicId, map: p.mapId });
    socket.emit('relic:inspected', {
      relicId,
      name: relic.name,
      look: relic.look || null,          // Step 9 — 유물 그림(벽화 · 갑옷)
      pages: relic.pages.slice(),
      // 이번 조사로 장면 목표가 채워졌을 때만 혼잣말이 남습니다 (반복 방지).
      monologue: prog.storyChanged.length ? relic.monologue : null,
      quests: questPayload(p),
      story: storyEngine.snapshot(p.story, questCtx(p)),
      serverNow: Date.now()
    });
    console.log(`[relic] ${p.nickname} — ${relic.name} 조사 (${p.mapId})`);
  });

  /* ── 몬스터 구름 접촉 → 전투 시작 요청 ── */
  socket.on('battle:start', (data) => {
    const p = socket.data.player;
    if (!p || p.inBattle) return;                  // 이미 전투 중이면 무시
    if (!allowBattleStart(socket)) return;

    const cloudId = data && typeof data.cloudId === 'string' ? data.cloudId : '';
    const mapClouds = cloudsByMap.get(p.mapId);    // Step 5 — 내 지역의 구름만 상대할 수 있습니다
    const cloud = mapClouds ? mapClouds.get(cloudId) : null;
    if (!cloud) {
      socket.emit('battle:error', { reason: 'unknown-cloud' });
      return;
    }

    const now = Date.now();
    if (!cloud.alive) {
      socket.emit('battle:error', { reason: 'cloud-gone', cloudId });
      return;
    }
    if (now < (p.cool[cloudId] || 0)) {
      socket.emit('battle:error', { reason: 'cooldown', cloudId, until: p.cool[cloudId] });
      return;
    }

    const pos = cloudPosAt(cloud, now);
    const dist = Math.hypot(p.x - pos.x, p.y - pos.y);
    if (dist > cloud.r + BATTLE.contactPad) {
      socket.emit('battle:error', { reason: 'too-far', cloudId });
      console.log(`[battle] ${p.nickname} 접촉 거절 — ${cloud.id} 거리 ${dist.toFixed(2)}타일`);
      return;
    }

    startBattle(socket, p, cloud, now);
  });

  /* ── 성문(포탈) 통과 → 다른 지역으로 이동 (Step 5) ── */
  socket.on('map:enter', (data) => {
    const p = socket.data.player;
    if (!p || p.inBattle) return;

    const to = data && typeof data.to === 'string' ? data.to : '';
    const link = portalsOf(p.mapId).find((x) => x.to === to);
    if (!link || !REGIONS[to]) {
      socket.emit('map:error', { reason: 'no-portal', to });
      return;
    }

    const now = Date.now();
    const dist = Math.hypot(p.x - link.x, p.y - link.y);
    if (dist > link.r + BATTLE.contactPad) {
      socket.emit('map:error', { reason: 'too-far', to });
      return;
    }
    if (now < (p.mapCool || 0)) {                             // 지나온 직후 반복 방지
      socket.emit('map:error', { reason: 'cooldown', to, until: p.mapCool });
      return;
    }
    /* 2026-12-01 — 피드백 15번: 촌장의 첫 이야기를 받기 전에는 아카데미 성문을 지날 수 없습니다. */
    const block = portalBlockReason(p.mapId, to, p.story);
    if (block) {
      socket.emit('map:error', { reason: 'story-gate', to, message: block });
      return;
    }

    p.mapCool = now + BATTLE.mapEnterCooldownMs;
    enterMap(p, to, link.arrive, now);
  });

  /* ══════════════ 2026-12-01 — 스킬 장착(15칸) · 상점 · 아이템 (피드백 1·5번) ══════════════ */

  /** 장착 목록을 이 사람에게만 보냅니다. */
  function emitSkills(p) {
    const socket = io.sockets.sockets.get(p.id);
    if (!socket) return;
    socket.emit('skills', {
      element: p.element || null,
      skills: equippedOf(p),
      known: knownSkills(p.element, p.level).map((x) => x.id),
      slots: SKILL_SLOTS,
      serverNow: Date.now()
    });
  }

  function knownSkillOf(p, skillId) {
    const def = SKILLS[skillId];
    if (!def) return null;
    if (def.element && def.element !== p.element) return null;   // 다른 오러의 검기는 못 씁니다
    if (def.unlockLevel > p.level) return null;
    return def;
  }

  socket.on('skill:equip', (data) => {
    const p = socket.data.player;
    if (!p) return;
    const id = data && typeof data.skillId === 'string' ? data.skillId : '';
    const def = knownSkillOf(p, id);
    if (!def) {
      socket.emit('skill:error', { reason: 'not-known', skillId: id });
      return;
    }
    p.skills = Array.isArray(p.skills) ? p.skills : [];
    if (p.skills.includes(id)) {
      socket.emit('skill:error', { reason: 'already-equipped', skillId: id });
      return;
    }
    if (equippedOf(p).length >= SKILL_SLOTS) {
      socket.emit('skill:error', { reason: 'slots-full', slots: SKILL_SLOTS, skillId: id });
      return;
    }
    p.skills.push(id);
    saveCharacter(p, true);
    emitSkills(p);
    console.log(`[skill] ${p.nickname} — 장착 ${def.name} (${equippedOf(p).length}/${SKILL_SLOTS})`);
  });

  socket.on('skill:unequip', (data) => {
    const p = socket.data.player;
    if (!p) return;
    const id = data && typeof data.skillId === 'string' ? data.skillId : '';
    if (!SKILLS[id]) {
      socket.emit('skill:error', { reason: 'unknown-skill', skillId: id });
      return;
    }
    p.skills = (Array.isArray(p.skills) ? p.skills : []).filter((x) => x !== id);
    saveCharacter(p, true);
    emitSkills(p);
    console.log(`[skill] ${p.nickname} — 해제 ${SKILLS[id].name} (${equippedOf(p).length}/${SKILL_SLOTS})`);
  });

  /* ── 상점 — 가까이 있는 상점 NPC에게 말을 걸면 열립니다 ── */
  socket.on('shop:open', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (p.inBattle) {
      socket.emit('shop:error', { reason: 'in-battle' });
      return;
    }
    const npcId = data && typeof data.npcId === 'string' ? data.npcId : '';
    const npc = npcOf(p.mapId, npcId);
    if (!npc || npc.kind !== 'shop') {
      socket.emit('shop:error', { reason: 'no-shop', npcId });
      return;
    }
    if (Math.hypot(p.x - npc.x, p.y - npc.y) > BATTLE.npcTalkRange + 0.8) {
      socket.emit('shop:error', { reason: 'too-far', npcId });
      return;
    }
    const stock = shopStockOf(Object.assign({ mapId: p.mapId }, npc)).map((id) => {
      const it = ITEMS[id];
      return {
        id, name: it.name, icon: it.icon, price: it.price, heal: it.heal, note: it.note,
        count: Math.floor(Number(p.inventory && p.inventory[id]) || 0)
      };
    });
    socket.emit('shop:opened', {
      npcId,
      name: npc.name,
      items: stock,
      gold: p.gold || 0,
      inventory: Object.assign({}, p.inventory || {}),
      serverNow: Date.now()
    });
  });

  socket.on('shop:buy', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (p.inBattle) {
      socket.emit('shop:error', { reason: 'in-battle' });
      return;
    }
    const npcId = data && typeof data.npcId === 'string' ? data.npcId : '';
    const itemId = data && typeof data.itemId === 'string' ? data.itemId : '';
    const want = Math.floor(Number(data && data.count) || 1);
    const count = Math.max(1, Math.min(10, want));

    const npc = npcOf(p.mapId, npcId);
    if (!npc || npc.kind !== 'shop') {
      socket.emit('shop:error', { reason: 'no-shop', npcId });
      return;
    }
    if (Math.hypot(p.x - npc.x, p.y - npc.y) > BATTLE.npcTalkRange + 0.8) {
      socket.emit('shop:error', { reason: 'too-far', npcId });
      return;
    }
    const stock = shopStockOf(Object.assign({ mapId: p.mapId }, npc));
    if (!stock.includes(itemId) || !ITEMS[itemId]) {
      socket.emit('shop:error', { reason: 'not-selling', itemId });
      return;
    }
    const item = ITEMS[itemId];
    const cost = item.price * count;
    if ((p.gold || 0) < cost) {
      socket.emit('shop:error', { reason: 'no-gold', itemId, cost, gold: p.gold || 0 });
      return;
    }
    const kinds = Object.keys(p.inventory || {}).filter((k) => (p.inventory[k] || 0) > 0);
    if (!kinds.includes(itemId) && kinds.length >= ITEM_SLOTS) {
      socket.emit('shop:error', { reason: 'inventory-full', itemId });
      return;
    }
    p.gold = Math.max(0, (p.gold || 0) - cost);
    p.inventory = p.inventory || {};
    p.inventory[itemId] = Math.min(999, Math.floor(Number(p.inventory[itemId]) || 0) + count);
    saveCharacter(p, true);
    socket.emit('shop:bought', {
      itemId,
      name: item.name,
      count,
      cost,
      gold: p.gold,
      inventory: Object.assign({}, p.inventory),
      serverNow: Date.now()
    });
    console.log(`[shop] ${p.nickname} — ${item.name} ${count}개 (${cost}G) · 남은 골드 ${p.gold}G`);
  });

  /* ── 아이템 사용 (필드에서) — 전투 중에는 battle:action 의 item 으로 ── */
  socket.on('item:use', (data) => {
    const p = socket.data.player;
    if (!p) return;
    if (p.inBattle) {
      socket.emit('item:error', { reason: 'in-battle' });
      return;
    }
    const itemId = data && typeof data.itemId === 'string' ? data.itemId : '';
    const item = ITEMS[itemId];
    if (!item) {
      socket.emit('item:error', { reason: 'unknown-item', itemId });
      return;
    }
    const have = Math.floor(Number(p.inventory && p.inventory[itemId]) || 0);
    if (have <= 0) {
      socket.emit('item:error', { reason: 'no-item', itemId });
      return;
    }
    if (p.hp >= p.maxHp - 0.5) {
      socket.emit('item:error', { reason: 'full-hp', itemId });
      return;
    }
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + (item.heal || 0));
    const left = have - 1;
    if (left > 0) p.inventory[itemId] = left;
    else delete p.inventory[itemId];
    saveCharacter(p, true);
    socket.emit('item:used', {
      itemId, name: item.name, heal: Math.round(p.hp - before), hp: p.hp, maxHp: p.maxHp,
      inventory: Object.assign({}, p.inventory), gold: p.gold || 0, serverNow: Date.now()
    });
    socket.emit('hp', { hp: p.hp, maxHp: p.maxHp });
    console.log(`[item] ${p.nickname} — ${item.name} 사용 · HP ${Math.round(before)} → ${Math.round(p.hp)}`);
  });

  /* ── 전투 커맨드 (때리기 / 기본 검기 / 스킬 / 아이템 / 도망가기) ── */
  socket.on('battle:action', (data) => {
    const p = socket.data.player;
    if (!p || !p.battle) return;
    if (!allowAction(socket)) return;

    const action = data && data.action;
    const allowed = ['attack', 'magic', 'skill', 'item', 'flee'];
    if (!allowed.includes(action)) {
      socket.emit('battle:error', { reason: 'bad-action' });
      return;
    }

    const now = Date.now();
    const extra = {};
    let usedItemId = '';

    /* 2026-12-01 — `스킬` 단추: 장착한 스킬 하나를 골라 씁니다 (피드백 1번). */
    if (action === 'skill') {
      const skillId = data && typeof data.skillId === 'string' ? data.skillId : '';
      if (!SKILLS[skillId]) {
        socket.emit('battle:error', { reason: 'unknown-skill', skillId });
        return;
      }
      extra.skillId = skillId;
    }

    /* 2026-12-01 — `아이템` 단추: 소지한 회복 아이템을 씁니다. */
    if (action === 'item') {
      const itemId = data && typeof data.itemId === 'string' ? data.itemId : '';
      const item = ITEMS[itemId];
      const have = Math.floor(Number(p.inventory && p.inventory[itemId]) || 0);
      if (!item) {
        socket.emit('battle:error', { reason: 'unknown-item', itemId });
        return;
      }
      if (have <= 0) {
        socket.emit('battle:error', { reason: 'no-item', itemId });
        return;
      }
      usedItemId = itemId;
      extra.item = item;
    }

    const res = battle.act(p.battle, action, now, extra);
    if (res.error) {
      if (res.error === 'skill-cooldown') {
        socket.emit('battle:error', { reason: 'skill-cooldown', cd: res.cd, skillId: res.skillId });
      } else if (res.error === 'not-equipped') {
        socket.emit('battle:error', { reason: 'not-equipped', skillId: res.skillId });
      } else {
        socket.emit('battle:error', { reason: res.error, skillId: res.skillId });
      }
      return;
    }

    /* 아이템을 실제로 썼으면 소지품에서 하나 줄이고 바로 저장합니다. */
    if (usedItemId) {
      const left = Math.max(0, Math.floor(Number(p.inventory[usedItemId]) || 0) - 1);
      if (left > 0) p.inventory[usedItemId] = left;
      else delete p.inventory[usedItemId];
      saveCharacter(p, true);
      socket.emit('inventory', { inventory: Object.assign({}, p.inventory), gold: p.gold || 0 });
    }

    for (const ev of res.events) {
      if (ev.type === 'end') finishBattle(socket, p, ev.result, now);
      else socket.emit('battle:event', ev);
    }
    if (p.battle) socket.emit('battle:state', battle.snapshot(p.battle));
  });

  /* 테스트 전용(환경변수 BATTLE_TEST=1 일 때만): HP·게이지·몬스터 HP를 직접 맞춰
   * 쓰러짐·승리 같은 경로를 실제 서버 흐름으로 확인하기 위한 창구입니다. */
  if (process.env.BATTLE_TEST === '1') {
    socket.on('battle:debug', (data) => {
      const p = socket.data.player;
      if (!p || !p.battle) return;
      if (data && Number.isFinite(data.hp)) p.battle.hp = clamp(Math.round(data.hp), 1, p.battle.maxHp);
      if (data && Number.isFinite(data.gauge)) p.battle.playerGauge = clamp(data.gauge, 0, 1);
      if (data && Number.isFinite(data.monsterHp)) {
        p.battle.monsterHp = clamp(Math.round(data.monsterHp), 1, p.battle.monsterMaxHp);
      }
      /* 2026-12-01 — 마을 몬스터가 1~2대 컷으로 약해져(피드백 9번) 여러 턴이 이어지는
       * 흐름(쿨다운·화상 틱)을 검증할 수 없습니다. 검증용으로 최대 HP를 늘려 잡습니다. */
      if (data && Number.isFinite(data.monsterMaxHp)) {
        const max = clamp(Math.round(data.monsterMaxHp), 1, 99999);
        p.battle.monsterMaxHp = max;
        p.battle.monsterHp = max;
      }
      socket.emit('battle:state', battle.snapshot(p.battle));
    });
  }

  socket.on('disconnect', () => {
    const p = players.get(socket.id);
    if (!p) return;
    p.battle = null;
    saveCharacter(p, true);              // Step 4 — 나가기 전 마지막 상태 저장
    players.delete(socket.id);
    socket.broadcast.to(roomOf(p.mapId)).emit('playerLeft', { id: p.id, nickname: p.nickname });
    console.log(`[left] ${p.nickname} (${socket.id}) · ${p.mapId} · 현재 ${players.size}명`);
  });
});

/* ─────────────────────── 주기 처리 (게이지·재생·부활) ─────────────────────── */

function tickLoop() {
  const now = Date.now();

  for (const p of players.values()) {
    const socket = io.sockets.sockets.get(p.id);

    if (p.battle) {
      const events = battle.tick(p.battle, now);
      if (socket) {
        for (const ev of events) {
          if (ev.type === 'end') finishBattle(socket, p, ev.result, now);
          else socket.emit('battle:event', ev);
        }
        if (p.battle) socket.emit('battle:state', battle.snapshot(p.battle));
      }
      continue;
    }

    // 필드에서는 천천히 HP 회복
    const dtSec = Math.max(0, Math.min((now - (p.lastRegenAt || now)) / 1000, 2));
    p.lastRegenAt = now;
    if (p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + BATTLE.fieldRegenPerSec * dtSec);
      store.updateCharacter(p.characterId, { hp: p.hp });   // Step 4 — 회복도 저장(1초마다 모아 기록)
      if (socket && now - p.lastHpSent > 1000) {
        p.lastHpSent = now;
        socket.emit('hp', { hp: Math.floor(p.hp), maxHp: p.maxHp });
      }
    }
  }

  let changedMaps = new Set();
  for (const [mapId, mapClouds] of cloudsByMap) {
    for (const c of mapClouds.values()) {
      if (!c.alive && c.respawnAt && now >= c.respawnAt) {
        c.alive = true;
        c.respawnAt = 0;
        changedMaps.add(mapId);
      }
    }
  }
  for (const mapId of changedMaps) {
    broadcastClouds(mapId);
    console.log('[cloud] ' + (REGIONS[mapId] ? REGIONS[mapId].name : mapId) + '의 몬스터 구름이 다시 나타났습니다.');
  }
}

/* ─────────────────────── 실행 ─────────────────────── */

let ticker = null;
let sessionSweeper = null;

function start(port) {
  return new Promise((resolve) => {
    server.listen(port, () => {
      const addr = server.address();
      console.log(`검술 아카데미 온라인 서버 — ` + MAP_IDS.map((k) => REGIONS[k].name).join(' / '));
      console.log(`http://localhost:${addr.port}`);
      console.log(`[store] ${store.kind} · ${store.kind === 'file' ? STORE_FILE : '메모리'} · 계정 ${store.size()}개 · 캐릭터 ${store.characterCount()}개`);
      if (!ticker) ticker = setInterval(tickLoop, BATTLE.tickMs);
      if (!sessionSweeper) {
        sessionSweeper = setInterval(() => {
          if (store.purgeExpiredSessions()) store.flush();
        }, 60 * 60 * 1000);
        if (sessionSweeper.unref) sessionSweeper.unref();
      }
      resolve(addr);
    });
  });
}

/* Step 4 — 종료할 때 지금 상태를 저장하고 나갑니다.
 * (Ctrl+C·서버 재시작·호스팅 종료에서 마지막 위치와 HP를 잃지 않게) */
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} — 접속자 ${players.size}명 상태를 저장하고 종료합니다.`);
  try {
    saveEveryone();
  } catch (e) {
    console.error('[server] 저장 중 오류:', e && e.message ? e.message : e);
  }
  try {
    store.close();
  } catch (_) { /* ignore */ }
  try {
    io.close();
  } catch (_) { /* ignore */ }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

if (require.main === module) {
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  start(PORT);
}

module.exports = { app, server, io, players, clouds, cloudsByMap, store, start, shutdown, enterMap };
