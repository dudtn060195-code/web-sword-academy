'use strict';

/* ------------------------------------------------------------------
 * 계정 저장소 — 공통 뼈대 (Step 4.5)
 *
 * Step 4의 플레이어 저장소 위에 '계정' 계층을 얹었습니다.
 *   계정(account)  아이디 · scrypt 비밀번호 해시 · salt · 생성 시각
 *   세션(session)  로그인 토큰의 SHA-256 해시(원문은 저장하지 않음) · 만료 시각
 *   캐릭터(character)  계정에 속한 플레이어 — 이름 · 성별 · 오러 · 위치 · HP · 전적
 *                     + Step 5: 레벨(level) · 경험치(exp) · 마지막 지역(mapId)
 *
 * 저장소 인터페이스 (하위 클래스가 load/write만 채우면 됩니다)
 *   load()   → { accounts: {id: {...}}, characters: {id: {...}}, sessions: {hash: {...}} }
 *   write(doc) 지금 메모리의 전체 문서를 기록
 *   공통: init() · flush() · close() · snapshot()
 *
 * 계정
 *   createAccount({ username, displayName, passHash, salt }) → account
 *   getAccount(id) / getAccountByUsername(username) / updateAccount(id, patch)
 * 세션
 *   createSession(tokenHash, { accountId, expiresAt, now }) / getSession(hash) / deleteSession(hash)
 *   deleteSessionsForAccount(accountId) / purgeExpiredSessions(now)
 * 캐릭터
 *   listCharacters(accountId) / countCharacters(accountId) / getCharacter(id)
 *   createCharacter(accountId, seed) / updateCharacter(id, patch) / deleteCharacter(id)
 *
 * 나중에 Supabase/PostgreSQL을 붙일 때는 이 클래스를 상속해 load/write만 구현하고
 * index.js의 createStore에 kind를 하나 더 추가하면 서버 코드는 그대로 둘 수 있습니다.
 * ------------------------------------------------------------------ */

const DOC_VERSION = 3;
const MAX_CHARACTERS = 3;          // 계정당 캐릭터 수 (영무 님 지시, 2026-11-26)
const MAX_CHAR_NAME = 8;
const MIN_CHAR_NAME = 2;
const DEFAULT_MAX_HP = 60;
const GENDERS = ['female', 'male'];
/* Step 5 — 레벨·경험치·맵 기본값 (서버가 options.level / options.maps로 실제 값을 넣어 줍니다) */
const DEFAULT_LEVEL = { maxLevel: 30, hpPerLevel: 8 };
const DEFAULT_MAPS = ['village', 'plains', 'academy', 'forest'];

const CHARACTER_KEYS = [
  'name', 'gender', 'element', 'x', 'y', 'facing', 'hp', 'maxHp', 'stats',
  'level', 'exp', 'mapId', 'lastSeenAt', 'quests', 'story',
  /* 2026-12-01 — 상점·아이템·스킬 15칸 (피드백 1·5번) */
  'gold', 'inventory', 'skills'
];
const ACCOUNT_KEYS = ['displayName', 'lastLoginAt'];
const STAT_KEYS = ['battles', 'wins', 'flees', 'falls'];

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function clone(value) {
  return value == null ? null : JSON.parse(JSON.stringify(value));
}

function pick(source, keys) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(source, k)) out[k] = source[k];
  }
  return out;
}

/** 캐릭터 이름 — 서버(cleanCharacterName)와 같은 규칙으로 정리합니다. */
function normalizeCharacterName(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAR_NAME);
}

/** 아이디 — 소문자 영문/숫자 4~12자만 남깁니다. */
function countCodeUnits(text) {
  return Array.from(String(text || '')).length;
}

/**
 * Step 6 — 퀘스트 장부. 저장소는 모양만 지키고(어느 퀘스트인지는 서버가 압니다)
 *   { active: { id: { progress, acceptedAt } }, done: { id: { at } } }
 * 캐릭터가 지워지거나 오래된 파일을 만나도 여기서 버티도록 정리합니다.
 */
const QUEST_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_QUESTS = 60;

/**
 * Step 7 — 스토리 장면 장부 (모양만 지킵니다)
 *   { active: { 's1': { goals: [0], acceptedAt } }, done: { 's1': { at } } }
 * goals는 장면 목표별 진행 수입니다. 장면 내용은 서버(lib/story-engine.js)가 압니다.
 */
