'use strict';

/* ------------------------------------------------------------------
 * 저장소 팩토리 (Step 4.5 — 계정·캐릭터)
 *
 * 서버는 이 파일의 createStore()만 봅니다. 저장 방식이 바뀌어도
 * (로컬 파일 → Supabase/PostgreSQL) server.js는 고치지 않아도 됩니다.
 *
 * 예)
 *   const store = createStore({ kind: 'file', file: 'data/game.json', world, maxHp });
 *   const acc = store.createAccount({ id, username, passHash, salt });
 *   store.createCharacter(acc.id, { id, name: '리아', gender: 'female', x: 20, y: 22 });
 *   store.updateCharacter(id, { element: 'fire' });
 *   store.flush();                                    // 즉시 디스크 기록
 *
 * 종류
 *   file    로컬 JSON 파일 (기본값, data/game.json)
 *   memory  프로세스 메모리 (테스트·디스크 없는 환경)
 *
 * 새 저장소(예: Supabase)를 붙이는 법
 *   1) lib/store/base.js의 AccountStore를 상속하고 load()/write()만 구현
 *   2) 이 파일의 createStore()에 kind를 하나 추가
 *   3) 서버 환경변수 STORE_KIND=supabase (필요한 키는 process.env로)
 * ------------------------------------------------------------------ */

const path = require('path');
const FileAccountStore = require('./file-store.js');
const MemoryAccountStore = require('./memory-store.js');
const base = require('./base.js');

function createStore(options = {}) {
  const kind = String(options.kind || 'file').toLowerCase();

  if (kind === 'file') {
    const file = options.file
      ? path.resolve(options.file)
      : path.join(process.cwd(), 'data', 'game.json');
    return new FileAccountStore(Object.assign({}, options, { file })).init();
  }

  if (kind === 'memory') {
    return new MemoryAccountStore(options).init();
  }

  throw new Error('알 수 없는 저장소 종류입니다: ' + kind + ' (file | memory)');
}

module.exports = {
  createStore,
  FileAccountStore,
  MemoryAccountStore,
  AccountStore: base.AccountStore,
  normalizeCharacter: base.normalizeCharacter,
  normalizeCharacterName: base.normalizeCharacterName,
  countCodeUnits: base.countCodeUnits,
  DOC_VERSION: base.DOC_VERSION,
  DEFAULT_LEVEL: base.DEFAULT_LEVEL,
  DEFAULT_MAPS: base.DEFAULT_MAPS,
  MAX_CHARACTERS: base.MAX_CHARACTERS,
  MAX_CHAR_NAME: base.MAX_CHAR_NAME,
  MIN_CHAR_NAME: base.MIN_CHAR_NAME,
  GENDERS: base.GENDERS
};
