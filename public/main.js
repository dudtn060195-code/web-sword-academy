'use strict';

/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — 2단계: 전투 화면 뼈대
 * 필드(초보자의 마을) 위에 몬스터 구름이 떠다니고, 닿으면 전투 화면으로 전환됩니다.
 * 전투 판정(데미지·HP·게이지)은 전부 서버가 정하고, 여기서는 그리기만 합니다.
 * ------------------------------------------------------------------ */

(function () {
  const B = BATTLE;
  const DEFAULT_MAP = DEFAULT_REGION_KEY;
  const mapIds = (typeof MAP_IDS !== 'undefined' && MAP_IDS) ? MAP_IDS : Object.keys(REGIONS);

  /* ───────── Step 8b — 사운드 ─────────
   * audio.js가 만든 window.SAudio를 씁니다. AudioContext가 없거나 막힌
   * 환경(headless 브라우저 등)에서는 조용한 빈 객체로 대신해, 게임이
   * 소리 때문에 멈추지 않게 합니다.
   */
  const AU = window.SAudio || {
    get: () => true, set: () => {}, toggle: () => false,
    sfx: () => false, bgm: () => null, unlock: () => false,
    supported: () => false, status: () => ({ bgm: true, sfx: true, fx: true, ctx: 'none' })
  };

  /** 타격 이펙트(피십 플래시·화면 흔들림)가 켜져 있나 */
  const fxOn = () => !!AU.get('fx');
  /** 효과음 한 방 — 실패해도 게임에 영향이 없습니다. */
  const sfx = (name, arg) => { try { AU.sfx(name, arg); } catch (_) { /* 무시 */ } };
  /** BGM 전환 — 'field' | 'battle' | null */
  const bgm = (kind) => { try { AU.bgm(kind); } catch (_) { /* 무시 */ } };

  /** 지역 이름 뒤에 붙는 조사 '로' / '으로' (마을로 · 평원으로) */
  function withRo(word) {
    const w = String(word || '');
    if (!w) return w;
    const c = w.charCodeAt(w.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return w + '로';
    const jong = (c - 0xac00) % 28;
    return w + (jong === 0 || jong === 8 ? '로' : '으로');
  }

  /** 지역 이름 (HUD·로그) */
  /* 2026-11-28 — 몬스터 강함 단계(1~4) — 안개 색이 이 값으로 갈립니다. */
  function cloudTier(def) {
    if (typeof cloudTierOf === 'function') return cloudTierOf(def);
    return 1;
  }

  function regionNameOf(mapId) {
    const r = REGIONS[mapId] || REGIONS[DEFAULT_MAP];
    return r.name;
  }

  /* 2026-11-28 — 인물 깊이를 배경과 같은 발밑 Y 기준으로 되돌립니다.
   * (앞서 인물을 최상단 레이어에 고정했더니 건물 뒤로 가도 인물이 지붕 위로 보였습니다.)
   * 배경 그림(건물·나무·울타리·분수·성벽)도 모두 발밑/아랫변 화면 Y를 깊이로 쓰므로,
   * 인물만 같은 자(Y)에 세우면 건물 앞에서는 앞에, 뒤에서는 뒤에 자연스럽게 가려집니다. */
  const playerDepth = (screenY) => screenY;

  /* ───────── 캐릭터 일러스트 ─────────
   * 2026-11-28 — 남/여 검사 일러스트(투명 PNG)를 캐릭터 선택 카드와
   * 체력바 HUD 원형 초상화에 씁니다. 맵 위를 걷는 도트 캐릭터는 그대로입니다.
   */
  const HERO_ART = {
    male: 'assets/hero/select-male.png',
    female: 'assets/hero/select-female.png'
  };
  const HERO_FACE = {
    male: 'assets/hero/face-male.png',
    female: 'assets/hero/face-female.png'
  };
  const genderKey = (g) => (g === 'female' ? 'female' : 'male');

  const el = {
    start: document.getElementById('start'),
    /* 2026-11-27 — 타이틀 화면: 일러스트 위 실제 메뉴 */
    titleLogin: document.getElementById('title-login'),
    titleLoginBadge: document.getElementById('title-login-badge'),
    titleLoginSub: document.getElementById('title-login-sub'),
    titleSettings: document.getElementById('title-settings'),
    titleHelp: document.getElementById('title-help'),
    titleBack: document.getElementById('title-back'),
    titleCard: document.getElementById('title-card'),
    titleCardKicker: document.getElementById('title-card-kicker'),
    titleCardName: document.getElementById('title-card-name'),
    titleCardSub: document.getElementById('title-card-sub'),
    titleAccount: document.getElementById('title-account'),
    authVeil: document.getElementById('auth-veil'),
    sheetHelp: document.getElementById('sheet-help'),
    sheetSettingsActions: document.getElementById('sheet-settings-actions'),
    loginForm: document.getElementById('login-form'),
    signupForm: document.getElementById('signup-form'),
    loginId: document.getElementById('login-id'),
    loginPw: document.getElementById('login-pw'),
    signupId: document.getElementById('signup-id'),
    signupPw: document.getElementById('signup-pw'),
    signupPw2: document.getElementById('signup-pw2'),
    loginBtn: document.getElementById('login-btn'),
    signupBtn: document.getElementById('signup-btn'),
    toSignup: document.getElementById('to-signup'),
    toLogin: document.getElementById('to-login'),
    /* 2026-11-29 — 개발자 모드 · 배치 편집 */
    toDev: document.getElementById('to-dev'),
    devForm: document.getElementById('dev-form'),
    devCode: document.getElementById('dev-code'),
    devGo: document.getElementById('dev-go'),
    devCancel: document.getElementById('dev-cancel'),
    edToggle: document.getElementById('ed-toggle'),
    edPanel: document.getElementById('ed-panel'),
    edPalette: document.getElementById('ed-palette'),
    edClose: document.getElementById('ed-close'),
    edAdd: document.getElementById('ed-add'),
    edDel: document.getElementById('ed-del'),
    edFlip: document.getElementById('ed-flip'),
    edCopy: document.getElementById('ed-copy'),
    edReset: document.getElementById('ed-reset'),
    err: document.getElementById('err'),

    charSelect: document.getElementById('char-select'),
    charGrid: document.getElementById('char-grid'),
    charEmpty: document.getElementById('char-empty'),
    charAdd: document.getElementById('char-add'),
    charLimit: document.getElementById('char-limit'),
    charMsg: document.getElementById('char-msg'),
    csAccount: document.getElementById('cs-account'),
    csCount: document.getElementById('cs-count'),
    csMax: document.getElementById('cs-max'),
    logoutBtn: document.getElementById('logout-btn'),

    charCreate: document.getElementById('char-create'),
    charCancel: document.getElementById('char-cancel'),
    charName: document.getElementById('char-name'),
    charCreateBtn: document.getElementById('char-create-btn'),
    charCreateMsg: document.getElementById('char-create-msg'),
    genderFemale: document.getElementById('gender-female'),
    genderMale: document.getElementById('gender-male'),
    previewFemale: document.getElementById('preview-female'),
    previewMale: document.getElementById('preview-male'),

    hud: document.getElementById('hud'),
    hudCharacters: document.getElementById('hud-characters'),
    hudLogout: document.getElementById('hud-logout'),
    count: document.getElementById('count'),
    status: document.getElementById('status'),
    /* Step 8 — 왼쪽 아래 원형 캐릭터 HUD + 하단 메뉴 바 */
    lv: document.getElementById('lv'),
    hpNum: document.getElementById('hp-num'),
    mpNum: document.getElementById('mp-num'),
    expNum: document.getElementById('exp-num'),
    hudName: document.getElementById('hud-name'),
    hudPortrait: document.getElementById('hud-portrait'),
    hudRing: document.getElementById('hud-ring'),
    bottomBar: document.getElementById('bottom-bar'),
    menuInfo: document.getElementById('menu-info'),
    menuSkill: document.getElementById('menu-skill'),
    menuItem: document.getElementById('menu-item'),
    menuSettings: document.getElementById('menu-settings'),
    /* Step 8b — 설정 창의 도트 토글 스위치 */
    tglBgm: document.getElementById('tgl-bgm'),
    tglSfx: document.getElementById('tgl-sfx'),
    tglFx: document.getElementById('tgl-fx'),
    /* Step 8 — 오른쪽 위 맵이름 · 미니맵 · 퀘스트/서브퀘 */
    sidePanel: document.getElementById('side-panel'),
    minimap: document.getElementById('minimap'),
    minimapOpen: document.getElementById('minimap-open'),
    storyToggle: document.getElementById('story-toggle'),
    storyBody: document.getElementById('story-body'),
    shProg: document.getElementById('sh-prog'),
    qhTitle: document.getElementById('qh-title'),
    /* Step 8 — 메뉴 창 · 지도 팝업 */
    sheetInfo: document.getElementById('sheet-info'),
    sheetInfoBody: document.getElementById('sheet-info-body'),
    sheetSkill: document.getElementById('sheet-skill'),
    sheetSkillBody: document.getElementById('sheet-skill-body'),
    sheetItem: document.getElementById('sheet-item'),
    sheetItemBody: document.getElementById('sheet-item-body'),
    sheetSettings: document.getElementById('sheet-settings'),
    setStatus: document.getElementById('set-status'),
    setChar: document.getElementById('set-char'),
    setMap: document.getElementById('set-map'),
    mapModal: document.getElementById('map-modal'),
    mapCanvas: document.getElementById('map-canvas'),
    mapRoute: document.getElementById('map-route'),
    mapNote: document.getElementById('map-note'),
    /* Step 9 — 대륙 지도(지도 팝업 위쪽) */
    worldMapCanvas: document.getElementById('world-map-canvas'),
    mapRegionName: document.getElementById('map-region-name'),
    /* Step 8 — NPC 대화창 초상화 */
    ndPortrait: document.getElementById('nd-portrait'),
    ndPortraitBox: document.getElementById('nd-portrait-box'),
    rpPortrait: document.getElementById('rp-portrait'),
    rpPortraitBox: document.getElementById('rp-portrait-box'),
    portalPrompt: document.getElementById('portal-prompt'),
    portalLabel: document.getElementById('portal-label'),
    portalGo: document.getElementById('portal-go'),
    portalCancel: document.getElementById('portal-cancel'),
    portalAsk: document.getElementById('portal-ask'),
    log: document.getElementById('log'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    chatChannel: document.getElementById('chat-channel'),
    chatTarget: document.getElementById('chat-target'),
    region: document.getElementById('region-name'),
    continent: document.getElementById('continent-name'),

    battleUi: document.getElementById('battle-ui'),
    battlePanel: document.getElementById('battle-panel'),
    banner: document.getElementById('battle-banner'),
    msg: document.getElementById('battle-msg'),
    ring: document.getElementById('battle-ring'),
    ringGuide: document.getElementById('ring-gauge'),
    ringFill: document.getElementById('ring-fill'),
    ringCd: document.getElementById('ring-cd'),
    cmds: document.getElementById('battle-cmds'),
    skillPicker: document.getElementById('skill-picker'),
    itemPicker: document.getElementById('item-picker'),
    meName: document.getElementById('bp-me-name'),
    meEl: document.getElementById('bp-me-el'),
    meHp: document.getElementById('bp-me-hp'),
    meHpNum: document.getElementById('bp-me-hpnum'),
    meGauge: document.getElementById('bp-me-gauge'),
    monName: document.getElementById('bp-mon-name'),
    monEl: document.getElementById('bp-mon-el'),
    monHp: document.getElementById('bp-mon-hp'),
    monHpNum: document.getElementById('bp-mon-hpnum'),
    monGauge: document.getElementById('bp-mon-gauge'),

    npcPrompt: document.getElementById('npc-prompt'),
    npcTalk: document.getElementById('npc-talk'),
    jobPanel: document.getElementById('job-panel'),
    jobGrid: document.getElementById('job-grid'),
    jobStatus: document.getElementById('job-status'),
    jobClose: document.getElementById('job-close'),

    /* Step 6 — 퀘스트 HUD · NPC 대화창 · 알림 */
    topbar: document.getElementById('topbar'),
    questHud: document.getElementById('quest-hud'),
    questToggle: document.getElementById('quest-toggle'),
    questCount: document.getElementById('quest-count'),
    questList: document.getElementById('quest-list'),
    npcDialog: document.getElementById('npc-dialog'),
    ndName: document.getElementById('nd-name'),
    ndText: document.getElementById('nd-text'),
    ndQuests: document.getElementById('nd-quests'),
    ndPage: document.getElementById('nd-page'),
    ndNext: document.getElementById('nd-next'),
    ndJob: document.getElementById('nd-job'),
    ndShop: document.getElementById('nd-shop'),
    ndClose: document.getElementById('nd-close'),
    shopPanel: document.getElementById('shop-panel'),
    shopTitle: document.getElementById('shop-title'),
    shopGold: document.getElementById('shop-gold'),
    shopList: document.getElementById('shop-list'),
    shopStatus: document.getElementById('shop-status'),
    shopClose: document.getElementById('shop-close'),
    toastWrap: document.getElementById('toast-wrap'),

    /* Step 7 — 스토리 장면 HUD · 혼잣말 · 유물(벽화) 조사 */
    storyHud: document.getElementById('story-hud'),
    shStep: document.getElementById('sh-step'),
    shTitle: document.getElementById('sh-title'),
    shGoal: document.getElementById('sh-goal'),
    shFill: document.getElementById('sh-fill'),
    shWhere: document.getElementById('sh-where'),
    mono: document.getElementById('mono'),
    relicPanel: document.getElementById('relic-panel'),
    rpName: document.getElementById('rp-name'),
    rpText: document.getElementById('rp-text'),
    rpPage: document.getElementById('rp-page'),
    rpNext: document.getElementById('rp-next'),
    rpClose: document.getElementById('rp-close'),
    relicPrompt: document.getElementById('relic-prompt'),
    relicInspect: document.getElementById('relic-inspect')
  };

  if (el.region) el.region.textContent = regionNameOf(DEFAULT_MAP);
  if (el.continent) el.continent.textContent = CONTINENT.name;

  /* 2026-11-27 — 맵에 NPC를 두지 않는 동안(영무 님 요청) NPC를 가리키는 안내 문구를 바꿔 씁니다.
   * NPC를 다시 넣으면(config.js NPC_SPAWN = true) 예전 문구 그대로 돌아옵니다. */
  function noNpcs() {
    return (typeof npcSpawnEnabled === 'function') && !npcSpawnEnabled();
  }
  function noRelics() {
    return (typeof relicSpawnEnabled === 'function') && !relicSpawnEnabled();
  }
  // 지도 팝업 범례에서 지금 맵에 없는 것(NPC·유물)은 빼고 보여 줍니다.
  document.querySelectorAll('.legend-npc').forEach((n) => { if (noNpcs()) n.style.display = 'none'; });
  document.querySelectorAll('.legend-relic').forEach((n) => { if (noRelics()) n.style.display = 'none'; });

  /* ──────────────── 계정 · 캐릭터 (Step 4.5) ────────────────
   * 진짜 저장소는 서버(lib/store)이고, 브라우저에는 로그인 토큰과
   * '마지막으로 고른 캐릭터 id'만 남겨 다음 접속에서 자동 로그인·자동 입장합니다.
   * 비밀번호는 브라우저에 저장하지 않습니다.
   * ────────────────────────────────────────────────────── */

  const MAX_CHARS = (typeof ACCOUNT !== 'undefined' && ACCOUNT.maxCharacters) || 3;
  const SESSION_KEY = 'sword-academy:session';

  const auth = {
    token: null,
    account: null,
    characters: [],
    busy: false
  };

  function readStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.token !== 'string' || !data.token) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  function writeStoredSession(patch) {
    const data = Object.assign({}, readStoredSession() || {}, patch || {});
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(data));
    } catch (_) { /* 저장 못 해도 게임은 계속됩니다 */ }
  }

  function clearStoredSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (_) { /* ignore */ }
  }

  /** 서버 HTTP API 호출 (응답은 항상 { ok, status, data }) */
  async function api(pathName, opts) {
    const o = opts || {};
    const headers = { 'Content-Type': 'application/json' };
    const token = Object.prototype.hasOwnProperty.call(o, 'token') ? o.token : auth.token;
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(pathName, {
        method: o.method || 'GET',
        headers,
        body: o.body ? JSON.stringify(o.body) : undefined
      });
    } catch (_) {
      return { ok: false, status: 0, data: { message: '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' } };
    }
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      data = {};
    }
    return { ok: res.ok && data && data.ok !== false, status: res.status, data: data || {} };
  }

  function recordText(stats) {
    if (!stats) return '';
    const wins = Number(stats.wins) || 0;
    const falls = Number(stats.falls) || 0;
    if (!wins && !falls) return '';
    return wins + '승' + (falls ? ' ' + falls + '패' : '');
  }

  function genderLabel(gender) {
    return gender === 'female' ? '여자' : '남자';
  }

  function auraText(element) {
    const def = element ? ELEMENTS[element] : null;
    return def ? def.aura : '오러 없음';
  }

  function isFinePointer() {
    try {
      return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
    } catch (_) {
      return true;
    }
  }

  /* ── 화면 전환 ──
   * 2026-11-27 — 시작 화면(#start)이 '타이틀 메뉴'가 되었습니다.
   *   login  = 타이틀 위에 로그인·회원가입 카드를 띄웁니다.
   *   select = 캐릭터 선택, create = 캐릭터 만들기 */

  const titleState = { pane: 'login' };

  /** 지금 로그인되어 있는가 (타이틀 '로그인'이 이어하기가 되는 기준) */
  function titleSession() {
    return !!(auth.token && auth.account);
  }

  /** 타이틀 왼쪽 메뉴의 안내 문구 · '로그인'의 이어하기 배지 · 작은 설명 */
  function syncTitle() {
    const on = titleSession();
    if (el.titleAccount) {
      const who = on ? (auth.account.displayName || auth.account.username) : '';
      el.titleAccount.textContent = on
        ? who + ' 님으로 로그인되어 있습니다 · 로그인으로 이어서'
        : '아직 로그인하지 않았습니다 · 로그인으로 시작해 보세요';
    }
    if (el.titleLoginBadge) el.titleLoginBadge.classList.toggle('hidden', !on);
    if (el.titleLoginSub) {
      el.titleLoginSub.textContent = on ? '캐릭터를 골라 이어서' : '아이디로 모험을 시작하세요';
    }
    if (el.titleLogin) el.titleLogin.setAttribute('aria-label', on ? '로그인 · 이어하기' : '로그인');
  }

  /** 카드 제목·설명 — 로그인 ↔ 계정 만들기를 오갈 때도 같이 바뀝니다. */
  function setAuthCardPane(pane) {
    const signup = pane === 'signup';
    if (el.titleCardKicker) el.titleCardKicker.textContent = signup ? '계정 만들기' : '로그인';
    if (el.titleCardName) el.titleCardName.textContent = signup ? '새 모험을 시작할까요?' : '모험을 이어갈까요?';
    if (el.titleCardSub) {
      el.titleCardSub.textContent = signup
        ? '아이디와 비밀번호를 정하면 계정이 만들어지고, 곧바로 캐릭터를 만들 수 있습니다.'
        : '아이디로 로그인하면 내 캐릭터를 골라 마을로 들어갑니다.';
    }
  }

  /** 로그인·회원가입 카드를 타이틀 위에 올립니다. */
  function openAuthCard(pane) {
    titleState.pane = pane === 'signup' ? 'signup' : 'login';
    if (el.charSelect) el.charSelect.classList.add('hidden');
    if (el.charCreate) el.charCreate.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.start) {
      el.start.classList.remove('hidden', 'gone');
      el.start.style.display = '';
      el.start.classList.add('auth-open');
    }
    setAuthCardPane(titleState.pane);
    authError('');
    switchAuthTab(titleState.pane);
  }

  /** 카드를 닫고 타이틀 메뉴로 돌아갑니다. */
  function closeAuthCard() {
    if (el.start) el.start.classList.remove('auth-open');
    authError('');
    if (el.loginPw) el.loginPw.value = '';
    if (el.signupPw) el.signupPw.value = '';
    if (el.signupPw2) el.signupPw2.value = '';
    if (el.start && document.activeElement && el.start.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  /** 타이틀 메뉴로 (로그아웃 · 세션 만료 등에서 돌아옵니다) */
  function showTitleHome() {
    if (el.charSelect) el.charSelect.classList.add('hidden');
    if (el.charCreate) el.charCreate.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.start) {
      el.start.classList.remove('hidden', 'gone');
      el.start.style.display = '';
    }
    closeSheets(true);
    closeAuthCard();
    switchAuthTab('login');
    syncTitle();
  }

  function showScreen(name) {
    const map = { login: el.start, select: el.charSelect, create: el.charCreate };
    for (const key of Object.keys(map)) {
      const node = map[key];
      if (!node) continue;
      const on = key === name;
      node.classList.toggle('hidden', !on);
      if (on && key === 'login') {
        node.classList.remove('gone');
        node.style.display = '';
        openAuthCard(titleState.pane);
      }
    }
    if (el.hud) el.hud.classList.add('hidden');
    if (name === 'login') authError('');
  }

  function authError(msg) {
    if (!el.err) return;
    el.err.textContent = msg || '';
    el.err.classList.toggle('show', !!msg);
  }

  function setAuthBusy(on) {
    auth.busy = !!on;
    if (el.loginBtn) {
      el.loginBtn.disabled = !!on;
      el.loginBtn.textContent = on ? '확인 중…' : '로그인';
    }
    if (el.signupBtn) {
      el.signupBtn.disabled = !!on;
      el.signupBtn.textContent = on ? '만드는 중…' : '계정 만들기';
    }
  }

  function switchAuthTab(which) {
    const signup = which === 'signup';
    titleState.pane = signup ? 'signup' : 'login';
    if (el.loginForm) el.loginForm.classList.toggle('hidden', signup);
    if (el.signupForm) el.signupForm.classList.toggle('hidden', !signup);
    setAuthCardPane(titleState.pane);
    authError('');
    const target = signup ? el.signupId : el.loginId;
    // 카드가 열려 있을 때만 커서를 넣습니다(타이틀 메뉴에서 돌아올 때는 넣지 않음)
    const open = !!(el.start && el.start.classList.contains('auth-open'));
    if (target && open && isFinePointer()) target.focus({ preventScroll: true });
  }

  /* ── 로그인 · 회원가입 ── */

  function applyAuth(data, opts) {
    if (data.token) auth.token = data.token;
    if (data.account) auth.account = data.account;
    if (Array.isArray(data.characters)) auth.characters = data.characters;
    const stored = readStoredSession() || {};
    writeStoredSession({
      token: auth.token,
      account: auth.account,
      lastCharacterId: stored.lastCharacterId || null
    });
    if (opts && opts.autoEnter) {
      const last = stored.lastCharacterId
        ? auth.characters.find((c) => c.id === stored.lastCharacterId)
        : null;
      if (last) {
        showScreen('select');
        selectMessage(last.name + ' 로 이어서 들어갑니다…');
        joinCharacter(last.id);
        return;
      }
    }
    showScreen('select');
    renderCharacterSelect();
    selectMessage('');
  }

  async function doLogin() {
    if (auth.busy) return;
    const username = (el.loginId && el.loginId.value || '').trim().toLowerCase();
    const password = (el.loginPw && el.loginPw.value) || '';
    if (!username || !password) {
      authError('아이디와 비밀번호를 입력해 주세요.');
      return;
    }
    setAuthBusy(true);
    authError('');
    const r = await api('/api/login', { method: 'POST', token: null, body: { username, password } });
    setAuthBusy(false);
    if (!r.ok) {
      authError(r.data.message || '로그인하지 못했습니다.');
      return;
    }
    if (el.loginPw) el.loginPw.value = '';
    ui.setStatus('로그인됨', 'ok');
    applyAuth(r.data, { autoEnter: false });
  }

  /* 2026-11-29 — 개발자 모드: 코드만 넣으면 가입 없이 테스트 캐릭터로 들어갑니다 */
  async function doDev() {
    if (auth.busy) return;
    const code = (el.devCode && el.devCode.value || '').trim();
    if (!code) {
      authError('개발자 코드를 입력해 주세요.');
      return;
    }
    setAuthBusy(true);
    authError('');
    const r = await api('/api/dev', { method: 'POST', token: null, body: { code } });
    setAuthBusy(false);
    if (!r.ok) {
      authError(r.data.message || '개발자 모드로 들어가지 못했습니다.');
      return;
    }
    if (el.devCode) el.devCode.value = '';
    if (typeof ED !== 'undefined' && ED.setDev) ED.setDev(true);
    ui.setStatus('개발자 모드', 'ok');
    applyAuth(r.data, { autoEnter: false });
    const first = (auth.characters && auth.characters[0]) || null;
    if (first) {
      selectMessage('개발자 모드 — ' + first.name + ' 로 들어갑니다…');
      joinCharacter(first.id);
    }
  }

  async function doSignup() {
    if (auth.busy) return;
    const username = (el.signupId && el.signupId.value || '').trim().toLowerCase();
    const pw = (el.signupPw && el.signupPw.value) || '';
    const pw2 = (el.signupPw2 && el.signupPw2.value) || '';
    const minId = (typeof ACCOUNT !== 'undefined' && ACCOUNT.usernameMin) || 4;
    const minPw = (typeof ACCOUNT !== 'undefined' && ACCOUNT.minPassword) || 6;

    if (!/^[a-z0-9]{4,12}$/.test(username)) {
      authError('아이디는 영문·숫자 4~12자로 정해 주세요.');
      return;
    }
    if (username.length < minId) {
      authError('아이디는 ' + minId + '자 이상이어야 합니다.');
      return;
    }
    if (pw.length < minPw) {
      authError('비밀번호는 ' + minPw + '자 이상으로 정해 주세요.');
      return;
    }
    if (pw !== pw2) {
      authError('비밀번호 확인이 맞지 않습니다.');
      return;
    }

    setAuthBusy(true);
    authError('');
    const r = await api('/api/signup', { method: 'POST', token: null, body: { username, password: pw } });
    setAuthBusy(false);
    if (!r.ok) {
      authError(r.data.message || '계정을 만들지 못했습니다.');
      return;
    }
    if (el.signupPw) el.signupPw.value = '';
    if (el.signupPw2) el.signupPw2.value = '';
    ui.setStatus('계정을 만들었습니다', 'ok');
    applyAuth(r.data, { autoEnter: false });
  }

  /* ── 캐릭터 선택 ── */

  function selectMessage(text, bad) {
    if (!el.charMsg) return;
    el.charMsg.textContent = text || '';
    el.charMsg.classList.toggle('bad', !!bad);
  }

  function createMessage(text, bad) {
    if (!el.charCreateMsg) return;
    el.charCreateMsg.textContent = text || '';
    el.charCreateMsg.classList.toggle('bad', !!bad);
  }

  const deleteArmed = new Map();      // 캐릭터 id -> 타이머 (두 번 눌러 삭제)

  function characterCard(ch) {
    const card = document.createElement('div');
    card.className = 'cs-card';
    card.dataset.id = ch.id;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', ch.name + ' Lv.' + (ch.level || 1) + ' (' + genderLabel(ch.gender) + ') 로 입장');

    const badge = document.createElement('span');
    badge.className = 'cs-gender';
    badge.textContent = genderLabel(ch.gender);

    const img = document.createElement('img');
    img.className = 'cs-art';
    img.alt = '';
    img.draggable = false;
    img.dataset.g = genderKey(ch.gender);
    img.src = HERO_ART[genderKey(ch.gender)];

    const name = document.createElement('span');
    name.className = 'cs-name';
    name.textContent = ch.name;

    const meta = document.createElement('span');
    meta.className = 'cs-meta';
    const rec = recordText(ch.stats);
    const def = ch.element && ELEMENTS[ch.element] ? ELEMENTS[ch.element] : null;
    /* 2026-12-01 — 피드백 7번: 캐릭터 카드에 클래스와 오러를 함께 보여 줍니다. */
    const cls = def ? (def.className || '검사') : '수련생 (미전직)';
    meta.textContent = 'Lv.' + (ch.level || 1) + ' · ' + cls + (rec ? ' · ' + rec : '');

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'cs-del';
    del.textContent = '삭제';
    del.setAttribute('aria-label', ch.name + ' 삭제');
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCharacter(ch.id, del);
    });

    const aura = document.createElement('span');
    aura.className = 'cs-aura' + (def ? '' : ' none');
    aura.textContent = def ? def.aura : '미전직';
    if (def) aura.style.setProperty('--el', def.color);

    card.appendChild(badge);
    card.appendChild(del);
    card.appendChild(img);
    card.appendChild(name);
    card.appendChild(meta);
    card.appendChild(aura);

    card.addEventListener('click', () => joinCharacter(ch.id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        joinCharacter(ch.id);
      }
    });

    return card;
  }

  function renderCharacterSelect() {
    const chars = auth.characters || [];
    if (el.charGrid) {
      el.charGrid.textContent = '';
      for (const ch of chars) el.charGrid.appendChild(characterCard(ch));
    }
    if (el.csAccount) {
      el.csAccount.textContent = auth.account ? (auth.account.displayName || auth.account.username) : '—';
    }
    if (el.csCount) el.csCount.textContent = String(chars.length);
    if (el.csMax) el.csMax.textContent = String(MAX_CHARS);
    if (el.charEmpty) el.charEmpty.classList.toggle('hidden', chars.length > 0);

    const full = chars.length >= MAX_CHARS;
    if (el.charAdd) {
      el.charAdd.disabled = full;
      el.charAdd.textContent = full ? '캐릭터 ' + MAX_CHARS + '개 가득 참' : '＋ 새 캐릭터 만들기';
    }
    if (el.charLimit) el.charLimit.classList.toggle('hidden', !full);
  }

  async function refreshCharacters() {
    const r = await api('/api/me');
    if (r.ok) {
      auth.account = r.data.account || auth.account;
      auth.characters = r.data.characters || [];
    }
    return r;
  }

  async function deleteCharacter(id, button) {
    if (auth.busy) return;
    if (!deleteArmed.has(id)) {
      deleteArmed.set(id, window.setTimeout(() => {
        deleteArmed.delete(id);
        if (button) {
          button.classList.remove('armed');
          button.textContent = '삭제';
        }
      }, 4000));
      if (button) {
        button.classList.add('armed');
        button.textContent = '한 번 더';
      }
      selectMessage('한 번 더 누르면 이 캐릭터를 지웁니다.');
      return;
    }

    window.clearTimeout(deleteArmed.get(id));
    deleteArmed.delete(id);
    if (button) {
      button.disabled = true;
      button.textContent = '지우는 중…';
    }
    const r = await api('/api/characters/' + encodeURIComponent(id), { method: 'DELETE' });
    if (button) button.disabled = false;
    if (!r.ok) {
      if (button) button.textContent = '삭제';
      selectMessage(r.data.message || '캐릭터를 지우지 못했습니다.', true);
      return;
    }
    auth.characters = r.data.characters || [];
    const stored = readStoredSession() || {};
    if (stored.lastCharacterId === id) writeStoredSession({ lastCharacterId: null });
    selectMessage('캐릭터를 지웠습니다.');
    renderCharacterSelect();
  }

  /* ── 캐릭터 생성 ── */

  const createState = { gender: 'female' };

  /* 2026-11-28 — 캐릭터 만들기 카드도 선택 카드와 같은 남/여 검사 일러스트를 씁니다.
     (카드 위 '여자·남자' 글씨가 뜻을 전하므로 그림은 장식으로 둡니다.)
     맵 위를 걷는 도트 캐릭터는 그대로입니다. */
  function renderGenderPreviews() {
    if (el.previewFemale) el.previewFemale.src = HERO_ART.female;
    if (el.previewMale) el.previewMale.src = HERO_ART.male;
  }

  function selectGender(gender) {
    createState.gender = gender === 'male' ? 'male' : 'female';
    for (const card of [el.genderFemale, el.genderMale]) {
      if (!card) continue;
      const on = card.dataset.gender === createState.gender;
      card.classList.toggle('selected', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function openCreate() {
    if ((auth.characters || []).length >= MAX_CHARS) {
      selectMessage('캐릭터는 ' + MAX_CHARS + '개까지 만들 수 있습니다. 새로 만들려면 하나를 지워 주세요.', true);
      return;
    }
    if (el.charName) el.charName.value = '';
    createMessage('');
    selectGender('female');
    renderGenderPreviews();
    showScreen('create');
    if (el.charName && isFinePointer()) el.charName.focus({ preventScroll: true });
  }

  async function createCharacter() {
    if (auth.busy) return;
    const rawName = ((el.charName && el.charName.value) || '').trim().replace(/\s+/g, ' ');
    const len = Array.from(rawName).length;
    const minName = (typeof ACCOUNT !== 'undefined' && ACCOUNT.minName) || 2;
    const maxName = (typeof ACCOUNT !== 'undefined' && ACCOUNT.maxName) || 8;
    if (len < minName || len > maxName) {
      createMessage('캐릭터 이름은 ' + minName + '~' + maxName + '자로 정해 주세요.', true);
      return;
    }

    auth.busy = true;
    if (el.charCreateBtn) {
      el.charCreateBtn.disabled = true;
      el.charCreateBtn.textContent = '만드는 중…';
    }
    createMessage('캐릭터를 만드는 중…');
    const r = await api('/api/characters', {
      method: 'POST',
      body: { name: rawName, gender: createState.gender }
    });
    auth.busy = false;
    if (el.charCreateBtn) {
      el.charCreateBtn.disabled = false;
      el.charCreateBtn.textContent = '만들고 마을로';
    }
    if (!r.ok) {
      createMessage(r.data.message || '캐릭터를 만들지 못했습니다.', true);
      if (r.data.error === 'character-limit') {
        await refreshCharacters();
        renderCharacterSelect();
      }
      return;
    }
    auth.characters = r.data.characters || [];
    const created = r.data.character;
    createMessage(created.name + ' 로 마을에 들어갑니다…');
    joinCharacter(created.id);
  }

  /* ── 입장 · 나가기 ── */

  function joinCharacter(characterId, opts) {
    const ch = (auth.characters || []).find((c) => c.id === characterId);
    if (!ch) {
      selectMessage('캐릭터를 찾을 수 없습니다. 목록을 새로 고쳐 주세요.', true);
      return;
    }
    if (!auth.token) {
      showScreen('login');
      authError('로그인이 필요합니다.');
      return;
    }
    net.pending = { characterId, resume: !!(opts && opts.resume) };
    writeStoredSession({ token: auth.token, account: auth.account, lastCharacterId: characterId });
    selectMessage(ch.name + ' 로 들어가는 중…');
    if (net.socket && net.socket.connected) {
      sendJoin();
    } else {
      ui.setStatus('서버 연결 중…', 'warn');
      if (net.socket) net.socket.connect();
    }
  }

  function sendJoin() {
    if (!net.socket || !net.socket.connected || !auth.token || !net.pending) return;
    net.socket.emit('join', {
      token: auth.token,
      characterId: net.pending.characterId,
      resume: !!net.pending.resume
    });
  }

  async function leaveToSelect(message) {
    net.pending = null;
    net.resumeAttempt = false;
    net.joined = false;
    closeSheets(true);
    closeDialog();
    if (battleUI.active) battleUI.abort();
    if (net.scene) net.scene.setLocked(true);
    if (net.socket && net.socket.connected) net.socket.disconnect();
    el.hud.classList.add('hidden');
    showScreen('select');
    renderCharacterSelect();
    selectMessage(message || '');
    await refreshCharacters();
    renderCharacterSelect();
  }

  async function doLogout() {
    const token = auth.token;
    if (token) {
      try {
        await api('/api/logout', { method: 'POST', token });
      } catch (_) { /* 서버가 닿지 않아도 브라우저 쪽은 정리합니다 */ }
    }
    net.pending = null;
    net.joined = false;
    net.resumeAttempt = false;
    net.nickname = '';
    net.characterId = null;
    net.quests = null;
    closeSheets(true);
    closeDialog();
    if (el.questList) el.questList.textContent = '';
    if (battleUI.active) battleUI.abort();
    if (net.socket) net.socket.disconnect();
    clearStoredSession();
    auth.token = null;
    auth.account = null;
    auth.characters = [];
    deleteArmed.clear();
    if (el.loginPw) el.loginPw.value = '';
    showTitleHome();
    ui.setStatus('로그아웃됨', 'ok');
  }

  /* ── 자동 로그인 ── */

  async function bootstrapAuth() {
    const stored = readStoredSession();
    if (!stored || !stored.token) {
      showTitleHome();
      return;
    }
    ui.setStatus('로그인 확인 중…', 'warn');
    const r = await api('/api/me', { token: stored.token });
    if (!r.ok) {
      clearStoredSession();
      auth.token = null;
      auth.account = null;
      auth.characters = [];
      showTitleHome();
      return;
    }
    /* 2026-11-27 — 세션이 살아 있으면 예전처럼 바로 마을로 들어가지 않고
     * 타이틀에 남습니다. '로그인'이 '이어하기'가 되어 캐릭터 선택으로 갑니다. */
    auth.token = stored.token;
    auth.account = r.data.account;
    auth.characters = r.data.characters || [];
    writeStoredSession({ token: auth.token, account: auth.account });
    showTitleHome();
    ui.setStatus('로그인됨', 'ok');
  }

  /* ──────────────── 전투 커맨드 정의 (원형 메뉴) ────────────────
   * 배열 순서대로 캐릭터 위쪽 반원에 왼쪽 → 오른쪽으로 배치됩니다.
   * 나중에 아이템·대기를 넣을 때는 이 배열에 항목만 추가하면
   * 각도가 자동으로 다시 나뉘어 자리를 잡습니다.
   * ──────────────────────────────────────────────────────────── */

  /* ── 2026-12-01 — 영무 님 스케치의 원형 전투 UI ──
   * 캐릭터를 감싸는 노란 원형 게이지가 차오르고, 다 차면 둘레에 단추 넷이 뜹니다.
   *    스킬   위        장착한 스킬(최대 15칸) 중 하나를 골라 씀
   *    기본공격 왼쪽    8~12 피해 (레벨 보너스)
   *    아이템  오른쪽 위  소지한 회복 아이템
   *    도망    오른쪽 아래
   * 각도는 '위(0°)에서 시계 방향 +'입니다. */
  const COMMANDS = [
    { kind: 'skill', label: '스킬', note: '장착 스킬', icon: '✦', angle: 0 },
    { kind: 'attack', label: '기본공격', note: '8~12 피해', icon: '⚔', angle: -90 },
    { kind: 'item', label: '아이템', note: '회복', icon: '🧪', angle: 46 },
    { kind: 'flee', label: '도망', note: '빠져나가기', icon: '↩', angle: 104 }
  ];

  const cmdBtns = [];
  const cmdRefs = [];
  const activeSkill = { element: null, name: '', cd: 0, id: null };
  /** 전투 중 화면이 받아 둔 장착 스킬 · 소지 아이템 */
  const battleKit = { skills: [], inventory: {}, gold: 0 };
  const picker = { open: null };

  function cmdOf(kind) {
    return cmdRefs.find((r) => r.kind === kind) || null;
  }

  function buildCommands() {
    const frag = document.createDocumentFragment();
    for (const cmd of COMMANDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bcmd';
      b.dataset.kind = cmd.kind;
      b.disabled = true;
      b.dataset.charge = 'empty';
      b.title = cmd.label + ' · ' + cmd.note;

      const ico = document.createElement('span');
      ico.className = 'bcmd-ico';
      ico.textContent = cmd.icon;

      const label = document.createElement('span');
      label.className = 'bcmd-label';
      label.textContent = cmd.label;

      const note = document.createElement('span');
      note.className = 'bcmd-note';
      note.textContent = cmd.note;

      b.appendChild(ico);
      b.appendChild(label);
      b.appendChild(note);
      b.addEventListener('click', () => onCommand(cmd.kind));
      frag.appendChild(b);
      cmdBtns.push(b);
      cmdRefs.push({ kind: cmd.kind, btn: b, ico, label, note, angle: cmd.angle });
    }
    el.cmds.appendChild(frag);
  }

  buildCommands();

  /** 단추를 눌렀을 때 — 스킬·아이템은 목록을 펼치고, 나머지는 바로 행동합니다. */
  function onCommand(kind) {
    if (!battleUI.ready) return;
    if (kind === 'skill') {
      if (picker.open === 'skill') closePickers();
      else openSkillPicker();
      return;
    }
    if (kind === 'item') {
      if (picker.open === 'item') closePickers();
      else openItemPicker();
      return;
    }
    closePickers();
    sendAction(kind);
  }

  /** 원형 게이지 — state의 playerGauge(0~1)를 링의 채움으로 그립니다. */
  function setRingGauge(pct) {
    if (!el.ringGuide) return;
    const p = Math.max(0, Math.min(1, Number(pct) || 0));
    el.ringGuide.style.setProperty('--p', Math.round(p * 100) + '%');
    const full = p >= 0.999;
    el.ringGuide.dataset.charge = full ? 'full' : (p > 0.001 ? 'part' : 'empty');
    if (el.ring) el.ring.classList.toggle('full', full && battleUI.active);
    syncCmdRings();
  }

  /** 게이지가 다 찼을 때만 단추를 누를 수 있습니다 (스킬은 쿨다운도 봅니다). */
  function syncCmdRings() {
    const ready = !!battleUI.ready;
    for (const r of cmdRefs) r.btn.disabled = !ready;
    if (!ready) closePickers();
    const sk = cmdOf('skill');
    if (sk) {
      const onCd = !!activeSkill.element && activeSkill.cd > 0;
      sk.btn.dataset.cd = onCd ? 'on' : 'off';
      sk.btn.disabled = !ready;
    }
  }

  /**
   * 원형 메뉴의 아이콘 — 오러 검기는 한자 대신 glyphs.js의 상형문자 이미지를 씁니다.
   * (Step 8 — 전투 버튼과 기술 창이 같은 그림을 쓰도록 통일)
   */
  function setSkillIcon(icoNode, element) {
    if (!icoNode) return;
    const def = element ? ELEMENTS[element] : null;
    if (!def) {
      icoNode.textContent = '✦';
      return;
    }
    const img = document.createElement('img');
    img.className = 'bcmd-rune';
    img.alt = '';
    img.draggable = false;
    img.src = runeDataUrl(element, def, 3);
    icoNode.textContent = '';
    icoNode.appendChild(img);
  }

  /**
   * `스킬` 단추의 얼굴 — 오러 색 테두리 · 기본 검기 이름 · 남은 쿨다운.
   * 서버가 보내 준 값(s.element / s.skill.cd)만 그립니다.
   */
  function setMagicCommand(element, cd) {
    const r = cmdOf('skill');
    if (!r) return;
    const def = element ? ELEMENTS[element] : null;
    const cdN = Math.max(0, Number(cd) || 0);
    const sig = (def ? element : '-') + ':' + cdN;
    if (sig === activeSkill.sig) return;
    activeSkill.sig = sig;
    activeSkill.element = def ? element : null;
    activeSkill.cd = cdN;
    activeSkill.id = def ? (typeof basicSkillId === 'function' ? basicSkillId(element) : null) : null;

    if (def) {
      const s = def.skill;
      activeSkill.name = s.name;
      r.btn.dataset.element = element;
      r.btn.style.setProperty('--el', def.badge || def.color);
      r.ico.textContent = '';
      setSkillIcon(r.ico, element);
      r.label.textContent = '스킬';
      r.label.classList.remove('long');
      r.note.textContent = cdN > 0 ? '쿨 ' + cdN + '턴' : ('장착 ' + battleKit.skills.length + '/' + SKILL_SLOTS);
      r.btn.title = '스킬 · ' + s.name + ' 외 장착 ' + battleKit.skills.length + '개';
    } else {
      activeSkill.name = '';
      delete r.btn.dataset.element;
      r.btn.style.removeProperty('--el');
      r.ico.textContent = '✦';
      r.label.textContent = '스킬';
      r.label.classList.remove('long');
      r.note.textContent = '검기 없음';
      r.btn.title = '스킬 · 아직 오러가 없다 (아카데미 교관에게 오러를 배우자)';
    }
    renderCooldownChip();
    if (battleUI.ready) battleUI.applyMagicDisabled();
    syncCmdRings();
  }

  /** 방금 쓴 스킬의 남은 쿨다운을 캐릭터(링) 옆에 붙여 보여 줍니다 (피드백 1번). */
  function renderCooldownChip() {
    if (!el.ringCd) return;
    let text = '';
    if (activeSkill.element && activeSkill.cd > 0) {
      text = (activeSkill.name || '스킬') + ' 재사용 ' + activeSkill.cd + '턴';
    }
    el.ringCd.textContent = text;
    el.ringCd.classList.toggle('show', !!text && battleUI.active);
  }

  /* ── 스킬 · 아이템 고르기 (캐릭터 근처 작은 목록) ── */

  function closePickers() {
    picker.open = null;
    if (el.skillPicker) el.skillPicker.classList.add('hidden');
    if (el.itemPicker) el.itemPicker.classList.add('hidden');
  }

  function placePicker(node) {
    if (!node || !battleUI.ring.cx) return;
    const w = Math.min(window.innerWidth * 0.78, 320);
    const x = Math.max(w / 2 + 8, Math.min(window.innerWidth - w / 2 - 8, battleUI.ring.cx));
    /* 캐릭터·링을 가리지 않게 링 위쪽에 붙입니다. 위가 좁으면 아래로. */
    const above = battleUI.ring.cy - battleUI.ring.radius - 12;
    const below = battleUI.ring.cy + battleUI.ring.radius + 12;
    if (above > 150) {
      node.dataset.place = 'up';
      node.style.top = above + 'px';
    } else {
      node.dataset.place = 'down';
      node.style.top = below + 'px';
    }
    node.style.left = x + 'px';
  }

  function pickerRow(icon, name, note, disabled, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bpick';
    b.disabled = !!disabled;
    if (disabled) b.dataset.cd = 'on';
    const i = document.createElement('span');
    i.className = 'bp-ico';
    i.textContent = icon || '·';
    const n = document.createElement('span');
    n.className = 'bp-name';
    n.textContent = name;
    const t = document.createElement('span');
    t.className = 'bp-note';
    t.textContent = note || '';
    b.appendChild(i);
    b.appendChild(n);
    b.appendChild(t);
    b.addEventListener('click', onClick);
    return b;
  }

  function openSkillPicker() {
    if (!el.skillPicker || !battleUI.active) return;
    closePickers();
    picker.open = 'skill';
    el.skillPicker.textContent = '';
    const head = document.createElement('h4');
    head.textContent = '스킬 — 장착 ' + battleKit.skills.length + '/' + SKILL_SLOTS;
    el.skillPicker.appendChild(head);

    if (!battleKit.skills.length) {
      const none = document.createElement('div');
      none.className = 'sheet-note';
      none.textContent = activeSkill.element
        ? '장착한 스킬이 없습니다. 기술 창(S)에서 장착해 주세요.'
        : '아직 오러가 없습니다. 아카데미 교관에게 오러를 배우면 검기가 생깁니다.';
      el.skillPicker.appendChild(none);
    } else {
      for (const sk of battleKit.skills) {
        const cd = Math.max(0, Number(sk.cd) || 0);
        const dmg = Array.isArray(sk.damage) ? sk.damage : [0, 0];
        const dmgText = dmg[1] > 0 ? '피해 ' + dmg[0] + '~' + dmg[1] : (sk.note || '');
        el.skillPicker.appendChild(pickerRow(
          sk.icon || '✦',
          sk.name,
          cd > 0 ? '쿨 ' + cd + '턴' : dmgText,
          cd > 0,
          () => { closePickers(); sendAction('skill', { skillId: sk.id }); }
        ));
      }
    }
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'bpick-cancel';
    cancel.textContent = '닫기';
    cancel.addEventListener('click', closePickers);
    el.skillPicker.appendChild(cancel);
    el.skillPicker.classList.remove('hidden');
    placePicker(el.skillPicker);
  }

  function openItemPicker() {
    if (!el.itemPicker || !battleUI.active) return;
    closePickers();
    picker.open = 'item';
    el.itemPicker.textContent = '';
    const head = document.createElement('h4');
    head.textContent = '아이템 — 회복 (골드 ' + (battleKit.gold || 0) + ' G)';
    el.itemPicker.appendChild(head);

    const ids = Object.keys(battleKit.inventory || {}).filter((id) => battleKit.inventory[id] > 0);
    if (!ids.length) {
      const none = document.createElement('div');
      none.className = 'sheet-note';
      none.textContent = '소지한 회복 아이템이 없습니다. 마을·거점의 상점에서 사 두세요.';
      el.itemPicker.appendChild(none);
    } else {
      for (const id of ids) {
        const it = (typeof ITEMS !== 'undefined' && ITEMS[id]) ? ITEMS[id] : { name: id, icon: '·', heal: 0, note: '' };
        el.itemPicker.appendChild(pickerRow(
          it.icon, it.name + ' ×' + battleKit.inventory[id], it.note || ('HP ' + it.heal + ' 회복'),
          false,
          () => { closePickers(); sendAction('item', { itemId: id }); }
        ));
      }
    }
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'bpick-cancel';
    cancel.textContent = '닫기';
    cancel.addEventListener('click', closePickers);
    el.itemPicker.appendChild(cancel);
    el.itemPicker.classList.remove('hidden');
    placePicker(el.itemPicker);
  }

  /* ══════════════════════════════════════════════════════════════
   * Step 8 — 도트 UI: 원형 캐릭터 HUD · 하단 메뉴 · 미니맵 · 메뉴 창
   *  · 왼쪽 아래 : 초상화 + HP(빨강)·MP(파랑)·EXP(보라) 3겹 호 게이지 + 닉네임/메뉴
   *  · 오른쪽 위 : 맵이름 + 실시간 미니맵 + 퀘스트(장면)/서브퀘 2줄
   * 판정·저장은 그대로 서버가 하고, 여기서는 받은 값을 그립니다.
   * ══════════════════════════════════════════════════════════════ */

  /**
   * 원형 HUD의 세 겹 호 게이지.
   * 바깥 보라 = 경험치 · 가운데 파랑 = 마나 · 안쪽 빨강 = 체력
   * (112px 기준 좌표로 그리고, 화면 크기에 맞춰 k배로 늘립니다)
   */
  function drawHudRing() {
    const cv = el.hudRing;
    if (!cv) return;
    const css = cv.clientWidth || 112;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const side = Math.max(48, Math.round(css * dpr));
    if (cv.width !== side || cv.height !== side) {
      cv.width = side;
      cv.height = side;
    }
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, side, side);

    const c = side / 2;
    const k = side / 112;
    const maxHp = Math.max(1, net.maxHp || B.playerHp);
    const maxExp = Math.max(1, net.maxExp || 20);
    const maxMp = Math.max(1, net.maxMp || 50);
    const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

    const rings = [
      { r: 52.5, w: 3.5, v: clamp01((Number(net.exp) || 0) / maxExp), on: '#a06ae8', off: '#3d2b58' },
      { r: 45.5, w: 4, v: clamp01((Number(net.mp) || 0) / maxMp), on: '#4a90e2', off: '#213a52' },
      { r: 38, w: 5.5, v: clamp01((Number(net.hp) || 0) / maxHp), on: '#e05545', off: '#4c221e' }
    ];
    const start = -Math.PI / 2;

    for (const ring of rings) {
      const R = ring.r * k;
      // 파인 홈(바깥 검은 테) — 도트 테두리 느낌
      g.lineCap = 'butt';
      g.lineWidth = Math.max(2, (ring.w + 1.5) * k);
      g.strokeStyle = '#050806';
      g.beginPath();
      g.arc(c, c, R, 0, Math.PI * 2);
      g.stroke();
      // 빈 부분도 자기 색의 어두운 홈으로 보여 줍니다 (빨강·파랑·보라가 늘 읽히게)
      g.lineWidth = Math.max(1.5, ring.w * k);
      g.strokeStyle = ring.off;
      g.beginPath();
      g.arc(c, c, R, 0, Math.PI * 2);
      g.stroke();
      if (ring.v <= 0.0001) continue;
      // 채워진 부분 — 12시에서 시계방향
      g.strokeStyle = ring.on;
      g.beginPath();
      g.arc(c, c, R, start, start + Math.PI * 2 * ring.v);
      g.stroke();
    }
  }

  /** 이름 · 레벨 · 초상화 (캐릭터를 바꾸거나 입장할 때) */
  function updateHudIdentity() {
    if (el.hudName) el.hudName.textContent = net.nickname || '—';
    if (el.lv) el.lv.textContent = String(net.level || 1);
    if (el.hudPortrait) {
      const gender = genderKey(net.gender);
      el.hudPortrait.src = HERO_FACE[gender];
      el.hudPortrait.alt = (gender === 'female' ? '여자' : '남자') + ' 검사 초상화';
    }
  }

  /** 하단 밴드(캐릭터 HUD·채팅) 높이를 재서 --bottom-offset을 갱신합니다. */
  function layoutHud() {
    const bar = el.bottomBar;
    let h = 0;
    if (bar && !el.hud.classList.contains('hidden')) {
      h = Math.round(bar.getBoundingClientRect().height);
    }
    const offset = Math.max(72, h + 18);
    document.documentElement.style.setProperty('--bottom-offset', offset + 'px');
  }

  /* ─────────────────────── 실시간 미니맵 · 지도 ─────────────────────── */

  const MINI_COLORS = {
    0: '#31502f',   // 풀
    1: '#7c6a44',   // 길
    2: '#6e6a58',   // 돌바닥·광장
    3: '#2b5a80',   // 물
    4: '#5a3a26',   // 건물
    5: '#16280f',   // 나무
    6: '#4a4a44'    // 바위
  };

  /* Step 9 — 세계 동선은 config.js의 CONTINENT_ROUTE 하나를 봅니다(지역이 늘어도 자동). */
  const WORLD_ROUTE = (typeof CONTINENT_ROUTE !== 'undefined' ? CONTINENT_ROUTE : Object.keys(REGIONS))
    .filter((key) => REGIONS[key])
    .map((key) => ({ key, name: REGIONS[key].name }));

  const miniWorlds = new Map();
  const miniTerrain = new Map();   // Step 11 — 미니맵 지형 그림 캐시(지역·크기마다 한 장)

  /** 미니맵·지도용 타일 지도 (지역마다 한 번만 만듭니다) */
  function miniWorldFor(mapId) {
    const key = REGIONS[mapId] ? mapId : DEFAULT_MAP;
    if (miniWorlds.has(key)) return miniWorlds.get(key);
    const world = buildWorld(REGIONS[key]);
    miniWorlds.set(key, world);
    return world;
  }

  /** '#rrggbb' 를 밝기만 살짝 옮긴 색 (미니맵 격자 결) */
  function shadeHex(hex, delta) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, v + delta)));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** 색(0xRRGGBB)에 밝기 배수를 곱한 색 — 바위 그림에 결을 주는 데 씁니다. */
  function shadeMul(color, k) {
    const r = Math.max(0, Math.min(255, Math.round(((color >> 16) & 255) * k)));
    const g = Math.max(0, Math.min(255, Math.round(((color >> 8) & 255) * k)));
    const b = Math.max(0, Math.min(255, Math.round((color & 255) * k)));
    return (r << 16) | (g << 8) | b;
  }

  /**
   * 타일 지도를 위에서 본 미니맵으로 그립니다.
   * 지형(풀·길·돌바닥·물·건물·나무·바위) + 성문 + NPC + 유물 + 몬스터 + 내 캐릭터.
   * 지도 팝업에서는 opts.labels로 이름을 붙입니다.
   */
  function drawMapCanvas(canvas, world, opts) {
    if (!canvas || !world) return;
    const o = opts || {};
    const cssW = canvas.clientWidth || Number(canvas.dataset.cssw) || 0;
    const cssH = canvas.clientHeight || Number(canvas.dataset.cssh) || 0;
    // 2026-11-27 — 숨겨진 창(폭 0)에서는 그리지 않습니다.
    // 예전에는 기본값 160×130으로 그려 둔 그림을 큰 상자에 늘려 씌워 지도가 깨져 보였습니다.
    if (cssW < 32 || cssH < 24) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const W = Math.max(32, Math.round(cssW * dpr));
    const H = Math.max(32, Math.round(cssH * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);

    const pad = 3 * dpr;
    const s = Math.min((W - pad * 2) / world.W, (H - pad * 2) / world.H);
    const ox = (W - world.W * s) / 2;
    const oy = (H - world.H * s) / 2;

    /* Step 11 — 지형(수천 칸 사각형)은 한 번만 그려 두고, 260ms마다 도는 미니맵은
     * 그 그림을 복사한 뒤 점(성문·구름·내 캐릭터)만 다시 찍습니다.
     * 94×84 마을(7,900칸)에서도 미니맵 갱신이 가볍습니다. */
    const cacheKey = world.region.key + '|' + W + 'x' + H;
    let terrain = miniTerrain.get(cacheKey);
    if (!terrain) {
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const og = off.getContext('2d');
      og.imageSmoothingEnabled = false;
      // Step 9 — 지역 분위기에 맞춘 미니맵 색 (없으면 기본)
      const COL = (world.region.world && world.region.world.mini) || MINI_COLORS;
      og.fillStyle = '#060c09';
      og.fillRect(0, 0, W, H);
      for (let y = 0; y < world.H; y++) {
        for (let x = 0; x < world.W; x++) {
          const t = world.grid[y * world.W + x];
          og.fillStyle = COL[t] || COL[0];
          if (t === 0 && ((x + y) & 1)) og.fillStyle = shadeHex(COL[0], -14);
          // 2026-11-27 — 칸을 '딱 맞게' 채워 이음매·번짐 없이 또렷하게
          const x0 = Math.round(ox + x * s);
          const x1 = Math.round(ox + (x + 1) * s);
          const y0 = Math.round(oy + y * s);
          const y1 = Math.round(oy + (y + 1) * s);
          og.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
        }
      }
      // 지도 테두리
      og.strokeStyle = '#4e3f1e';
      og.lineWidth = Math.max(1, dpr);
      og.strokeRect(Math.round(ox) + 0.5, Math.round(oy) + 0.5, Math.round(world.W * s) - 1, Math.round(world.H * s) - 1);
      terrain = off;
      miniTerrain.set(cacheKey, off);
    }
    g.drawImage(terrain, 0, 0);

    const at = (tx, ty) => ({ x: ox + tx * s, y: oy + ty * s });
    const dot = (p, size, fill, stroke) => {
      const z = Math.max(2, Math.round(size * dpr));
      g.fillStyle = fill;
      g.fillRect(Math.round(p.x - z / 2), Math.round(p.y - z / 2), z, z);
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = Math.max(1, dpr);
        g.strokeRect(Math.round(p.x - z / 2) + 0.5, Math.round(p.y - z / 2) + 0.5, z - 1, z - 1);
      }
    };

    // 성문
    const cfg = world.cfg || {};
    const gates = Array.isArray(cfg.gates) ? cfg.gates : (cfg.gate ? [cfg.gate] : []);
    for (const gate of gates) dot(at(gate.x, gate.y), 3.4, '#e8c060', '#241a08');

    // 유물
    const relics = (typeof relicsForMap === 'function') ? relicsForMap(world.region.key) : [];
    for (const relic of relics) dot(at(relic.x, relic.y), 2.6, '#b07ad8', '#241a08');

    // NPC
    const npcs = (typeof npcsForMap === 'function') ? npcsForMap(world.region.key) : [];
    for (const npc of npcs) dot(at(npc.x, npc.y), 2.8, '#ffe9a8', '#241a08');

    // 몬스터 구름 (지금 지역만)
    if (o.clouds && net.scene && net.scene.clouds && net.mapId === world.region.key) {
      for (const v of net.scene.clouds.values()) {
        if (!v.alive) continue;
        dot(at(v.x, v.y), 2.8, v.isProp ? '#c9a24a' : '#e0705a', '#241a08');
      }
    }

    if (o.labels) {
      // 2026-11-27 — 글자 크기를 지도 칸 크기에 맞춰 잡습니다(늘어난 지도에서 글자가 거대해지는 문제)
      const fs = Math.max(11 * dpr, Math.min(14 * dpr, Math.round(s * 2.6)));
      g.font = fs + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      g.textBaseline = 'middle';
      const placed = [];
      const label = (text, p, color, align) => {
        const tw = g.measureText(text).width;
        if (tw > W * 0.44) return;                       // 지도를 덮을 만큼 긴 이름은 생략
        let x = p.x + (6 * dpr);
        if (align === 'right') x = p.x - tw - (6 * dpr);
        x = Math.max(2, Math.min(W - tw - 2, x));
        const lh = fs * 1.3;
        let y = p.y;
        // 다른 이름과 겹치면 아래로 한 칸씩 밀어서 읽히게 합니다
        for (let i = 0; i < 8; i++) {
          const box = { x: x - 2 * dpr, y: y - lh / 2, w: tw + 4 * dpr, h: lh };
          const hit = placed.some((r) => !(box.x > r.x + r.w || box.x + box.w < r.x || box.y > r.y + r.h || box.y + box.h < r.y));
          if (!hit) break;
          y = y + lh * (i % 2 === 0 ? 1 : -1) * (i + 1) * 0.55;
        }
        y = Math.max(fs, Math.min(H - fs, y));
        placed.push({ x: x - 2 * dpr, y: y - lh / 2, w: tw + 4 * dpr, h: lh });
        g.fillStyle = 'rgba(4, 8, 6, 0.78)';
        g.fillRect(x - 2 * dpr, y - fs * 0.62, tw + 4 * dpr, fs * 1.24);
        g.fillStyle = color;
        g.fillText(text, x, y);
      };
      for (const gate of gates) label(gate.label || '성문', at(gate.x, gate.y), '#ffe9a8', gate.x > world.W * 0.6 ? 'right' : 'left');
      for (const npc of npcs) label(npc.name, at(npc.x, npc.y), '#e8e2c4', npc.x > world.W * 0.65 ? 'right' : 'left');
      for (const relic of relics) label(relic.name || '유물', at(relic.x, relic.y), '#d6b6f0', relic.x > world.W * 0.65 ? 'right' : 'left');
    }

    // 내 캐릭터 — 밝은 점 + 방향 표시 (이름표를 이긴 자리에 마지막으로)
    const me = net.scene && net.scene.me;
    if (o.me && me && net.mapId === world.region.key) {
      const p = at(me.x, me.y);
      const z = Math.max(3, Math.round(3.6 * dpr));
      g.fillStyle = '#bff3d2';
      g.fillRect(Math.round(p.x - z / 2), Math.round(p.y - z / 2), z, z);
      g.strokeStyle = '#08120c';
      g.lineWidth = Math.max(1, dpr);
      g.strokeRect(Math.round(p.x - z / 2) - 0.5, Math.round(p.y - z / 2) - 0.5, z + 1, z + 1);
    }
  }

  /** 실시간 미니맵 (오른쪽 위) */
  function drawMinimap() {
    if (!el.minimap || !net.joined) return;
    const world = miniWorldFor(net.mapId);
    if (!world) return;
    drawMapCanvas(el.minimap, world, { me: true, clouds: true });
  }

  /* ── 2026-12-01 — 제국의 대륙 지도 ──
   * 영무 님이 보내 준 대륙 지도 그림(CONTINENT_MAP.image)을 그대로 배경으로 깔고,
   * config.js의 CONTINENT_NODES 자리에 거점 표시를 찍습니다. 거점을 누르면 그 지역의
   * 크기·권장 레벨·이어진 성문이 아래 설명줄에 나옵니다.
   * 그림을 아직 못 읽었으면(로딩 전·실패) 예전처럼 윤곽만 그려 둡니다. */
  const CONTINENT_ART = (function () {
    const img = new Image();
    const art = { img, ok: false };
    img.onload = () => { art.ok = true; try { drawContinentCanvas(); } catch (_) { /* 아직 화면이 없으면 무시 */ } };
    img.onerror = () => { art.ok = false; };
    img.src = (typeof CONTINENT_MAP !== 'undefined' && CONTINENT_MAP.image)
      ? CONTINENT_MAP.image
      : 'assets/continent/imperial-continent.jpg';
    return art;
  })();

  /** 거점을 눌렀을 때 고른 지역 key (설명줄에 그 지역 이야기를 띄웁니다) */
  let continentPicked = null;
  /** 마지막으로 그린 지도 배치 — 누른 점 → 거점 찾기에 씁니다 */
  let continentLayout = null;

  const CONTINENT_TINT = {
    academy: '#5b5a4e', moon_forest: '#24422e', lumina_island: '#6a5ab0', glacier_island: '#8aa8c4',
    demon_citadel: '#7a2a3a', yailin_port: '#3a6a8a', magic_plains: '#6d8a3a', dwarf_citadel: '#7a7468',
    lava_mountains: '#a04a24', sun_desert: '#c8a45e', forgotten_kingdom: '#8a8060', volcano_island: '#8a3a22'
  };

  /** 지역 하나의 지도 팝업 설명 (거점을 눌렀을 때) */
  function continentNodeNote(key) {
    const region = REGIONS[key];
    if (!region) return '';
    const rec = Array.isArray(region.recommend) ? ' · 권장 Lv.' + region.recommend[0] + '~' + region.recommend[1] : '';
    const links = (region.portals || [])
      .filter((pt) => CONTINENT_NODES[pt.to])
      .map((pt) => (REGIONS[pt.to] ? REGIONS[pt.to].name : pt.to));
    const npcs = (typeof npcsForMap === 'function') ? npcsForMap(key) : [];
    return region.name + ' · ' + region.world.w + '×' + region.world.h + '타일' + rec +
      (links.length ? ' · 이어진 곳: ' + links.join(', ') : '') +
      (npcs.length ? ' · 사람 ' + npcs.length + '명' : '');
  }

  function drawContinentCanvas() {
    const canvas = el.worldMapCanvas;
    if (!canvas || typeof CONTINENT_NODES === 'undefined') return;
    const cssW = canvas.clientWidth || Number(canvas.dataset.cssw) || 0;
    const cssH = canvas.clientHeight || Number(canvas.dataset.cssh) || 0;
    // 2026-11-27 — 숨은 창(폭 0)에서는 그리지 않습니다(늘어나 깨져 보이던 원인)
    if (cssW < 60 || cssH < 30) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const W = Math.max(80, Math.round(cssW * dpr));
    const H = Math.max(48, Math.round(cssH * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#08111f';
    g.fillRect(0, 0, W, H);

    /* 그림 배치 — 비율을 지켜 상자 안에 꼭 맞춥니다(letterbox). */
    const art = CONTINENT_ART;
    let bx = 0;
    let by = 0;
    let bw = W;
    let bh = H;
    if (art.ok) {
      const k = Math.min(W / art.img.naturalWidth, H / art.img.naturalHeight);
      bw = art.img.naturalWidth * k;
      bh = art.img.naturalHeight * k;
      bx = (W - bw) / 2;
      by = (H - bh) / 2;
      g.imageSmoothingEnabled = true;
      g.drawImage(art.img, bx, by, bw, bh);
      // 가장자리를 살짝 어둡게 — 픽셀 UI의 금빛 테두리와 이어지게
      g.strokeStyle = 'rgba(201, 162, 74, 0.55)';
      g.lineWidth = Math.max(1, dpr);
      g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    } else {
      // 그림이 없을 때의 옛 윤곽 (로딩 전 잠깐 보입니다)
      g.fillStyle = 'rgba(52, 86, 58, 0.42)';
      g.beginPath();
      g.moveTo(W * 0.02, H * 0.52);
      g.lineTo(W * 0.22, H * 0.2);
      g.lineTo(W * 0.46, H * 0.26);
      g.lineTo(W * 0.62, H * 0.16);
      g.lineTo(W * 0.94, H * 0.24);
      g.lineTo(W * 0.98, H * 0.66);
      g.lineTo(W * 0.7, H * 0.86);
      g.lineTo(W * 0.34, H * 0.88);
      g.lineTo(W * 0.04, H * 0.74);
      g.closePath();
      g.fill();
    }

    const node = (key) => {
      const n = CONTINENT_NODES[key] || { x: 0.5, y: 0.5 };
      return { x: bx + n.x * bw, y: by + n.y * bh };
    };
    continentLayout = { bx, by, bw, bh, W, H };

    // 길 — 포털로 이어진 거점끼리 (그림의 길 위에 옅은 금빛 점선)
    const drawn = new Set();
    for (const key of Object.keys(CONTINENT_NODES)) {
      const region = REGIONS[key];
      if (!region) continue;
      for (const pt of (region.portals || [])) {
        if (!CONTINENT_NODES[pt.to]) continue;
        const pair = [key, pt.to].sort().join('|');
        if (drawn.has(pair)) continue;
        drawn.add(pair);
        const a = node(key);
        const b = node(pt.to);
        g.strokeStyle = 'rgba(255, 226, 150, 0.42)';
        g.lineWidth = Math.max(1.2, 1.4 * dpr);
        g.setLineDash([Math.max(2, 3 * dpr), Math.max(2, 3 * dpr)]);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
        g.setLineDash([]);
      }
    }

    /* 거점 표시 — 지도에 그려진 이름표를 가리지 않도록 '테두리 고리'만 얹습니다.
     * 지금 지역은 금빛 고리 + '지금', 누른 거점은 흰 고리 + 이름표를 답니다. */
    const ring = Math.max(7 * dpr, W * 0.0115);
    CONTINENT_ROUTE.forEach((key, i) => {
      if (!REGIONS[key] || !CONTINENT_NODES[key]) return;
      const p = node(key);
      const now = key === net.mapId;
      const picked = key === continentPicked;
      g.lineWidth = Math.max(1.2, (now || picked ? 2.2 : 1.4) * dpr);
      g.strokeStyle = now ? 'rgba(255, 236, 168, 0.95)' : (picked ? 'rgba(255, 255, 255, 0.9)' : 'rgba(226, 196, 112, 0.72)');
      g.beginPath();
      g.arc(p.x, p.y, now ? ring * 1.32 : ring, 0, Math.PI * 2);
      g.stroke();
      if (now) {
        g.strokeStyle = 'rgba(255, 236, 168, 0.45)';
        g.lineWidth = Math.max(1, dpr);
        g.beginPath();
        g.arc(p.x, p.y, ring * 1.95, 0, Math.PI * 2);
        g.stroke();
      }
      if (now || picked) {
        const fs2 = Math.max(9, Math.round(9.5 * dpr));
        g.font = 'bold ' + fs2 + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const label = (now ? '지금 · ' : '') + (REGIONS[key] ? REGIONS[key].name : key);
        const tw = g.measureText(label).width;
        let lx = p.x;
        let ly = p.y - ring * 2.6;
        lx = Math.max(tw / 2 + 4 * dpr, Math.min(W - tw / 2 - 4 * dpr, lx));
        ly = Math.max(fs2 + 2 * dpr, ly);
        g.fillStyle = 'rgba(4, 10, 8, 0.86)';
        g.fillRect(lx - tw / 2 - 4 * dpr, ly - fs2 * 0.72, tw + 8 * dpr, fs2 * 1.44);
        g.strokeStyle = now ? 'rgba(255, 214, 120, 0.9)' : 'rgba(255, 255, 255, 0.55)';
        g.lineWidth = Math.max(1, dpr);
        g.strokeRect(lx - tw / 2 - 4 * dpr, ly - fs2 * 0.72, tw + 8 * dpr, fs2 * 1.44);
        g.fillStyle = now ? '#ffe9a8' : '#f4f6f2';
        g.fillText(label, lx, ly);
      }
    });

    // 지도 위에 번호를 적지 않습니다 — 번호는 아래 동선 목록(1 빙하의 섬 → 2 제국 아카데미 …)에 있습니다.
  }

  /** 대륙 지도 누르기 — 가장 가까운 거점을 고르고 설명줄을 바꿉니다. */
  function bindContinentClick() {
    const canvas = el.worldMapCanvas;
    if (!canvas) return;
    canvas.style.cursor = 'pointer';
    canvas.addEventListener('click', (ev) => {
      const lay = continentLayout;
      if (!lay || !lay.bw) return;
      const rect = canvas.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (lay.W / Math.max(1, rect.width));
      const y = (ev.clientY - rect.top) * (lay.H / Math.max(1, rect.height));
      let best = null;
      let bestD = Infinity;
      for (const key of Object.keys(CONTINENT_NODES)) {
        const n = CONTINENT_NODES[key];
        const nx = lay.bx + n.x * lay.bw;
        const ny = lay.by + n.y * lay.bh;
        const d = Math.hypot(x - nx, y - ny);
        if (d < bestD) { bestD = d; best = key; }
      }
      if (!best || bestD > Math.max(20, lay.W * 0.055)) return;
      continentPicked = continentPicked === best ? null : best;
      drawContinentCanvas();
      if (continentPicked) {
        if (el.mapNote) el.mapNote.textContent = continentNodeNote(continentPicked);
      } else {
        renderMapModal();          // 고른 거점을 풀면 원래 설명줄로 돌아갑니다
      }
    });
  }
  bindContinentClick();

  /** 지도 팝업 — 대륙 지도 + 지금 지역 지도 + 세계 동선 */
  function renderMapModal() {
    const world = miniWorldFor(net.mapId);
    // 2026-11-27 — 지역 지도 칸은 지역마다 다릅니다. 상자 크기를 지도 비율에 맞춰 직접 잡아
    // 늘어나지도, 옆에 빈 자리가 크게 남지도 않게 합니다.
    if (el.mapCanvas && world) {
      const wrap = el.mapCanvas.parentElement;
      const avail = Math.max(120, (wrap ? wrap.clientWidth : 520) - 8);
      const ratio = world.W / world.H;
      const maxH = Math.max(150, Math.min(window.innerHeight * 0.44, 360));
      let w = avail;
      let h = w / ratio;
      if (h > maxH) { h = maxH; w = h * ratio; }
      el.mapCanvas.style.width = Math.round(w) + 'px';
      el.mapCanvas.style.height = Math.round(h) + 'px';
      el.mapCanvas.style.aspectRatio = world.W + ' / ' + world.H;
      el.mapCanvas.style.margin = '0 auto';
      drawMapCanvas(el.mapCanvas, world, { me: true, clouds: true, labels: true });
    }
    drawContinentCanvas();
    if (el.mapRegionName) {
      const region = REGIONS[net.mapId] || REGIONS[DEFAULT_MAP];
      el.mapRegionName.textContent = region.name;
    }
    if (el.mapRoute) {
      el.mapRoute.textContent = '';
      WORLD_ROUTE.forEach((step, i) => {
        if (i) {
          const arrow = document.createElement('span');
          arrow.className = 'route-arrow';
          arrow.textContent = '→';
          el.mapRoute.appendChild(arrow);
        }
        const s = document.createElement('span');
        s.className = 'route-step' + (step.key === net.mapId ? ' now' : '');
        /* 2026-12-01 — 대륙 동선은 지도 순서(번호)를 붙여 지도와 짝을 맞춥니다. */
        const isNode = typeof CONTINENT_NODES !== 'undefined' && CONTINENT_NODES[step.key];
        const num = (typeof CONTINENT_ROUTE !== 'undefined') ? CONTINENT_ROUTE.indexOf(step.key) : -1;
        s.textContent = (isNode && num >= 0 ? (num + 1) + ' ' : '') + step.name;
        el.mapRoute.appendChild(s);
      });
    }
    if (el.mapNote) {
      const region = REGIONS[net.mapId] || REGIONS[DEFAULT_MAP];
      const npcs = (typeof npcsForMap === 'function') ? npcsForMap(net.mapId) : [];
      const relics = (typeof relicsForMap === 'function') ? relicsForMap(net.mapId) : [];
      const rec = Array.isArray(region.recommend) ? ' · 권장 ★Lv.' + region.recommend[0] + '~' + region.recommend[1] : '';
      // 2026-11-27 — 맵에 NPC·유물이 없을 때는 그 자리를 비워 두고 안내만 남깁니다.
      el.mapNote.textContent = region.name + ' · ' + (world ? world.W + '×' + world.H : '?') + ' 타일' + rec +
        (npcs.length ? ' · NPC ' + npcs.length + '명 (' + npcs.map((n) => n.name).join(', ') + ')' : '') +
        (relics.length ? ' · 유물 ' + relics.map((r) => r.name).join(', ') : '') +
        ' · 밝은 점이 나, 금색이 성문' + (relics.length ? ', 보라가 유물' : '');
    }
  }

  /* ─────────────────────── NPC 도트 초상화 ─────────────────────── */

  const NPC_TEXTURES = {
    instructor: 'npc-instructor',
    chief: 'npc-chief',
    guard: 'npc-guard',
    admission: 'npc-admission',
    ranger: 'npc-ranger',
    // Step 9 — 2막 조우 (마왕의 부하 · 마왕)
    envoy: 'npc-envoy',
    warlord: 'npc-warlord'
  };

  function textureSource(key) {
    const game = window.__game;
    if (!game || !game.textures || !game.textures.exists(key)) return null;
    try {
      return game.textures.get(key).getSourceImage() || null;
    } catch (_) {
      return null;
    }
  }

  /** 그림 키 → 실제 텍스처 키 (Step 8c — 시트 그림이 있으면 'art-*'를 씀) */
  function npcTextureFor(look) {
    const name = NPC_TEXTURES[look] ? look : 'instructor';
    const game = window.__game;
    const art = 'art-npc_' + name;
    if (game && game.textures && game.textures.exists(art)) return art;
    return NPC_TEXTURES[name];
  }

  /** NPC 그림을 초상화 칸(64×104)에 비율을 지켜 그린 데이터 URL */
  function npcPortraitDataUrl(look) {
    const src = textureSource(npcTextureFor(look));
    if (!src) return null;
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 104;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const sw = src.width || 16;
    const sh = src.height || 26;
    const k = Math.min(cv.width / sw, cv.height / sh);
    const dw = Math.round(sw * k);
    const dh = Math.round(sh * k);
    g.drawImage(src, Math.round((cv.width - dw) / 2), cv.height - dh, dw, dh);
    return cv.toDataURL('image/png');
  }

  /** 유물 그림의 일부를 잘라 초상화로 (Step 9 — 유물마다 그림이 다름) */
  function relicPortraitDataUrl(look) {
    const isArmor = look === 'armor';
    const opt = isArmor ? ['relic-armor'] : ['art-relic_stele', 'relic-mural'];
    let src = null;
    for (const key of opt) {
      src = textureSource(key);
      if (src) break;
    }
    if (!src) return null;
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 74;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const sw = src.width || 192;
    const sh = src.height || 144;
    const k = Math.min(cv.width / sw, cv.height / sh);
    const dw = Math.round(sw * k);
    const dh = Math.round(sh * k);
    g.drawImage(src, Math.round((cv.width - dw) / 2), Math.round((cv.height - dh) / 2), dw, dh);
    return cv.toDataURL('image/png');
  }

  function setDialogPortrait(box, img, url, photo) {
    if (!box || !img) return;
    box.classList.toggle('photo', !!url && !!photo);
    if (url) {
      img.src = url;
      box.classList.remove('empty');
    } else {
      box.classList.add('empty');
      img.removeAttribute('src');
    }
  }

  /* ─────────────────── 메뉴 창(내정보·기술·아이템·설정) ─────────────────── */

  const SHEET_NAMES = ['info', 'skill', 'item', 'settings', 'map', 'help'];

  function sheetByName(name) {
    return {
      info: el.sheetInfo,
      skill: el.sheetSkill,
      item: el.sheetItem,
      settings: el.sheetSettings,
      map: el.mapModal,
      help: el.sheetHelp
    }[name] || null;
  }

  /** 대화·전직·조사 창이 열려 있으면 필드 이동을 잠급니다. */
  function fieldShouldLock() {
    return !!(net.jobOpen || net.sheetOpen ||
      (el.npcDialog && !el.npcDialog.classList.contains('hidden')) ||
      (el.relicPanel && !el.relicPanel.classList.contains('hidden')));
  }

  function syncFieldLock() {
    if (net.scene && !net.inBattle) net.scene.setLocked(fieldShouldLock());
  }

  function closeSheets(keepLock) {
    for (const name of SHEET_NAMES) {
      const node = sheetByName(name);
      if (node) node.classList.remove('show');
    }
    for (const btn of [el.menuInfo, el.menuSkill, el.menuItem, el.menuSettings]) {
      if (btn) btn.classList.remove('on');
    }
    net.sheetOpen = null;
    if (!keepLock) syncFieldLock();
  }

  function openSheet(name) {
    const node = sheetByName(name);
    if (!node) return;
    closeSheets(true);
    net.sheetOpen = name;
    // 2026-11-27 — 먼저 보이게(show) 해야 지도 캔버스의 실제 크기를 잴 수 있습니다.
    // (예전에는 숨은 상태에서 그려 160×130 짜리 그림이 늘어나 지도가 깨져 보였습니다)
    node.classList.add('show');
    if (name === 'info') renderInfoSheet();
    else if (name === 'skill') renderSkillSheet();
    else if (name === 'item') renderItemSheet();
    else if (name === 'settings') renderSettingsSheet();
    else if (name === 'map') renderMapModal();
    const btn = { info: el.menuInfo, skill: el.menuSkill, item: el.menuItem, settings: el.menuSettings }[name];
    if (btn) btn.classList.add('on');
    // 레이아웃이 끝난 뒤 한 번 더 — 첫 프레임에는 캔버스 폭이 0일 수 있습니다.
    if (name === 'map') {
      window.requestAnimationFrame(() => { if (net.sheetOpen === 'map') renderMapModal(); });
      window.setTimeout(() => { if (net.sheetOpen === 'map') renderMapModal(); }, 180);
    }
    syncFieldLock();
  }

  function toggleSheet(name) {
    if (net.sheetOpen === name) closeSheets();
    else openSheet(name);
  }

  function sheetRow(label, value) {
    const row = document.createElement('div');
    row.className = 'sheet-row';
    const l = document.createElement('span');
    l.className = 'sl';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'sv';
    if (value instanceof Node) v.appendChild(value);
    else v.textContent = (value === null || value === undefined || value === '') ? '—' : String(value);
    row.appendChild(l);
    row.appendChild(v);
    return row;
  }

  function sheetBar(label, value, max, kind) {
    const wrap = document.createElement('span');
    wrap.className = 'bar-pair';
    const bar = document.createElement('span');
    bar.className = 'bar-mini ' + kind;
    const fill = document.createElement('i');
    const m = Math.max(1, Math.round(Number(max) || 1));
    const v = Math.max(0, Math.min(m, Math.round(Number(value) || 0)));
    fill.style.width = Math.round((v / m) * 100) + '%';
    bar.appendChild(fill);
    const num = document.createElement('span');
    num.textContent = v + ' / ' + m;
    wrap.appendChild(bar);
    wrap.appendChild(num);
    return sheetRow(label, wrap);
  }

  /** 상형문자 이미지 노드 */
  function runeImg(element, cls) {
    const img = document.createElement('img');
    img.className = cls || 'skill-rune';
    img.alt = '';
    img.draggable = false;
    img.src = runeDataUrl(element, ELEMENTS[element], 5);
    return img;
  }

  function renderInfoSheet() {
    const body = el.sheetInfoBody;
    if (!body) return;
    body.textContent = '';
    const st = levelStats(net.level || 1);
    const def = net.element ? ELEMENTS[net.element] : null;
    const s = net.stats || {};

    body.appendChild(sheetRow('이름', net.nickname || '—'));
    body.appendChild(sheetRow('성별', net.gender === 'female' ? '여자' : '남자'));

    if (def) {
      const wrap = document.createElement('span');
      wrap.textContent = def.aura + ' ';
      const chip = document.createElement('span');
      chip.className = 'el-chip';
      chip.textContent = def.name;
      chip.style.setProperty('--el', def.badge);
      wrap.appendChild(chip);
      body.appendChild(sheetRow('오러', wrap));
    } else {
      body.appendChild(sheetRow('오러', noNpcs() ? '아직 없음 — 기술 창에서 고르세요' : '아직 없음 — 전직 교관에게 배우세요'));
    }

    body.appendChild(sheetRow('레벨', 'Lv.' + st.level + ' · 최대 HP ' + st.maxHp));
    body.appendChild(sheetBar('체력 HP', net.hp, net.maxHp, 'hp'));
    body.appendChild(sheetBar('마나 MP', net.mp, net.maxMp, 'mp'));
    body.appendChild(sheetBar('경험치 EXP', net.exp, net.maxExp, 'exp'));

    const battles = Number(s.battles) || 0;
    const wins = Number(s.wins) || 0;
    const falls = Number(s.falls) || 0;
    const flees = Number(s.flees) || 0;
    body.appendChild(sheetRow('전적', (battles || wins || falls)
      ? battles + '전 ' + wins + '승 ' + falls + '패' + (flees ? ' · ' + flees + '도망' : '')
      : '아직 전투 기록이 없습니다'));

    const atk = (B.playerDamage[0] + st.atkBonus) + '~' + (B.playerDamage[1] + st.atkBonus);
    const skillText = def
      ? def.skill.name + ' ' + (def.skill.damage[0] + st.skillBonus) + '~' + (def.skill.damage[1] + st.skillBonus)
      : '검기 없음';
    body.appendChild(sheetRow('공격력', '때리기 ' + atk + ' · ' + skillText));

    const note = document.createElement('div');
    note.className = 'sheet-note';
    note.textContent = '수치는 서버가 판정합니다. 마나(MP)는 아직 쓰는 기술이 없어 늘 가득 찬 상태로 보여 줍니다.';
    body.appendChild(note);
  }

  /**
   * 2026-12-01 — 기술 창 (S): 배운 스킬과 장착 15칸을 관리합니다 (피드백 1번).
   * 배운 스킬 = 오러 4단계 검기 + 공통 검술 3가지 (레벨로 열립니다).
   * 장착/해제는 서버가 판정하고(skill:equip / skill:unequip) 결과만 그립니다.
   */
  function renderSkillSheet() {
    const body = el.sheetSkillBody;
    if (!body) return;
    body.textContent = '';
    const st = levelStats(net.level || 1);
    const key = net.element;
    const def = key ? ELEMENTS[key] : null;

    /* ── 머리: 내 오러 (없으면 안내) ── */
    if (def) {
      const top = document.createElement('div');
      top.className = 'skill-top';
      const box = document.createElement('div');
      box.className = 'skill-rune-box';
      box.appendChild(runeImg(key, 'skill-rune'));
      const meta = document.createElement('div');
      meta.className = 'skill-meta';
      const nm = document.createElement('div');
      nm.className = 'skill-name';
      nm.textContent = def.className || def.aura;
      const sub = document.createElement('div');
      sub.className = 'skill-sub';
      sub.textContent = def.aura + ' · ' + def.effectText;
      const dmg = document.createElement('div');
      dmg.className = 'skill-dmg';
      dmg.textContent = '기본 검기 피해 ' + (def.skill.damage[0] + st.skillBonus) + '~' + (def.skill.damage[1] + st.skillBonus) +
        ' · 한 번 정한 오러는 바꿀 수 없습니다';
      meta.appendChild(nm);
      meta.appendChild(sub);
      meta.appendChild(dmg);
      top.appendChild(box);
      top.appendChild(meta);
      body.appendChild(top);

      const mu = elementMatchup(key);
      const tags = document.createElement('div');
      tags.className = 'tag-row';
      if (mu.good && ELEMENTS[mu.good]) {
        const t = document.createElement('span');
        t.className = 'tag good';
        t.textContent = '유리 ' + ELEMENTS[mu.good].name + ' ×' + SKILL.advantageMultiplier;
        tags.appendChild(t);
      }
      if (mu.weak && ELEMENTS[mu.weak]) {
        const t = document.createElement('span');
        t.className = 'tag weak';
        t.textContent = '불리 ' + ELEMENTS[mu.weak].name + ' ×' + SKILL.weakMultiplier;
        tags.appendChild(t);
      }
      if (tags.children.length) body.appendChild(sheetRow('상성', tags));
    } else {
      const none = document.createElement('div');
      none.className = 'sheet-note';
      none.textContent = '아직 오러가 없습니다. 제국 아카데미의 오러 교관에게 말을 걸어 오러를 고르세요. ' +
        '(한 번 정하면 바꿀 수 없습니다) 공통 검술만 먼저 익혀 둘 수 있습니다.';
      body.appendChild(none);
    }

    /* ── 장착 15칸 ── */
    const equipped = (net.skills || []).filter((id) => SKILLS[id]);
    const cap = document.createElement('div');
    cap.className = 'sheet-row';
    const capL = document.createElement('span');
    capL.className = 'sl';
    capL.textContent = '장착 스킬';
    const capR = document.createElement('span');
    capR.className = 'sv';
    capR.textContent = equipped.length + ' / ' + SKILL_SLOTS;
    cap.appendChild(capL);
    cap.appendChild(capR);
    body.appendChild(cap);

    const slots = document.createElement('div');
    slots.className = 'skill-slots';
    for (let i = 0; i < SKILL_SLOTS; i++) {
      const cell = document.createElement('div');
      cell.className = 'skill-slot' + (equipped[i] ? ' filled' : '');
      const idn = equipped[i];
      if (idn) {
        const sk = SKILLS[idn];
        cell.textContent = sk.icon || '·';
        cell.title = sk.name + ' — ' + (sk.note || '');
      }
      slots.appendChild(cell);
    }
    body.appendChild(slots);

    /* ── 배운 스킬 목록 (장착/해제) ── */
    const known = knownSkills(key, net.level || 1);
    const learned = document.createElement('div');
    learned.className = 'skill-learned';
    const title = document.createElement('div');
    title.className = 'sheet-note';
    title.textContent = '배운 스킬 ' + known.length + '개 — 눌러서 장착 / 해제';
    learned.appendChild(title);

    for (const sk of known) {
      const row = document.createElement('div');
      row.className = 'skill-line' + (equipped.includes(sk.id) ? ' on' : '');

      const ico = document.createElement('span');
      ico.className = 'sk-ico';
      ico.textContent = sk.icon || '·';

      const mid = document.createElement('div');
      mid.className = 'sk-mid';
      const nm = document.createElement('div');
      nm.className = 'sk-name';
      nm.textContent = sk.name + (sk.element ? '' : ' (공통)');
      const note = document.createElement('div');
      note.className = 'sk-note';
      const dmg = sk.damage[1] > 0
        ? '피해 ' + (sk.damage[0] + (sk.element ? st.skillBonus : 0)) + '~' + (sk.damage[1] + (sk.element ? st.skillBonus : 0))
        : (sk.note || '');
      note.textContent = dmg + ' · 쿨 ' + sk.cd + '턴 · ' + (sk.effectText || '');
      mid.appendChild(nm);
      mid.appendChild(note);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sk-btn' + (equipped.includes(sk.id) ? ' off' : '');
      btn.textContent = equipped.includes(sk.id) ? '해제' : '장착';
      btn.addEventListener('click', () => {
        if (!net.socket || !net.socket.connected || !net.joined) return;
        btn.disabled = true;
        net.socket.emit(equipped.includes(sk.id) ? 'skill:unequip' : 'skill:equip', { skillId: sk.id });
        window.setTimeout(() => { if (btn) btn.disabled = false; }, 600);
      });

      row.appendChild(ico);
      row.appendChild(mid);
      row.appendChild(btn);
      learned.appendChild(row);
    }
    body.appendChild(learned);

    const how = document.createElement('div');
    how.className = 'sheet-note';
    how.textContent = '전투에서 게이지가 가득 차면 캐릭터 둘레의 `스킬` 단추로 장착한 스킬을 골라 씁니다.';
    body.appendChild(how);
  }

  const ITEM_SLOTS = 24;

  /**
   * 2026-12-01 — 아이템 창 (I): 골드와 소지품, 필드에서 쓰는 회복 아이템 (피드백 5번).
   */
  function renderItemSheet() {
    const body = el.sheetItemBody;
    if (!body) return;
    body.textContent = '';

    const goldRow = document.createElement('div');
    goldRow.className = 'shop-gold';
    const gl = document.createElement('span');
    gl.textContent = '소지 골드';
    const gv = document.createElement('b');
    gv.textContent = (Number(net.gold) || 0) + ' G';
    goldRow.appendChild(gl);
    goldRow.appendChild(gv);
    body.appendChild(goldRow);

    const inv = net.inventory || {};
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && ITEMS[id]);
    const grid = document.createElement('div');
    grid.className = 'item-grid';
    for (let i = 0; i < ITEM_SLOTS; i++) {
      const cell = document.createElement('div');
      cell.className = 'item-slot';
      const id = ids[i];
      if (id) {
        const it = ITEMS[id];
        cell.classList.add('filled');
        cell.title = it.name + ' — ' + it.note;
        const ico = document.createElement('span');
        ico.className = 'item-ico';
        ico.textContent = it.icon;
        const cnt = document.createElement('span');
        cnt.className = 'slot-key';
        cnt.textContent = '×' + inv[id];
        cell.appendChild(ico);
        cell.appendChild(cnt);
      }
      grid.appendChild(cell);
    }
    body.appendChild(grid);

    if (ids.length) {
      const list = document.createElement('div');
      list.className = 'skill-learned';
      for (const id of ids) {
        const it = ITEMS[id];
        const row = document.createElement('div');
        row.className = 'skill-line on';
        const ico = document.createElement('span');
        ico.className = 'sk-ico';
        ico.textContent = it.icon;
        const mid = document.createElement('div');
        mid.className = 'sk-mid';
        const nm = document.createElement('div');
        nm.className = 'sk-name';
        nm.textContent = it.name + ' ×' + inv[id];
        const note = document.createElement('div');
        note.className = 'sk-note';
        note.textContent = it.note;
        mid.appendChild(nm);
        mid.appendChild(note);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sk-btn';
        btn.textContent = '사용';
        btn.addEventListener('click', () => {
          if (!net.socket || !net.socket.connected || !net.joined) return;
          btn.disabled = true;
          net.socket.emit('item:use', { itemId: id });
          window.setTimeout(() => { if (btn) btn.disabled = false; }, 700);
        });
        row.appendChild(ico);
        row.appendChild(mid);
        row.appendChild(btn);
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const note = document.createElement('div');
    note.className = 'sheet-note';
    note.textContent = '아이템 칸 ' + ITEM_SLOTS + '개 — 회복 아이템은 여기서 쓰거나, 전투 중 `아이템` 단추로 씁니다. ' +
      '물약은 마을·아카데미·항구·성채의 상점에서 삽니다.';
    body.appendChild(note);
  }

  function renderSettingsSheet() {
    if (el.setStatus) el.setStatus.textContent = (el.status && el.status.textContent) || '—';
    if (el.setChar) {
      const def = net.element ? ELEMENTS[net.element] : null;
      el.setChar.textContent = net.joined
        ? (net.nickname || '—') + ' · Lv.' + (net.level || 1) + ' · ' + (def ? def.aura : '오러 없음')
        : '아직 게임에 들어가지 않았습니다';
    }
    if (el.setMap) el.setMap.textContent = regionNameOf(net.mapId);
    // 타이틀에서 열었을 때는 '캐릭터 바꾸기·로그아웃'을 감춥니다(아직 게임에 들어가지 않았음)
    if (el.sheetSettingsActions) el.sheetSettingsActions.classList.toggle('hidden', !net.joined);
    syncAudioToggles();
  }

  /* ── Step 8b — 배경음 · 효과음 · 타격 이펙트 토글 ──
   * 상태는 audio.js가 localStorage('sword-academy:audio')에 저장합니다.
   * 화면의 스위치는 그 값을 그대로 비춥니다(aria-checked).
   */
  const AUDIO_TOGGLES = [];

  function syncAudioToggles() {
    if (!AUDIO_TOGGLES.length) {
      AUDIO_TOGGLES.push([el.tglBgm, 'bgm'], [el.tglSfx, 'sfx'], [el.tglFx, 'fx']);
    }
    for (const [node, key] of AUDIO_TOGGLES) {
      if (!node) continue;
      const on = !!AU.get(key);
      node.setAttribute('aria-checked', on ? 'true' : 'false');
      const st = node.querySelector('.tgl-state');
      if (st) st.textContent = on ? '켜짐' : '꺼짐';
    }
  }

  function bindAudioToggles() {
    if (!AUDIO_TOGGLES.length) {
      AUDIO_TOGGLES.push([el.tglBgm, 'bgm'], [el.tglSfx, 'sfx'], [el.tglFx, 'fx']);
    }
    for (const [node, key] of AUDIO_TOGGLES) {
      if (!node) continue;
      node.addEventListener('click', () => {
        AU.toggle(key);
        sfx('toggle');
        syncAudioToggles();
      });
    }
    syncAudioToggles();
  }

  bindAudioToggles();

  /* 버튼을 누를 때마다 가벼운 클릭음 (전투 커맨드·토글은 따로 자기 소리를 냅니다) */
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (t.closest('#battle-cmds')) return;
    if (t.id && t.id.indexOf('tgl-') === 0) return;
    sfx('click');
  }, true);

  /* ───────────────────────── UI ───────────────────────── */

  const ui = {
    setError(msg) {
      if (!el.err) return;
      el.err.textContent = msg || '';
      el.err.classList.toggle('show', !!msg);
    },
    setStatus(msg, tone) {
      if (!el.status) return;
      el.status.textContent = msg;
      el.status.dataset.tone = tone || '';
    },
    enterGame() {
      /* 로그인·캐릭터 화면을 모두 내리고 게임 HUD를 올립니다. */
      for (const node of [el.start, el.charSelect, el.charCreate]) {
        if (!node) continue;
        node.classList.add('hidden');
        if (node === el.start) {
          node.classList.add('gone');
          node.style.display = 'none';
        }
      }
      el.hud.classList.remove('hidden');
      layoutQuestHud();
      drawHudRing();
      drawMinimap();
      bgm('field');
    },
    log(text, kind) {
      const line = document.createElement('div');
      line.className = 'log-line' + (kind ? ' ' + kind : '');
      line.textContent = text;
      el.log.appendChild(line);
      while (el.log.children.length > 6) el.log.removeChild(el.log.firstChild);
      setTimeout(() => {
        line.classList.add('fade');
        setTimeout(() => line.remove(), 900);
      }, 9000);
    },
    setHp(hp, maxHp) {
      if (!Number.isFinite(hp) || !Number.isFinite(maxHp)) return;
      const m = Math.max(1, Math.round(maxHp));
      const h = Math.max(0, Math.min(m, Math.round(hp)));
      net.hp = h;
      net.maxHp = m;
      if (el.hpNum) el.hpNum.textContent = h + '/' + m;
      drawHudRing();
    },
    /** Step 5 · 8 — 레벨 · HP · EXP를 왼쪽 아래 원형 HUD에 반영 */
    setProfile(p) {
      if (!p) return;
      if (Number.isFinite(p.level)) {
        net.level = p.level;
        if (el.lv) el.lv.textContent = String(p.level);
      }
      if (Number.isFinite(p.maxHp)) net.maxHp = p.maxHp;
      if (Number.isFinite(p.exp)) net.exp = p.exp;
      if (Number.isFinite(p.maxExp)) net.maxExp = p.maxExp;
      if (p.stats) net.stats = p.stats;
      if (Number.isFinite(p.hp) && Number.isFinite(p.maxHp)) this.setHp(p.hp, p.maxHp);
      this.setExp(net.exp, net.maxExp);
    },
    setExp(exp, maxExp) {
      const m = Math.max(1, Math.round(Number(maxExp) || 1));
      const e = Math.max(0, Math.min(m, Math.round(Number(exp) || 0)));
      net.exp = e;
      net.maxExp = m;
      if (el.expNum) el.expNum.textContent = e + '/' + m;
      drawHudRing();
    }
  };

  /* ─────────────────────── 네트워크 ─────────────────────── */

  const net = {
    socket: null,
    id: null,
    nickname: '',
    gender: 'male',
    characterId: null,
    accountId: null,
    element: null,
    mapId: DEFAULT_MAP,
    level: 1,
    exp: 0,
    maxExp: 20,
    maxHp: B.playerHp,
    joined: false,
    pending: null,              // { characterId, resume } — 입장 대기
    pendingMap: null,           // 전투 화면이 끝난 뒤 적용할 지역 이동
    resumeAttempt: false,
    scene: null,
    battleScene: null,
    inBattle: false,
    clouds: null,
    pendingWelcome: null,        // Step 8c — 씬이 서기 전에 도착한 welcome
    cooldowns: {},
    firstJoinDone: false,
    jobOpen: false,
    quests: null,               // Step 6 — 서버가 보낸 퀘스트 장부
    story: null,                // Step 7 — 서버가 보낸 스토리 장면 장부
    dialogOpen: false,
    hp: B.playerHp,             // Step 8 — 원형 HUD 게이지용 현재 값
    mp: 50,                     // 아직 마나를 쓰는 기술은 없어 늘 가득 찬 상태입니다
    maxMp: 50,
    stats: null,                // 전적 (서버가 보내 준 값)
    gold: 0,                    // 2026-12-01 — 상점에서 쓰는 골드
    inventory: {},              // 소지 아이템 { 'potion-s': 2 }
    skills: [],                 // 장착 스킬 id (최대 15칸)
    shopOpen: false,            // 상점 창
    sheetOpen: null             // 열려 있는 메뉴 창
  };

  /* ── Step 5 — 지역 씬 갈아타기 ──
   * 서버가 보내 준 welcome/map:changed에는 그 지역 사람·구름·내 좌표가 모두 들어 있습니다.
   * 지금 그리고 있는 지역과 다르면 지금 씬을 멈추고 새 지역 씬을 시작합니다. */

  function sceneFor(mapId) {
    const r = REGIONS[mapId] || REGIONS[DEFAULT_MAP];
    return r.sceneKey;
  }

  function applyWelcome(d) {
    const mapId = d.mapId || DEFAULT_MAP;
    net.mapId = mapId;
    const key = sceneFor(mapId);
    const cur = net.scene;
    if (cur && cur.scene.key !== key) {
      cur.scene.start(key, { welcome: d });
      return;
    }
    if (cur) {
      net.pendingWelcome = null;
      cur.onWelcome(d);
      cur.applyCloudStates(d.clouds);
      if (typeof ED !== 'undefined' && ED.onScene) ED.onScene(cur);   // 개발자 모드 배치 편집
      return;
    }
    if (window.__game) {
      // Step 8c — 시트 PNG를 preload하는 동안에는 아직 씬의 create()가 돌기 전이라
      // net.scene이 비어 있습니다. 그때 온 welcome은 잠시 들고 있다가,
      // 기본 지역 씬이 create()에서 확인해 제 지역이면 그대로 적용하고
      // 다른 지역이면 그 씬으로 넘깁니다(씬을 두 번 start하지 않습니다).
      net.pendingWelcome = d;
      if (!net.scene && window.__sceneReady) {
        const curKey = window.__regionSceneKey;
        if (curKey && curKey !== key && window.__game.scene.isActive(curKey)) {
          window.__game.scene.getScene(curKey).scene.start(key, { welcome: d });
        }
      }
    }
  }

  function applyMapChanged(d) {
    net.pendingMap = null;
    net.inBattle = false;
    net.mapId = d.mapId || DEFAULT_MAP;
    ui.setProfile(d.you || {});
    closeDialog();

    if (battleUI.active) {
      battleUI.active = false;
      battleUI.closeRing();
      el.battleUi.classList.remove('show');
      if (el.ring) el.ring.classList.remove('live', 'full');
      if (el.ringCd) el.ringCd.classList.remove('show');
      el.hud.classList.remove('in-battle');
      battleUI.hideBanner();
    }
    const game = window.__game;
    if (game && game.scene.isActive('battle')) game.scene.stop('battle');

    const key = sceneFor(d.mapId);
    const cur = net.scene;
    if (cur) cur.scene.start(key, { welcome: d });
    else if (game) game.scene.start(key, { welcome: d });

    const name = regionNameOf(d.mapId);
    const FLAVOR = {
      plains: ' 성문 밖은 몬스터가 더 세다. 조심해서 사냥하자.',
      academy: noNpcs() ? ' 광장 북쪽 계단 위가 교무관이다.' : ' 광장 북쪽 계단 위가 교무관이다. 교관이 첫 수업을 기다린다.',
      forest: ' 숲 안쪽에 폐허가 있다. 야생 몬스터가 돌아다니니 조심하자.',
      swamp: ' 안개가 짙다. 물웅덩이를 피해 늪길을 따라가자.',
      canyon: noNpcs() ? ' 바위 벽 사이로 길이 난다.' : ' 바위 벽 사이로 길이 난다. 협곡 깊숙한 곳에 누군가 서 있다.',
      frost_peak: ' 숨이 하얗게 언다. 눈보라를 피해 능선을 넘자.',
      frozen_ruins: ' 얼어붙은 제단이 있는 폐허다. 아직 아무것도 알지 못한다.',
      /* 2026-11-28 — 작은 건물 안 */
      village_house: ' 난롯불이 따뜻하다. 잠시 쉬어 가자.',
      village_inn: ' 식사 냄새가 가득하다. 여관 안은 조용하다.',
      academy_library: ' 책 냄새가 가득하다. 발소리를 낮추자.',
      academy_shop: ' 진열대에 모험에 쓸 물건이 늘어서 있다.',
      academy_hall: ' 층층이 이어진 대강당이다. 붉은 카펫 계단을 따라 4층까지 올라가 보자.'
    };
    const flavor = FLAVOR[d.mapId] || '';
    const regionNow = REGIONS[d.mapId];
    const isRoom = !!(regionNow && regionNow.world && regionNow.world.indoor);
    ui.log(withRo(name) + (isRoom ? ' 들어갔습니다.' : ' 이동했습니다.') + flavor, 'system');
    sfx('portal');
    bgm('field');
    if (d.quests) applyQuests(d.quests);
    updateHudIdentity();
    layoutHud();
    drawMinimap();
  }

  // 서버 시계와의 차이 (구름 위치·재진입 쿨다운을 같은 시각 기준으로 계산)
  const clock = { offset: 0 };

  function serverNow() {
    return Date.now() + clock.offset;
  }

  function syncClock(serverNowValue) {
    if (Number.isFinite(serverNowValue)) clock.offset = serverNowValue - Date.now();
  }

  function initSocket() {
    const socket = io({
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      timeout: 10000,
      // 새로고침으로 페이지를 떠날 때 남아 있던 polling 요청이 서버에서 400을 받지 않게
      // 미리 연결을 닫습니다 (콘솔 오류 방지).
      closeOnBeforeunload: true
    });
    net.socket = socket;

    socket.on('connect', () => {
      ui.setStatus('서버 연결됨', 'ok');
      if (net.pending && auth.token) {
        // 끊겼다가 자동으로 다시 붙은 경우에만 '이전 세션 넘겨받기'를 붙입니다.
        if (net.resumeAttempt) net.pending.resume = true;
        sendJoin();
      }
    });

    socket.on('disconnect', () => {
      if (net.joined) net.resumeAttempt = true;   // 자동 재접속에서는 내 세션을 이어받습니다
      net.joined = false;
      ui.setStatus('연결 끊김 · 다시 연결 중', 'warn');
      // 전투 중에 끊기면 서버도 그 전투를 버리므로 화면을 필드로 되돌립니다.
      if (battleUI.active) battleUI.abort();
      if (net.scene) net.scene.setLocked(true);
    });

    /* 같은 캐릭터로 다른 곳에서 이어받은 경우 — 이 창은 더 이상 쓰지 않습니다. */
    socket.on('session:replaced', () => {
      net.pending = null;
      net.resumeAttempt = false;
      if (battleUI.active) battleUI.abort();
      closeSheets(true);
      if (net.scene) net.scene.setLocked(true);
      el.hud.classList.add('hidden');
      ui.setStatus('다른 곳에서 같은 캐릭터로 접속함', 'warn');
      showScreen('select');
      renderCharacterSelect();
      selectMessage('다른 곳에서 같은 캐릭터로 접속해 이 창의 접속이 끝났습니다. 다른 캐릭터를 고르세요.', true);
      refreshCharacters().then(() => renderCharacterSelect());
    });

    socket.on('connect_error', () => {
      ui.setStatus('서버에 연결할 수 없습니다', 'warn');
      if (auth.token) selectMessage('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
      else authError('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    });

    socket.on('joinError', (d) => {
      net.joined = false;
      net.resumeAttempt = false;
      net.pending = null;
      const reason = d && d.reason;

      if (reason === 'auth') {
        clearStoredSession();
        auth.token = null;
        auth.account = null;
        auth.characters = [];
        if (battleUI.active) battleUI.abort();
        el.hud.classList.add('hidden');
        showScreen('login');
        authError((d && d.message) || '다시 로그인해 주세요.');
        return;
      }

      if (battleUI.active) battleUI.abort();
      closeSheets(true);
      if (net.scene) net.scene.setLocked(true);
      el.hud.classList.add('hidden');
      showScreen('select');
      renderCharacterSelect();
      selectMessage((d && d.message) || '입장하지 못했습니다. 다른 캐릭터를 골라 주세요.', true);
      if (reason === 'bad-character') refreshCharacters().then(() => renderCharacterSelect());
    });

    socket.on('welcome', (d) => {
      const you = d.you || {};
      net.id = d.id;
      net.joined = true;
      net.pending = null;
      net.resumeAttempt = false;
      net.inBattle = false;
      net.nickname = d.nickname || you.name || '';
      net.gender = d.gender || you.gender || 'male';
      net.characterId = you.characterId || (d.character && d.character.id) || null;
      net.accountId = d.account ? d.account.id : null;
      net.element = you.element || null;
      net.mapId = d.mapId || DEFAULT_MAP;
      net.stats = you.stats || null;
      net.gold = Number(you.gold) || 0;
      net.inventory = Object.assign({}, you.inventory || {});
      net.skills = Array.isArray(you.skills) ? you.skills.slice() : [];
      net.mp = net.maxMp;                    // Step 8 — 마나는 아직 소모처가 없습니다
      if (d.account) auth.account = d.account;
      if (battleUI.active) battleUI.abort();
      syncClock(d.serverNow);
      ui.setProfile(you);
      updateHudIdentity();
      layoutHud();
      setMagicCommand(net.element, 0);
      applyWelcome(d);
      ui.enterGame();
      ui.setStatus('접속 중', 'ok');
      applyQuests(d.quests);
      drawMinimap();

      /* Step 4.5 — 로그인 토큰과 마지막 캐릭터만 브라우저에 남깁니다. */
      writeStoredSession({
        token: auth.token,
        account: d.account || auth.account,
        lastCharacterId: net.characterId
      });

      if (you.restored) {
        const auraName = net.element && ELEMENTS[net.element] ? ELEMENTS[net.element].aura : '오러 없음';
        const rec = recordText(you.stats);
        ui.log('저장된 캐릭터를 불러왔습니다: Lv.' + (you.level || 1) + ' ' + auraName + (rec ? ' · ' + rec : ''), 'system');
        ui.log('마지막 위치에서 이어서 시작합니다. ' + regionNameOf(net.mapId) + '로 돌아왔습니다.', 'system');
      } else {
        ui.log(net.nickname + ' 님이 ' + regionNameOf(net.mapId) + '에 도착했습니다. ' +
          (noNpcs() ? '안개 구름에 닿으면 전투가 시작됩니다.' : '광장의 전직 교관에게 오러를 배우고, 안개 구름에 닿으면 전투가 시작됩니다.'), 'system');
      }
      net.firstJoinDone = true;
    });

    socket.on('job:selected', (d) => {
      if (!d) return;
      net.element = d.element;
      if (Array.isArray(d.skills)) net.skills = d.skills.slice();
      setMagicCommand(d.element, 0);
      if (net.scene) net.scene.setMyElement(d.element);
      renderJobCards();
      if (el.jobStatus) {
        const def = ELEMENTS[d.element];
        el.jobStatus.classList.remove('bad');
        el.jobStatus.textContent = d.firstTime
          ? def.aura + '가 검에 깃들었습니다. 전투의 ‘마법’이 ' + def.skill.name + '로 바뀝니다.'
          : def.aura + '로 바꿨습니다. (' + def.skill.name + ')';
      }
      ui.log((d.firstTime ? '1차 전직: ' : '오러 변경: ') + ELEMENTS[d.element].aura +
        ' · ' + ELEMENTS[d.element].skill.name, 'system');
    });

    socket.on('job:error', (d) => {
      if (!d) return;
      const MSG = {
        'in-battle': '전투 중에는 전직할 수 없습니다. 전투를 마치고 다시 말을 걸어 주세요.',
        'not-at-academy': '전직은 제국 아카데미에서만 할 수 있습니다. 아카데미의 오러 교관을 찾아가세요.',
        'already-job': '이미 오러가 검에 깃들었습니다. 한 번 정한 오러는 바꿀 수 없습니다.',
        'bad-element': '오러를 고르지 못했습니다. 다시 시도해 주세요.'
      };
      const text = d.message || MSG[d.reason] || '오러를 고르지 못했습니다. 다시 시도해 주세요.';
      if (el.jobStatus) {
        el.jobStatus.classList.add('bad');
        el.jobStatus.textContent = text;
      }
      ui.log(text, 'system');
    });

    socket.on('playerElement', (d) => {
      if (!d) return;
      if (net.scene) net.scene.setPlayerElement(d.id, d.element);
      if (d.id === net.id) return;
      if (d.element && ELEMENTS[d.element]) {
        ui.log(d.nickname + ' 님이 ' + ELEMENTS[d.element].aura + '를 골랐습니다.', 'system');
      }
    });

    socket.on('playerJoined', (p) => {
      if (net.scene) net.scene.addRemote(p);
      ui.log(p.nickname + ' 님이 들어왔습니다.', 'system');
    });

    socket.on('playerMoved', (d) => {
      if (net.scene) net.scene.moveRemote(d);
    });

    socket.on('playerLeft', (d) => {
      if (net.scene) net.scene.removeRemote(d.id);
      ui.log((d.nickname || '누군가') + ' 님이 나갔습니다.', 'system');
    });

    socket.on('playerState', (d) => {
      if (!d) return;
      if (net.scene) net.scene.setPlayerInBattle(d.id, !!d.inBattle);
    });

    socket.on('hp', (d) => {
      if (d) ui.setHp(d.hp, d.maxHp);
    });

    /* ══════════ 2026-12-01 — 골드·소지품·장착 스킬 (피드백 1·5번) ══════════ */
    socket.on('inventory', (d) => {
      if (!d) return;
      if (d.inventory) net.inventory = Object.assign({}, d.inventory);
      if (Number.isFinite(d.gold)) net.gold = d.gold;
      if (net.sheetOpen === 'item') renderItemSheet();
      if (net.shopOpen) renderShopGold();
    });

    socket.on('skills', (d) => {
      if (!d) return;
      net.skills = Array.isArray(d.skills) ? d.skills.slice() : [];
      net.knownSkills = Array.isArray(d.known) ? d.known.slice() : [];
      if (net.sheetOpen === 'skill') renderSkillSheet();
      if (battleUI.active) {
        battleKit.skills = net.skills
          .map((id) => SKILLS[id])
          .filter(Boolean)
          .map((sk) => ({ id: sk.id, name: sk.name, icon: sk.icon, damage: sk.damage, note: sk.note, cd: 0 }));
      }
    });

    socket.on('skill:error', (d) => {
      if (!d) return;
      const MSG = {
        'not-known': '아직 배우지 않았거나 다른 오러의 스킬입니다.',
        'already-equipped': '이미 장착한 스킬입니다.',
        'slots-full': '스킬은 ' + SKILL_SLOTS + '칸까지만 장착할 수 있습니다. 하나를 해제해 주세요.',
        'unknown-skill': '알 수 없는 스킬입니다.'
      };
      showToast(MSG[d.reason] || '스킬을 바꾸지 못했습니다.', 'warn');
    });

    /* ── 상점 (피드백 5번) ── */
    socket.on('shop:opened', (d) => {
      if (!d) return;
      openShopPanel(d);
    });

    socket.on('shop:bought', (d) => {
      if (!d) return;
      net.gold = d.gold;
      net.inventory = Object.assign({}, d.inventory || net.inventory);
      renderShopGold();
      if (shopView.data) {
        const row = shopView.data.items.find((x) => x.id === d.itemId);
        if (row) row.count = net.inventory[d.itemId] || 0;
        renderShopList();
      }
      if (net.sheetOpen === 'item') renderItemSheet();
      if (el.shopStatus) {
        el.shopStatus.classList.remove('bad');
        el.shopStatus.textContent = d.name + ' ' + d.count + '개를 샀습니다. (-' + d.cost + ' G)';
      }
    });

    socket.on('shop:error', (d) => {
      if (!d) return;
      const MSG = {
        'no-gold': '골드가 모자랍니다. (필요 ' + ((d.cost || 0)) + ' G · 가진 ' + (d.gold || 0) + ' G)',
        'too-far': '상점 주인에게 더 가까이 가서 말을 걸어 주세요.',
        'inventory-full': '아이템 칸이 가득 찼습니다.',
        'in-battle': '전투 중에는 상점을 쓸 수 없습니다.',
        'not-selling': '이 상점에서는 팔지 않는 물건입니다.',
        'no-shop': '상점을 열 수 없습니다.'
      };
      if (el.shopStatus) {
        el.shopStatus.classList.add('bad');
        el.shopStatus.textContent = MSG[d.reason] || '사지 못했습니다.';
      }
    });

    socket.on('item:used', (d) => {
      if (!d) return;
      if (d.inventory) net.inventory = Object.assign({}, d.inventory);
      if (Number.isFinite(d.gold)) net.gold = d.gold;
      ui.setHp(d.hp, d.maxHp);
      showToast(d.name + ' 사용 — HP +' + d.heal, 'ok');
      if (net.sheetOpen === 'item') renderItemSheet();
    });

    socket.on('item:error', (d) => {
      if (!d) return;
      const MSG = {
        'in-battle': '전투 중에는 전투 화면의 아이템 단추로 쓰세요.',
        'no-item': '그 아이템이 없습니다.',
        'full-hp': 'HP가 이미 가득 찼습니다.',
        'unknown-item': '알 수 없는 아이템입니다.'
      };
      showToast(MSG[d.reason] || '아이템을 쓰지 못했습니다.', 'warn');
      if (net.sheetOpen === 'item') renderItemSheet();
    });

    /* ══════════ Step 6 — NPC 대화 · 퀘스트 (서버가 판정, 여기서는 표시) ══════════ */

    socket.on('npc:dialog', (d) => {
      if (!d) return;
      if (d.questLog) applyQuests(d.questLog);
      showDialog(d);
    });

    socket.on('npc:error', (d) => {
      if (!d) return;
      if (d.reason === 'too-far') {
        ui.log('NPC에게 더 가까이 가서 말을 걸어 보자.', 'system');
        closeDialog();
      } else if (d.reason === 'in-battle') {
        ui.log('전투 중에는 말을 걸 수 없다.', 'system');
      } else if (d.reason === 'unknown-npc') {
        closeDialog();
      }
    });

    socket.on('quests', (q) => applyQuests(q));

    /* ══════════ Step 7 — 유물(벽화) 조사 ══════════ */

    socket.on('relic:inspected', (d) => {
      if (!d) return;
      if (d.quests) applyQuests(d.quests);
      openRelicPanel(d);
    });

    socket.on('relic:error', (d) => {
      if (!d) return;
      if (d.reason === 'too-far') {
        ui.log('유물에 더 가까이 가서 조사해 보자.', 'system');
        closeRelicPanel(false);
      } else if (d.reason === 'in-battle') {
        ui.log('전투 중에는 유물을 살펼 수 없다.', 'system');
      }
    });

    socket.on('quest:progress', (d) => {
      if (!d) return;
      applyQuests(d.quests);
      for (const c of (d.changed || [])) {
        ui.log('퀘스트 진행 — ' + c.title + ' ' + c.progress + '/' + c.count + (c.ready ? ' · 완료 가능!' : ''), 'system');
        if (c.ready) {
          const row = (net.quests && net.quests.active || []).find((x) => x.id === c.id);
          const who = row && row.npcName ? row.npcName + '에게' : 'NPC에게';
          showToast('퀘스트 완료 가능 — ' + c.title, 'ok');
          ui.log(who + ' 돌아가 보고하자.', 'system');
        }
      }
      /* Step 7 — 스토리 장면 진행 (같은 사건이 장면 목표도 채울 수 있습니다) */
      for (const c of (d.storyChanged || [])) {
        ui.log('장면 ' + c.num + ' 진행 — ' + c.title + ' ' + c.progress + '/' + c.count +
          (c.ready ? ' · 완료 가능!' : ''), 'system');
        if (c.ready) showToast('장면 완료 가능 — ' + c.title, 'ok');
      }
    });

    socket.on('quest:accepted', (d) => {
      if (!d) return;
      if (d.quests) applyQuests(d.quests);
      if (d.story) {
        if (d.dialog) showDialog(d.dialog);
        ui.log('장면 ' + d.num + ' 시작 — ' + d.title + ' · ' + (d.scene || '') + ' / ' + (d.goalText || ''), 'system');
        showToast('장면 ' + d.num + ' — ' + d.title);
        return;
      }
      if (d.dialog) showDialog(d.dialog);
      ui.log('퀘스트 수락 — ' + d.title + ' · ' + (d.goalText || '') +
        (d.count > 1 ? ' ' + d.count + '번' : '') + ' (보상 EXP ' + d.rewardExp + ')', 'system');
      showToast('퀘스트 수락 — ' + d.title);
    });

    socket.on('quest:completed', (d) => {
      if (!d) return;
      if (d.quests) applyQuests(d.quests);
      if (d.dialog) showDialog(d.dialog);
      ui.setProfile({ level: d.level, exp: d.exp, maxExp: d.maxExp, hp: d.hp, maxHp: d.maxHp });

      if (d.story) {
        ui.log('장면 ' + d.num + ' 마침 — ' + d.title + ' · 보상 경험치 +' + d.rewardExp +
          ' (EXP ' + d.exp + '/' + d.maxExp + ')', 'system');
        showToast('장면 ' + d.num + ' 마침 — ' + d.title, 'ok');
        if (d.levelUp) {
          ui.log('레벨 업! Lv.' + d.levelUp.to + ' · 최대 HP ' + d.maxHp + ' · HP가 가득 찼다.', 'system');
          showToast('LEVEL UP! Lv.' + d.levelUp.to, 'levelup');
        }
        const next = d.storyLog && d.storyLog.current;
        if (next) {
          ui.log('다음 장면 ' + next.num + ' — ' + next.scene + ' · ' + next.goalText +
            (next.where ? ' (' + next.where + ')' : ''), 'system');
        } else if (d.storyLog && d.storyLog.allDone) {
          ui.log('1막의 장면을 모두 마쳤다. (장면 1 · 3 · 4 · 5)', 'system');
          showToast('1막 완료', 'levelup');
        }
        return;
      }

      ui.log('퀘스트 완료 — ' + d.title + ' · 보상 경험치 +' + d.rewardExp + ' (EXP ' + d.exp + '/' + d.maxExp + ')', 'system');
      showToast('퀘스트 완료 — ' + d.title + ' · EXP +' + d.rewardExp, 'ok');
      if (d.levelUp) {
        ui.log('레벨 업! Lv.' + d.levelUp.to + ' · 최대 HP ' + d.maxHp + ' · HP가 가득 찼다.', 'system');
        showToast('LEVEL UP! Lv.' + d.levelUp.to, 'levelup');
      }
    });

    socket.on('quest:error', (d) => {
      if (!d) return;
      const reason = d.reason;
      if (reason === 'not-done') {
        ui.log('아직 목표를 다 채우지 못했다. (' + (d.progress || 0) + '/' + (d.count || 0) + ')', 'system');
      } else if (reason === 'not-active') {
        ui.log('받지 않은 퀘스트다. 먼저 수락해야 한다.', 'system');
      } else if (reason === 'already-active') {
        ui.log('이미 받은 퀘스트다.', 'system');
      } else if (reason === 'already-done') {
        ui.log('이미 완료한 퀘스트다.', 'system');
      } else if (reason === 'locked') {
        ui.log(d.story ? '앞 장면을 먼저 마쳐야 이 장면을 시작할 수 있다.' : '앞의 퀘스트를 먼저 끝내야 받을 수 있다.', 'system');
      } else if (reason === 'too-far') {
        ui.log('NPC에게 더 가까이 가서 말을 걸어 보자.', 'system');
        closeDialog();
      } else if (reason === 'in-battle') {
        ui.log('전투 중에는 퀘스트를 다룰 수 없다.', 'system');
      } else {
        ui.log('퀘스트를 처리하지 못했다. 다시 시도해 주자.', 'system');
      }
      // 버튼이 잠긴 채로 남지 않게 대화창을 최신 상태로 다시 그립니다.
      if (dialog.open && dialog.npcId) talkToNpc(dialog.npcId);
    });

    socket.on('chat', (m) => {
      if (m.id === net.id) return; // 내 메시지는 이미 보임
      if (m.channel === 'whisper') {
        ui.log('(귓속말) ' + m.nickname + ': ' + m.text, 'chat');
        return;
      }
      if (m.channel === 'all') {
        ui.log('[전체] ' + m.nickname + ': ' + m.text, 'chat');
        return;
      }
      ui.log(m.nickname + ': ' + m.text, 'chat');
    });

    /* 2026-11-28 — 귓속말 상대를 찾지 못했을 때 */
    socket.on('chat:notice', (d) => {
      if (!d) return;
      if (d.reason === 'no-user') ui.log('‘' + (d.to || '') + '’ 님은 지금 접속해 있지 않습니다.', 'system');
    });

    socket.on('clouds', (d) => {
      if (!d) return;
      syncClock(d.serverNow);
      if (net.scene) net.scene.applyCloudStates(d.clouds);
    });

    /* ── Step 5 — 성문으로 지역 이동 ── */

    socket.on('map:changed', (d) => {
      if (!d || !d.mapId)
        return;
      syncClock(d.serverNow);
      // 전투 결과(쓰러짐) 화면을 먼저 보여 준 뒤 마을로 넘어갑니다.
      if (battleUI.active) { net.pendingMap = d; return; }
      applyMapChanged(d);
    });

    socket.on('map:error', (d) => {
      if (!d) return;
      if (d.reason === 'too-far') {
        ui.log('성문에 더 가까이 가야 저쪽으로 넘어갈 수 있다.', 'system');
        return;
      }
      if (d.reason === 'cooldown') {
        // 성문 위에 서 있으면 잠시 뒤 저절로 다시 시도합니다.
        const sc = net.scene;
        if (sc) window.setTimeout(() => { sc.portalArmed = {}; }, 350);
      }
      /* 2026-12-01 — 피드백 15번: 촌장의 부탁 전에는 아카데미 성문을 지날 수 없습니다. */
      if (d.reason === 'story-gate') {
        ui.log(d.message || '아직 그 성문을 지날 수 없다.', 'system');
        showToast(d.message || '아직 그 성문을 지날 수 없다.', 'warn');
      }
    });

    /* ── 전투 ── */

    socket.on('battle:started', (d) => {
      syncClock(d.serverNow);
      net.inBattle = true;
      if (d.you) ui.setProfile(d.you);
      closeJobPanel();
      closeDialog();
      battleUI.start(d);
      if (net.scene) net.scene.enterBattle(d);
    });

    socket.on('battle:state', (s) => {
      battleUI.state(s);
    });

    socket.on('battle:event', (ev) => {
      if (!ev) return;
      battleUI.event(ev);
    });

    socket.on('battle:ended', (d) => {
      net.inBattle = false;
      if (d && d.cloudId) net.cooldowns[d.cloudId] = serverNow() + (d.cooldownMs || 0);
      if (d) ui.setProfile({ hp: d.hp, maxHp: d.maxHp, level: d.level, exp: d.exp, maxExp: d.maxExp });
      battleUI.finish(d);
      const scene = net.scene;
      window.setTimeout(() => {
        // 쓰러져 마을로 돌아가는 경우에는 서버가 map:changed를 먼저 보냈습니다.
        // 결과 화면을 1.5초 보여 준 뒤 그 지역으로 갈아탑니다.
        const pending = net.pendingMap;
        if (pending) {
          battleUI.hide();
          applyMapChanged(pending);
        } else {
          if (scene) scene.exitBattle();
          battleUI.hide();
        }
        if (d) {
          const name = d.monsterName || '몬스터';
          const rec = recordText(d.stats);
          const recText = rec ? ' · 통산 ' + rec : '';
          const expText = d.expGain ? ' 경험치 +' + d.expGain + '.' : '';
          if (d.result === 'victory') {
            ui.log(name + ' 구름을 흩어냈다.' + expText + ' (HP ' + Math.round(d.hp) + '/' + Math.round(d.maxHp) + ')' + recText, 'system');
          } else if (d.result === 'flee') ui.log(name + '에게서 도망쳤다.' + recText, 'system');
          else if (d.result === 'fallen') ui.log(name + '에게 쓰러졌다. HP 절반으로 초보자의 마을로 돌아간다. (HP ' + Math.round(d.hp) + '/' + Math.round(d.maxHp) + ')' + recText, 'system');

          if (d.levelUp) {
            ui.log('레벨 업! Lv.' + d.levelUp.to + ' · 최대 HP ' + d.maxHp + ' · HP가 가득 찾다.', 'system');
          }

          /* Step 6 — 이 승리로 퀘스트 진행도가 올랐다면 알려 줍니다. */
          const qp = d.questProgress || [];
          for (const q of qp) {
            ui.log('퀘스트 진행 — ' + q.title + ' ' + q.progress + '/' + q.count + (q.ready ? ' · 완료 가능!' : ''), 'system');
          }
          if (qp.some((q) => q.ready)) showToast('퀘스트 완료 가능 — NPC에게 보고하자', 'ok');

          /* Step 7 — 이 승리로 장면 목표가 채워졌다면 알려 줍니다. */
          for (const q of (d.storyProgress || [])) {
            ui.log('장면 ' + q.num + ' 진행 — ' + q.title + ' ' + q.progress + '/' + q.count +
              (q.ready ? ' · 완료 가능!' : ''), 'system');
            if (q.ready) showToast('장면 완료 가능 — ' + q.title, 'ok');
          }
        }
      }, 1500);
    });

    socket.on('battle:error', (d) => {
      if (!d) return;
      if (d.reason === 'cooldown' && d.until) {
        net.cooldowns[d.cloudId] = d.until;
        battleUI.flashCooldown();
      } else if (d.reason === 'skill-cooldown') {
        battleUI.message('아직 다시 쓸 수 없다. (쿨 ' + (d.cd || 0) + '턴)');
        battleUI.flashSkillCooldown();
      } else if (d.reason === 'not-equipped') {
        battleUI.message('장착하지 않은 스킬이다. 기술 창(S)에서 장착해 두자.');
      } else if (d.reason === 'no-skill') {
        battleUI.message('아직 익힌 검기가 없다. 아카데미 교관에게 오러를 배우자.');
      } else if (d.reason === 'not-ready') {
        battleUI.message('게이지가 아직 차지 않았다.');
      }
    });

    socket.on('serverFull', () => {
      authError('접속 인원이 가득 찼습니다. 잠시 후 다시 시도해 주세요.');
    });
  }

  /* ─────────────────────── 전투 UI (DOM) ─────────────────────── */

  const battleUI = {
    active: false,
    ready: false,
    monsterMaxHp: 1,
    meMaxHp: B.playerHp,
    cooldownFlashAt: 0,
    ring: { cx: 0, cy: 0, radius: 0 },

    start(d) {
      this.active = true;
      this.ready = false;
      bgm('battle');
      sfx('select');
      this.launchYou = (d && d.you) || null;
      this.monsterMaxHp = d.monsterMaxHp || B.monsterHp;
      this.monsterLevel = (d && d.monsterLevel) || 1;
      /* 장착 스킬 · 소지 아이템 — 전투가 끝날 때까지 화면이 들고 있습니다. */
      battleKit.skills = Array.isArray(d && d.skills) ? d.skills.slice() : [];
      battleKit.inventory = Object.assign({}, (d && d.inventory) || {});
      battleKit.gold = Number(d && d.gold) || 0;
      battleKit.noRetaliate = !!(d && d.noRetaliate);
      picker.open = null;
      el.battleUi.classList.add('show');
      el.ring.classList.add('live');
      el.hud.classList.add('in-battle');
      el.meName.textContent = 'Lv.' + ((d.you && d.you.level) || net.level || 1) + ' ' +
        ((d.you && d.you.name) || net.nickname);
      el.monName.textContent = 'Lv.' + this.monsterLevel + ' ' + (d.monsterName || '몬스터');

      const myEl = (d.you && d.you.element) || net.element;
      setElementChip(el.meEl, myEl);
      setElementChip(el.monEl, d.monsterElement);
      activeSkill.sig = null;
      setMagicCommand(myEl, 0);

      const monElName = d.monsterElement && ELEMENTS[d.monsterElement]
        ? ' (' + ELEMENTS[d.monsterElement].name + ')' : '';
      el.msg.textContent = 'Lv.' + this.monsterLevel + ' ' + (d.monsterName || '몬스터') + monElName + '이(가) 앞을 가로막았다.';
      this.hideBanner();
      this.closeRing();
      this.layoutRing();
      setRingGauge(0);
      if (d.state) this.state(d.state);
      else {
        el.meHp.style.width = '100%';
        el.monHp.style.width = '100%';
        el.meGauge.style.width = '0%';
        el.monGauge.style.width = '0%';
      }
    },

    state(s) {
      if (!s || !this.active) return;
      const meMax = Math.max(1, s.maxHp);
      const monMax = Math.max(1, s.monsterMaxHp || this.monsterMaxHp);
      this.monsterMaxHp = monMax;
      this.meMaxHp = meMax;
      if (Number.isFinite(s.monsterLevel)) this.monsterLevel = s.monsterLevel;
      this.setBar(el.meHp, el.meHpNum, s.hp, meMax);
      this.setBar(el.monHp, el.monHpNum, s.monsterHp, monMax);
      el.meGauge.style.width = clampPct(s.playerGauge) + '%';
      el.monGauge.style.width = clampPct(s.monsterGauge) + '%';
      el.meGauge.classList.toggle('full', s.playerGauge >= 1);
      el.monGauge.classList.toggle('full', s.monsterGauge >= 1);

      /* 2026-12-01 — 캐릭터를 감싸는 노란 원형 게이지 (영무 님 스케치) */
      setRingGauge(s.playerGauge);

      /* 장착 스킬 목록·쿨다운은 서버가 보낸 값 그대로 (최대 15칸) */
      if (Array.isArray(s.skills)) {
        battleKit.skills = s.skills.slice();
        if (picker.open === 'skill') openSkillPicker();
      }
      if (s.monsterName && el.monName) {
        el.monName.textContent = 'Lv.' + this.monsterLevel + ' ' + s.monsterName;
      }

      // Step 3 — 내 오러·검기 이름·쿨다운과 몬스터 속성
      setMagicCommand(s.element, s.skill ? s.skill.cd : 0);
      if (s.monsterElement) setElementChip(el.monEl, s.monsterElement);

      const scene = net.battleScene;
      if (scene) {
        scene.setHp(s.hp, s.maxHp, s.monsterHp, monMax);
        scene.setStatus(s.monsterStatus, s.playerStatus);
      }
      this.setReady(!!s.ready);
    },

    setBar(fill, num, value, max) {
      const v = Math.max(0, Number(value) || 0);
      fill.style.width = clampPct(v / max) + '%';
      num.textContent = Math.max(0, Math.round(v)) + ' / ' + Math.round(max);
    },

    /** 게이지가 차면 캐릭터 둘레에 단추 넷을 열고, 쓰면 즉시 닫힙니다. */
    setReady(ready) {
      if (this.ready === ready) return;
      if (!ready) {
        this.closeRing();
        return;
      }
      this.ready = true;
      for (const b of cmdBtns) b.disabled = false;
      this.applyMagicDisabled();
      el.cmds.classList.add('ready');
      el.ring.classList.add('show', 'live');
      el.ring.setAttribute('aria-hidden', 'false');
      this.layoutRing();
      syncCmdRings();
    },

    /** 검기 쿨다운 중에는 '스킬' 버튼을 눌러도 소용없게 미리 막습니다. */
    applyMagicDisabled() {
      const skill = cmdOf('skill');
      if (!skill) return;
      skill.btn.disabled = !this.ready || (!!activeSkill.element && activeSkill.cd > 0);
    },

    closeRing() {
      this.ready = false;
      for (const b of cmdBtns) b.disabled = true;
      el.cmds.classList.remove('ready');
      el.ring.classList.remove('show');
      el.ring.setAttribute('aria-hidden', 'true');
      if (el.ring) el.ring.classList.remove('full');
      closePickers();
      syncCmdRings();
    },

    /**
     * 원형 메뉴 배치 — 전투 씬의 내 캐릭터 화면 좌표를 중심으로
     * 캐릭터를 가리지 않는 위쪽 반원에 커맨드를 나눠 놓습니다.
     * 화면이 작으면 반경과 간격을 줄여 화면 밖·하단 바와 겹치지 않게 합니다.
     */
    layoutRing() {
      const f = net.battleScene && net.battleScene.ringFrame ? net.battleScene.ringFrame() : null;
      if (!f || !cmdBtns.length) return;

      const pad = 8;
      const minD = 52;
      const topBar = 64;                       // 위쪽 이름·체력 막대 자리

      let d = Math.min(64, Math.max(52, f.h * 0.9));
      /* 링 반지름 — 캐릭터를 감싸고, 아래는 발밑에 닿게 (스케치).
       * 링이 작으면 단추끼리 겹치므로 넉넉히 잡고, 화면이 좁으면 함께 줄입니다. */
      let R = Math.max(74, f.h * 1.05);
      const cx = f.x;
      let cy = f.feetY - R + 4;

      /* 이웃한 단추 사이의 가장 좁은 각 (스킬 ↔ 아이템 = 46°) */
      const angles = COMMANDS.map((c) => c.angle).sort((a, b) => a - b);
      let gapDeg = 360;
      for (let i = 0; i < angles.length; i++) {
        const j = (i + 1) % angles.length;
        const diff = i === angles.length - 1 ? angles[0] + 360 - angles[i] : angles[j] - angles[i];
        gapDeg = Math.min(gapDeg, diff);
      }
      const chordOf = (rad, dia) => 2 * (rad + dia * 0.55) * Math.sin((gapDeg * Math.PI) / 360);

      for (let i = 0; i < 24; i++) {
        const out = R + d * 0.55;
        let fits = chordOf(R, d) >= d + 8;
        for (const cmd of COMMANDS) {
          const a = (cmd.angle * Math.PI) / 180;
          const bx = cx + Math.sin(a) * out;
          const by = cy - Math.cos(a) * out;
          if (bx - d / 2 < pad || bx + d / 2 > f.vw - pad) fits = false;
          if (by - d / 2 < topBar || by + d / 2 > f.vh - pad) fits = false;
        }
        if (fits) break;
        R = Math.max(46, R - 4);
        d = Math.max(minD, Math.round(d * 0.94));
        cy = Math.max(topBar + R + 4, f.feetY - R + 4);
      }

      if (el.ringGuide) {
        el.ringGuide.style.width = (R * 2) + 'px';
        el.ringGuide.style.height = (R * 2) + 'px';
        el.ringGuide.style.left = cx + 'px';
        el.ringGuide.style.top = cy + 'px';
      }

      for (const r of cmdRefs) {
        const a = (r.angle * Math.PI) / 180;
        const out = R + d * 0.55;
        const bx = cx + Math.sin(a) * out;
        const by = cy - Math.cos(a) * out;
        r.btn.style.width = d + 'px';
        r.btn.style.height = d + 'px';
        r.btn.style.left = bx.toFixed(1) + 'px';
        r.btn.style.top = by.toFixed(1) + 'px';
      }

      this.ring = { cx, cy, radius: R, d };
      if (picker.open === 'skill') placePicker(el.skillPicker);
      if (picker.open === 'item') placePicker(el.itemPicker);
    },

    /** 화면 크기·회전이 바뀌면 링과 열려 있는 목록을 다시 배치합니다. */
    relayout() {
      if (this.active) this.layoutRing();
    },

    message(text) {
      if (text) el.msg.textContent = text;
    },

    event(ev) {
      if (!this.active) return;
      const scene = net.battleScene;
      if (ev.type === 'playerHit') {
        if (scene) scene.hitMonster(ev.damage);
        sfx('hit');
        this.message('때리기! ' + ev.damage + '의 피해를 입혔다.');
        if (Number.isFinite(ev.monsterHp)) this.setBar(el.monHp, el.monHpNum, ev.monsterHp, this.monsterMaxHp);
        if (Number.isFinite(ev.skillCd)) setMagicCommand(net.element, ev.skillCd);
      } else if (ev.type === 'skillHit') {
        const def = ELEMENTS[ev.element];
        if (scene) scene.skillHit(ev);
        sfx('skill', ev.element);
        if (Number.isFinite(ev.monsterHp)) this.setBar(el.monHp, el.monHpNum, ev.monsterHp, this.monsterMaxHp);
        setMagicCommand(ev.element, ev.skillCd || 0);

        let msg = (ev.skillName || (def && def.skill.name) || '검기') + '! ' + ev.damage + '의 피해';
        if (ev.relation === 'good') msg += ' · 효과가 좋다!';
        else if (ev.relation === 'weak') msg += ' · 효과가 별로…';
        if (ev.status === 'burn') msg += ' · 화상!';
        else if (ev.status === 'slow') msg += ' · 둔화!';
        else if (ev.status === 'guard') msg += ' · 방어 태세!';
        else if (ev.status === 'haste') msg += ' · 신속!';
        this.message(msg);
      } else if (ev.type === 'statusTick') {
        if (scene) scene.statusTick(ev);
        sfx('hit');
        this.message('화상 피해! 몬스터가 ' + ev.damage + '의 피해를 더 입었다.');
        if (Number.isFinite(ev.monsterHp)) this.setBar(el.monHp, el.monHpNum, ev.monsterHp, this.monsterMaxHp);
      } else if (ev.type === 'monsterHit') {
        if (scene) scene.hitPlayer(ev.damage, ev.guarded);
        sfx('hurt');
        this.message('몬스터의 공격! ' + ev.damage + '의 피해를 입었다.' + (ev.guarded ? ' (방어 태세로 40% 막음)' : ''));
        this.setBar(el.meHp, el.meHpNum, ev.hp, this.meMaxHp);
      } else if (ev.type === 'heal') {
        if (scene) scene.floatText(scene.layoutInfo ? scene.layoutInfo.meX : scene.scale.width * 0.31,
          (scene.layoutInfo ? scene.layoutInfo.groundY - 96 : scene.scale.height * 0.6),
          '+' + ev.amount + ' HP', '#b7f0a8');
        sfx('select');
        this.setBar(el.meHp, el.meHpNum, ev.hp, ev.maxHp);
        this.message('회복! HP ' + ev.amount + '을 되찾았다.');
      } else if (ev.type === 'itemUsed') {
        if (scene) scene.floatText(scene.layoutInfo ? scene.layoutInfo.meX : scene.scale.width * 0.31,
          (scene.layoutInfo ? scene.layoutInfo.groundY - 96 : scene.scale.height * 0.6),
          '+' + ev.heal + ' HP', '#b7f0a8');
        sfx('select');
        this.setBar(el.meHp, el.meHpNum, ev.hp, ev.maxHp);
        battleKit.inventory[ev.itemId] = Math.max(0, (battleKit.inventory[ev.itemId] || 1) - 1);
        if (!battleKit.inventory[ev.itemId]) delete battleKit.inventory[ev.itemId];
        if (picker.open === 'item') openItemPicker();
        this.message(ev.name + '을 썼다. HP +' + ev.heal);
      } else if (ev.type === 'notice') {
        this.message(ev.text);
      }
    },

    showBanner(text, tone) {
      el.banner.textContent = text;
      el.banner.dataset.tone = tone || '';
      el.banner.classList.add('show');
    },

    hideBanner() {
      el.banner.classList.remove('show');
    },

    finish(d) {
      if (!this.active) return;
      this.closeRing();
      if (!d) return;
      const scene = net.battleScene;
      // 전투가 끝난 뒤의 내 HP · 최대 HP · 레벨을 패널에도 맞춥니다.
      if (Number.isFinite(d.maxHp)) this.meMaxHp = d.maxHp;
      if (Number.isFinite(d.hp) && Number.isFinite(d.maxHp)) {
        this.setBar(el.meHp, el.meHpNum, d.hp, d.maxHp);
      }
      if (Number.isFinite(d.level)) {
        el.meName.textContent = 'Lv.' + d.level + ' ' +
          ((this.launchYou && this.launchYou.name) || net.nickname);
      }
      if (d.result === 'victory') {
        const expText = (d.expGain ? ' 경험치 +' + d.expGain : '') +
          (d.goldGain ? ' · 골드 +' + d.goldGain : '') + '.';
        this.message('승리! 몬스터 구름이 흩어졌다.' + expText);
        this.showBanner(d.levelUp ? 'LEVEL UP!' : '승리!', d.levelUp ? 'levelup' : 'win');
        sfx(d.levelUp ? 'levelup' : 'win');
        if (scene) scene.monsterDefeated();
        if (d.levelUp && scene) {
          scene.floatText(scene.scale.width / 2, scene.scale.height * 0.30,
            'Lv.' + d.levelUp.to + ' 달성!', '#ffe9a8');
        }
      } else if (d.result === 'flee') {
        this.message('도망쳤다. 필드로 돌아간다.');
        this.showBanner('도망쳤다', 'flee');
        sfx('flee');
      } else if (d.result === 'fallen') {
        this.message('쓰러졌다… HP ' + Math.round(d.hp) + '으로 초보자의 마을에 돌아간다.');
        this.showBanner('쓰러졌다', 'lose');
        sfx('fall');
        if (scene) scene.playerFallen();
      }
    },

    flashCooldown() {
      const now = Date.now();
      if (now - this.cooldownFlashAt < 1200) return;
      this.cooldownFlashAt = now;
      ui.log('아직 몬스터 구름이 흩어지지 않았다. 잠시 뒤에 다시.', 'system');
    },

    flashSkillCooldown() {
      const magic = cmdOf('skill') && cmdOf('skill').btn;
      if (!magic) return;
      magic.style.transform = 'translate(-50%, -50%) scale(0.92)';
      setTimeout(() => { magic.style.transform = ''; }, 140);
    },

    hide() {
      this.active = false;
      this.closeRing();
      el.battleUi.classList.remove('show');
      if (el.ring) el.ring.classList.remove('live', 'full');
      if (el.ringCd) el.ringCd.classList.remove('show');
      closePickers();
      el.hud.classList.remove('in-battle');
      this.hideBanner();
      bgm('field');
    },

    // 전투 도중 연결이 끊기거나 다시 접속했을 때: 서버에는 전투가 없으므로 바로 정리
    abort() {
      if (!this.active) return;
      this.active = false;
      this.closeRing();
      el.battleUi.classList.remove('show');
      if (el.ring) el.ring.classList.remove('live', 'full');
      if (el.ringCd) el.ringCd.classList.remove('show');
      closePickers();
      el.hud.classList.remove('in-battle');
      this.hideBanner();
      bgm('field');
      const scene = net.scene;
      if (scene && scene.inBattle) scene.exitBattle();
      net.inBattle = false;
    }
  };

  function clampPct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n * 100)));
  }

  /** 전투 패널 이름 옆 오러 뱃지 */
  function setElementChip(node, element) {
    if (!node) return;
    const def = element ? ELEMENTS[element] : null;
    if (!def) {
      node.textContent = '';
      node.title = '';
      node.style.removeProperty('--el');
      return;
    }
    node.textContent = def.name;
    node.title = def.aura;
    node.style.setProperty('--el', def.badge);
  }

  /* ─────────────────────── 전직 화면 ─────────────────────── */

  /** '#rrggbb' → rgba(...) (카드의 오러 빛·테두리에 씁니다) */
  function rgba(hex, alpha) {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return 'rgba(255,255,255,' + alpha + ')';
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /**
   * 전직 화면 — 글자 없이 상형문자만.
   * 불·물·대지·바람 네 문양을 크게 놓고, 이름은 호버/포커스/선택 때만 작게 보입니다.
   */
  function buildJobCards() {
    if (!el.jobGrid) return;
    const frag = document.createDocumentFragment();
    for (const key of ELEMENT_ORDER) {
      const def = ELEMENTS[key];

      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'jp-el';
      b.dataset.element = key;
      b.style.setProperty('--el', def.color);
      b.style.setProperty('--el-line', rgba(def.color, 0.55));
      b.style.setProperty('--el-glow', rgba(def.color, 0.22));
      b.setAttribute('aria-label', def.aura + ' — ' + def.skill.name);
      b.setAttribute('aria-pressed', 'false');
      b.title = def.aura + ' · ' + def.skill.name;

      const img = document.createElement('img');
      img.className = 'jp-rune';
      img.src = runeDataUrl(key, def, 4);
      img.alt = '';
      img.draggable = false;

      const tag = document.createElement('span');
      tag.className = 'jp-tag';
      tag.textContent = def.aura;

      b.appendChild(img);
      b.appendChild(tag);
      b.addEventListener('click', () => requestElement(key));
      frag.appendChild(b);
    }
    el.jobGrid.textContent = '';
    el.jobGrid.appendChild(frag);
  }

  function renderJobCards() {
    if (!el.jobGrid) return;
    const mine = net.element;
    for (const b of el.jobGrid.querySelectorAll('.jp-el')) {
      const on = b.dataset.element === mine;
      b.classList.toggle('is-mine', on);
      /* 2026-12-01 — 피드백 7번: 한 번 전직하면 다른 오러는 고를 수 없습니다. */
      b.classList.toggle('is-locked', !!mine && !on);
      b.disabled = !!mine && !on;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function requestElement(key) {
    if (!ELEMENTS[key]) return;
    /* 2026-12-01 — 피드백 7번: 이미 깃든 오러는 바꿀 수 없습니다. */
    if (net.element) {
      if (el.jobStatus) {
        el.jobStatus.classList.add('bad');
        el.jobStatus.textContent = '이미 ' + ELEMENTS[net.element].aura + '가 검에 깃들었습니다. 한 번 정한 오러는 바꿀 수 없습니다.';
      }
      return;
    }
    if (!net.socket || !net.socket.connected || !net.joined) {
      if (el.jobStatus) {
        el.jobStatus.classList.add('bad');
        el.jobStatus.textContent = '서버에 연결되어 있지 않습니다.';
      }
      return;
    }
    if (net.inBattle) {
      if (el.jobStatus) {
        el.jobStatus.classList.add('bad');
        el.jobStatus.textContent = '전투 중에는 전직할 수 없습니다.';
      }
      return;
    }
    if (el.jobStatus) {
      el.jobStatus.classList.remove('bad');
      el.jobStatus.textContent = ELEMENTS[key].aura + '가 깃드는 중...';
    }
    net.socket.emit('job:select', { element: key });
  }

  function openJobPanel() {
    if (!el.jobPanel) return;
    net.jobOpen = true;
    net.jobOpenedAt = Date.now();
    el.jobPanel.classList.remove('hidden');
    el.npcPrompt.classList.add('hidden');
    if (el.jobStatus) {
      el.jobStatus.classList.remove('bad');
      const atAcademy = ['academy', 'academy_hall', 'academy_library', 'academy_shop',
        'academy_room_fire', 'academy_room_earth', 'academy_room_wind', 'academy_room_water'].includes(net.mapId);
      if (net.element) {
        el.jobStatus.textContent = '지금은 ' + ELEMENTS[net.element].aura + '(' + (ELEMENTS[net.element].className || '') +
          ')입니다. 한 번 정한 오러는 바꿀 수 없습니다.';
      } else if (!atAcademy) {
        el.jobStatus.classList.add('bad');
        el.jobStatus.textContent = '전직은 제국 아카데미에서만 할 수 있습니다. 아카데미의 오러 교관을 찾아가세요.';
      } else {
        el.jobStatus.textContent = '아직 전직하지 않았습니다. 네 오러 중 하나를 고르세요. 한 번 정하면 바꿀 수 없습니다.';
      }
    }
    renderJobCards();
    if (net.scene) net.scene.setLocked(true);
  }

  function closeJobPanel() {
    net.jobOpen = false;
    if (el.jobPanel) el.jobPanel.classList.add('hidden');
    if (net.scene && !net.inBattle) net.scene.setLocked(false);
  }

  buildJobCards();

  if (el.jobClose) el.jobClose.addEventListener('click', closeJobPanel);
  if (el.jobPanel) {
    el.jobPanel.addEventListener('click', (e) => {
      if (e.target !== el.jobPanel) return;
      // 교관을 누른 그 탭의 click 이벤트가 배경까지 닿아 바로 닫히는 것을 막습니다.
      if (Date.now() - (net.jobOpenedAt || 0) < 400) return;
      closeJobPanel();
    });
  }
  if (el.npcTalk) {
    el.npcTalk.addEventListener('click', () => {
      const near = net.scene && net.scene.nearNpc;
      if (near) talkToNpc(near.def.id);
      else openJobPanel();          // 안전장치 — 가까운 NPC를 모를 때는 전직 화면
    });
  }
  if (el.portalGo) {
    el.portalGo.addEventListener('click', () => {
      const sc = net.scene;
      if (!sc || !sc.portalNear) return;
      sc.enterPortal(sc.portalNear);
    });
  }
  // 2026-11-27 — 성문 안내는 '이동'을 눌러야 넘어갑니다. '취소'는 그 성문을 벗어날 때까지 다시 묻지 않습니다.
  if (el.portalCancel) {
    el.portalCancel.addEventListener('click', () => {
      const sc = net.scene;
      if (sc && typeof sc.cancelPortal === 'function') sc.cancelPortal();
      else if (el.portalPrompt) el.portalPrompt.classList.add('hidden');
    });
  }

  /* ─────────────────────── 2026-12-01 — 상점 (피드백 5번) ───────────────────────
   * 마을·아카데미·항구·성채의 상점 NPC에게 말을 걸면 열립니다.
   * 골드로 회복 아이템을 사고, 산 물약은 전투의 `아이템` 단추나 아이템 창에서 씁니다. */

  const shopView = { open: false, npcId: null, data: null };

  function renderShopGold() {
    if (el.shopGold) el.shopGold.textContent = (Number(net.gold) || 0) + ' G';
  }

  function renderShopList() {
    if (!el.shopList || !shopView.data) return;
    el.shopList.textContent = '';
    for (const row of shopView.data.items) {
      const box = document.createElement('div');
      box.className = 'shop-row';

      const ico = document.createElement('span');
      ico.className = 's-ico';
      ico.textContent = row.icon || '·';

      const mid = document.createElement('div');
      const name = document.createElement('div');
      name.className = 's-name';
      name.textContent = row.name;
      const note = document.createElement('div');
      note.className = 's-note';
      note.textContent = (row.note || '') + ' · 가진 것 ' + (row.count || 0) + '개';
      mid.appendChild(name);
      mid.appendChild(note);

      const price = document.createElement('span');
      price.className = 's-price';
      price.textContent = row.price + ' G';

      const buy = document.createElement('button');
      buy.type = 'button';
      buy.textContent = '사기';
      buy.disabled = (Number(net.gold) || 0) < row.price;
      buy.addEventListener('click', () => {
        if (!net.socket || !net.socket.connected) return;
        buy.disabled = true;
        net.socket.emit('shop:buy', { npcId: shopView.npcId, itemId: row.id, count: 1 });
      });

      box.appendChild(ico);
      box.appendChild(mid);
      box.appendChild(price);
      box.appendChild(buy);
      el.shopList.appendChild(box);
    }
  }

  function openShopPanel(d) {
    if (!el.shopPanel || !d) return;
    shopView.open = true;
    shopView.npcId = d.npcId;
    shopView.data = d;
    net.shopOpen = true;
    net.gold = Number(d.gold) || net.gold || 0;
    net.inventory = Object.assign({}, d.inventory || net.inventory);
    if (el.shopTitle) el.shopTitle.textContent = (d.name || '상점') + ' — 무엇을 사겠나?';
    if (el.shopStatus) {
      el.shopStatus.classList.remove('bad');
      el.shopStatus.textContent = '';
    }
    renderShopGold();
    renderShopList();
    el.shopPanel.classList.remove('hidden');
    if (el.npcPrompt) el.npcPrompt.classList.add('hidden');
    if (net.scene) net.scene.setLocked(true);
  }

  function closeShopPanel() {
    shopView.open = false;
    shopView.npcId = null;
    shopView.data = null;
    net.shopOpen = false;
    if (el.shopPanel) el.shopPanel.classList.add('hidden');
    if (net.scene && !net.inBattle && !net.jobOpen && !dialog.open) net.scene.setLocked(false);
  }

  if (el.shopClose) el.shopClose.addEventListener('click', closeShopPanel);
  if (el.shopPanel) {
    el.shopPanel.addEventListener('click', (e) => {
      if (e.target === el.shopPanel) closeShopPanel();
    });
  }

  /** 대화창의 '상점 열기' — 상점 NPC에게 말을 걸면 이 단추가 뜹니다. */
  function openShopFromDialog() {
    const npcId = dialog.npcId;
    closeDialog();
    if (!npcId) return;
    if (!net.socket || !net.socket.connected || !net.joined) return;
    net.socket.emit('shop:open', { npcId });
  }

  if (el.ndShop) el.ndShop.addEventListener('click', openShopFromDialog);

  /* ════════════ Step 6 — NPC 대화 · 퀘스트 HUD ════════════ */

  const QUEST_MARK = { ready: '?', accept: '!', progress: '?' };
  const QUEST_OPEN_KEY = 'sword-academy:quest-open';

  /** 대화창 상태 (서버가 준 페이지·퀘스트 항목을 그대로 그립니다) */
  const dialog = { open: false, npcId: null, pages: [], page: 0, data: null };

  function readQuestOpen() {
    try {
      const raw = localStorage.getItem(QUEST_OPEN_KEY);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch (_) { /* ignore */ }
    return window.innerWidth >= 600 && window.innerHeight > 470;   // 좁은 화면·낮은 가로 화면은 접은 채로 시작
  }

  function writeQuestOpen(on) {
    try {
      localStorage.setItem(QUEST_OPEN_KEY, on ? '1' : '0');
    } catch (_) { /* ignore */ }
  }

  function setQuestHudOpen(on) {
    if (!el.questHud) return;
    el.questHud.classList.toggle('open', !!on);
    if (el.questToggle) el.questToggle.setAttribute('aria-expanded', on ? 'true' : 'false');
    layoutQuestHud();
  }

  /** 퀘스트·스토리 패널은 이제 오른쪽 위 사이드 패널 안에 있으므로, 하단 밴드 높이만 다시 잽니다. */
  function layoutQuestHud() {
    layoutHud();
  }

  /** 퀘스트 한 줄 (HUD) */
  function questRow(q) {
    const row = document.createElement('div');
    row.className = 'qh-item' + (q.ready ? ' ready' : '');

    const top = document.createElement('div');
    top.className = 'qh-top';
    const name = document.createElement('span');
    name.className = 'qh-name';
    name.textContent = q.title;
    const prog = document.createElement('span');
    prog.className = 'qh-prog';
    prog.textContent = q.progress + '/' + q.count;
    top.appendChild(name);
    top.appendChild(prog);

    const bar = document.createElement('div');
    bar.className = 'qh-bar';
    const fill = document.createElement('i');
    fill.style.width = Math.round((q.progress / Math.max(1, q.count)) * 100) + '%';
    bar.appendChild(fill);

    const goal = document.createElement('span');
    goal.className = 'qh-goal';
    goal.textContent = q.goalText + ' · ' + q.npcName + '에게';

    row.appendChild(top);
    row.appendChild(bar);
    row.appendChild(goal);

    if (q.ready) {
      const ready = document.createElement('span');
      ready.className = 'qh-ready';
      ready.textContent = '완료 가능 — ' + q.npcName + '에게';
      row.appendChild(ready);
    }
    return row;
  }

  /** 퀘스트 HUD 그리기 (서버 상태 기준) */
  function renderQuestHud() {
    if (!el.questList) return;
    const q = net.quests || { active: [], done: [], counts: { active: 0, ready: 0, done: 0 }, total: 0 };
    const active = Array.isArray(q.active) ? q.active : [];
    const done = Array.isArray(q.done) ? q.done : [];
    const readyCount = active.filter((x) => x.ready).length;

    el.questList.textContent = '';
    if (!active.length) {
      const empty = document.createElement('div');
      empty.className = 'qh-empty';
      // 2026-11-27 — 맵에 NPC가 없는 동안에는 '말을 걸어 보세요' 안내를 띄우지 않습니다.
      const npcOff = (typeof npcSpawnEnabled === 'function') && !npcSpawnEnabled();
      empty.textContent = npcOff
        ? (done.length ? '진행 중인 퀘스트가 없습니다.' : '아직 받은 퀘스트가 없습니다.')
        : (done.length
          ? '진행 중인 퀘스트가 없습니다. 마을 사람에게 말을 걸어 보세요.'
          : '아직 받은 퀘스트가 없습니다. 마을 사람에게 말을 걸어 보세요.');
      el.questList.appendChild(empty);
    } else {
      for (const row of active) el.questList.appendChild(questRow(row));
    }
    if (done.length) {
      const line = document.createElement('div');
      line.className = 'qh-done';
      line.textContent = '완료 ' + done.length + '/' + (q.total || done.length) + ' — ' + done.map((d) => d.title).join(' · ');
      el.questList.appendChild(line);
    }

    if (el.questCount) {
      el.questCount.textContent = String(active.length);
      el.questCount.classList.toggle('ready', readyCount > 0);
      el.questCount.title = readyCount ? readyCount + '개 완료 가능' : '진행 중 ' + active.length + '개';
    }
    if (el.qhTitle) {
      const first = active[0];
      el.qhTitle.textContent = first
        ? first.title + (active.length > 1 ? ' 외 ' + (active.length - 1) : '')
        : (noNpcs() ? '퀘스트' : (done.length ? '마을 퀘스트 모두 완료' : '마을 퀘스트'));
    }
  }

  /**
   * 2026-12-01 — 성문 판정(피드백 15번)에 쓰려고, 받아 둔 스토리 장부를
   *   { active: {id:{...}}, done: {id:{...}} } 모양으로 되돌립니다.
   */
  function storyStateForClient() {
    const out = { active: {}, done: {} };
    const st = net.story;
    if (!st) return out;
    for (const d of (st.done || [])) if (d && d.id) out.done[d.id] = { at: d.at || 0 };
    for (const a of (st.active || [])) if (a && a.id) out.active[a.id] = { goals: [] };
    return out;
  }

  /** 서버가 보낸 퀘스트 장부를 받아 HUD와 NPC 머리 위 표시를 갱신합니다. */
  function applyQuests(payload) {
    if (!payload || !Array.isArray(payload.active)) return;
    net.quests = payload;
    renderQuestHud();
    if (net.scene && payload.marks) net.scene.setQuestMarks(payload.marks);
    if (payload.story) {
      net.story = payload.story;
      renderStoryHud(payload.story);
    }
  }

  /* ── 알림 (퀘스트 수락·완료·레벨업) ── */

  function showToast(text, tone) {
    if (!el.toastWrap || !text) return;
    const node = document.createElement('div');
    node.className = 'toast' + (tone ? ' ' + tone : '');
    node.textContent = text;
    el.toastWrap.appendChild(node);
    while (el.toastWrap.children.length > 3) el.toastWrap.removeChild(el.toastWrap.firstChild);
    window.setTimeout(() => {
      node.classList.add('fade');
      window.setTimeout(() => node.remove(), 600);
    }, 2600);
  }

  /* ── NPC 대화창 ── */

  /** NPC에게 말 걸기 — 서버가 거리를 확인하고 대화 내용을 보내 줍니다. */
  function talkToNpc(npcId) {
    if (!npcId || net.inBattle) return;
    if (!net.socket || !net.socket.connected || !net.joined) return;
    if (net.scene && net.scene.path && net.scene.path.length) net.scene.cancelClickMove(true);
    net.socket.emit('npc:talk', { npcId });
  }

  function renderDialogPage() {
    if (!el.ndText) return;
    const pages = dialog.pages.length ? dialog.pages : ['...'];
    dialog.page = Math.max(0, Math.min(pages.length - 1, dialog.page));
    el.ndText.textContent = pages[dialog.page];
    if (el.ndPage) {
      el.ndPage.textContent = pages.length > 1 ? (dialog.page + 1) + ' / ' + pages.length : '';
    }
    if (el.ndNext) {
      const more = dialog.page < pages.length - 1;
      el.ndNext.textContent = more ? '계속하기' : '닫기';
      el.ndNext.dataset.kind = more ? 'next' : 'close';
    }
  }

  function makeQuestButton(label, kind, questId) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nd-btn primary';
    b.textContent = label;
    b.addEventListener('click', () => {
      if (!net.socket || !net.socket.connected || !net.joined) return;
      b.disabled = true;
      net.socket.emit(kind === 'accept' ? 'quest:accept' : 'quest:complete', {
        questId,
        npcId: dialog.npcId
      });
    });
    return b;
  }

  /** 대화창의 퀘스트 목록 (수락·진행·완료 버튼) */
  function renderDialogQuests(rows) {
    if (!el.ndQuests) return;
    el.ndQuests.textContent = '';
    for (const q of (rows || [])) {
      const box = document.createElement('div');
      box.className = 'nd-quest' +
        (q.state === 'ready' ? ' ready' : '') +
        (q.state === 'done' ? ' done' : '');

      const top = document.createElement('div');
      top.className = 'nd-q-top';
      const name = document.createElement('span');
      name.className = 'nd-q-name';
      name.textContent = q.title;
      const state = document.createElement('span');
      state.className = 'nd-q-state';
      if (q.state === 'active') state.textContent = '진행 ' + q.progress + '/' + q.count;
      else if (q.state === 'ready') state.textContent = '완료 가능';
      else if (q.state === 'done') state.textContent = '완료함';
      else if (q.state === 'locked') state.textContent = '선행 필요';
      else state.textContent = '보상 EXP ' + q.rewardExp;
      top.appendChild(name);
      top.appendChild(state);
      box.appendChild(top);

      const goal = document.createElement('div');
      goal.className = 'nd-q-goal';
      goal.textContent = (q.state === 'active' && q.progress > 0)
        ? q.goalText + ' ' + q.progress + '/' + q.count + ' — ' + (q.hint || '')
        : q.summary;
      box.appendChild(goal);

      if (q.canAccept || q.canComplete) {
        const acts = document.createElement('div');
        acts.className = 'nd-actions';
        acts.appendChild(q.canComplete
          ? makeQuestButton('완료하고 보상 받기', 'complete', q.id)
          : makeQuestButton('수락', 'accept', q.id));
        box.appendChild(acts);
      }
      el.ndQuests.appendChild(box);
    }
  }

  function showDialog(d) {
    if (!d || !el.npcDialog) return;
    dialog.open = true;
    dialog.npcId = d.npcId;
    dialog.pages = Array.isArray(d.pages) && d.pages.length ? d.pages : ['...'];
    dialog.page = 0;
    dialog.data = d;
    dialog.openedAt = Date.now();
    net.dialogOpen = true;

    el.npcDialog.classList.remove('hidden');
    if (el.hud) el.hud.classList.add('in-dialog');
    if (el.ndName) el.ndName.textContent = d.name || 'NPC';
    // Step 8 — 말하는 NPC의 초상화 (그 사람 그림 그대로)
    // 2026-11-29 — 4대 오러 교관은 대화창에 4분할 일러스트 초상화(portrait)를 씁니다.
    const npcDef = (typeof npcOf === 'function') ? npcOf(net.mapId, d.npcId) : null;
    const portrait = (npcDef && npcDef.portrait) || (d && d.portrait) || null;
    setDialogPortrait(el.ndPortraitBox, el.ndPortrait, portrait || npcPortraitDataUrl(npcDef && npcDef.look), !!portrait);
    renderDialogPage();
    renderDialogQuests(d.quests || []);

    if (el.ndJob) {
      const show = !!d.openJob;
      el.ndJob.hidden = !show;
      el.ndJob.textContent = net.element ? '오러 보기' : '오러 고르기';
    }
    if (el.ndShop) el.ndShop.hidden = !d.openShop;
    if (net.scene) net.scene.setLocked(true);
    if (el.npcPrompt) el.npcPrompt.classList.add('hidden');
  }

  function closeDialog() {
    if (!dialog.open) return;
    dialog.open = false;
    dialog.npcId = null;
    dialog.pages = [];
    dialog.page = 0;
    dialog.data = null;
    net.dialogOpen = false;
    if (el.npcDialog) el.npcDialog.classList.add('hidden');
    if (el.hud) el.hud.classList.remove('in-dialog');
    if (net.scene && !net.inBattle && !net.jobOpen) net.scene.setLocked(false);
  }

  if (el.ndClose) el.ndClose.addEventListener('click', closeDialog);

  if (el.ndNext) {
    el.ndNext.addEventListener('click', () => {
      if (el.ndNext.dataset.kind === 'close') {
        closeDialog();
        return;
      }
      dialog.page += 1;
      sfx('dialog');
      renderDialogPage();
    });
  }

  if (el.ndJob) {
    el.ndJob.addEventListener('click', () => {
      closeDialog();
      openJobPanel();
    });
  }

  if (el.npcDialog) {
    el.npcDialog.addEventListener('click', (e) => {
      if (e.target !== el.npcDialog) return;
      const openedAt = dialog.openedAt || 0;
      if (Date.now() - openedAt < 400) return;
      closeDialog();
    });
  }

  if (el.questToggle) {
    el.questToggle.addEventListener('click', () => {
      const open = !(el.questHud && el.questHud.classList.contains('open'));
      setQuestHudOpen(open);
      writeQuestOpen(open);
    });
  }

  setQuestHudOpen(readQuestOpen());
  renderQuestHud();
  window.addEventListener('resize', layoutQuestHud);

  /* Step 8 — 오른쪽 위 두 번째 줄(퀘스트 · 장면) 접기·펼치기 */
  const STORY_OPEN_KEY = 'sword-academy:story-open';

  function readStoryOpen() {
    try {
      const raw = localStorage.getItem(STORY_OPEN_KEY);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch (_) { /* ignore */ }
    return window.innerHeight > 470;      // 낮은 가로 화면에서는 접은 채로 시작
  }

  function setStoryOpen(on) {
    if (!el.storyHud) return;
    el.storyHud.classList.toggle('open', !!on);
    if (el.storyToggle) el.storyToggle.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

  if (el.storyToggle) {
    el.storyToggle.addEventListener('click', () => {
      const open = !(el.storyHud && el.storyHud.classList.contains('open'));
      setStoryOpen(open);
      try { localStorage.setItem(STORY_OPEN_KEY, open ? '1' : '0'); } catch (_) { /* ignore */ }
    });
  }
  setStoryOpen(readStoryOpen());

  /* Step 8 — 왼쪽 아래 메뉴(내정보·기술·아이템·설정) · 지도 팝업 */
  if (el.menuInfo) el.menuInfo.addEventListener('click', () => toggleSheet('info'));
  if (el.menuSkill) el.menuSkill.addEventListener('click', () => toggleSheet('skill'));
  if (el.menuItem) el.menuItem.addEventListener('click', () => toggleSheet('item'));
  if (el.menuSettings) el.menuSettings.addEventListener('click', () => toggleSheet('settings'));
  if (el.minimapOpen) el.minimapOpen.addEventListener('click', () => toggleSheet('map'));

  for (const sheetName of SHEET_NAMES) {
    const node = sheetByName(sheetName);
    if (!node) continue;
    node.addEventListener('click', (e) => {
      if (e.target === node) closeSheets();      // 바깥을 누르면 닫기
    });
    const closeBtn = node.querySelector('.sheet-close');
    if (closeBtn) closeBtn.addEventListener('click', () => closeSheets());
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (net.sheetOpen) { closeSheets(); return; }
      if (el.start && el.start.classList.contains('auth-open')) { closeAuthCard(); return; }
      if (net.jobOpen) { closeJobPanel(); return; }
      if (el.npcDialog && !el.npcDialog.classList.contains('hidden')) { closeDialog(); return; }
      if (el.relicPanel && !el.relicPanel.classList.contains('hidden')) { closeRelicPanel(false); return; }
      if (el.portalPrompt && !el.portalPrompt.classList.contains('hidden') && net.scene) {
        net.scene.cancelPortal();
      }
    }
  });

  /* ════════════ 2026-11-27 — 단축키 ════════════
   * M 지도 · S 기술 · I 아이템 · C(또는 P) 내정보 · O 설정 · Q 퀘스트 접기 · Esc 닫기
   * · 채팅·입력창에 글을 쓰는 중에는 글자를 가로채지 않습니다.
   * · S는 아래로 걷는 키(WASD)와 겹치므로, 아주 짧게(180ms 이내) 눌렀다 뗄 때만
   *   기술 창을 열고, 길게 누르면 그대로 아래로 걷습니다.
   */
  const KEY_TAP_MS = 180;
  let sPressedAt = 0;

  function isTypingTarget(t) {
    if (!t) return false;
    const tag = (t.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
  }

  function toggleQuestByKey() {
    const open = !(el.questHud && el.questHud.classList.contains('open'));
    setQuestHudOpen(open);
    writeQuestOpen(open);
  }

  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!net.joined) return;
    if (isTypingTarget(e.target)) return;
    // NPC 대화·혼잣말 같은 창이 떠 있으면 단축키를 받지 않습니다(먼저 닫아야 함).
    if (el.npcDialog && !el.npcDialog.classList.contains('hidden')) return;
    if (el.relicPanel && !el.relicPanel.classList.contains('hidden')) return;
    if (net.jobOpen) return;
    const k = String(e.key || '').toLowerCase();
    if (k === 's') {
      sPressedAt = Date.now();       // 뗄 때 짧게 눌렀는지 보고 기술 창을 엽니다
      return;
    }
    if (k === 'm') { e.preventDefault(); toggleSheet('map'); }
    else if (k === 'i') { e.preventDefault(); toggleSheet('item'); }
    else if (k === 'c' || k === 'p') { e.preventDefault(); toggleSheet('info'); }
    else if (k === 'o') { e.preventDefault(); toggleSheet('settings'); }
    else if (k === 'q') { e.preventDefault(); toggleQuestByKey(); }
  });

  document.addEventListener('keyup', (e) => {
    if (!sPressedAt) return;
    if (isTypingTarget(e.target)) { sPressedAt = 0; return; }
    if (String(e.key || '').toLowerCase() !== 's') return;
    const quick = Date.now() - sPressedAt <= KEY_TAP_MS;
    sPressedAt = 0;
    if (quick && net.joined) toggleSheet('skill');
  });

  /* 미니맵·원형 게이지는 화면 크기·회전이 바뀌면 다시 그립니다 */
  window.addEventListener('resize', () => {
    layoutHud();
    drawHudRing();
    drawMinimap();
    // 지도 창이 열려 있으면 그 안의 지도도 새 크기로 다시
    if (net.sheetOpen === 'map') window.requestAnimationFrame(() => { if (net.sheetOpen === 'map') renderMapModal(); });
  });

  /* 실시간 미니맵 — 내 위치·몬스터 구름이 조금씩 움직입니다 */
  window.setInterval(() => {
    if (net.joined && !el.hud.classList.contains('hidden')) drawMinimap();
  }, 260);

  /* ════════════ Step 7 — 스토리 장면 HUD · 혼잣말 · 유물 조사 ════════════
   * 장면 진행은 서버(lib/story-engine.js)가 판정하고, 여기서는 받은 값을 그립니다.
   * 장면 줄은 퀘스트와 같은 대화창·버튼을 쓰고(quest:accept / quest:complete),
   * 폐허의 벽화는 유물 조사(relic:inspect)로 따로 다룹니다. */

  function renderStoryHud(story) {
    if (!el.storyHud) return;
    const st = story || null;
    const cur = st && st.current;
    // 2026-11-27 — 맵에 NPC가 없는 동안에는 '다음 장면 · 촌장에게' 같은 안내를 띄우지 않습니다
    // (말을 걸 사람이 맵에 없으므로). 장면 정의는 그대로 보관되어 있고, NPC를 다시 넣으면 돌아옵니다.
    const npcOff = (typeof npcSpawnEnabled === 'function') && !npcSpawnEnabled();
    if (npcOff) {
      el.storyHud.classList.remove('ready');
      if (el.shStep) el.shStep.textContent = '스토리';
      if (el.shTitle) el.shTitle.textContent = '—';
      if (el.shGoal) el.shGoal.textContent = '';
      if (el.shFill) el.shFill.style.width = '0%';
      if (el.shWhere) el.shWhere.textContent = '';
      if (el.shProg) el.shProg.textContent = '';
      return;
    }
    el.storyHud.classList.toggle('done', !!(st && st.allDone));

    if (!cur) {
      if (el.shStep) el.shStep.textContent = '스토리';
      if (el.shTitle) el.shTitle.textContent = st && st.allDone ? '1막 완료' : '—';
      if (el.shGoal) el.shGoal.textContent = st && st.allDone ? '장면 1 · 3 · 4 · 5를 모두 마쳤습니다.' : '';
      if (el.shFill) el.shFill.style.width = st && st.allDone ? '100%' : '0%';
      if (el.shWhere) el.shWhere.textContent = '';
      if (el.shProg) el.shProg.textContent = '';
      return;
    }

    const ratio = Math.min(1, cur.progress / Math.max(1, cur.count));
    el.storyHud.classList.toggle('ready', !!cur.ready);
    if (el.shStep) el.shStep.textContent = '장면 ' + cur.num;
    if (el.shTitle) el.shTitle.textContent = cur.title;
    if (el.shGoal) {
      el.shGoal.textContent = cur.goalText + ' ' + cur.progress + '/' + cur.count +
        (cur.state === 'available' ? ' · 아직 시작 전' : (cur.ready ? ' · 완료 가능' : ''));
    }
    if (el.shFill) el.shFill.style.width = Math.round(ratio * 100) + '%';
    if (el.shProg) el.shProg.textContent = cur.progress + '/' + cur.count;
    if (el.shWhere) {
      const who = cur.npcName ? cur.npcName + '에게' : '';
      el.shWhere.textContent = cur.ready ? ((cur.npcName || 'NPC') + '에게 보고') : (who ? who + ' · ' + (cur.where || '') : (cur.where || ''));
    }
  }

  /* ── 혼잣말 (장면 5 마지막 한 마디) ── */

  let monoTimer = null;

  function showMonologue(text, ms) {
    if (!el.mono || !text) return;
    el.mono.textContent = text;
    el.mono.classList.add('show');
    if (monoTimer) window.clearTimeout(monoTimer);
    monoTimer = window.setTimeout(() => {
      el.mono.classList.remove('show');
      monoTimer = null;
    }, ms || 4600);
  }

  /* ── 유물(폐허의 벽화) 조사 창 ──
   * 조사한 내용을 한 줄씩 읽고, 창을 닫으면 주인공 혼자의 한 마디가 남습니다. */

  const relicView = { open: false, pages: [], page: 0, monologue: '', name: '', look: null };

  function renderRelicPage() {
    if (!el.rpText) return;
    const pages = relicView.pages.length ? relicView.pages : ['...'];
    relicView.page = Math.max(0, Math.min(pages.length - 1, relicView.page));
    el.rpText.textContent = pages[relicView.page];
    if (el.rpPage) el.rpPage.textContent = pages.length > 1 ? (relicView.page + 1) + ' / ' + pages.length : '';
    if (el.rpNext) {
      const more = relicView.page < pages.length - 1;
      el.rpNext.textContent = more ? '다음 ▸' : '닫기';
      el.rpNext.dataset.kind = more ? 'next' : 'close';
    }
  }

  function openRelicPanel(d) {
    if (!el.relicPanel || !d) return;
    relicView.open = true;
    relicView.name = d.name || '유물';
    relicView.pages = Array.isArray(d.pages) && d.pages.length ? d.pages : ['...'];
    relicView.page = 0;
    relicView.monologue = d.monologue || '';
    relicView.look = d.look || null;
    relicView.openedAt = Date.now();
    el.relicPanel.classList.remove('hidden');
    if (el.rpName) el.rpName.textContent = relicView.name;
    setDialogPortrait(el.rpPortraitBox, el.rpPortrait, relicPortraitDataUrl(relicView.look));
    renderRelicPage();
    if (el.relicPrompt) el.relicPrompt.classList.add('hidden');
    if (net.scene) net.scene.setLocked(true);
  }

  function closeRelicPanel(showMono) {
    if (!relicView.open) return;
    relicView.open = false;
    const mono = relicView.monologue;
    relicView.monologue = '';
    if (el.relicPanel) el.relicPanel.classList.add('hidden');
    if (net.scene && !net.inBattle && !net.jobOpen && !dialog.open) net.scene.setLocked(false);
    if (showMono !== false && mono) {
      window.setTimeout(() => showMonologue(mono), 220);
    }
  }

  function inspectRelic(relicId) {
    if (!relicId) return;
    if (!net.socket || !net.socket.connected || !net.joined || net.inBattle) return;
    if (net.scene && net.scene.path && net.scene.path.length) net.scene.cancelClickMove(true);
    net.socket.emit('relic:inspect', { relicId });
  }

  if (el.rpNext) {
    el.rpNext.addEventListener('click', () => {
      if (el.rpNext.dataset.kind === 'close') {
        closeRelicPanel(true);
        return;
      }
      relicView.page += 1;
      renderRelicPage();
    });
  }
  if (el.rpClose) el.rpClose.addEventListener('click', () => closeRelicPanel(true));
  if (el.relicInspect) {
    el.relicInspect.addEventListener('click', () => {
      const near = net.scene && net.scene.nearRelic;
      if (near) inspectRelic(near.def.id);
    });
  }

  /* ─────────────────────── 필드 씬 (지역별) ─────────────────────── */

  const SPEED = 168;        // 화면 기준 이동 속도 (px/초)
  const SEND_INTERVAL = 0.09;

  /**
   * 지역 하나를 그리는 Phaser 씬을 만듭니다. (Step 5)
   * 지역마다 지도·나무·몬스터 구름·성문이 다르므로 씬도 지역별로 하나씩 만들고,
   * 지역을 옮길 때는 지금 씬을 멈추고 새 지역 씬을 시작합니다.
   */
  function createRegionScene(regionKey) {
    const REGION = REGIONS[regionKey] || REGIONS[DEFAULT_MAP];
    const WORLD = buildWorld(REGION);
    const VIEW = WORLD.view;

    return class RegionScene extends Phaser.Scene {
    constructor() {
      super(REGION.sceneKey);
    }

    /* Step 8c — 스프라이트 시트 PNG를 먼저 올립니다 (textures.js가 이 그림을 씁니다) */
    preload() {
      if (typeof preloadSheetArt === 'function') preloadSheetArt(this);
    }

    create(data) {
      // Step 8c — 씬을 세우는 동안(시트 PNG preload) 도착한 welcome이 다른 지역을 가리키면
      // 이 씬은 접고 그 지역 씬으로 넘깁니다. (두 씬이 같이 도는 것을 막음)
      if (net.pendingWelcome && (net.pendingWelcome.mapId || DEFAULT_MAP) !== REGION.key) {
        const w = net.pendingWelcome;
        net.pendingWelcome = null;
        this.scene.start(sceneFor(w.mapId || DEFAULT_MAP), { welcome: w });
        return;
      }
      this.region = REGION;
      this.world = WORLD;
      this.view = VIEW;
      this.remotes = new Map();
      this.me = null;
      this.locked = false;
      this.moving = false;
      this.animT = 0;
      this.sendT = 0;
      this.inBattle = false;
      this.battleBlockUntil = 0;
      this.cloudArmed = {};
      this.cloudAttempt = {};
      this.cloudState = [];
      this.cloudTick = 0;
      this.clouds = new Map();
      this.lastSent = { x: -1, y: -1, f: 1 };
      this.press = null;
      this.path = [];
      this.pathIdx = 0;
      this.clickTarget = null;
      this.clickMarker = null;
      this.clickMarkerDot = null;
      /* 2026-11-28 — 카메라는 인물 그림(sp)이 아니라 '발밑 타일 좌표'를 따라갑니다.
       * 인물의 숨쉬기·발짝 들림 때문에 카메라가 같이 오르내리면 배경 전체가
       * 위아래로 흔들려 멀미가 납니다. 흔들림 없는 보이지 않는 기준점을 세웁니다. */
      this.camAnchor = this.add.zone(0, 0, 1, 1);
      this.lastWalkPhase = -1;
      this.portalArmed = {};
      this.portalNear = null;
      this.portalDismissed = {};

      const cam = this.cameras.main;
      cam.setBackgroundColor('#0b1411');
      cam.setBounds(0, 0, VIEW.pxW, VIEW.pxH);

      /* 2026-11-28 — 실내 맵(작은 건물 안): 바닥을 나무 마루로 굽고, 방 둘레에 벽을 세웁니다.
       * 방 크기가 화면보다 작을 수 있어 카메라 경계에 여유를 두고, 밖은 어두운 빛으로 둡니다. */
      const indoor = this.region.world.indoor || null;
      /* 2026-11-29 — 제국 아카데미 본관: 4층 계단식 홀.
       * 한 장으로 구운 홀 그림(bakeHallScene)을 바닥 위에 깔고, 층 높이는
       * world.view.center가 이미 빼 주므로 사람·가구는 그 위에서 걷습니다. */
      const hall = this.region.world.hall || null;
      if (hall) {
        cam.setBackgroundColor('#0a0705');
      } else if (indoor) {
        const pad = 240;
        cam.setBackgroundColor('#080605');
        cam.setBounds(-pad, -indoor.wallH - pad, VIEW.pxW + pad * 2, VIEW.pxH + indoor.wallH + pad * 2);
      }

      if (hall && typeof bakeHallScene === 'function') {
        bakeHallScene(this, this.world);
        if (this.world.hallBake) {
          const b = this.world.hallBake;
          this.add.image(VIEW.ox + b.x, VIEW.oy + b.y, b.key).setOrigin(0, 0).setDepth(-9500);
          cam.setBounds(VIEW.ox + b.x - 220, VIEW.oy + b.y - 220,
            b.w + 440, b.h + 520);
        }
      } else {
        const groundKey = (indoor && typeof bakeIndoorGround === 'function')
          ? bakeIndoorGround(this, this.world)
          : bakeGround(this, this.world);
        // 바닥 텍스처는 절반 해상도로 구웠으므로 2배로 그립니다 (픽셀 느낌은 그대로)
        this.add.image(0, 0, groundKey).setOrigin(0, 0).setScale(2).setDepth(-10000);
      }

      this.treeKeys = makeTreeTextures(this);
      this.shadowKey = makeShadowTexture(this);
      // 2026-11-28 — 빛은 왼쪽 위 → 그림자는 오른쪽 아래. 큰 물체용·사람용 그림자 그림
      this.shadowCast = makeCastShadowTextures(this);

      this.buildInterior();
      this.buildDecor();
      this.createFestival();
      this.createGate();
      this.createPortalStones();
      this.createNpcs();
      this.createRelics();
      this.createClouds();
      this.createVeil();
      this.createAmbience();
      this.bindInput();
      this.applyZoom();
      // 지역을 옮기면 이 씬은 꺼지므로 resize 리스너도 함께 정리합니다.
      this.onResize = () => this.applyZoom();
      this.scale.on('resize', this.onResize);
      this.events.once('shutdown', () => this.scale.off('resize', this.onResize));

      const c = this.world.plaza
        ? VIEW.center(this.world.plaza.x, this.world.plaza.y)
        : VIEW.center(this.region.spawn[0][0], this.region.spawn[0][1]);
      cam.centerOn(c.x, c.y);

      if (typeof ED !== 'undefined' && ED.onScene) ED.onScene(this);
      net.scene = this;
      window.__regionSceneKey = this.scene.key;
      if (window.__onSceneReady) window.__onSceneReady();

      // 지역을 옮겨 왔다면 서버가 준 정보로 바로 그립니다. (Step 5)
      if (data && data.welcome) {
        net.pendingWelcome = null;
        this.onWelcome(data.welcome);
      } else if (net.pendingWelcome && (net.pendingWelcome.mapId || DEFAULT_MAP) === this.region.key) {
        // Step 8c — preload 중에 도착해 씬이 아직 없던 welcome을 여기서 적용합니다.
        const w = net.pendingWelcome;
        net.pendingWelcome = null;
        this.onWelcome(w);
      }
    }

    /* 2026-11-28 — 바닥에 드리우는 그림자 한 장.
     * (x, y)는 물체가 바닥에 닿는 자리(발밑)입니다. 그림자 그림의 접지점
     * (textures.js SHADOW_ANCHOR 0.34·0.38)이 그 자리에 오고, 몸통·꼬리가
     * 오른쪽 아래 바닥으로 뻗어 나갑니다. 물체보다 낮은 깊이에 두어 물체 밑에서
     * 나온 것처럼 보입니다.
     *   w     그림자 폭(px) — 물체 밑면 너비
     *   opts.h      그림자 높이 비율(기본 0.5)
     *   opts.dx/dy  발밑에서 오른쪽·아래로 더 비키는 정도(폭·높이 비율)
     *   opts.alpha  진하기 · opts.depth  깊이 */
    addGroundShadow(x, y, w, opts) {
      const o = opts || {};
      const h = w * (o.h != null ? o.h : 0.5);
      const img = this.add.image(
        x + w * (o.dx != null ? o.dx : 0.08),
        y + h * (o.dy != null ? o.dy : 0.14),
        this.shadowCast.wide
      )
        .setOrigin(0.34, 0.38)
        .setDisplaySize(w, h)
        .setAlpha(o.alpha != null ? o.alpha : 0.52)
        .setDepth(o.depth != null ? o.depth : (y - 1));
      if (o.flip) img.setFlipX(true);
      return img;
    }

    /* 사람 발밑 그림자 — 걷는 발짝·숨쉬기에 맞춰 조금 작아집니다 */
    placeCharShadow(shadow, x, y, k) {
      if (!shadow) return;
      const m = k == null ? 1 : k;
      shadow.setOrigin(0.34, 0.38);
      shadow.setPosition(x + 6 * m, y + 8 * m);
      shadow.setDisplaySize(40 * m, 20 * m);
    }

    /* 2026-11-28 — 실내 맵의 벽 그림. 바닥 바로 위(깊이 -9500)에 한 장으로 깔아,
     * 사람·가구는 그 위에서 발밑 Y로 앞뒤가 갈립니다. */
    buildInterior() {
      const opt = this.region.world && this.region.world.indoor;
      if (!opt || typeof makeInteriorShellTexture !== 'function') return;
      if (this.region.world.hall) return;   // 2026-11-29 — 본관 홀은 bakeHallScene 한 장이 벽·바닥을 맡습니다
      const key = makeInteriorShellTexture(this, this.world, opt);
      const pad = 40;
      const topPad = (opt.wallH || 120) + 30;
      // 그림은 설계 크기(화면 px)로 구워졌으므로 1배로 놓습니다 — 바닥(2배)과 픽셀 크기가 같습니다
      this.add.image(-pad, -topPad, key).setOrigin(0, 0).setDepth(-9500);
    }

    /* ── 장식 ── */
    buildDecor() {
      // Step 9 — 지역 공통 틴트(늪기운·서리빛)는 나무·바위·장식 그림에 함께 곱합니다.
      const TINT = this.region.world.tint || null;
      const treeTint = this.region.world.treeTint != null ? this.region.world.treeTint : TINT;
      const rockTint = this.region.world.rockTint != null ? this.region.world.rockTint : TINT;
      const propTint = this.region.world.propTint != null ? this.region.world.propTint : TINT;
      this.decorTints = { treeTint, rockTint, propTint };

      this.world.buildings.forEach((b, i) => {
        const key = makeBuildingTexture(this, this.world, b, i);
        const bottom = this.view.corner(b.x + b.w, b.y + b.h);
        const mid = this.view.center(b.x + b.w / 2, b.y + b.h / 2);

        /* 2026-11-28 — 건물이 바닥에서 뜨지 않게, 앞쪽 발치(바닥에 닿는 모서리)에서
         * 오른쪽 아래 바닥으로 그림자가 뻗어 나갑니다. 그림자의 접지점을 발치에서
         * 아래·오른쪽으로 밀어 두어야 건물 그림에 가리지 않고 바닥에 드러납니다.
         * (그림자 < 건물·사람 깊이) */
        const footW = (b.w + b.h) * this.view.A;
        // 너무 큰 건물(본관·콜로세움)의 그림자는 밑면을 다 덮으면 넓고 옅게 번져 보이지 않으므로
        // 폭을 340px로 묶어 발치에 진하게 앉히고, 꼬리만 바닥으로 뻗게 합니다.
        this.addGroundShadow(bottom.x, bottom.y, Math.min(footW * 1.02, 340), {
          h: 0.46, alpha: 0.50, depth: bottom.y - 2, dx: 0.26, dy: 0.34
        });

        /* Step 12 — 고품질 건물 그림: 발자국(가로+세로) 폭에 맞춰 크기를 정하고,
         * 바닥 가운데가 발자국의 가운데에 앉도록 그립니다. */
        const hd = (typeof hdKey === 'function' && key.indexOf('art-hd_') === 0)
          ? key.slice('art-hd_'.length) : null;
        if (hd) {
          const src = this.textures.get(key).getSourceImage();
          const footW = (b.w + b.h) * this.view.A;
          const k = b.artScale != null ? b.artScale : 0.95;
          const sp = this.add.image(mid.x, bottom.y, key)
            .setOrigin(0.5, 1)
            .setScale((footW * k) / Math.max(1, src.width));
          sp.setDepth(bottom.y);
          this.buildingSprites = this.buildingSprites || [];
          sp.__edBuilding = b;
          this.buildingSprites.push(sp);
          if (b.flip) sp.setFlipX(true);
          return;
        }

        const sp = this.add.image(bottom.x, bottom.y, key);
        sp.setOrigin(b.w / (b.w + b.h), 1);
        sp.setDepth(bottom.y);
      });

      for (const t of this.world.trees) {
        const c = this.view.center(t.x + 0.5, t.y + 0.5);
        this.addGroundShadow(c.x, c.y + 1, 60 * t.s, { h: 0.5, alpha: 0.46, depth: c.y + 1, dx: 0.26, dy: 0.45 });
        const tree = this.add.image(c.x, c.y + 4, this.treeKeys[t.v])
          .setOrigin(0.5, 1)
          .setScale(t.s * ((this.region.world && this.region.world.treeScale) || 0.8))
          .setDepth(c.y + 4);
        if (treeTint != null) tree.setTint(treeTint);
        tree.__edTree = { v: t.v, x: t.x, y: t.y, s: t.s };
        this.treeSprites = this.treeSprites || [];
        this.treeSprites.push(tree);
      }

      // Step 5 — 바위 (바람의 평원 지형 · Step 9 협곡의 바위 벽)
      if (this.world.rocks && this.world.rocks.length) {
        this.rockKeys = makeRockTextures(this);
        const rockLook = this.region.world.rockLook;
        for (const r of this.world.rocks) {
          const c = this.view.center(r.x + 0.5, r.y + 0.5);
          const jx = ((r.x * 37 + r.y * 61) % 11) - 5;
          const jy = ((r.x * 53 + r.y * 17) % 7) - 3;
          this.addGroundShadow(c.x + jx, c.y + 1, 60 * r.s, { h: 0.5, alpha: 0.44, depth: c.y + 1, dx: 0.24, dy: 0.42 });
          const rk = rockLook === 'mossy' ? this.rockKeys[1] : this.rockKeys[r.v % this.rockKeys.length];
          // 2026-12-01 — 지역이 고른 바위 그림(world.rockArt)은 원본이 커서 축소 배율을 따로 받습니다.
          const rockScale = (this.region.world && this.region.world.rockScale) || 0.74;
          const img = this.add.image(c.x + jx, c.y + 3 + jy, rk)
            .setOrigin(0.5, 1)
            .setScale(rockScale * r.s)
            .setDepth(c.y + 3);
          if (rockTint != null) {
            // Step 9 — 바위마다 밝기를 조금씩 달리해 넓은 바위 지대가 반복돼 보이지 않게
            const k = (r.x * 7 + r.y * 13) & 3;
            img.setTint(shadeMul(rockTint, [1, 0.9, 0.8, 0.95][k]));
          }
        }
      }

      // Step 10 — 성벽 조각 (초보자의 마을 성곽) — 타일 한 칸씩 세워 이음매 없이 잇습니다
      this.buildWalls(propTint);

      // Step 9 — 지역 장식(무너진 기둥·돌담·아치·계단·제단) — 시트 유적 그림
      this.buildProps(propTint);
    }

    /** Step 10 — 성벽 — world.wallPieces 의 타일마다 성벽 그림 한 장을 세웁니다. */
    buildWalls(tint) {
      const pieces = this.world.wallPieces || [];
      if (!pieces.length) return;
      // 2026-12-01 — 지역이 성벽 색을 따로 정할 수 있습니다(마왕의 성채는 흑요석 빛).
      if (this.region.world && this.region.world.wallTint != null) tint = this.region.world.wallTint;
      const key = makeWallTexture(this);
      this.wallSprites = [];
      for (const p of pieces) {
        const c = this.view.center(p.x + 0.5, p.y + 0.5);
        // 2026-11-28 — 성벽도 바닥에 그림자를 드리웁니다 (안쪽·오른쪽 아래로 옅게)
        this.addGroundShadow(c.x, c.y, 56, { h: 0.46, alpha: 0.32, depth: c.y + this.view.B - 0.5, dx: 0.20, dy: 0.36 });
        const img = this.add.image(c.x, c.y + this.view.B, key)
          .setOrigin(0.5, 1)
          .setDepth(c.y + this.view.B);
        if (tint != null) img.setTint(tint);
        this.wallSprites.push(img);
      }
    }

    /** 지역 장식 props — world.props 에 적힌 자리에 시트 그림을 세웁니다. */
    buildProps(propTint) {
      this.props = [];
      const list = (this.region.world && this.region.world.props) || [];
      if (!list.length) return;
      for (const p of list) {
        if (p.glow) {
          // 빛무리 — 협곡의 용암 열기 같은 가산 발광 (그림 없이)
          if (typeof makeGlowTexture === 'function' && !this.textures.exists('fx-glow')) makeGlowTexture(this);
          const c = this.view.center(p.x, p.y);
          const glow = this.add.image(c.x, c.y - 6, 'fx-glow')
            .setDepth(c.y - 3)
            .setScale((p.s || 1) * 1.8)
            .setAlpha(p.alpha != null ? p.alpha : 0.4)
            .setTint(p.color != null ? p.color : 0xff8a4a)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.tweens.add({
            targets: glow,
            alpha: { from: glow.alpha * 0.66, to: glow.alpha },
            duration: 1400 + Math.round(Math.random() * 900),
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
          this.props.push(glow);
          continue;
        }
        const key = (typeof makePropTexture === 'function')
          ? makePropTexture(this, p.look, p)
          : ((typeof sheetKey === 'function') ? sheetKey(this, p.look) : null);
        if (!key) continue;
        const c = this.view.center(p.x, p.y);
        // Step 12 — 고품질 그림은 크기가 제각각이라 그림자도 그림 폭에 맞춥니다.
        const src = this.textures.get(key).getSourceImage();
        const hdProp = key.indexOf('art-hd_') === 0;
        /* 2026-11-28 — p.w · p.h: 고품질 실내 그림처럼 원본이 큰 그림은 '화면에서 몇 px'
         * (p.w)을 적어 두면 그 폭에 맞춰 줄여 그립니다. p.h를 적으면 높이 기준. */
        let pScale = p.s || 1;
        if (p.w != null && src.width) pScale = p.w / src.width;
        else if (p.h != null && src.height) pScale = p.h / src.height;
        // Step 11 — p.z: 그림자·깊이 기준을 몇 타일 위/아래로 옮깁니다.
        // (긴 나무 다리처럼 그림은 아래쪽에 걸치고 앞뒤 깊이는 위쪽 끝에 두어야 하는 소품)
        const zc = p.z ? this.view.center(p.x, p.y + p.z) : c;
        if (p.flat) {
          // Step 10 — 바닥에 까는 그림(밭 이랑·꽃밭·양탄자·발판): 캐릭터가 그 위를 걸을 수 있게
          // 깊이를 낮춥니다. 2026-11-28 — 실내의 큰 양탄자는 가운데를 지나는 사람의 발을
          // 가리므로, 실내 바닥 무늬는 바닥 바로 위(그림자 레이어 아래)에 깔아 둡니다.
          const floorDepth = (this.region.world && this.region.world.indoor) ? -9200 : zc.y - 6;
          const flat = this.add.image(c.x, c.y, key)
            .setOrigin(0.5, 0.5)
            .setScale(pScale)
            .setDepth(floorDepth);
          flat.__edDef = p;                    // 2026-11-29 — 깔개·화단도 배치 에디터에서 옮길 수 있게
          if (p.flip) flat.setFlipX(true);
          if (p.alpha != null) flat.setAlpha(p.alpha);
          this.props.push(flat);
          continue;
        }
        this.addGroundShadow(c.x, c.y, Math.min(300, Math.max(18, src.width * pScale * (hdProp ? 1.0 : 0.9))),
          { h: 0.48, alpha: (this.region.world && this.region.world.indoor) ? 0.50 : 0.46, depth: zc.y - 2, dx: 0.24, dy: 0.40 });
        // Step 12 — p.post: 등불처럼 장대에 매달린 소품은 장대를 세워 줍니다.
        const lift = p.post || 0;
        if (lift) {
          const pole1 = this.add.rectangle(c.x, c.y + 2 - lift / 2, 4, lift, 0x6b4c2c).setDepth(zc.y + 1);
          const pole2 = this.add.rectangle(c.x - 1, c.y + 2 - lift / 2, 2, lift, 0x8a6a42).setDepth(zc.y + 1);
          pole1.__edPole = true; pole2.__edPole = true;
        }
        /* 2026-11-28 — p.ax · p.ay: 그림의 '발밑 기준점'을 옮깁니다(0~1 비율).
         * 분수대처럼 받침 타원이 그림 아래 끝에 붙어 있지 않은 소품은 ay = 타원 중심 높이로
         * 두어야 타일 좌표(=광장 원의 중심)에 받침 한가운데가 놓입니다. */
        const img = this.add.image(c.x, c.y + 2 - lift, key)
          .setOrigin(p.ax != null ? p.ax : 0.5, p.ay != null ? p.ay : 1)
          .setScale(pScale)
          .setDepth(zc.y + 2);
        img.__edDef = p;                       // 2026-11-29 — 배치 에디터가 집어 옮길 수 있게
        if (p.flip) img.setFlipX(true);
        const tint = p.tint != null ? p.tint : propTint;
        if (tint != null) img.setTint(tint);
        this.props.push(img);
      }
    }

    /* ── Step 7 — 축제 등불 (초보자의 마을 축제날) ──
     * 광장 테두리에 등불을 매달고 은은하게 깜박이게 합니다. (그림도 코드 픽셀) */
    createFestival() {
      if (!this.region.festival) return;
      const key = makeLanternTexture(this);
      if (!this.textures.exists('fx-glow')) makeGlowTexture(this);
      const plaza = this.world.plaza || { x: 20, y: 20, r: 6 };
      this.lanterns = [];
      // Step 11 — 넓어진 광장 둘레에 등불을 깃발과 엇갈리게 세웁니다
      const count = Math.max(10, Math.round(plaza.r * 1.6));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.22 + Math.PI / count;
        const r = plaza.r + 0.9;
        const tx = plaza.x + Math.cos(a) * r;
        const ty = plaza.y + Math.sin(a) * r * 0.82;
        const c = this.view.center(tx, ty);
        // Step 12 — 고품질 등불은 장대에 걸어 둡니다(공중에 뜨지 않게).
        const hd = key.indexOf('art-hd_') === 0;
        const lift = hd ? 34 : 14;
        let post = null;
        if (hd) {
          post = this.add.rectangle(c.x, c.y - lift / 2, 4, lift, 0x6b4c2c)
            .setDepth(c.y + 0.35);
          this.add.rectangle(c.x, c.y - lift / 2, 2, lift, 0x8a6a42)
            .setDepth(c.y + 0.35);
        }
        const glow = this.add.image(c.x, c.y - lift - 8, 'fx-glow')
          .setDepth(c.y + 0.4)
          .setScale(0.78)
          .setAlpha(0.22)
          .setBlendMode(Phaser.BlendModes.ADD);
        const sp = this.add.image(c.x, c.y - lift, key)
          .setOrigin(0.5, 1)
          .setScale(1.15)
          .setDepth(c.y + 0.5);
        // 2026-11-28 — 등불 장대 발밑에도 그림자
        this.addGroundShadow(c.x, c.y + 1, 22, { h: 0.46, alpha: 0.36, depth: c.y + 0.3, dx: 0.22, dy: 0.40 });
        this.lanterns.push({ sp, glow, post, t: Math.random() * 6.28 });
        this.tweens.add({
          targets: [sp, glow],
          alpha: { from: 0.8, to: 1 },
          duration: 1000 + Math.round(Math.random() * 900),
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        });
      }
    }

    /* ── 성문 (이 지역과 다른 지역을 잇는 입구) ──
     * Step 7 — 성문이 둘 이상인 지역(평원·아카데미)은 world.gates 배열을 씁니다. */
    createGate() {
      const world = this.region.world || {};
      const gates = Array.isArray(world.gates) ? world.gates : (world.gate ? [world.gate] : []);
      if (!gates.length) return;
      const postKey = makeGatePostTexture(this);
      this.gatePosts = [];
      this.gateLabels = [];
      for (const g of gates) {
        // Step 10 — 성문 그림(아치·쌍둥이 탑)을 따로 세우는 성문은 기둥을 세우지 않습니다
        if (!g.noPosts) {
          const posts = [[g.x, g.y - 1.75], [g.x, g.y + 1.75]];
          for (const [px, py] of posts) {
            const c = this.view.center(px, py);
            this.addGroundShadow(c.x, c.y, 30, { h: 0.46, alpha: 0.42, depth: c.y - 1, dx: 0.22, dy: 0.38 });
            const sp = this.add.image(c.x, c.y + 2, postKey)
              .setOrigin(0.5, 1)
              .setScale(0.9)
              .setDepth(c.y + 2);
            // 등불이 은은하게 깜빡입니다
            this.tweens.add({
              targets: sp, alpha: { from: 0.94, to: 1 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
            });
            this.gatePosts.push(sp);
          }
        }

        const labelPos = this.view.center(g.x, g.y - 3.9);
        const label = this.add.text(labelPos.x, labelPos.y, g.label || '', {
          fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#ffe9a8',
          backgroundColor: 'rgba(12,18,14,0.78)',
          padding: { x: 8, y: 4 },
          stroke: '#241a08',
          strokeThickness: 2
        }).setOrigin(0.5, 1).setDepth(500000);
        this.gateLabels.push(label);
        this.gateLabel = label;
      }
    }

    /* ── 2026-12-01 — 이동 포탈 돌 (피드백 16번) ──
     * 성문(포탈)마다 그 앞에 빛나는 마법 비석을 세우고 `→ 가는 곳` 이름표를 답니다.
     * 「어디로 가까이 가야 이동되는지 모르겠다」는 말씀을 듣고, 발을 디딜 자리(빛 고리)까지
     * 함께 그렸습니다. 실내 문에는 이미 '들어가시겠습니까?' 안내가 있어 세우지 않습니다. */
    createPortalStones() {
      this.portalStones = [];
      const world = this.region.world || {};
      if (world.indoor || world.hall) return;    // 실내는 문 앞 안내로 충분합니다
      const list = Array.isArray(this.region.portals) ? this.region.portals : [];
      if (!list.length) return;
      const key = (typeof makePortalStoneTexture === 'function') ? makePortalStoneTexture(this) : null;
      if (!key) return;

      const gates = Array.isArray(world.gates) ? world.gates : (world.gate ? [world.gate] : []);

      for (const pt of list) {
        const to = REGIONS[pt.to];
        const c = this.view.center(pt.x, pt.y);
        // 발을 디딜 자리 — 은은하게 빛나는 고리
        const ring = this.add.ellipse(c.x, c.y, 38, 20, 0x8fd8ff, 0.16)
          .setStrokeStyle(2, 0xbfe8ff, 0.55)
          .setDepth(c.y - 2);
        this.tweens.add({ targets: ring, alpha: { from: 0.5, to: 1 }, scaleX: { from: 0.94, to: 1.04 }, scaleY: { from: 0.94, to: 1.04 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

        /* 비석은 성문 위에 살짝 떠 있는 마법 표식으로 세웁니다.
         * 건물·성벽이 성문 앞을 가리는 자리(마을 북문 등)에서도 늘 보이도록,
         * 건물보다 위(깊이 9400)에 그립니다. */
        const mY = c.y - 58;
        const beam = this.add.rectangle(c.x, c.y - 26, 10, 66, 0x9fe0ff, 0.16).setDepth(9398);
        this.tweens.add({ targets: beam, alpha: { from: 0.1, to: 0.28 }, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const glow = this.add.ellipse(c.x, mY - 12, 62, 34, 0x8fd8ff, 0.2).setDepth(9399);
        this.tweens.add({ targets: glow, alpha: { from: 0.12, to: 0.3 }, scaleX: { from: 0.92, to: 1.06 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const stone = this.add.image(c.x, mY, key).setOrigin(0.5, 1).setScale(0.52).setDepth(9400);
        this.tweens.add({ targets: stone, y: mY - 6, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

        /* 성문 그림이 이미 '○○ →' 이름표를 달고 있으면 두 번 쓰지 않습니다. */
        const nearGate = gates.some((g) => Math.hypot(g.x - pt.x, g.y - pt.y) < 3.4);
        let label = null;
        if (!nearGate) {
          label = this.add.text(c.x, mY - 30, '→ ' + (to ? to.name : (pt.label || pt.to)), {
            fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#d8f2ff',
            backgroundColor: 'rgba(8,18,26,0.72)',
            padding: { x: 5, y: 2 },
            stroke: '#0a1a24',
            strokeThickness: 2
          }).setOrigin(0.5, 1).setDepth(9401);
        }

        this.portalStones.push({ stone, label, ring, def: pt });
      }
    }

    /* ── Step 7 — 폐허와 유물(벽화) ──
     * 그림은 textures.js의 코드 픽셀. 가까이 가면 '벽화 조사하기' 버튼이 뜨고,
     * 조사 내용은 서버(relic:inspect)가 판정합니다. */
    createRelics() {
      this.relics = [];
      this.nearRelic = null;
      this.nearRelicId = null;
      const world = this.region.world || {};
      const ruin = world.ruins;
      if (ruin) {
        const wallKey = makeRuinWallTexture(this);
        const rubbleKey = makeRubbleTexture(this);
        const spots = [
          { x: ruin.x - 2.5, y: ruin.y + 1.2, flip: false },
          { x: ruin.x + 2.6, y: ruin.y + 0.9, flip: true }
        ];
        for (const s of spots) {
          const c = this.view.center(s.x, s.y);
          this.addGroundShadow(c.x, c.y - 2, 96, { h: 0.46, alpha: 0.42, depth: c.y - 2, dx: 0.22, dy: 0.38 });
          this.add.image(c.x, c.y, wallKey)
            .setOrigin(0.5, 1).setScale(1.0).setFlipX(s.flip).setDepth(c.y);
        }
        const rubble = [[ruin.x - 1.0, ruin.y + 1.9], [ruin.x + 1.6, ruin.y + 2.1], [ruin.x + 3.6, ruin.y + 2.0]];
        for (const [rx, ry] of rubble) {
          const c = this.view.center(rx, ry);
          this.add.image(c.x, c.y, rubbleKey).setOrigin(0.5, 1).setScale(1.0).setDepth(c.y);
        }
      }

      const list = (typeof relicsForMap === 'function') ? relicsForMap(this.region.key) : [];
      for (const r of list) {
        const c = this.view.center(r.x, r.y);
        this.addGroundShadow(c.x, c.y + 12, 92, { h: 0.46, alpha: 0.44, depth: c.y + 11, dx: 0.22, dy: 0.38 });
        // Step 9 — 유물마다 그림이 다릅니다(벽화 · 진흙에 잠긴 갑옷)
        const relicKey = (typeof makeRelicTextureFor === 'function')
          ? makeRelicTextureFor(this, r.look)
          : makeMuralTexture(this);
        const sp = this.add.image(c.x, c.y + 12, relicKey)
          .setOrigin(0.5, 1)
          .setScale(r.look === 'armor' ? 1.25 : 1.15)
          .setDepth(c.y + 12);
        this.relics.push({ def: r, sp, x: c.x, y: c.y });
      }
    }

    /** 가장 가까운 유물이 조사 범위 안이면 화면 아래 버튼을 띄웁니다. */
    updateRelics() {
      if (!el.relicPrompt) return;
      const can = this.relics && this.relics.length && this.me && !this.inBattle &&
        !this.locked && !net.jobOpen && !net.dialogOpen && !relicView.open;
      let best = null;
      let bestD = Infinity;
      if (can) {
        for (const r of this.relics) {
          const d = Math.hypot(this.me.x - r.def.x, this.me.y - r.def.y);
          if (d < bestD) { bestD = d; best = r; }
        }
      }
      const near = !!best && bestD < best.def.r + 1.1;
      const id = near && best ? best.def.id : null;
      if (this.nearRelicId === id && this.relicPromptShown === near) return;
      this.nearRelicId = id;
      this.relicPromptShown = near;
      this.nearRelic = near ? best : null;
      if (el.relicPrompt) el.relicPrompt.classList.toggle('hidden', !near);
      if (near && el.relicInspect) {
        el.relicInspect.textContent = '🔍 ' + (best.def.name || '유물') + ' 조사하기';
      }
    }

    /* ── Step 9 — 지역 공기막(보랏빛 밤 · 붉은 열기 · 파스텔 블루 서리) ──
     * 화면 전체에 옅은 색을 한 겹 덮어 지역 분위기를 통일합니다. (HUD는 DOM이라 영향 없음) */
    createVeil() {
      const v = this.region.world && this.region.world.veil;
      if (!v) return;
      this.veil = this.add.rectangle(0, 0, this.scale.width, this.scale.height, v.color, v.alpha)
        .setOrigin(0, 0)
        .setScrollFactor(0)
        .setDepth(8950);
    }

    /* ── 지역 기운 — 바람의 평원(바람) · 늪지(슬몃) · 서리 봉우리(눈) · 협곡(먼지) ── */
    createAmbience() {
      const key = this.region.key;
      // 2026-11-28 — 실내: 창으로 든 빛 속에 떠다니는 먼지 (화면에 고정)
      if (this.region.world && this.region.world.indoor) {
        this.ambient = [];
        for (let i = 0; i < 16; i++) {
          const obj = this.add.rectangle(0, 0, 2, 2, 0xffe6b0, 0.3)
            .setDepth(9100)
            .setScrollFactor(0);
          this.ambient.push({ obj, t: Math.random(), tx: Math.random(), sp: 0.25 + Math.random() * 0.4 });
        }
        this.ambientStyle = { drift: 'dust', speed: 0.035, alpha: 0.30 };
        return;
      }
      if (key === 'plains') {
        this.windStreaks = [];
        for (let i = 0; i < 7; i++) {
          const st = this.add.rectangle(0, 0, 26 + Math.random() * 24, 2, 0xe8f2d8, 0.16)
            .setDepth(9200)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.windStreaks.push({ obj: st, t: Math.random() });
        }
        return;
      }
      // Step 9 — 설원의 눈, 늪지의 보랏빛 안개, 협곡의 불티, 유적의 서리 반짝임
      /* 2026-12-01 — 제국의 대륙 11개 지역의 공기 */
      const STYLE = {
        swamp: { n: 18, w: 30, h: 9, color: 0xb4a8e4, alpha: 0.11, speed: 0.055, drift: 'fog' },
        frost_peak: { n: 38, w: 2, h: 2, color: 0xeaf4ff, alpha: 0.8, speed: 0.22, drift: 'snow' },
        canyon: { n: 22, w: 2, h: 2, color: 0xff9a5a, alpha: 0.5, speed: 0.16, drift: 'ember' },
        frozen_ruins: { n: 26, w: 2, h: 2, color: 0xd8ecff, alpha: 0.6, speed: 0.1, drift: 'snow' },
        /* 달의 숲 — 달빛 아래 떠도는 반딧불 */
        moon_forest: { n: 26, w: 2, h: 2, color: 0xc8f4d8, alpha: 0.7, speed: 0.09, drift: 'dust' },
        /* 마법의 평원 — 풀잎 사이로 오르는 초록 마력 가루 */
        magic_plains: { n: 20, w: 2, h: 2, color: 0xe4f8b0, alpha: 0.5, speed: 0.1, drift: 'ember' },
        /* 루미나 섬 — 보랏빛 별가루가 천천히 떠오름 */
        lumina_island: { n: 30, w: 2, h: 2, color: 0xd0b8ff, alpha: 0.66, speed: 0.08, drift: 'ember' },
        /* 예일린 항구 — 부두로 밀려오는 물보라 */
        yailin_port: { n: 16, w: 26, h: 4, color: 0xd8f0ff, alpha: 0.09, speed: 0.05, drift: 'fog' },
        /* 태양의 사막 — 모래바람 */
        sun_desert: { n: 16, w: 28, h: 3, color: 0xf4dcae, alpha: 0.12, speed: 0.1, drift: 'fog' },
        /* 잊혀진 왕국 — 무너진 성벽 사이의 재 먼지 */
        forgotten_kingdom: { n: 16, w: 24, h: 3, color: 0xdcd0b0, alpha: 0.09, speed: 0.06, drift: 'fog' },
        /* 빙하의 섬 — 눈보라 */
        glacier_island: { n: 40, w: 2, h: 2, color: 0xf4fbff, alpha: 0.85, speed: 0.24, drift: 'snow' },
        /* 용암의 산맥·화산섬·마왕의 성채 — 바닥에서 피어오르는 불티 */
        lava_mountains: { n: 30, w: 2, h: 2, color: 0xff9a4a, alpha: 0.6, speed: 0.2, drift: 'ember' },
        volcano_island: { n: 34, w: 2, h: 2, color: 0xffb060, alpha: 0.62, speed: 0.24, drift: 'ember' },
        demon_citadel: { n: 24, w: 2, h: 2, color: 0xff6a5a, alpha: 0.48, speed: 0.16, drift: 'ember' }
      }[key];
      if (!STYLE) return;
      this.ambient = [];
      for (let i = 0; i < STYLE.n; i++) {
        const obj = this.add.rectangle(0, 0, STYLE.w + Math.random() * STYLE.w, STYLE.h, STYLE.color, STYLE.alpha)
          .setDepth(9200);
        if (STYLE.drift === 'snow') obj.setAngle(0);
        this.ambient.push({ obj, t: Math.random(), tx: Math.random(), sp: 0.6 + Math.random() * 0.8 });
      }
      this.ambientStyle = STYLE;
    }

    updateAmbience(dt) {
      if (this.windStreaks) {
        const w = this.scale.width;
        const h = this.scale.height;
        for (const s of this.windStreaks) {
          s.t += dt * 0.12;
          if (s.t > 1) s.t -= 1;
          const x = -80 + s.t * (w + 160);
          const y = h * (0.22 + ((s.t * 0.7 + s.obj.width * 0.01) % 0.6));
          s.obj.setPosition(x, y);
          s.obj.setAlpha(0.08 + Math.sin(s.t * Math.PI) * 0.12);
        }
      }
      if (this.ambient && this.ambientStyle) {
        const w = this.scale.width;
        const h = this.scale.height;
        const st = this.ambientStyle;
        for (const a of this.ambient) {
          a.t += dt * st.speed * a.sp;
          if (a.t > 1) { a.t -= 1; a.tx = Math.random(); }
          if (st.drift === 'fog') {
            a.obj.setPosition(-120 + a.t * (w + 240), h * (0.18 + a.tx * 0.7));
            a.obj.setAlpha(st.alpha * (0.5 + Math.sin(a.t * Math.PI) * 0.5));
          } else if (st.drift === 'snow') {
            a.obj.setPosition(w * a.tx + Math.sin(a.t * 9 + a.tx * 6) * 14, a.t * h);
          } else if (st.drift === 'ember') {
            // 협곡 — 바닥에서 피어오르는 붉은 불티
            a.obj.setPosition(w * a.tx + Math.sin(a.t * 7 + a.tx * 9) * 18, h - a.t * h * 1.05);
            a.obj.setAlpha(st.alpha * (1 - a.t * 0.75));
          } else if (st.drift === 'dust') {
            // 실내 — 빛 속의 먼지가 천천히 떠오릅니다
            a.obj.setPosition(w * a.tx + Math.sin(a.t * 6 + a.tx * 8) * 12, h * (0.92 - a.t * 0.78));
            a.obj.setAlpha(st.alpha * (0.35 + Math.sin(a.t * Math.PI) * 0.65));
          } else {
            a.obj.setPosition(a.t * w, h * (0.15 + a.tx * 0.75));
          }
        }
      }
    }

    /* ── 마을 NPC (전직 교관 · 촌장 · 성문 경비병) ──
     * Step 6 — NPC 목록은 config.js의 NPCS에서 지역별로 옵니다.
     * 그림은 textures.js의 코드 픽셀(makeNpcTexture)이고, 머리 위에는 퀘스트 표시(! · ? · 회색 ?)를 답니다. */
    createNpcs() {
      this.npcs = [];
      this.npcNear = false;
      this.nearNpc = null;
      const list = (typeof npcsForMap === 'function') ? npcsForMap(this.region.key) : [];
      for (const cfg of list) {
        const s = this.view.center(cfg.x, cfg.y);
        const key = makeNpcTexture(this, cfg.look);
        /* 2026-11-29 — 영무 님이 보내준 도트는 54~62px 그림이라, 이름표·퀘스트 표시를
         * 그림 높이에 맞춰 머리 위로 올립니다(예전 코드 픽셀 52px와 같은 규칙). */
        const artH = (typeof npcArtHeight === 'function') ? npcArtHeight(this, key) : 52;
        const headY = s.y - Math.max(46, artH + 4);

        const shadow = this.add.image(s.x + 6, s.y + 8, this.shadowCast.small)
          .setOrigin(0.34, 0.38)
          .setDisplaySize(40, 20)
          .setAlpha(0.48)
          .setDepth(s.y - 1);
        const sp = this.add.sprite(s.x, s.y, key)
          .setOrigin(0.5, 1)
          .setScale(1)
          .setDepth(s.y);
        const label = this.add.text(s.x, headY, cfg.name, {
          fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
          fontSize: '13px',
          color: '#ffe9a8',
          stroke: '#241a08',
          strokeThickness: 4
        }).setOrigin(0.5, 1).setDepth(s.y + 0.5);
        const mark = this.add.text(s.x, headY - 22, '', {
          fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
          fontSize: '20px',
          fontStyle: 'bold',
          color: '#ffe9a8',
          stroke: '#241a08',
          strokeThickness: 5
        }).setOrigin(0.5, 1).setDepth(s.y + 0.6).setAlpha(0);

        this.npcs.push({
          def: cfg, sp, shadow, label, mark, headY,
          x: s.x, y: s.y, tileX: cfg.x, tileY: cfg.y, markKind: null
        });
      }
      // 이전 코드와의 호환 — 교관 한 명은 this.npc로도 잡힐 수 있게
      this.npc = this.npcs.find((n) => n.def.kind === 'instructor') || this.npcs[0] || null;
    }

    /**
     * 퀘스트 표시 — ! 수락 가능 · ? 완료 가능 · 회색 ? 진행 중 (서버가 준 표시 그대로)
     */
    setQuestMarks(marks) {
      if (!this.npcs) return;
      for (const n of this.npcs) {
        const kind = (marks && marks[n.def.id]) || null;
        if (n.markKind === kind) continue;
        n.markKind = kind;
        const text = QUEST_MARK[kind] || '';
        n.mark.setText(text);
        n.mark.setColor(kind === 'progress' ? '#a8b3a5' : '#ffe9a8');
        n.mark.setAlpha(text ? (kind === 'progress' ? 0.85 : 1) : 0);

        this.tweens.killTweensOf(n.mark);
        n.mark.setY(n.headY - 22);
        if (text && kind !== 'progress') {
          this.tweens.add({
            targets: n.mark,
            y: n.headY - 28,
            duration: 950,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
        }
      }
    }

    /** 가장 가까운 NPC와 말 걸 수 있는 거리인지 확인해 화면 아래 버튼을 띄웁니다. */
    updateNpcPrompt() {
      if (!this.npcs || !this.npcs.length || !this.me) return;
      let best = null;
      let bestD = Infinity;
      for (const n of this.npcs) {
        const d = Math.hypot(this.me.x - n.tileX, this.me.y - n.tileY);
        if (d < bestD) { bestD = d; best = n; }
      }
      const near = !!best && bestD < B.npcTalkRange && !this.inBattle && !this.locked && !net.jobOpen && !net.dialogOpen;
      const npcId = near && best ? best.def.id : null;
      const changed = (this.nearNpcId || null) !== npcId;
      if (near === this.npcNear && !changed) return;

      this.npcNear = near;
      this.nearNpcId = npcId;
      this.nearNpc = near ? best : null;
      if (el.npcPrompt) el.npcPrompt.classList.toggle('hidden', !near);
      if (near && el.npcTalk) {
        const icon = best.def.kind === 'instructor' ? '🗡'
          : best.def.kind === 'shop' ? '🛒'
            : (best.def.kind === 'story' ? '📜' : '💬');
        el.npcTalk.textContent = icon + ' ' + best.def.name + '에게 말 걸기';
      }
    }

    /* ── 몬스터 구름 ── */
    createClouds() {
      this.cloudTextures = makeCloudTextures(this);
      for (const def of MONSTER_CLOUDS) {
        if ((def.map || DEFAULT_MAP) !== this.region.key) continue;   // Step 5 — 이 지역 구름만
        const root = this.add.container(0, 0);
        // Step 7 — 훈련장 허수아비는 구름이 아니라 땅에 서 있는 소품입니다(look: 'dummy').
        const isProp = def.look === 'dummy';
        const shadow = this.add.image(0, 10, this.shadowCast.small)
          .setOrigin(0.34, 0.38)
          .setDisplaySize(isProp ? 54 : 60, isProp ? 26 : 30)
          .setAlpha(isProp ? 0.44 : 0.48);
        const texKey = isProp
          ? makeDummyTexture(this)
          : ((typeof makeMistFormTexture === 'function'
            ? makeMistFormTexture(this, def.look, def.element, cloudTier(def))
            : null) || this.cloudTextures[def.element] || this.cloudTextures.earth);
        const body = this.add.image(0, 0, texKey)
          .setOrigin(0.5, isProp ? 1 : 0.86)
          .setScale(isProp ? 1.15 : 1)
          .setAlpha(1);
        // Step 9 — 늪기운·서리빛(그림에 곱하는 색)
        if (def.tint != null) body.setTint(def.tint);
        root.add([shadow, body]);

        /* 2026-12-01 — 피드백 13번: 안개 구름에도 이름표와 `Lv.N`을 답니다. */
        const lv = (typeof monsterLevelOf === 'function') ? monsterLevelOf(def) : 1;
        const label = this.add.text(0, 0, 'Lv.' + lv + ' ' + def.name, {
          fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: isProp ? '#ffe9a8' : '#e8f0ff',
          backgroundColor: 'rgba(8,12,18,0.62)',
          padding: { x: 4, y: 1 },
          stroke: '#0a0d14',
          strokeThickness: 2
        }).setOrigin(0.5, 1).setDepth(9001);

        const v = {
          def,
          level: lv,
          root,
          body,
          shadow,
          label,
          isProp,
          alive: true,
          x: def.x,
          y: def.y,
          bob: Math.random() * Math.PI * 2
        };
        this.clouds.set(def.id, v);
      }
    }

    /** 구름 하나의 그림 키 — look(시트 그림 이름)이 있으면 그 그림 */
    cloudLookTexture(look) {
      if (!look || look === 'dummy' || typeof makeCloudLookTexture !== 'function') return null;
      return makeCloudLookTexture(this, look);
    }

    /** 안개 형체 — 필드의 몬스터는 안개로 떠다니고, 실체는 전투에서만 보입니다 (2026-11-27) */
    cloudMistTexture(def) {
      if (typeof makeMistFormTexture !== 'function') return null;
      return makeMistFormTexture(this, def.look, def.element, cloudTier(def));
    }

    applyCloudStates(states) {
      if (!Array.isArray(states)) return;
      for (const s of states) {
        const v = this.clouds.get(s.id);
        if (!v) continue;
        const wasAlive = v.alive;
        v.alive = s.alive !== false;
        v.root.setVisible(v.alive);
        if (v.label) v.label.setVisible(v.alive);
        if (!wasAlive && v.alive) {
          v.body.setAlpha(0);
          this.tweens.add({ targets: v.body, alpha: 1, duration: 700 });
        }
      }
      this.refreshCloudState();
    }

    refreshCloudState() {
      this.cloudState = Array.from(this.clouds.values()).map((v) => ({
        id: v.def.id,
        name: v.def.name,
        element: v.def.element,
        x: v.x,
        y: v.y,
        r: v.def.r,
        alive: v.alive
      }));
    }
    updateClouds(dt) {
      const t = serverNow();
      for (const v of this.clouds.values()) {
        const pos = cloudPosAt(v.def, t);
        v.x = pos.x;
        v.y = pos.y;
        v.bob += dt;
        const s = this.view.center(pos.x, pos.y);
        const bobY = Math.sin(v.bob * 0.85) * 3.5;
        if (v.isProp) {
          // 땅에 박혀 있는 소품은 흔들리지 않습니다.
          v.shadow.setPosition(s.x + 4, s.y + 6);
          v.shadow.setDepth(s.y - 1);
          v.body.setPosition(s.x, s.y + 3);
          v.body.setDepth(s.y + 3);
          if (v.label) {
            v.label.setPosition(s.x, s.y - v.body.displayHeight * 0.92 - 4);
            v.label.setDepth(s.y + 4);
          }
          continue;
        }
        v.shadow.setPosition(s.x + 8, s.y + 10);
        v.shadow.setDepth(8990);
        v.body.setPosition(s.x, s.y + 2 + bobY * 0.4);
        v.body.setDepth(9000 + Math.round(s.y));
        if (v.label) {
          v.label.setPosition(s.x, s.y - v.body.displayHeight * 0.62 + bobY * 0.4);
          v.label.setDepth(9000 + Math.round(s.y) + 1);
        }
        // 2026-11-27 — 안개가 천천히 숨쉬듯 흔들리고 옅어집니다 (실체 전의 흐릿한 기운)
        const pulse = Math.sin(v.bob * 1.15);
        v.body.setAlpha(0.78 + pulse * 0.10);
        v.body.setScale(1 + pulse * 0.035, 1 - pulse * 0.022);
      }
      this.cloudTick = (this.cloudTick + 1) % 6;
      if (this.cloudTick === 0) this.refreshCloudState();
    }

    /** 접촉 판정 — 서버가 같은 식으로 위치를 계산해 한 번 더 검증합니다. */
    checkCloudContact() {
      if (!this.me || this.inBattle) return;
      const now = serverNow();

      // 구름에서 충분히 벗어났다가 다시 들어와야 재진입 (전투 직후 반복 방지).
      // 진입 요청이 서버에서 거절되면 1.5초 뒤 다시 시도합니다.
      for (const v of this.clouds.values()) {
        if (this.cloudArmed[v.def.id]) continue;
        const d = Math.hypot(this.me.x - v.x, this.me.y - v.y);
        const waited = now - (this.cloudAttempt[v.def.id] || 0);
        if (d > v.def.r + 1.0 || waited > 1500) this.cloudArmed[v.def.id] = true;
      }

      if (now < this.battleBlockUntil) return;

      for (const v of this.clouds.values()) {
        if (!v.alive) continue;
        if (!this.cloudArmed[v.def.id]) continue;
        if (now < (net.cooldowns[v.def.id] || 0)) continue;
        const d = Math.hypot(this.me.x - v.x, this.me.y - v.y);
        if (d < v.def.r + 0.32) {
          this.cloudArmed[v.def.id] = false;
          this.cloudAttempt[v.def.id] = now;
          this.battleBlockUntil = now + 800;
          this.mistBurst(v);
          if (net.socket && net.socket.connected && net.joined) {
            net.socket.emit('battle:start', { cloudId: v.def.id });
          }
          return;
        }
      }
    }

    /** 조우 순간 — 안개가 사방으로 터지며 '무언가 나온다'를 보여 줍니다 (실체는 전투에서) */
    mistBurst(v) {
      if (!v || v.isProp) return;
      const s = this.view.center(v.x, v.y);
      const ring = this.add.ellipse(s.x, s.y, 26, 14, 0xd8e6ff, 0)
        .setStrokeStyle(3, 0xd8e6ff, 0.9)
        .setDepth(9200);
      this.tweens.add({
        targets: ring,
        scaleX: 2.6,
        scaleY: 2.6,
        alpha: 0,
        duration: 340,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy()
      });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const puff = this.add.ellipse(s.x, s.y - 8, 12, 8, 0xd8e6ff, 0.34)
          .setDepth(9199);
        this.tweens.add({
          targets: puff,
          x: s.x + Math.cos(a) * 22,
          y: s.y - 8 + Math.sin(a) * 12,
          alpha: 0,
          scaleX: 1.8,
          scaleY: 1.8,
          duration: 300,
          ease: 'Sine.easeOut',
          onComplete: () => puff.destroy()
        });
      }
    }

    enterBattle(d) {
      this.inBattle = true;
      this.setLocked(true);
      if (el.npcPrompt) el.npcPrompt.classList.add('hidden');
      if (el.relicPrompt) el.relicPrompt.classList.add('hidden');
      this.npcNear = false;
      this.nearNpc = null;
      this.nearNpcId = null;
      closeDialog();
      this.scene.launch('battle', {
        monsterName: d.monsterName,
        monsterElement: d.monsterElement || null,
        look: d.look || null,
        element: (d.you && d.you.element) || net.element,
        variant: d.variant || 0,
        youName: (d.you && d.you.name) || net.nickname,
        level: (d.you && d.you.level) || net.level || 1,
        hp: d.you ? d.you.hp : B.playerHp,
        maxHp: d.you ? d.you.maxHp : net.maxHp || B.playerHp,
        monsterMaxHp: d.monsterMaxHp || B.monsterHp
      });
      this.scene.pause(this.scene.key);
    }

    exitBattle() {
      this.inBattle = false;
      this.battleBlockUntil = serverNow() + 600;
      this.scene.stop('battle');
      this.scene.resume(this.scene.key);
      this.cameras.main.fadeIn(220, 8, 12, 10);
      this.setLocked(false);
      this.lastSent = { x: -1, y: -1, f: 1 };
      if (this.me) {
        const cs = this.view.center(this.me.x, this.me.y);
        this.moveCamAnchor(cs.x, cs.y);
        this.cameras.main.startFollow(this.camAnchor, true, 0.18, 0.18, 0, 26);
      }
    }

    /* ── 플레이어 스프라이트 (성별에 맞는 16×24 픽셀 캐릭터) ── */
    createPlayerVisual(p) {
      const gender = p.gender === 'female' ? 'female' : 'male';
      const palIdx = hashStr(p.nickname) % CHAR_PALETTES.length;
      const tex = makeCharTextures(this, palIdx, gender);
      const s = this.view.center(p.x, p.y);

      const shadow = this.add.image(s.x + 6, s.y + 8, this.shadowCast.small)
        .setOrigin(0.34, 0.38)
        .setDisplaySize(40, 20)
        .setAlpha(0.48)
        .setDepth(playerDepth(s.y) - 1);

      // Step 12 — 새 캐릭터 그림은 도트가 촘촘해 조금 크게(1.2배) 그립니다.
      const sp = this.add.sprite(s.x, s.y, tex.idle)
        .setOrigin(0.5, 1)
        .setScale(tex.walk4 ? 1.2 : 1)
        .setDepth(playerDepth(s.y));

      const label = this.add.text(s.x, s.y - 56, p.nickname, {
        fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
        fontSize: '14px',
        color: '#f6eed6',
        stroke: '#151109',
        strokeThickness: 4
      }).setOrigin(0.5, 1).setDepth(playerDepth(s.y) + 0.5);

      if (p.facing < 0) sp.setFlipX(true);
      this.updateCount();

      const elBadge = this.makeElementBadge(p.element);
      if (elBadge) elBadge.setPosition(s.x + label.width / 2 + 3, s.y - 56).setDepth(playerDepth(s.y) + 0.55);

      return {
        tex, sp, shadow, label, elBadge,
        element: p.element || null,
        sx: s.x, sy: s.y, tx: s.x, ty: s.y, inBattle: false, badge: null
      };
    }

    /** 닉네임 옆에 붙는 오러 뱃지 (불=주황 · 물=파랑 · 대지=황토 · 바람=초록) */
    makeElementBadge(element) {
      const def = element ? ELEMENTS[element] : null;
      if (!def) return null;
      return this.add.text(0, 0, def.name, {
        fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: def.badge,
        padding: { x: 5, y: 2 }
      }).setOrigin(0, 1).setAlpha(0.97);
    }

    /** 내 오러 / 다른 접속자의 오러를 필드 뱃지에 반영합니다. */
    setPlayerElement(id, element) {
      const v = id === net.id ? this.me : this.remotes.get(id);
      if (!v) return;
      v.element = element || null;
      if (v.elBadge) {
        v.elBadge.destroy();
        v.elBadge = null;
      }
      const badge = this.makeElementBadge(v.element);
      if (badge) {
        v.elBadge = badge;
        this.placeVisual(v, v.sx, v.sy);
      }
    }

    setMyElement(element) {
      this.setPlayerElement(net.id, element);
    }

    placeVisual(v, x, y) {
      v.sp.setPosition(x, y);
      this.placeCharShadow(v.shadow, x, y, 1);
      v.label.setPosition(x, y - 56);
      // 2026-11-27 — 인물은 배경 그림(건물·나무)보다 앞쪽 깊이에 둡니다.
      v.sp.setDepth(playerDepth(y));
      v.shadow.setDepth(playerDepth(y) - 1);
      v.label.setDepth(playerDepth(y) + 0.5);
      if (v.elBadge) v.elBadge.setPosition(x + v.label.width / 2 + 3, y - 56).setDepth(playerDepth(y) + 0.55);
      if (v.badge) v.badge.setPosition(x - 2, y - 80).setDepth(playerDepth(y) + 0.6);
    }

    setPlayerInBattle(id, flag) {
      if (id === net.id) {
        if (this.me) this.me.inBattle = flag;
        return;
      }
      const v = this.remotes.get(id);
      if (!v) return;
      if (v.inBattle === flag) return;
      v.inBattle = flag;
      if (flag) {
        if (!v.badge) {
          v.badge = this.add.text(v.sx - 2, v.sy - 74, '⚔', {
            fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
            fontSize: '18px',
            color: '#ffd98a',
            stroke: '#241a08',
            strokeThickness: 4
          }).setOrigin(0.5, 1).setDepth(playerDepth(v.sy) + 0.6);
          this.tweens.add({ targets: v.badge, scale: { from: 0.6, to: 1 }, duration: 180 });
        }
      } else if (v.badge) {
        v.badge.destroy();
        v.badge = null;
      }
    }

    /* ── 접속/퇴장 ── */
    onWelcome(d) {
      this.clearRemotes();
      if (this.me) {
        this.me.sp.destroy();
        this.me.shadow.destroy();
        this.me.label.destroy();
        if (this.me.badge) this.me.badge.destroy();
        if (this.me.elBadge) this.me.elBadge.destroy();
        this.me = null;
      }

      this.me = this.createPlayerVisual({
        id: d.id,
        nickname: d.nickname || net.nickname,
        gender: d.gender || (d.you && d.you.gender) || net.gender,
        element: (d.you && d.you.element) || null,
        x: d.you.x,
        y: d.you.y,
        facing: d.you.facing || 1
      });
      this.me.x = d.you.x;
      this.me.y = d.you.y;
      this.me.facing = d.you.facing || 1;

      const cs = this.view.center(this.me.x, this.me.y);
      this.moveCamAnchor(cs.x, cs.y);
      this.cameras.main.startFollow(this.camAnchor, true, 0.18, 0.18, 0, 26);
      this.cameras.main.setRoundPixels(true);
      this.locked = false;
      this.lastSent = { x: -1, y: -1, f: 1 };
      this.cloudArmed = {};
      this.cloudAttempt = {};
      this.battleBlockUntil = 0;
      this.npcNear = false;
      this.nearNpc = null;
      this.nearNpcId = null;
      if (el.npcPrompt) el.npcPrompt.classList.add('hidden');
      this.nearRelicId = null;
      this.relicPromptShown = false;
      this.nearRelic = null;
      if (el.relicPrompt) el.relicPrompt.classList.add('hidden');

      // 성문 위에 서서 막 들어왔다면, 한 번 벗어나야 다시 넘어가지 않습니다.
      this.portalArmed = {};
      this.portalBlockUntil = serverNow() + B.mapEnterCooldownMs;
      this.portalNear = null;
      this.portalDismissed = {};
      if (el.portalPrompt) el.portalPrompt.classList.add('hidden');

      // 이 지역 NPC의 퀘스트 표시(! · ? · 회색 ?)를 서버가 준 대로 다시 그립니다.
      if (d.quests) {
        applyQuests(d.quests);
      } else if (net.quests && net.quests.marks) {
        this.setQuestMarks(net.quests.marks);
      }

      (d.players || []).forEach((p) => this.addRemote(p));
      this.updateCount();
    }

    addRemote(p) {
      if (!p || p.id === net.id) return;
      if (this.remotes.has(p.id)) this.removeRemote(p.id);
      const v = this.createPlayerVisual(p);
      v.id = p.id;
      v.nickname = p.nickname;
      this.remotes.set(p.id, v);
      if (p.inBattle) this.setPlayerInBattle(p.id, true);
      this.updateCount();
    }

    moveRemote(d) {
      const v = this.remotes.get(d.id);
      if (!v) return;
      const s = this.view.center(d.x, d.y);
      v.tx = s.x;
      v.ty = s.y;
      v.facing = d.f;
      v.sp.setFlipX(d.f < 0);
      if (Math.hypot(v.sx - v.tx, v.sy - v.ty) > 260) {
        v.sx = v.tx;
        v.sy = v.ty;
      }
    }

    removeRemote(id) {
      const v = this.remotes.get(id);
      if (!v) return;
      v.sp.destroy();
      v.shadow.destroy();
      v.label.destroy();
      if (v.badge) v.badge.destroy();
      if (v.elBadge) v.elBadge.destroy();
      this.remotes.delete(id);
      this.updateCount();
    }

    clearRemotes() {
      for (const id of Array.from(this.remotes.keys())) this.removeRemote(id);
    }

    updateCount() {
      const n = this.remotes.size + (this.me ? 1 : 0);
      if (el.count) el.count.textContent = this.region.name + ' · 접속 ' + n + '명';
    }

    /* ── 성문(포탈) — 가까이 가면 "○○로 이동하시겠습니까?"를 묻고, '이동'을 누를 때만 넘어갑니다 (2026-11-27) ── */
    updatePortals() {
      const portalList = this.region.portals || [];
      if (!portalList.length || !this.me || this.inBattle || this.locked) {
        this.hidePortalPrompt();
        return;
      }
      const now = serverNow();
      const inCooldown = now < (this.portalBlockUntil || 0);
      let near = null;
      for (const pt of portalList) {
        const d = Math.hypot(this.me.x - pt.x, this.me.y - pt.y);
        if (d <= pt.r + 1.1 && !near) near = pt;
        // 성문을 완전히 벗어나면 '취소'해 둔 기억을 지웁니다 (다시 물어봅니다)
        if (d > pt.r + 1.6) delete this.portalDismissed[pt.id];
      }

      if (!near) {
        this.portalNear = null;
        this.hidePortalPrompt();
        return;
      }
      // 막 넘어온 직후 · '취소'를 누른 성문은 걸어 나갈 때까지 다시 묻지 않습니다.
      if (inCooldown || this.portalDismissed[near.id]) {
        if (this.portalNear) this.hidePortalPrompt();
        this.portalNear = null;
        return;
      }
      if (this.portalNear && this.portalNear.id === near.id) return;

      this.portalNear = near;
      // 2026-11-28 — 성문은 '○○로 이동하시겠습니까?', 건물 문은 '들어가시겠습니까?'
      /* 2026-12-01 — 피드백 15번: 촌장의 부탁 전에는 아카데미 성문에서 막습니다. */
      const block = (typeof portalBlockReason === 'function')
        ? portalBlockReason(this.region.key, near.to, storyStateForClient())
        : '';
      if (el.portalAsk) el.portalAsk.textContent = block || near.ask || (withRo(near.label) + ' 이동하시겠습니까?');
      if (el.portalLabel) el.portalLabel.textContent = block ? '들어갈 수 없음' : (near.action || '이동');
      if (el.portalGo) {
        el.portalGo.disabled = !!block;
        el.portalGo.dataset.blocked = block ? '1' : '';
      }
      if (el.portalPrompt) el.portalPrompt.classList.remove('hidden');
    }

    hidePortalPrompt() {
      if (this.portalNear) this.portalNear = null;
      if (el.portalPrompt) el.portalPrompt.classList.add('hidden');
    }

    /** 안내에서 '취소' — 이 성문을 벗어날 때까지 다시 묻지 않습니다. */
    cancelPortal() {
      const pt = this.portalNear;
      if (pt) this.portalDismissed[pt.id] = true;
      this.hidePortalPrompt();
      ui.log('이동을 취소했습니다. 성문 앞에서 걸어 나가면 다시 물어봅니다.', 'system');
    }

    enterPortal(pt) {
      if (!pt) return;
      if (!net.socket || !net.socket.connected || !net.joined) return;
      this.hidePortalPrompt();
      this.cancelClickMove(true);
      this.send(true);                       // 서버가 보는 내 위치를 먼저 맞춰 둡니다
      net.socket.emit('map:enter', { to: pt.to });
    }

    setLocked(v) {
      this.locked = v;
      if (v) {
        this.press = null;
        if (this.path && this.path.length) this.cancelClickMove(true);
      }
    }

    /* ── 입력 ── */
    bindInput() {
      const kb = this.input.keyboard;
      // 2026-11-27 — 입력창(로그인·회원가입·캐릭터 이름·채팅)에서 w/a/s/d가 안 써지던 버그 수정.
      // Phaser의 addKeys는 기본값(enableCapture=true)으로 전역 preventDefault를 걸어서
      // <input>에 포커스가 있어도 w·a·s·d·방향키의 기본 동작(글자 입력)을 막아 버립니다.
      // 그래서 (1) 전역 캡처를 끄고 (2) 키를 캡처 목록에 넣지 않습니다(두 번째 인자 false).
      // (3) 혹시 남아 있을 캡처 목록도 비웁니다.
      kb.disableGlobalCapture();
      kb.clearCaptures();
      // 교관 앞에서는 E 키로도 말을 걸 수 있습니다. (NPC 대화 → '오러 고르기')
      kb.on('keydown-E', () => {
        if (this.inBattle || this.inputLocked()) return;
        if (this.nearNpc) talkToNpc(this.nearNpc.def.id);
        else if (this.npcNear) talkToNpc(this.npcs[0].def.id);
      });

      this.input.on('pointerdown', (p) => {
        if (!this.me || this.locked || this.inBattle || p.button === 2) return;

        // NPC를 직접 눌러도 말을 걸 수 있습니다(가까이 있으면 대화, 멀면 안내).
        if (this.npcs && this.npcs.length && this.me) {
          const wp = this.cameras.main.getWorldPoint(p.x, p.y);
          for (const n of this.npcs) {
            if (!n.sp.getBounds().contains(wp.x, wp.y)) continue;
            const d = Math.hypot(this.me.x - n.tileX, this.me.y - n.tileY);
            if (d < B.npcTalkRange + 0.8) talkToNpc(n.def.id);
            else ui.log(n.def.name + '에게 더 가까이 가서 말을 걸어 보자.', 'system');
            return;
          }
        }

        // Step 7 — 폐허의 벽화를 직접 눌려도 조사합니다.
        if (this.relics && this.relics.length && this.me) {
          const rp = this.cameras.main.getWorldPoint(p.x, p.y);
          for (const r of this.relics) {
            if (!r.sp.getBounds().contains(rp.x, rp.y)) continue;
            const rd = Math.hypot(this.me.x - r.def.x, this.me.y - r.def.y);
            if (rd < r.def.r + 1.1) inspectRelic(r.def.id);
            else ui.log(r.def.name + '에 더 가까이 가서 조사해 보자.', 'system');
            return;
          }
        }

        // 2026-11-30 (2) — 영무 님 요청: 가상 조이스틱을 없애고 '오직 클릭(모바일 탭)'으로만 걷습니다.
        // 누르면 그 자리를 목표로 삼고, 손을 떼면 그 자리로 걸어갑니다(끌어도 조이스틱 없음).
        this.press = { x: p.x, y: p.y, id: p.id, at: this.time.now };
      });

      const endPress = (p) => {
        const press = this.press;
        if (!press) return;
        if (p && p.id !== undefined && p.id !== press.id) return;
        this.press = null;
        // 손을 뗀 자리로 걸어갑니다 — 마우스 클릭도, 모바일 탭도 같은 길입니다.
        if (p && p.id !== undefined) this.clickMove(p.x, p.y);
      };
      this.input.on('pointerup', endPress);
      this.input.on('pointerupoutside', endPress);
      this.input.on('gameout', endPress);
    }

    /** 카메라가 따라갈 흔들림 없는 기준점 — 인물의 발밑 타일 자리(화면 좌표) */
    moveCamAnchor(x, y) {
      if (!this.camAnchor) {
        this.camAnchor = this.add.zone(x, y, 1, 1);
        return;
      }
      this.camAnchor.x = x;
      this.camAnchor.y = y;
    }

    inputLocked() {
      // 2026-11-27 — 글자를 쓰는 자리에서는 캐릭터가 움직이지 않게 합니다.
      // input·textarea뿐 아니라 select·contenteditable(그 안의 요소 포함)도 포함합니다.
      const a = document.activeElement;
      if (!a) return false;
      if (isTypingTarget(a)) return true;
      return !!(a.closest && a.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
    }

    /* ── 매 프레임 ── */
    update(time, delta) {
      const dt = Math.min(delta, 60) / 1000;

      this.updateClouds(dt);
      this.updateAmbience(dt);

      if (this.inBattle) return;

      if (this.me && !this.locked) this.step(dt);
      this.updateRemotes(dt);
      this.updateNpcPrompt();
      this.updateRelics();
      this.updatePortals();
      this.checkCloudContact();
    }

    step(dt) {
      /* 2026-11-30 (2) — 영무 님 요청: 이동은 클릭(모바일 탭) 하나뿐입니다.
       * 키보드 WASD·방향키 걷기와 조이스틱은 없앴습니다(입력창 글자는 그대로 씁니다).
       * 누른 자리로 길을 찾아(this.path) 그 길을 따라 걷습니다. */
      let ix = 0;
      let iy = 0;

      if (this.path && this.path.length) {
        const dir = this.pathStep();
        if (dir) {
          ix = dir.x;
          iy = dir.y;
        }
      }

      let len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
        len = 1;
      }

      const moving = len > 0.08;
      const me = this.me;

      if (moving) {
        const svx = ix * SPEED;
        const svy = iy * SPEED;
        const dtx = ((svx / this.view.A) + (svy / this.view.B)) * 0.5 * dt;
        const dty = ((svy / this.view.B) - (svx / this.view.A)) * 0.5 * dt;

        let stepped = this.tryStep(dtx, dty);
        // 2026-11-27 — 클릭 이동 중 모서리에 끼면 옆으로 비켜서고, 그래도 막히면 길을 다시 찾습니다.
        if (!stepped && this.path && this.path.length) {
          for (const ang of [Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const rx = ix * ca - iy * sa;
            const ry = ix * sa + iy * ca;
            const rdtx = ((rx * SPEED / this.view.A) + (ry * SPEED / this.view.B)) * 0.5 * dt;
            const rdty = ((ry * SPEED / this.view.B) - (rx * SPEED / this.view.A)) * 0.5 * dt;
            if (this.tryStep(rdtx, rdty)) { stepped = true; break; }
          }
          this.stuckT = stepped ? 0 : (this.stuckT || 0) + dt;
          if (this.stuckT > 0.7) {
            this.stuckT = 0;
            const tgt = this.clickTarget || this.path[this.path.length - 1];
            const again = (typeof findPath === 'function')
              ? findPath(this.world, me.x, me.y, tgt.x, tgt.y)
              : [];
            if (again.length) {
              this.path = again;
              this.pathIdx = 0;
              this.stuckTries = 0;
            } else if ((this.stuckTries = (this.stuckTries || 0) + 1) > 1) {
              this.cancelClickMove(false);
              ui.log('여기서는 더 걸어갈 수 없습니다.', 'system');
            }
          }
        } else if (stepped) {
          this.stuckT = 0;
        }

        const sdx = dtx - dty;
        if (Math.abs(sdx) > 1e-6) me.facing = sdx > 0 ? 1 : -1;

        const s = this.view.center(me.x, me.y);
        me.sx = s.x;
        me.sy = s.y;
        this.moveCamAnchor(s.x, s.y);
        this.placeVisual(me, s.x, s.y);
        me.sp.setFlipX(me.facing < 0);

        // 2026-11-27 — 걷는 모션: 4단계 발짝(디딤·들어올림)과 몸 높낮이를 함께 씁니다.
        this.animT += dt;
        const phase = Math.floor(this.animT / 0.13) % 4;
        me.sp.setTexture(this.heroTexFor(me.tex, ix, iy, true, phase));
        const lift = phase % 2 === 1 ? 3 : 0;
        const lean = phase % 2 === 1 ? (me.facing < 0 ? -1 : 1) : 0;
        me.sp.y = s.y - lift;
        me.sp.x = s.x + lean;
        this.placeCharShadow(me.shadow, s.x, s.y - lift * 0.35, 1 - lift * 0.03);
        if (phase % 2 === 1 && phase !== this.lastWalkPhase) this.footDust(s.x, s.y);
        this.lastWalkPhase = phase;
      } else {
        if (this.moving) me.sp.setTexture(this.heroTexFor(me.tex, 0, 1, false, 0));
        // Step 8b — 서 있을 때의 숨쉬기: 몸이 1픽셀 오르내리고 그림자가 따라 줄어듭니다.
        const s = this.view.center(me.x, me.y);
        me.sx = s.x;
        me.sy = s.y;
        this.moveCamAnchor(s.x, s.y);
        const breath = Math.sin(this.time.now / 560) * 1.1;
        me.sp.x = s.x;
        me.sp.y = s.y + breath;
        this.placeCharShadow(me.shadow, s.x, s.y, 1 - breath * 0.012);
        me.label.setPosition(s.x, s.y - 56);
        if (me.elBadge) me.elBadge.setPosition(s.x + me.label.width / 2 + 3, s.y - 56);
      }

      if (this.moving !== moving) {
        this.moving = moving;
        if (!moving) this.send(true);
      }

      this.sendT += dt;
      if (moving && this.sendT >= SEND_INTERVAL) this.send(false);
    }

    /** 한 걸음 — 막힌 축은 그대로 두고 열린 축으로만 밀어 부딪힘을 피합니다. */
    tryStep(dtx, dty) {
      const me = this.me;
      let moved = false;
      if (dtx && isWalkable(this.world, me.x + dtx, me.y)) { me.x += dtx; moved = true; }
      if (dty && isWalkable(this.world, me.x, me.y + dty)) { me.y += dty; moved = true; }
      return moved;
    }

    send(force) {
      if (!net.socket || !net.socket.connected || !net.joined || !this.me || this.inBattle) return;
      const me = this.me;
      const moved = Math.abs(me.x - this.lastSent.x) > 0.01 || Math.abs(me.y - this.lastSent.y) > 0.01;
      const turned = me.facing !== this.lastSent.f;
      if (!moved && !turned && !force) return;
      this.sendT = 0;
      this.lastSent = { x: me.x, y: me.y, f: me.facing };
      net.socket.emit('move', {
        x: Math.round(me.x * 100) / 100,
        y: Math.round(me.y * 100) / 100,
        f: me.facing
      });
    }

    /**
     * Step 8c — 이동 방향에 맞는 캐릭터 그림(앞·뒤·옆).
     * 2026-11-27 — 4단계 걷기: 0·2는 디딤(두 발 모임), 1·3은 좌·우 발짝입니다.
     * 시트 그림이 없으면 예전처럼 대기/걷기 두 프레임만 돌립니다.
     */
    heroTexFor(tex, dx, dy, walking, phase) {
      if (!tex) return null;
      const p = walking ? (((Math.floor(phase) % 4) + 4) % 4) : 0;
      /* Step 12 — 새 캐릭터 시트: 아이들 + 걷기 3프레임을 4박자로 돌립니다
       * (맏<발짝> → 지나가기 → 반대 발짝 → 지나가기) */
      if (tex.walk4) {
        const order = [0, 1, 2, 3, 2];
        return tex.walk4[order[p + (walking ? 1 : 0)]] || tex.walk4[0];
      }
      if (!tex.sheet) {
        return walking && p % 2 === 1 ? tex.step : tex.idle;
      }
      const vertical = Math.abs(dy) > Math.abs(dx) + 1e-6;
      if (vertical && dy < 0 && tex.back) {
        if (p === 1) return tex.backStep || tex.back;
        if (p === 3) return tex.backStepAlt || tex.back;
        return tex.back;
      }
      if (!vertical && tex.side) {
        if (p === 1) return tex.sideStep || tex.side;
        if (p === 3) return tex.sideStepAlt || tex.side;
        return tex.side;
      }
      if (p === 1) return tex.step || tex.idle;
      if (p === 3) return tex.stepAlt || tex.step || tex.idle;
      return tex.idle;
    }

    /** 한 발짝마다 발밑에 작게 먼지가 퍼집니다 (걷는 느낌) */
    footDust(x, y) {
      if (!this.add || (typeof fxOn === 'function' && !fxOn())) return;
      const p = this.add.ellipse(x, y - 1, 10, 4, 0xe6ecd8, 0.26)
        .setDepth(playerDepth(y) - 2);
      this.tweens.add({
        targets: p,
        alpha: 0,
        scaleX: 1.9,
        scaleY: 1.5,
        y: y - 4,
        duration: 330,
        ease: 'Sine.easeOut',
        onComplete: () => p.destroy()
      });
    }

    /* 2026-11-27 — 클릭 이동 (기본 이동) — 바닥을 누르면 그 자리까지 걸어갑니다.
     * 길은 world.js의 findPath(A*)가 찾고, 막힌 자리를 누르면 가까운 빈 자리로,
     * 걷는 중 막히면 좌우로 비켜서는 식(축별 이동)으로 부딪히지 않습니다. */
    clickMove(px, py) {
      const me = this.me;
      if (!me || this.locked || this.inBattle) return;
      if (typeof ED !== 'undefined' && ED.state && ED.state.active) return;   // 편집 중에는 이동하지 않습니다
      const wp = this.cameras.main.getWorldPoint(px, py);
      const tile = this.view.toTile(wp.x, wp.y, { x: me.x, y: me.y });
      const path = (typeof findPath === 'function')
        ? findPath(this.world, me.x, me.y, tile.x, tile.y)
        : [];
      if (!path.length) {
        if (isWalkable(this.world, tile.x, tile.y)) {
          // 같은 칸 — 곧장 그 자리로
          this.path = [{ x: tile.x, y: tile.y }];
          this.pathIdx = 0;
        } else {
          this.cancelClickMove(true);
          ui.log('그 자리로는 걸어갈 수 없습니다.', 'system');
          return;
        }
      } else {
        this.path = path;
        this.pathIdx = 0;
      }
      // 마지막 지점은 누른 그 자리에 (걸을 수 있으면)
      if (isWalkable(this.world, tile.x, tile.y) &&
          walkLine(this.world, this.path[this.path.length - 1].x, this.path[this.path.length - 1].y, tile.x, tile.y)) {
        this.path[this.path.length - 1] = { x: tile.x, y: tile.y };
      }
      this.clickTarget = { x: tile.x, y: tile.y, sx: wp.x, sy: wp.y };
      this.showClickMarker(wp.x, wp.y);
      sfx('click');
    }

    /** 클릭한 자리에 작게 목표 표시를 띄웁니다 (걷는 동안 잔잔하게 떨림)
     *  2026-11-27 — 빠르게 연속 클릭하면 이전 링만 지우고 가운데 점은 남아
     *  잔상처럼 쌓이던 버그 수정: 새로 그리기 전에 이전 표시(링 + 점 + 트윈)를
     *  clearClickMarker()로 통째로 정리합니다. */
    showClickMarker(wx, wy) {
      this.clearClickMarker();
      const ring = this.add.ellipse(wx, wy, 20, 10, 0x000000, 0).setDepth(500001);
      ring.setStrokeStyle(2, 0xffe9a8, 0.95);
      const dot = this.add.ellipse(wx, wy, 5, 3, 0xffe9a8, 0.9).setDepth(500001);
      dot.setName('clickMarkerDot');
      this.clickMarker = ring;
      this.clickMarkerDot = dot;
      this.tweens.add({
        targets: ring,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: { from: 1, to: 0.45 },
        duration: 520,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
    }

    clearClickMarker() {
      if (this.clickMarker) { this.tweens.killTweensOf(this.clickMarker); this.clickMarker.destroy(); this.clickMarker = null; }
      if (this.clickMarkerDot) { this.clickMarkerDot.destroy(); this.clickMarkerDot = null; }
    }

    /** 목표점에 닿았거나 취소했을 때 */
    cancelClickMove(silent) {
      this.path = [];
      this.pathIdx = 0;
      this.clickTarget = null;
      this.stuckT = 0;
      this.stuckTries = 0;
      this.noProgress = 0;
      this.bestDist = Infinity;
      this.clearClickMarker();
      if (!silent && this.me) this.send(true);
    }

    /** 지금 가야 할 갈래점 방향을 화면 방향(ix, iy)으로 돌려줍니다. */
    pathStep() {
      const me = this.me;
      if (!me || !this.path || !this.path.length) return null;
      let wp = this.path[this.pathIdx];
      let guard = 0;
      while (wp && guard++ < 8) {
        const dx = wp.x - me.x;
        const dy = wp.y - me.y;
        if (Math.hypot(dx, dy) > 0.24) break;
        this.pathIdx++;
        wp = this.path[this.pathIdx];
        this.bestDist = Infinity;
        this.noProgress = 0;
      }
      if (!wp) { this.cancelClickMove(false); return null; }
      const dx = wp.x - me.x;
      const dy = wp.y - me.y;
      const dist = Math.hypot(dx, dy);

      // 2026-11-27 — 갈래점에 가까워지지 않는 채로 1초가 지나면 길을 다시 찾습니다.
      // (모서리에 끼어 빙빙 도는 것을 막고, 두 번 다시 찾아도 안 되면 멈춥니다)
      this.noProgress = (this.noProgress || 0) + (1 / 60);
      if (dist < (this.bestDist == null ? Infinity : this.bestDist) - 0.02) {
        this.bestDist = dist;
        this.noProgress = 0;
      } else if (this.noProgress > 1.0) {
        this.noProgress = 0;
        this.bestDist = Infinity;
        this.stuckTries = (this.stuckTries || 0) + 1;
        const tgt = this.clickTarget || this.path[this.path.length - 1];
        const again = (typeof findPath === 'function') ? findPath(this.world, me.x, me.y, tgt.x, tgt.y) : [];
        if (again.length && this.stuckTries < 3) {
          this.path = again;
          this.pathIdx = 0;
          return this.pathStep();
        }
        this.cancelClickMove(false);
        ui.log('여기서는 더 걸어갈 수 없습니다.', 'system');
        return null;
      }

      // 타일 방향 → 화면 방향 (쿼터뷰)
      const sx = (dx - dy) * this.view.A;
      const sy = (dx + dy) * this.view.B;
      const l = Math.hypot(sx, sy) || 1;
      return { x: sx / l, y: sy / l };
    }

    updateRemotes(dt) {
      const k = Math.min(1, dt * 12);
      for (const v of this.remotes.values()) {
        v.sx += (v.tx - v.sx) * k;
        v.sy += (v.ty - v.sy) * k;
        this.placeVisual(v, v.sx, v.sy);
        const dist = Math.hypot(v.tx - v.sx, v.ty - v.sy);
        if (dist > 1.5) {
          const phase = Math.floor(this.time.now / 130) % 4;
          v.sp.setTexture(this.heroTexFor(v.tex, v.tx - v.sx, v.ty - v.sy, true, phase));
          const lift = phase % 2 === 1 ? 3 : 0;
          v.sp.y = v.sy - lift;
          v.sp.x = v.sx + (phase % 2 === 1 ? (v.facing < 0 ? -1 : 1) : 0);
          v.shadow.setDisplaySize(40, 20);
        } else {
          const idleKey = this.heroTexFor(v.tex, 0, 1, false, 0);
          if (v.sp.texture.key !== idleKey) v.sp.setTexture(idleKey);
          // Step 8b — 다른 사람도 서 있을 때 천천히 숨쉬는 것처럼 보입니다.
          const breath = Math.sin(this.time.now / 560 + v.sx * 0.013) * 1.0;
          v.sp.x = v.sx;
          v.sp.y = v.sy + breath;
          this.placeCharShadow(v.shadow, v.sx, v.sy, 1 - breath * 0.012);
        }
      }
    }

    applyZoom() {
      const w = this.scale.width;
      const h = this.scale.height;
      const indoor = this.region && this.region.world && this.region.world.indoor;
      let z;
      if (indoor) {
        /* 2026-11-28 — 실내는 방이 한눈에 들어오도록 맞춥니다. 화면이 작으면(폰) 최소 1배로
         * 두고 사람을 따라가며 보여 줍니다. */
        z = Math.min((w - 36) / this.view.pxW, (h - 96) / (this.view.pxH + (indoor.wallH || 120) * 0.7));
        z = Phaser.Math.Clamp(z, 1, 2.5);
      } else {
        z = Phaser.Math.Clamp(Math.min(w, h) / 620, 0.75, 1.25);
      }
      z = Math.round(z * 4) / 4;
      this.cameras.main.setZoom(z);
      /* 2026-12-01 — 공기막(veil)은 화면에 고정된 사각형이라 카메라 줌이 걸리면 함께 커집니다.
       * 줌만큼 되돌려 늘려 두어야 어떤 배율에서도 화면을 꽉 덮습니다(축소해서 볼 때 위쪽만 덮이던 문제). */
      if (this.veil) {
        this.veil.setSize(w, h);
        this.veil.setScale(1 / z);
      }
    }
  };
  }

  /* ─────────────────────── 전투 씬 ─────────────────────── */

  class BattleScene extends Phaser.Scene {
    constructor() {
      super({ key: 'battle', active: false });
    }

    /* Step 8c — 전투 씬도 시트 PNG를 먼저 올립니다 */
    preload() {
      if (typeof preloadSheetArt === 'function') preloadSheetArt(this);
    }

    create(data) {
      this.launchData = data || {};
      this.build();
      this.layout();
      this.setHp(
        (data && data.hp) || B.playerHp,
        (data && data.maxHp) || B.playerHp,
        (data && data.monsterMaxHp) || B.monsterHp,
        (data && data.monsterMaxHp) || B.monsterHp
      );
      this.cameras.main.fadeIn(220, 8, 12, 10);
      net.battleScene = this;
      battleUI.relayout();   // 이미 게이지가 차 있던 경우(재접속 등)를 위한 재배치

      // 2026-11-27 — 필드의 안개 형체가 부딪히면, 전투 화면에서 실체가 안개 속에서 나타납니다.
      // (자리·크기가 정해진 layout() 뒤에 해야 안개가 몬스터 위에 정확히 겹칩니다)
      if (this.launchData.look !== 'dummy') this.materializeMonster();

      this.onResize = () => this.layout();
      this.scale.on('resize', this.onResize);
      this.events.once('shutdown', () => {
        this.scale.off('resize', this.onResize);
        if (net.battleScene === this) net.battleScene = null;
      });
    }

    build() {
      this.bgKey = makeBattleBackground(this);
      this.shadowKey = makeShadowTexture(this);
      this.monTex = makeMonsterTextures(this);
      this.eSlash = makeElementSlashTextures(this);
      makeSlashTexture(this);

      this.bg = this.add.image(0, 0, this.bgKey).setOrigin(0.5, 0.5).setDepth(-100);

      // Step 9 — 전투 배경도 지역 분위기를 따라갑니다(늪지 보랏빛 · 협곡 열기 · 서리 푸름).
      const regionVeil = (REGIONS[net.mapId] && REGIONS[net.mapId].world && REGIONS[net.mapId].world.veil) || null;
      if (regionVeil) {
        this.regionTint = this.add.rectangle(0, 0, 8, 8, regionVeil.color, Math.min(0.5, regionVeil.alpha * 2.2))
          .setOrigin(0.5, 0.5)
          .setDepth(-90);
      }

      this.meTex = makeCharTextures(this, hashStr(net.nickname || '나') % CHAR_PALETTES.length, net.gender);

      const data = this.launchData || {};
      // Step 7 — 훈련장 허수아비는 몬스터 그림이 아니라 허수아비 그림으로 세웁니다.
      // Step 9 — 2막 몬스터는 저마다 다른 시트 그림(look)을 씁니다.
      const lookArt = (data.look && data.look !== 'dummy' && typeof makeBattleLookTexture === 'function')
        ? makeBattleLookTexture(this, data.look)
        : null;
      const monKey = data.look === 'dummy'
        ? makeDummyTexture(this)
        : (lookArt || this.monTex[data.monsterElement] || this.monTex.earth);

      this.meShadow = this.add.image(0, 0, this.shadowKey).setAlpha(0.6);
      this.meSprite = this.add.sprite(0, 0, this.meTex.idle).setOrigin(0.5, 1);
      this.monShadow = this.add.image(0, 0, this.shadowKey).setAlpha(0.6);
      this.monSprite = this.add.sprite(0, 0, monKey).setOrigin(0.5, 1);
      if (data.tint != null) this.monSprite.setTint(data.tint);

      this.hpBars = this.add.graphics().setDepth(50);
      this.statusChips = [];
      this.statusSig = '';
      this.monStatusList = [];
      this.playerStatusList = [];
    }

    /** 몬스터 실체 등장 — 안개가 걷히며 색이 돌아옵니다 */
    materializeMonster() {
      if (!this.monSprite) return;
      this.monSprite.setAlpha(0);
      this.tweens.add({
        targets: this.monSprite,
        alpha: 1,
        duration: 460,
        delay: 140,
        ease: 'Sine.easeOut'
      });
      const kx = this.monSprite.scaleX;
      const ky = this.monSprite.scaleY;
      const fog = this.add.image(this.monSprite.x, this.monSprite.y, this.monSprite.texture.key)
        .setOrigin(0.5, 1)
        .setScale(kx, ky)
        .setTint(0xcfe0ff)
        .setAlpha(0.6)
        .setDepth(this.monSprite.depth - 1);
      this.tweens.add({
        targets: fog,
        alpha: 0,
        scaleX: kx * 1.3,
        scaleY: ky * 1.2,
        y: fog.y - 14,
        duration: 640,
        delay: 60,
        ease: 'Sine.easeOut',
        onComplete: () => fog.destroy()
      });
    }

    // 몬스터가 천천히 떠 있는 연출 (트윈 대신 매 프레임 — 화면 회전·크기 변경과 충돌하지 않게)
    update(time) {
      if (!this.monSprite || !this.layoutInfo) return;
      const bob = Math.sin(time / 620) * 6;
      this.monSprite.y = this.layoutInfo.monY + bob;
      this.monSprite.setDepth(this.layoutInfo.monY + bob + 10);
    }

    layout() {
      const w = this.scale.width;
      const h = this.scale.height;
      const cover = Math.max(w / 480, h / 270) * 1.02;
      this.bg.setPosition(w / 2, h / 2).setScale(cover);
      if (this.regionTint) this.regionTint.setPosition(w / 2, h / 2).setSize(w + 8, h + 8);

      const panelH = h <= 470 ? 150 : 186;
      const groundY = h - panelH - 8;
      const scale = Phaser.Math.Clamp(Math.min(w, h) / 180, 2.0, 3.4);

      const meX = Math.round(w * 0.31);
      const monX = Math.round(w * 0.68);
      const monY = Math.round(groundY - Math.min(40, h * 0.06));

      this.meSprite.setScale(scale * 0.5).setPosition(meX, groundY).setDepth(groundY + 10);
      this.meShadow.setPosition(meX, groundY - 2).setScale(1.3, 0.9).setDepth(groundY + 9);
      const monFactor = (this.launchData && this.launchData.look === 'dummy') ? 1.65 : 0.78;
      this.monSprite.setScale(scale * monFactor).setPosition(monX, monY).setDepth(monY + 10);
      this.monShadow.setPosition(monX, monY - 2).setScale(2.4, 1.2).setDepth(monY + 9);

      this.layoutInfo = { meX, monX, monY, groundY, scale };
      this.drawBars();
      if (this.statusChips) this.renderStatusChips();

      // 열려 있는 커맨드 원형 메뉴도 새 화면 크기에 맞춰 다시 배치
      battleUI.relayout();
    }

    /** 커맨드 원형 메뉴를 붙일 내 캐릭터의 화면 좌표 (CSS 픽셀) */
    ringFrame() {
      if (!this.meSprite || !this.layoutInfo) return null;
      const cam = this.cameras.main;
      const rect = this.game.canvas.getBoundingClientRect();
      const sw = rect.width / Math.max(1, this.scale.width);
      const sh = rect.height / Math.max(1, this.scale.height);
      const x = rect.left + (this.meSprite.x - cam.scrollX) * cam.zoom * sw;
      const y = rect.top + (this.meSprite.y - cam.scrollY) * cam.zoom * sh;
      return {
        x,
        feetY: y,
        w: this.meSprite.displayWidth * cam.zoom * sw,
        h: this.meSprite.displayHeight * cam.zoom * sh,
        vw: window.innerWidth,
        vh: window.innerHeight,
        panelTop: el.battlePanel ? el.battlePanel.getBoundingClientRect().top : y
      };
    }

    drawBars() {
      if (!this.hpBars || !this.layoutInfo) return;
      const { meX, monX, monY, scale } = this.layoutInfo;
      const barW = Math.round(56 * (scale / 2.6));
      const barH = 6;

      const bar = (cx, y, ratio, color) => {
        const x = Math.round(cx - barW / 2);
        this.hpBars.fillStyle(0x0b0f0c, 0.7);
        this.hpBars.fillRoundedRect(x - 1, y - 1, barW + 2, barH + 2, 3);
        this.hpBars.fillStyle(color, 1);
        const ww = Math.max(0, Math.round(barW * Math.max(0, Math.min(1, ratio))));
        if (ww > 0) this.hpBars.fillRoundedRect(x, y, ww, barH, 3);
      };

      this.hpBars.clear();
      bar(meX, this.meSprite.y - this.meSprite.displayHeight - 12, this.hpRatioMe == null ? 1 : this.hpRatioMe, 0x6ec47f);
      bar(monX, monY - this.monSprite.displayHeight * 0.9 - 14, this.hpRatioMon == null ? 1 : this.hpRatioMon, 0xd4695f);
    }

    setHp(meHp, meMax, monHp, monMax) {
      this.hpRatioMe = Math.max(0, Math.min(1, meHp / Math.max(1, meMax)));
      this.hpRatioMon = Math.max(0, Math.min(1, monHp / Math.max(1, monMax)));
      this.drawBars();
    }

    /* ── Step 8b — 타격 연출의 공통 부분 ──
     * 설정 창의 '타격 이펙트'를 끄면 흔들림·플래시·충격고리만 빠지고
     * 데미지 숫자·검기 그림은 그대로 보입니다.
     */

    /** 화면 흔들림 — 설정이 꺼져 있으면 아무 일도 없습니다. */
    shake(ms, amount) {
      if (!fxOn()) return;
      this.cameras.main.shake(ms, amount);
    }

    /** 맞은 쪽이 잠깐 번쩍입니다. (fill=true면 실루엣 전체가 한 색으로 — 몬스터용) */
    flashSprite(sp, color, fill) {
      if (!fxOn() || !sp || !sp.active) return;
      const c = color == null ? 0xffffff : color;
      if (fill) sp.setTintFill(c);
      else sp.setTint(c);
      this.time.delayedCall(90, () => { if (sp.active) sp.clearTint(); });
    }

    /** 충돌 지점에서 퍼지는 충격 고리 (픽셀 느낌의 굵은 선) */
    impactRing(element, x, y, scale) {
      if (!fxOn()) return;
      const el = element ? (ELEMENTS[element] || ELEMENTS.earth) : null;
      const color = Phaser.Display.Color.HexStringToColor(el ? el.light : '#fff6cf').color;
      const g = this.add.circle(x, y, 20, 0xffffff, 0)
        .setStrokeStyle(7, color, 0.9)
        .setDepth(651)
        .setScale(0.6 * (scale || 1));
      this.tweens.add({
        targets: g,
        scale: 2.6 * (scale || 1),
        alpha: 0,
        duration: 330,
        ease: 'Cubic.easeOut',
        onComplete: () => g.destroy()
      });
    }

    /** 화면 전체를 오러 색으로 살짝 물들이는 피격 플래시 */
    flashScreen(element, ms) {
      if (!fxOn()) return;
      const el = element ? (ELEMENTS[element] || ELEMENTS.earth) : null;
      const c = Phaser.Display.Color.HexStringToColor(el ? el.light : '#fff6cf');
      this.cameras.main.flash(ms || 120, c.red, c.green, c.blue, true);
    }

    damageNumber(x, y, value, color) {
      const t = this.add.text(x, y, String(value), {
        fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: color || '#ffe08a',
        stroke: '#1a1206',
        strokeThickness: 6
      }).setOrigin(0.5, 1).setDepth(200);

      // 위로 떠오르며 1.2초쯤 머물다 사라집니다 (숫자를 읽을 시간을 줍니다)
      this.tweens.chain({
        targets: t,
        tweens: [
          { y: y - 26, scale: { from: 1.32, to: 1 }, duration: 240, ease: 'Cubic.easeOut' },
          { y: y - 58, duration: 1750, ease: 'Sine.easeOut' }
        ]
      });
      this.tweens.add({
        targets: t,
        alpha: 0,
        delay: 1250,
        duration: 850,
        onComplete: () => t.destroy()
      });
    }

    hitMonster(damage) {
      const m = this.monSprite;
      this.flashSprite(m, 0xffffff, true);

      const slash = this.add.image(m.x, m.y - m.displayHeight * 0.55, 'slash')
        .setScale(1.8)
        .setDepth(190)
        .setAngle(-25);
      this.tweens.add({
        targets: slash,
        alpha: { from: 0.95, to: 0 },
        scale: 2.5,
        duration: 280,
        onComplete: () => slash.destroy()
      });

      this.shake(120, 0.004);
      this.impactRing(null, m.x, m.y - m.displayHeight * 0.55, 1);
      this.damageNumber(m.x + 6, m.y - m.displayHeight - 18, '-' + damage);
    }

    /* ── Step 3 — 오러 검기 연출 ── */

    /** Step 8c — 속성별 원소 폭발(시트 그림) — 불·물·대지·바람 */
    spawnElementBurst(element, x, y) {
      const name = { fire: 'fx_fire', water: 'fx_water', earth: 'fx_earth', wind: 'fx_wind' }[element];
      const key = name ? 'art-' + name : null;
      if (!key || !this.textures.exists(key)) return null;
      const img = this.add.image(x, y, key).setDepth(649).setScale(0.6).setAlpha(0);
      this.tweens.chain({
        targets: img,
        tweens: [
          { alpha: 1, scale: 1.05, duration: 110, ease: 'Quad.easeOut' },
          { alpha: 0, scale: 1.3, duration: 300, delay: 90, ease: 'Sine.easeOut' }
        ],
        onComplete: () => img.destroy()
      });
      return img;
    }

    /** 속성 색 픽셀 검기 초승달을 크게 터뜨립니다. */
    spawnSlash(element, x, y, scale, angleOffset) {
      const key = 'eslash-' + element;
      if (!this.textures.exists(key)) return null;
      const img = this.add.image(x, y, key)
        .setDepth(650)
        .setAngle(-26 + (angleOffset || 0))
        .setScale(scale * 0.34)
        .setAlpha(0);
      this.tweens.chain({
        targets: img,
        tweens: [
          { alpha: 1, scale: scale * 0.62, duration: 100, ease: 'Quad.easeOut' },
          { alpha: 0, scale: scale * 0.8, duration: 340, delay: 70, ease: 'Sine.easeOut' }
        ],
        onComplete: () => img.destroy()
      });
      return img;
    }

    /** 충돌 지점에서 오러 색 픽셀 알갱이가 사방으로 튀는 연출 */
    impactBurst(element, x, y) {
      const el = ELEMENTS[element] || ELEMENTS.earth;
      const colors = [el.color, el.light, el.mid];
      const count = 26;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const d = 42 + Math.random() * 62;
        const size = Math.random() < 0.45 ? 12 : 7;
        const r = this.add.rectangle(x, y, size, size, Phaser.Display.Color.HexStringToColor(colors[i % 3]).color, 1)
          .setDepth(652);
        this.tweens.add({
          targets: r,
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d * 0.78,
          alpha: 0,
          scale: 0.35,
          duration: 320 + Math.random() * 210,
          ease: 'Cubic.easeOut',
          onComplete: () => r.destroy()
        });
      }
    }

    floatText(x, y, text, color) {
      const t = this.add.text(x, y, text, {
        fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: color || '#ffffff',
        stroke: '#180f05',
        strokeThickness: 5
      }).setOrigin(0.5, 1).setDepth(201);
      this.tweens.add({
        targets: t,
        y: y - 28,
        alpha: 0,
        delay: 420,
        duration: 640,
        ease: 'Sine.easeOut',
        onComplete: () => t.destroy()
      });
      return t;
    }

    /** 오러 검기 한 방 — 궤적 → 초승달 → 불티 → 피해 숫자 → 상태이상 뱃지 */
    skillHit(ev) {
      if (!this.layoutInfo) return;
      const info = this.layoutInfo;
      const el = ELEMENTS[ev.element] || ELEMENTS.earth;
      const m = this.monSprite;
      const me = this.meSprite;

      // 1) 내 캐릭터가 몬스터 쪽으로 파고들며 휘두름
      this.tweens.killTweensOf(me);
      me.x = info.meX;
      this.tweens.add({ targets: me, x: info.meX + 48, duration: 110, yoyo: true, ease: 'Quad.easeOut' });

      // 2) 검기 잔상 알갱이가 캐릭터에서 몬스터로 날아감
      for (let i = 0; i < 10; i++) {
        const t = i / 9;
        const x = Phaser.Math.Linear(info.meX + 26, m.x - 14, t);
        const y = Phaser.Math.Linear(me.y - 46, m.y - m.displayHeight * 0.5, t) - Math.sin(t * Math.PI) * 34;
        const sq = this.add.rectangle(x, y, 9 + (i % 2) * 4, 9,
          Phaser.Display.Color.HexStringToColor(el.color).color, 0.9).setDepth(648);
        this.tweens.add({
          targets: sq,
          alpha: 0,
          scale: 0.5,
          duration: 300,
          delay: 30 + i * 22,
          onComplete: () => sq.destroy()
        });
      }

      // 3) 큼직한 오러 색 초승달 — 캐릭터 키보다 크게 두 번, 세 번째는 작게
      this.spawnSlash(ev.element, m.x - 6, m.y - m.displayHeight * 0.52, 2.8, 0);
      this.time.delayedCall(95, () => {
        if (this.monSprite && this.monSprite.active) {
          this.spawnSlash(ev.element, m.x + 16, m.y - m.displayHeight * 0.4, 2.1, 16);
        }
      });
      this.time.delayedCall(210, () => {
        if (this.monSprite && this.monSprite.active) {
          this.spawnSlash(ev.element, m.x - 24, m.y - m.displayHeight * 0.6, 1.5, -18);
        }
      });

      // 4) 몬스터 피격 — 흰 번쩍임 + 충격고리 + 오러 색 화면 플래시
      this.spawnElementBurst(ev.element, m.x + 4, m.y - m.displayHeight * 0.5);
      this.flashSprite(m, 0xffffff, true);
      this.impactBurst(ev.element, m.x + 4, m.y - m.displayHeight * 0.55);
      this.impactRing(ev.element, m.x + 4, m.y - m.displayHeight * 0.55, 1.7);
      this.flashScreen(ev.element, 130);
      this.shake(ev.element === 'earth' ? 260 : 190, ev.element === 'earth' ? 0.009 : 0.007);

      // 5) 피해 숫자 + 상성 문구
      const numColor = ev.relation === 'good' ? '#fff3b8' : (ev.relation === 'weak' ? '#d9d6cc' : el.light);
      this.damageNumber(m.x + 10, m.y - m.displayHeight - 12, '-' + ev.damage, numColor);
      if (ev.relation === 'good') this.floatText(m.x, m.y - m.displayHeight - 96, '효과가 좋다!', '#fff0a8');
      else if (ev.relation === 'weak') this.floatText(m.x, m.y - m.displayHeight - 96, '효과가 별로…', '#cfcfc6');

      // 6) 새로 붙은 상태이상
      if (ev.status === 'burn') this.floatText(m.x - 72, m.y - m.displayHeight * 0.3, '화상!', '#ff9a5a');
      else if (ev.status === 'slow') this.floatText(m.x - 72, m.y - m.displayHeight * 0.3, '둔화!', '#9fd8ff');
      else if (ev.status === 'guard') this.floatText(info.meX, info.groundY - 92, '방어 태세!', el.light);
      else if (ev.status === 'haste') this.floatText(info.meX, info.groundY - 92, '신속!', el.light);
    }

    /** 화상 틱 — 몬스터 턴마다 들어가는 추가 피해 */
    statusTick(ev) {
      if (!this.layoutInfo) return;
      const m = this.monSprite;
      this.flashSprite(m, 0xffb070, true);
      this.damageNumber(m.x - 30, m.y - m.displayHeight - 4, '-' + ev.damage, '#ff9a5a');
      this.floatText(m.x - 30, m.y - m.displayHeight - 44, '화상', '#ffb27a');
      this.impactRing('fire', m.x - 30, m.y - m.displayHeight * 0.45, 0.9);
      this.shake(90, 0.003);
    }

    /** 상태이상 뱃지 (몬스터: 화상·둔화 / 나: 방어 태세) */
    setStatus(monStatus, playerStatus) {
      const mon = Array.isArray(monStatus) ? monStatus : [];
      const mine = Array.isArray(playerStatus) ? playerStatus : [];
      const sig = JSON.stringify(mon) + '|' + JSON.stringify(mine);
      if (sig === this.statusSig) return;
      this.statusSig = sig;
      this.monStatusList = mon;
      this.playerStatusList = mine;
      this.renderStatusChips();
    }

    renderStatusChips() {
      if (!this.statusChips) return;
      for (const c of this.statusChips) c.destroy();
      this.statusChips = [];
      if (!this.layoutInfo || !this.monSprite) return;

      const info = this.layoutInfo;
      const add = (list, x, y, colorOf) => {
        list.forEach((s, i) => {
          const t = this.add.text(x, y - i * 17, s.label + (s.turns ? ' ' + s.turns : ''), {
            fontFamily: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#ffffff',
            backgroundColor: colorOf(s.kind),
            padding: { x: 4, y: 1 }
          }).setOrigin(0.5, 1).setDepth(220);
          this.statusChips.push(t);
        });
      };

      add(this.monStatusList, info.monX,
        info.monY - this.monSprite.displayHeight * 0.9 - 18,
        (k) => (k === 'burn' ? '#b74d1c' : '#2f6f9c'));
      add(this.playerStatusList, info.meX,
        this.meSprite.y - this.meSprite.displayHeight - 26,
        () => '#7a6a2f');
    }

    monsterDefeated() {
      this.tweens.killTweensOf(this.monSprite);
      this.tweens.add({ targets: [this.monSprite, this.monShadow], alpha: 0.16, duration: 700, ease: 'Sine.easeOut' });
    }

    playerFallen() {
      this.tweens.add({ targets: this.meSprite, angle: 16, alpha: 0.55, duration: 500, ease: 'Sine.easeOut' });
    }

    hitPlayer(damage, guarded) {
      const p = this.meSprite;
      this.flashSprite(p, 0xff8080, false);
      this.shake(150, 0.005);
      this.impactRing(null, p.x, p.y - p.displayHeight * 0.5, 1.1);
      this.damageNumber(p.x + 6, p.y - p.displayHeight - 16, '-' + damage, guarded ? '#bfe0a8' : '#ff9b8f');
      if (guarded) this.floatText(p.x, p.y - p.displayHeight - 52, '막았다', '#bfe0a8');
    }
  }

  /* ─────────────────────── 커맨드 버튼 ─────────────────────── */

  function sendAction(action, extra) {
    if (!net.inBattle || !battleUI.active || !battleUI.ready) return;
    if (!net.socket || !net.socket.connected) return;
    battleUI.setReady(false);
    net.socket.emit('battle:action', Object.assign({ action }, extra || {}));
  }

  /* ─────────────────────── 부트스트랩 ─────────────────────── */

  window.__onSceneReady = function () {
    window.__sceneReady = true;
    // 지역을 옮길 때 씬이 다시 만들어져도 접속 중 상태를 덮어쓰지 않습니다.
    if (!net.joined) ui.setStatus('준비 완료 · 로그인해 주세요', 'ok');
    if (el.loginBtn && !auth.busy) el.loginBtn.disabled = false;
  };

  /* 화면 검증용 — 읽기만 하는 상태 조회 (게임 상태를 바꾸지 않습니다) */
  /* 2026-11-29 — 확인 도구용: 전투에서 도망치기 같은 커맨드를 밖에서 보냅니다 */
  window.__debugAction = function (action) {
    sendAction(action);
    return !!(net.inBattle && battleUI.ready);
  };

  window.__debugState = function () {
    const scene = net.scene;
    return {
      joined: net.joined,
      mapId: net.mapId,
      nickname: net.nickname,
      gender: net.gender,
      level: net.level,
      element: net.element,
      hp: net.hp,
      maxHp: net.maxHp,
      mp: net.mp,
      maxMp: net.maxMp,
      exp: net.exp,
      maxExp: net.maxExp,
      stats: net.stats || null,
      me: scene && scene.me ? { x: +scene.me.x.toFixed(2), y: +scene.me.y.toFixed(2) } : null,
      nearNpcId: scene ? (scene.nearNpcId || null) : null,
      npcs: scene && scene.npcs ? scene.npcs.map((n) => ({ id: n.def.id, x: n.tileX, y: n.tileY })) : [],
      clouds: scene && scene.clouds
        ? Array.from(scene.clouds.values()).map((v) => ({ id: v.def.id, x: +v.x.toFixed(2), y: +v.y.toFixed(2), alive: !!v.alive, prop: !!v.isProp }))
        : [],
      dialog: !!(el.npcDialog && !el.npcDialog.classList.contains('hidden')),
      dialogNpc: dialog.npcId,
      sheet: net.sheetOpen,
      jobOpen: !!net.jobOpen,
      locked: !!(net.scene && net.scene.locked),
      inBattle: !!net.inBattle,
      battleReady: !!battleUI.ready,
      /* Step 8b — 소리·이펙트 설정과 원형 메뉴의 프로그레스 링 상태 */
      audio: (typeof AU.status === 'function') ? AU.status() : null,
      cmdRings: cmdRefs.map((r) => ({
        kind: r.btn.dataset.kind,
        charge: r.btn.dataset.charge || '',
        dash: r.ringFill ? r.ringFill.style.strokeDashoffset : '',
        disabled: !!r.btn.disabled
      })),
      skill: { element: activeSkill.element, cd: activeSkill.cd },
      questActive: net.quests && Array.isArray(net.quests.active) ? net.quests.active.map((q) => q.id) : [],
      questDone: net.quests && Array.isArray(net.quests.done) ? net.quests.done.map((q) => q.id) : [],
      story: net.story && net.story.current
        ? { id: net.story.current.id, progress: net.story.current.progress, count: net.story.current.count }
        : null
    };
  };

  if (!window.Phaser) {
    if (el.loginBtn) el.loginBtn.disabled = true;
    ui.setStatus('로드 실패', 'warn');
    ui.setError('게임 엔진(Phaser)을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.');
    return;
  }

  setTimeout(function () {
    if (!window.__sceneReady) {
      ui.setStatus('화면 준비가 늦어지는 중', 'warn');
    }
  }, 15000);

  initSocket();

  /* ── 로그인 · 회원가입 ── */
  if (el.loginForm) {
    el.loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      doLogin();
    });
  }
  if (el.signupForm) {
    el.signupForm.addEventListener('submit', (e) => {
      e.preventDefault();
      doSignup();
    });
  }
  if (el.toSignup) el.toSignup.addEventListener('click', () => switchAuthTab('signup'));
  if (el.toLogin) el.toLogin.addEventListener('click', () => switchAuthTab('login'));
  /* ── 2026-11-29 — 개발자 모드 ── */
  if (el.toDev) el.toDev.addEventListener('click', () => {
    if (el.loginForm) el.loginForm.classList.add('hidden');
    if (el.signupForm) el.signupForm.classList.add('hidden');
    if (el.devForm) el.devForm.classList.remove('hidden');
    authError('');
    if (el.devCode) el.devCode.focus();
  });
  if (el.devCancel) el.devCancel.addEventListener('click', () => {
    if (el.devForm) el.devForm.classList.add('hidden');
    switchAuthTab('login');
  });
  if (el.devGo) el.devGo.addEventListener('click', () => doDev());
  if (el.devForm) el.devForm.addEventListener('submit', (e) => { e.preventDefault(); doDev(); });
  if (el.devCode) el.devCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doDev(); }
  });
  /* 개발자 모드였던 브라우저는 새로고침해도 단추가 남습니다 */
  if (typeof ED !== 'undefined' && ED.setDev) ED.setDev(ED.isDev());
  bindEditorUi();

  /* ── 2026-11-29 — 배치 편집 화면 ── */
  function edPaletteList() {
    return [

    ['— 실내 가구 —', ['hd_in_bookcase', 'hd_in_desk', 'hd_in_chair', 'hd_in_table', 'hd_in_stool', 'hd_in_bed',
      'hd_in_armchair', 'hd_in_sword_rack', 'hd_in_armor', 'hd_in_shield_stand', 'hd_in_crystal', 'hd_in_dummy',
      'hd_in_sconce', 'hd_in_candle_stand', 'hd_in_candle_triple', 'hd_in_torch', 'hd_in_lantern_hang',
      'hd_in_stand_lamp', 'hd_in_oil_lamp', 'hd_in_fireplace_tall', 'hd_in_fireplace_small', 'hd_in_rug',
      'hd_in_books', 'hd_in_globe', 'hd_in_sack', 'hd_in_ladder', 'hd_in_chest']],
    ['— 성곽 도시 소품 —', ['v-fountain', 'v-statue', 'v-magic-gold', 'v-magic-blue', 'v-magic-pillar',
      'v-plaza-ring', 'v-carpet', 'v-gatehouse', 'v-gate', 'v-banner', 'v-pillar-banner', 'v-stall',
      'v-stall-red', 'v-cart', 'v-crate', 'v-barrel', 'v-flowerbed', 'v-stairs', 'v-tower', 'v-spire']],
    ['— 건물·나무·바위 —', ['hd_house_blue', 'hd_house_red', 'hd_manor', 'hd_watchtower', 'hd_windmill',
      'hd_stall_red', 'hd_stall_blue', 'hd_tree_lush', 'hd_tree_broad', 'hd_tree_fruit', 'hd_well',
      'hd_barrel', 'hd_crates', 'hd_brazier', 'hd_signpost', 'hd_fence', 'hd_rocks', 'hd_academy_pillar']],
    /* 2026-11-29 — 본관 홀 마스터 타일셋 (영무 님 시트에서 잘라 낸 그림) */
    ['— 본관 홀 —', ['hd_hall_floor_light', 'hd_hall_floor_dark', 'hd_hall_carpet_star', 'hd_hall_carpet',
      'hd_hall_medallion', 'hd_hall_railing', 'hd_hall_wall', 'hd_hall_wall_banners', 'hd_hall_wall_window',
      'hd_hall_window', 'hd_hall_door', 'hd_hall_door_small', 'hd_hall_arch', 'hd_hall_column',
      'hd_hall_column_alt', 'hd_hall_column_short', 'hd_hall_banner_h', 'hd_hall_banner_v_large',
      'hd_hall_banner_v_long', 'hd_hall_banner_v_small', 'hd_hall_stairs_a', 'hd_hall_stairs_b',
      'hd_hall_stairs_c', 'hd_hall_stairs_d', 'hd_hall_stairs_wide', 'hd_hall_bust', 'hd_hall_bookcase',
      'hd_hall_desk', 'hd_hall_lectern', 'hd_hall_candle_triple', 'hd_hall_crystal', 'hd_hall_chest',
      'hd_hall_board', 'hd_hall_vase', 'hd_hall_stool', 'hd_hall_candle']]
      ];
  }

  function bindEditorUi() {
    if (typeof ED === 'undefined') return;
    if (el.edPalette && !el.edPalette.options.length) {
      edPaletteList().forEach(([label, looks]) => {
        const group = document.createElement('optgroup');
        group.label = label;
        looks.forEach((look) => {
          const o = document.createElement('option');
          o.value = look;
          o.textContent = look.replace(/^hd_/, '').replace(/^v-/, '').replace(/_/g, ' ');
          group.appendChild(o);
        });
        el.edPalette.appendChild(group);
      });
    }
    if (el.edToggle) el.edToggle.addEventListener('click', () => {
      if (!ED.isDev()) return;
      if (el.edPanel) el.edPanel.classList.toggle('hidden', ED.state.active);
      ED.toggle(!ED.state.active);
      ED.showInfo();
    });
    if (el.edClose) el.edClose.addEventListener('click', () => {
      if (ED.state.active) ED.toggle(false);
      if (el.edPanel) el.edPanel.classList.add('hidden');
    });
    if (el.edAdd) el.edAdd.addEventListener('click', () => {
      ED.addItem(el.edPalette && el.edPalette.value);
    });
    if (el.edDel) el.edDel.addEventListener('click', () => ED.delItem());
    if (el.edFlip) el.edFlip.addEventListener('click', () => ED.flipItem());
    if (el.edCopy) el.edCopy.addEventListener('click', () => { ED.copyJson(); });
    if (el.edReset) el.edReset.addEventListener('click', () => {
      ED.resetMap();
      ED.showInfo();
    });
  }

  /* ── 타이틀 메뉴 (2026-11-28) ──
   * 일러스트 위의 실제 버튼에서 화면으로 이어집니다.
   *   로그인 — 로그인 전: 로그인 카드(안에서 '계정 만들기'로 전환) / 로그인 후: 캐릭터 선택(이어하기)
   *   설정 · 조작 안내 — 로그인 아래 작은 보조 버튼(게임 안에서 쓰는 창을 그대로) */
  if (el.titleLogin) {
    el.titleLogin.addEventListener('click', () => {
      if (!titleSession()) {
        openAuthCard('login');
        return;
      }
      showScreen('select');
      renderCharacterSelect();
      selectMessage('');
      syncTitle();
      refreshCharacters().then((r) => {
        renderCharacterSelect();
        syncTitle();
        if (!r.ok && r.status === 401) {
          showScreen('login');
          authError('로그인이 만료되었습니다. 다시 로그인해 주세요.');
        }
      });
    });
  }
  if (el.titleSettings) el.titleSettings.addEventListener('click', () => openSheet('settings'));
  if (el.titleHelp) el.titleHelp.addEventListener('click', () => openSheet('help'));
  if (el.titleBack) el.titleBack.addEventListener('click', () => closeAuthCard());
  if (el.authVeil) el.authVeil.addEventListener('click', () => closeAuthCard());

  /* ── 캐릭터 선택 ── */
  if (el.charAdd) el.charAdd.addEventListener('click', openCreate);
  if (el.logoutBtn) el.logoutBtn.addEventListener('click', doLogout);
  if (el.hudLogout) el.hudLogout.addEventListener('click', doLogout);
  if (el.hudCharacters) {
    el.hudCharacters.addEventListener('click', () => {
      leaveToSelect('캐릭터를 고르세요.');
    });
  }

  /* ── 캐릭터 생성 ── */
  if (el.genderFemale) el.genderFemale.addEventListener('click', () => selectGender('female'));
  if (el.genderMale) el.genderMale.addEventListener('click', () => selectGender('male'));
  if (el.charName) {
    el.charName.addEventListener('input', renderGenderPreviews);
    el.charName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        createCharacter();
      }
    });
  }
  if (el.charCreateBtn) el.charCreateBtn.addEventListener('click', createCharacter);
  if (el.charCancel) {
    el.charCancel.addEventListener('click', () => {
      showScreen('select');
      renderCharacterSelect();
      selectMessage('');
    });
  }

  renderGenderPreviews();
  bootstrapAuth();

  /* ── 2026-11-28 — 채팅 보낼 대상(전체·지역·귓속말) ──
   * 귓속말을 고르면 닉네임 칸이 나오고, 마지막에 귓속말한 사람을 기억합니다. */
  const WHISPER_KEY = 'sword-academy-whisper-to';
  function chatChannel() {
    return (el.chatChannel && el.chatChannel.value) || 'all';
  }
  function syncChatChannel() {
    const whisper = chatChannel() === 'whisper';
    if (el.chatTarget) el.chatTarget.classList.toggle('hidden', !whisper);
    if (el.chatForm) el.chatForm.classList.toggle('whisper', whisper);
    if (el.chatInput) {
      el.chatInput.placeholder = whisper ? '귓속말 내용' : (chatChannel() === 'map' ? '지역 메시지' : '메시지');
    }
    if (whisper && el.chatTarget) {
      try { if (!el.chatTarget.value) el.chatTarget.value = localStorage.getItem(WHISPER_KEY) || ''; } catch (_) { /* 무시 */ }
      el.chatTarget.focus();
    }
  }
  if (el.chatChannel) el.chatChannel.addEventListener('change', syncChatChannel);
  try {
    if (el.chatTarget) el.chatTarget.value = localStorage.getItem(WHISPER_KEY) || '';
  } catch (_) { /* 무시 */ }
  syncChatChannel();

  el.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = (el.chatInput.value || '').trim();
    if (!text) return;
    const channel = chatChannel();
    if (net.socket && net.socket.connected && net.joined) {
      if (channel === 'whisper') {
        const to = (el.chatTarget && el.chatTarget.value || '').trim();
        if (!to) {
          ui.log('귓속말할 닉네임을 적어 주세요.', 'system');
          if (el.chatTarget) el.chatTarget.focus();
          return;
        }
        try { localStorage.setItem(WHISPER_KEY, to); } catch (_) { /* 무시 */ }
        net.socket.emit('chat', { text, channel: 'whisper', to });
        ui.log('→ ' + to + ' (귓속말): ' + text, 'chat mine');
      } else if (channel === 'map') {
        net.socket.emit('chat', { text, channel: 'map' });
        ui.log(net.nickname + ': ' + text, 'chat mine');
      } else {
        net.socket.emit('chat', { text, channel: 'all' });
        ui.log(net.nickname + ': ' + text, 'chat mine');
      }
    }
    el.chatInput.value = '';
  });

  // 채팅 입력 중에는 화면이 흔들리지 않도록
  el.chatInput.addEventListener('focus', () => {
    el.chatForm.classList.add('typing');
  });
  el.chatInput.addEventListener('blur', () => {
    el.chatForm.classList.remove('typing');
  });

  // 캡처·검증용: 주소에 ?renderer=canvas 를 붙이면 2D 캔버스로 그립니다.
  // (WebGL 없이도 같은 화면이 나오고, 스크린샷이 안정적입니다)
  const forceCanvas = /[?&]renderer=canvas\b/.test(window.location.search);

  const config = {
    type: forceCanvas ? Phaser.CANVAS : Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#0b1411',
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: '100%',
      height: '100%'
    },
    render: {
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      // 화면을 캡처(스크린샷)할 때도 마지막 프레임이 남아 있게 합니다.
      preserveDrawingBuffer: true
    },
    input: {
      activePointers: 2
    },
    // Step 5 — 지역마다 필드 씬을 하나씩. 첫 지역(초보자의 마을)이 먼저 시작됩니다.
    scene: mapIds.map(createRegionScene).concat([BattleScene])
  };

  window.__game = new Phaser.Game(config);
  window.__regionSceneKey = REGIONS[DEFAULT_MAP].sceneKey;
})();