function normalizeStory(raw) {
  const out = { active: {}, done: {} };
  const src = raw && typeof raw === 'object' ? raw : {};
  const active = src.active && typeof src.active === 'object' ? src.active : {};
  const done = src.done && typeof src.done === 'object' ? src.done : {};

  let n = 0;
  for (const [id, entry] of Object.entries(done)) {
    if (n >= MAX_QUESTS) break;
    if (!QUEST_ID_RE.test(id)) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    out.done[id] = { at: count(e.at) };
    n += 1;
  }
  n = 0;
  for (const [id, entry] of Object.entries(active)) {
    if (n >= MAX_QUESTS) break;
    if (!QUEST_ID_RE.test(id) || out.done[id]) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    const goals = Array.isArray(e.goals) ? e.goals.slice(0, 12).map((v) => count(v)) : [];
    out.active[id] = { goals, acceptedAt: count(e.acceptedAt) };
    n += 1;
  }
  return out;
}

function normalizeQuests(raw) {
  const out = { active: {}, done: {} };
  const src = raw && typeof raw === 'object' ? raw : {};
  const active = src.active && typeof src.active === 'object' ? src.active : {};
  const done = src.done && typeof src.done === 'object' ? src.done : {};

  let n = 0;
  for (const [id, entry] of Object.entries(done)) {
    if (n >= MAX_QUESTS) break;
    if (!QUEST_ID_RE.test(id)) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    out.done[id] = { at: count(e.at) };
    n += 1;
  }
  n = 0;
  for (const [id, entry] of Object.entries(active)) {
    if (n >= MAX_QUESTS) break;
    if (!QUEST_ID_RE.test(id) || out.done[id]) continue;
    const e = entry && typeof entry === 'object' ? entry : {};
    out.active[id] = { progress: count(e.progress), acceptedAt: count(e.acceptedAt) };
    n += 1;
  }
  return out;
}

/* ── 2026-12-01 — 골드 · 소지품 · 장착 스킬 ──
 * 모양만 지킵니다(아이템·스킬 이름이 실제로 있는지는 서버가 압니다).
 *   inventory  { 'potion-s': 3, bread: 1 }   최대 24칸
 *   skills     ['fire-basic', 'common-guard'] 장착 스킬 최대 15칸
 */
const ITEM_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const SKILL_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_ITEM_KINDS = 24;
const MAX_EQUIPPED_SKILLS = 15;
const MAX_GOLD = 999999999;

function normalizeInventory(raw) {
  const out = {};
  const src = raw && typeof raw === 'object' ? raw : {};
  let n = 0;
  for (const [id, value] of Object.entries(src)) {
    if (n >= MAX_ITEM_KINDS) break;
    if (!ITEM_ID_RE.test(id)) continue;
    const c = Math.min(999, count(value));
    if (c <= 0) continue;
    out[id] = c;
    n += 1;
  }
  return out;
}

