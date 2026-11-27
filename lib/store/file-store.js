'use strict';

/* ------------------------------------------------------------------
 * 파일 저장소 — data/game.json (기본값)
 *
 * · 외부 DB 서버·API 키 없이 바로 동작합니다.
 * · 저장은 '임시 파일에 쓰고 이름 바꾸기'로 합니다. 쓰는 도중 서버가 죽어도
 *   기존 파일이 반쯤 망가진 채로 남지 않습니다(원자적 교체).
 * · 파일이 깨져 있으면 .corrupt-<시각>으로 옮겨 두고 빈 저장소로 시작합니다.
 * · 이동 좌표는 메모리에 계속 반영하고, 디스크에는 flushMs(기본 1초)마다
 *   그리고 가입·로그인·캐릭터 생성/삭제·전직·전투 종료·접속 종료 때 바로 기록합니다.
 *
 * 파일 모양 (version 2 — 계정·캐릭터·세션)
 *   {
 *     "version": 2, "savedAt": 1764...,
 *     "accounts":   { "acc_x": { id, username, passHash, salt, ... } },
 *     "characters": { "chr_x": { id, accountId, name, gender, element, x, y, hp, stats, ... } },
 *     "sessions":   { "<sha256 토큰>": { accountId, createdAt, expiresAt } }
 *   }
 *   — 비밀번호는 scrypt 해시, 세션 토큰은 해시만 저장합니다(원문 없음).
 * ------------------------------------------------------------------ */

const fs = require('fs');
const path = require('path');
const { AccountStore, DOC_VERSION } = require('./base.js');

class FileAccountStore extends AccountStore {
  constructor(options = {}) {
    super(options);
    this.kind = 'file';
    this.file = options.file || path.join(process.cwd(), 'data', 'game.json');
    this.dir = path.dirname(this.file);
    this.lastSavedAt = 0;
  }

  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return null;               // 첫 실행 — 빈 저장소로 시작
      console.error('[store] 파일을 읽지 못했습니다:', e.message);
      return null;
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      this.quarantine('JSON 형식이 아닙니다 — ' + e.message);
      return null;
    }

    if (!data || typeof data !== 'object') {
      this.quarantine('문서 모양이 아닙니다');
      return null;
    }

    // Step 4의 옛 파일({players:{...}})은 계정이 없으므로 옮겨 두고 비웁니다.
    if (!data.accounts && data.players) {
      this.quarantine('Step 4 닉네임 저장 파일 — 계정 체계로 이전');
      return null;
    }

    const accounts = data.accounts && typeof data.accounts === 'object' ? data.accounts : {};
    const characters = data.characters && typeof data.characters === 'object' ? data.characters : {};
    const sessions = data.sessions && typeof data.sessions === 'object' ? data.sessions : {};
    console.log(`[store] ${this.file} — 계정 ${Object.keys(accounts).length}개 · 캐릭터 ${Object.keys(characters).length}개를 불러왔습니다.`);
    return { accounts, characters, sessions };
  }

  /** 깨진 파일은 지우지 않고 옆으로 치워 둡니다 (사용자가 되살릴 수 있게). */
  quarantine(reason) {
    const backup = this.file + '.corrupt-' + Date.now();
    try {
      fs.renameSync(this.file, backup);
      console.error(`[store] 저장 파일을 옮겨 두었습니다(${reason}). ${backup} · 빈 저장소로 시작합니다.`);
    } catch (e) {
      console.error('[store] 기존 파일을 옮기지 못했습니다:', e.message);
    }
  }

  write() {
    fs.mkdirSync(this.dir, { recursive: true });
    const payload = this.snapshot();
    payload.version = DOC_VERSION;

    const tmp = this.file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    this.lastSavedAt = payload.savedAt;
  }
}

module.exports = FileAccountStore;
