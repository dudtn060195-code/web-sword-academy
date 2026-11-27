'use strict';

/* ------------------------------------------------------------------
 * 메모리 저장소 — 테스트·임시 실행용
 * 파일을 만들지 않고 프로세스가 살아 있는 동안만 기억합니다.
 * STORE_KIND=memory 로 서버를 띄우면 디스크를 전혀 건드리지 않습니다.
 * ------------------------------------------------------------------ */

const { AccountStore } = require('./base.js');

class MemoryAccountStore extends AccountStore {
  constructor(options = {}) {
    super(options);
    this.kind = 'memory';
  }

  load() {
    return null;
  }

  write() {
    // 메모리에만 있으므로 할 일이 없습니다.
    this.lastSavedAt = Date.now();
  }
}

module.exports = MemoryAccountStore;