function normalizeSkillList(raw) {
  const out = [];
  for (const id of (Array.isArray(raw) ? raw : [])) {
    if (out.length >= MAX_EQUIPPED_SKILLS) break;
    if (typeof id !== 'string' || !SKILL_ID_RE.test(id)) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function normalizeCharacter(id, raw, now, options) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const world = (options && options.world) || { w: 40, h: 40 };
  const lvCfg = (options && options.level) || DEFAULT_LEVEL;
  const maxLevel = Math.max(1, Math.floor(num(lvCfg.maxLevel, DEFAULT_LEVEL.maxLevel)));
  const hpPerLevel = Math.max(0, Math.floor(num(lvCfg.hpPerLevel, DEFAULT_LEVEL.hpPerLevel)));
  const maps = (options && Array.isArray(options.maps) && options.maps.length) ? options.maps : DEFAULT_MAPS;

  // Step 5 — 레벼은 저장된 값을 믿되 1~만래 범위로 정리하고,
  // 최대 HP는 항상 레벨에서 계산합니다(레벨과 HP가 어긎나는 일이 없게).
  const level = clamp(Math.floor(num(o.level, 1)), 1, maxLevel);
  const baseHp = Math.max(1, num((options && options.maxHp) || DEFAULT_MAX_HP, DEFAULT_MAX_HP));
  const maxHp = clamp(baseHp + (level - 1) * hpPerLevel, 1, 9999);
  const hp = clamp(num(o.hp, maxHp), 1, maxHp);
  const exp = Math.max(0, Math.floor(num(o.exp, 0)));
  const mapId = maps.includes(o.mapId) ? o.mapId : maps[0];
  const stats = o.stats && typeof o.stats === 'object' ? o.stats : {};
  const createdAt = num(o.createdAt, now);
  const name = normalizeCharacterName(o.name);

  return {
    v: DOC_VERSION,
    id,
    accountId: typeof o.accountId === 'string' ? o.accountId : '',
    name: name || '이름없음',
    gender: GENDERS.includes(o.gender) ? o.gender : 'male',
    element: typeof o.element === 'string' && o.element ? o.element : null,
    x: clamp(num(o.x, world.w / 2), 0.3, Math.max(0.3, world.w - 0.3)),
    y: clamp(num(o.y, world.h / 2), 0.3, Math.max(0.3, world.h - 0.3)),
    facing: o.facing === -1 ? -1 : 1,
    level,
    exp,
    mapId,
    hp,
    maxHp,
    quests: normalizeQuests(o.quests),
    story: normalizeStory(o.story),
    gold: clamp(Math.floor(num(o.gold, 0)), 0, MAX_GOLD),
    inventory: normalizeInventory(o.inventory),
    skills: normalizeSkillList(o.skills),
    stats: {
      battles: count(stats.battles),
      wins: count(stats.wins),
      flees: count(stats.flees),
      falls: count(stats.falls)
    },
    createdAt,
    updatedAt: num(o.updatedAt, now),
    lastSeenAt: num(o.lastSeenAt, createdAt)
  };
}

function normalizeAccount(id, raw, now) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    v: DOC_VERSION,
    id,
    username: String(o.username || '').toLowerCase(),
    displayName: typeof o.displayName === 'string' && o.displayName ? o.displayName : String(o.username || ''),
    passHash: String(o.passHash || ''),
    salt: String(o.salt || ''),
    createdAt: num(o.createdAt, now),
    updatedAt: num(o.updatedAt, now),
    lastLoginAt: num(o.lastLoginAt, 0)
  };
}

function normalizeSession(hash, raw, now) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    hash,
    accountId: String(o.accountId || ''),
    createdAt: num(o.createdAt, now),
    lastUsedAt: num(o.lastUsedAt, now),
    expiresAt: num(o.expiresAt, 0)
  };
}

class AccountStore {
  constructor(options = {}) {
    this.kind = 'base';
    this.options = {
      world: options.world || { w: 40, h: 40 },
      maxHp: options.maxHp || DEFAULT_MAX_HP,
      level: options.level || DEFAULT_LEVEL,
      maps: Array.isArray(options.maps) && options.maps.length ? options.maps : DEFAULT_MAPS
    };
    this.flushMs = Number.isFinite(options.flushMs) ? options.flushMs : 1000;
    this.autoFlush = options.autoFlush !== false;
    this.maxCharacters = Number.isFinite(options.maxCharacters) ? options.maxCharacters : MAX_CHARACTERS;

    this.accounts = new Map();       // id -> account
    this.characters = new Map();     // id -> character
    this.sessions = new Map();       // sha256(token) -> session
    this.byUsername = new Map();     // username -> account id
    this.dirty = false;
    this.timer = null;
    this.counters = { writes: 0, errors: 0, lastWriteAt: 0 };
  }

  /* ── 하위 클래스가 채우는 부분 ── */

  load() {
    return { accounts: {}, characters: {}, sessions: {} };
  }

  write() {
    throw new Error(this.kind + ' 저장소에 write()가 없습니다.');
  }

  /* ── 열기 / 닫기 ── */

  init() {
    const doc = this.load() || {};
    const now = Date.now();

    const accounts = doc.accounts && typeof doc.accounts === 'object' ? doc.accounts : {};
    for (const [rawId, raw] of Object.entries(accounts)) {
      const id = typeof rawId === 'string' && rawId ? rawId : '';
      if (!id) continue;
      const account = normalizeAccount(id, raw, now);
      if (!account.username) continue;
      this.accounts.set(id, account);
      this.byUsername.set(account.username, id);
    }

    const characters = doc.characters && typeof doc.characters === 'object' ? doc.characters : {};
    let orphans = 0;
    for (const [rawId, raw] of Object.entries(characters)) {
      const id = typeof rawId === 'string' && rawId ? rawId : '';
      if (!id) continue;
      const ch = normalizeCharacter(id, raw, now, this.options);
      if (!ch.accountId || !this.accounts.has(ch.accountId)) { orphans += 1; continue; }
      this.characters.set(id, ch);
    }

    const sessions = doc.sessions && typeof doc.sessions === 'object' ? doc.sessions : {};
    for (const [hash, raw] of Object.entries(sessions)) {
      const s = normalizeSession(hash, raw, now);
      if (!s.accountId || !this.accounts.has(s.accountId)) continue;
      if (s.expiresAt && s.expiresAt <= now) continue;
      this.sessions.set(hash, s);
    }

    if (orphans) {
      console.warn('[store] 주인 없는 캐릭터 ' + orphans + '개를 건너뛰었습니다.');
    }
    this.startAutoFlush();
    return this;
  }

  startAutoFlush() {
    if (!this.autoFlush || this.flushMs <= 0 || this.timer) return;
    this.timer = setInterval(() => this.flush(), this.flushMs);
    if (this.timer.unref) this.timer.unref();
  }

  /* ── 계정 ── */

  createAccount(seed) {
    const id = String((seed && seed.id) || '');
    if (!id) throw new Error('계정 id가 필요합니다.');
    if (this.accounts.has(id)) throw new Error('이미 있는 계정 id입니다: ' + id);
    const username = String((seed && seed.username) || '').toLowerCase();
    if (!username) throw new Error('아이디가 필요합니다.');
    if (this.byUsername.has(username)) {
      const e = new Error('이미 사용 중인 아이디입니다.');
      e.code = 'username-taken';
      throw e;
    }
    const now = Date.now();
    const account = normalizeAccount(id, Object.assign({}, seed, {
      username,
      createdAt: now,
      updatedAt: now
    }), now);
    this.accounts.set(id, account);
    this.byUsername.set(username, id);
    this.dirty = true;
    return clone(account);
  }

  getAccount(id) {
    return clone(this.accounts.get(String(id || '')) || null);
  }

  getAccountByUsername(username) {
    const key = String(username || '').toLowerCase();
    const id = this.byUsername.get(key);
    return id ? clone(this.accounts.get(id) || null) : null;
  }

  hasUsername(username) {
    return this.byUsername.has(String(username || '').toLowerCase());
  }

  updateAccount(id, patch) {
    const cur = this.accounts.get(String(id || ''));
    if (!cur) return null;
    const next = normalizeAccount(cur.id, Object.assign({}, cur, pick(patch, ACCOUNT_KEYS)), Date.now());
    next.createdAt = cur.createdAt;
    next.updatedAt = Date.now();
    this.accounts.set(cur.id, next);
    this.dirty = true;
    return clone(next);
  }

  /** 아이디·비밀번호 해시는 바꾸지 않고 마지막 로그인 시각만 갱신합니다. */
  touchLogin(id, now) {
    return this.updateAccount(id, { lastLoginAt: now || Date.now() });
  }

  /* ── 세션 ── */

  createSession(tokenHash, seed) {
    const hash = String(tokenHash || '');
    if (!hash) throw new Error('세션 해시가 필요합니다.');
    const now = Date.now();
    const session = normalizeSession(hash, Object.assign({}, seed, {
      createdAt: now,
      lastUsedAt: now,
      expiresAt: Number(seed && seed.expiresAt) || now + 30 * 24 * 60 * 60 * 1000
    }), now);
    this.sessions.set(hash, session);
    this.dirty = true;
    return clone(session);
  }

  /** 유효한 세션이면 세션, 아니면 null (만료된 것은 이때 지웁니다). */
  getSession(tokenHash) {
    const hash = String(tokenHash || '');
    const s = this.sessions.get(hash);
    if (!s) return null;
    const now = Date.now();
    if (s.expiresAt && s.expiresAt <= now) {
      this.sessions.delete(hash);
      this.dirty = true;
      return null;
    }
    return clone(s);
  }

  touchSession(tokenHash, now) {
    const s = this.sessions.get(String(tokenHash || ''));
    if (!s) return;
    s.lastUsedAt = now || Date.now();
    this.dirty = true;
  }

  deleteSession(tokenHash) {
    const hash = String(tokenHash || '');
    const had = this.sessions.delete(hash);
    if (had) this.dirty = true;
    return had;
  }

  deleteSessionsForAccount(accountId) {
    let removed = 0;
    for (const [hash, s] of this.sessions) {
      if (s.accountId === accountId) {
        this.sessions.delete(hash);
        removed += 1;
      }
    }
    if (removed) this.dirty = true;
    return removed;
  }

  purgeExpiredSessions(now) {
    const t = now || Date.now();
    let removed = 0;
    for (const [hash, s] of this.sessions) {
      if (!s.expiresAt || s.expiresAt <= t) {
        this.sessions.delete(hash);
        removed += 1;
      }
    }
    if (removed) this.dirty = true;
    return removed;
  }

  /* ── 캐릭터 ── */

  listCharacters(accountId) {
    const out = [];
    for (const ch of this.characters.values()) {
      if (ch.accountId === accountId) out.push(clone(ch));
    }
    out.sort((a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id)));
    return out;
  }

  countCharacters(accountId) {
    let n = 0;
    for (const ch of this.characters.values()) if (ch.accountId === accountId) n += 1;
    return n;
  }

  getCharacter(id) {
    return clone(this.characters.get(String(id || '')) || null);
  }

  createCharacter(accountId, seed) {
    if (!this.accounts.has(String(accountId || ''))) {
      const e = new Error('계정을 찾을 수 없습니다.');
      e.code = 'no-account';
      throw e;
    }
    if (this.countCharacters(accountId) >= this.maxCharacters) {
      const e = new Error('캐릭터는 ' + this.maxCharacters + '개까지 만들 수 있습니다.');
      e.code = 'character-limit';
      throw e;
    }
    const id = String((seed && seed.id) || '');
    if (!id) throw new Error('캐릭터 id가 필요합니다.');
    const now = Date.now();
    const character = normalizeCharacter(id, Object.assign({}, seed, {
      accountId,
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now
    }), now, this.options);
    character.accountId = accountId;
    this.characters.set(id, character);
    this.dirty = true;
    return clone(character);
  }

  updateCharacter(id, patch) {
    const cur = this.characters.get(String(id || ''));
    if (!cur) return null;
    const now = Date.now();
    const next = normalizeCharacter(cur.id, Object.assign({}, cur, pick(patch, CHARACTER_KEYS)), now, this.options);
    next.accountId = cur.accountId;
    next.createdAt = cur.createdAt;
    next.updatedAt = now;
    this.characters.set(cur.id, next);
    this.dirty = true;
    return clone(next);
  }

  deleteCharacter(id) {
    const key = String(id || '');
    const ch = this.characters.get(key);
    if (!ch) return null;
    this.characters.delete(key);
    this.dirty = true;
    return clone(ch);
  }

  /* ── 저장 ── */

  snapshot() {
    const accounts = {};
    for (const [id, a] of this.accounts) accounts[id] = clone(a);
    const characters = {};
    for (const [id, c] of this.characters) characters[id] = clone(c);
    const sessions = {};
    for (const [hash, s] of this.sessions) sessions[hash] = clone(s);
    return { version: DOC_VERSION, savedAt: Date.now(), accounts, characters, sessions };
  }

  size() {
    return this.accounts.size;
  }

  characterCount() {
    return this.characters.size;
  }

  sessionCount() {
    return this.sessions.size;
  }

  /** 변경분을 저장소에 기록. 쓸 것이 있었으면 true */
  flush() {
    if (!this.dirty) return false;
    try {
      this.write();
      this.dirty = false;
      this.counters.writes += 1;
      this.counters.lastWriteAt = Date.now();
      return true;
    } catch (e) {
      this.counters.errors += 1;
      console.error('[store] 저장 실패:', e && e.message ? e.message : e);
      return false;
    }
  }

  close() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.flush();
  }
}

module.exports = {
  AccountStore,
  normalizeAccount,
  normalizeCharacter,
  normalizeCharacterName,
  normalizeQuests,
  normalizeStory,
  countCodeUnits,
  DOC_VERSION,
  DEFAULT_MAX_HP,
  DEFAULT_LEVEL,
  DEFAULT_MAPS,
  MAX_CHARACTERS,
  MAX_CHAR_NAME,
  MIN_CHAR_NAME,
  GENDERS
};
