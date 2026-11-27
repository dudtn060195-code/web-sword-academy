'use strict';

/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — Step 8b 사운드
 *
 * 외부 음원 파일(.mp3/.ogg)을 하나도 쓰지 않고, 브라우저의 Web Audio API로
 * 칩튠/8비트 느낌의 효과음과 BGM을 그 자리에서 합성합니다.
 *
 *  · 효과음 : UI 클릭 · 대화 넘김 · 성문 이동 · 때리기 · 오러별 검기 ·
 *             피격 · 승리 · 레벨업 · 쓰러짐 · 도망
 *  · BGM    : 필드(잔잔한 아르페지오) / 전투(빠른 베이스) 두 가지, 부드럽게 전환
 *  · 설정   : 배경음 · 효과음 · 타격 이펙트(화면 흔들림) 세 가지 On/Off를
 *             localStorage('sword-academy:audio')에 저장합니다.
 *
 * 브라우저 자동재생 정책 때문에 소리는 첫 클릭/터치/키 입력에서 깨어납니다.
 * AudioContext가 없거나 막힌 환경(headless 브라우저 등)에서는 조용히 아무것도
 * 하지 않고, 절대 예외를 던지지 않습니다.
 * ------------------------------------------------------------------ */

(function () {
  var root = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis : null);
  if (!root) return;

  var KEY = 'sword-academy:audio';
  var DEFAULTS = { bgm: true, sfx: true, fx: true };

  var state = { bgm: DEFAULTS.bgm, sfx: DEFAULTS.sfx, fx: DEFAULTS.fx };

  var AC = root.AudioContext || root.webkitAudioContext || null;
  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var bgmGain = null;
  var noiseBuffer = null;

  var awake = false;
  var want = null;          // 'field' | 'battle' | null — 지금 틀고 싶은 BGM
  var playing = null;       // 실제로 돌고 있는 BGM
  var timer = null;
  var nextAt = 0;
  var step = 0;

  /* ───────── 설정 저장 ───────── */

  function storage() {
    try {
      return root.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  function load() {
    var s = storage();
    if (!s) return;
    try {
      var raw = s.getItem(KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      for (var k in DEFAULTS) {
        if (typeof data[k] === 'boolean') state[k] = data[k];
      }
    } catch (e) { /* 깨진 값은 기본값으로 */ }
  }

  function save() {
    var s = storage();
    if (!s) return;
    try {
      s.setItem(KEY, JSON.stringify({ bgm: state.bgm, sfx: state.sfx, fx: state.fx }));
    } catch (e) { /* 저장 공간이 없으면 조용히 넘어감 */ }
  }

  function get(key) {
    return (key in DEFAULTS) ? !!state[key] : false;
  }

  function set(key, on) {
    if (!(key in DEFAULTS)) return state;
    state[key] = !!on;
    save();
    if (key === 'bgm') {
      if (state.bgm) startWanted();
      else stopLoop();
    }
    return state;
  }

  function toggle(key) {
    set(key, !get(key));
    return get(key);
  }

  /* ───────── AudioContext ───────── */

  function ensure() {
    if (!AC) return null;
    if (ctx) return ctx;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.55;
      sfxGain.connect(masterGain);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0.24;
      bgmGain.connect(masterGain);
    } catch (e) {
      ctx = null;
      masterGain = sfxGain = bgmGain = null;
    }
    return ctx;
  }

  function supported() {
    return !!AC;
  }

  /** 첫 사용자 입력에서 소리를 깨웁니다 (자동재생 정책). */
  function unlock() {
    var c = ensure();
    if (!c) return false;
    try {
      if (c.state === 'suspended' && typeof c.resume === 'function') {
        var p = c.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () { awake = true; startWanted(); }).catch(function () { /* 막혀 있으면 조용히 */ });
        }
        return true;
      }
      awake = true;
      startWanted();
    } catch (e) { /* 무시 */ }
    return awake;
  }

  /* ───────── 소리 한 알 ───────── */

  function tone(o) {
    var c = ensure();
    if (!c || !sfxGain) return;
    try {
      var dur = o.dur || 0.12;
      var t0 = c.currentTime + (o.delay || 0) + 0.001;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      var vol = Math.max(0.0002, o.vol == null ? 0.16 : o.vol);
      var atk = Math.max(0.002, o.attack || 0.006);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(atk, dur * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(o.dest || sfxGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (e) { /* 무시 */ }
  }

  function noise(o) {
    var c = ensure();
    if (!c || !sfxGain) return;
    try {
      if (!noiseBuffer) {
        var len = Math.max(1, Math.floor(c.sampleRate * 0.4));
        noiseBuffer = c.createBuffer(1, len, c.sampleRate);
        var data = noiseBuffer.getChannelData(0);
        var seed = 20261126;
        for (var i = 0; i < len; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          data[i] = (seed / 4294967296) * 2 - 1;
        }
      }
      var dur = o.dur || 0.12;
      var t0 = c.currentTime + (o.delay || 0) + 0.001;
      var src = c.createBufferSource();
      src.buffer = noiseBuffer;
      var f = c.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 1200, t0);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.to), t0 + dur);
      f.Q.value = o.q == null ? 1 : o.q;
      var g = c.createGain();
      var vol = Math.max(0.0002, o.vol == null ? 0.18 : o.vol);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f);
      f.connect(g);
      g.connect(o.dest || sfxGain);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (e) { /* 무시 */ }
  }

  /* ───────── 효과음 ───────── */

  var ELEMENT_SFX = {
    fire: function () {
      noise({ dur: 0.38, vol: 0.26, freq: 1800, to: 320, filter: 'lowpass', q: 1.2 });
      tone({ freq: 220, to: 78, type: 'sawtooth', dur: 0.34, vol: 0.2 });
      tone({ freq: 520, to: 180, type: 'square', dur: 0.2, vol: 0.1, delay: 0.03 });
    },
    water: function () {
      tone({ freq: 880, to: 1560, type: 'sine', dur: 0.2, vol: 0.14 });
      noise({ dur: 0.32, vol: 0.16, freq: 2600, to: 900, filter: 'highpass', q: 2 });
      tone({ freq: 1320, to: 660, type: 'triangle', dur: 0.24, vol: 0.09, delay: 0.07 });
    },
    earth: function () {
      noise({ dur: 0.34, vol: 0.28, freq: 420, to: 90, filter: 'lowpass', q: 0.8 });
      tone({ freq: 110, to: 54, type: 'square', dur: 0.3, vol: 0.22 });
      tone({ freq: 72, to: 40, type: 'sine', dur: 0.4, vol: 0.16, delay: 0.04 });
    },
    wind: function () {
      noise({ dur: 0.3, vol: 0.2, freq: 900, to: 3400, filter: 'bandpass', q: 3 });
      tone({ freq: 640, to: 1480, type: 'triangle', dur: 0.16, vol: 0.12 });
      tone({ freq: 980, to: 1980, type: 'sine', dur: 0.14, vol: 0.08, delay: 0.05 });
    }
  };

  var SFX = {
    click: function () {
      tone({ freq: 640, to: 460, type: 'square', dur: 0.055, vol: 0.1 });
    },
    toggle: function () {
      tone({ freq: 520, to: 780, type: 'square', dur: 0.06, vol: 0.11 });
      tone({ freq: 1040, type: 'triangle', dur: 0.05, vol: 0.06, delay: 0.05 });
    },
    select: function () {
      tone({ freq: 660, type: 'square', dur: 0.07, vol: 0.11 });
      tone({ freq: 990, type: 'triangle', dur: 0.1, vol: 0.08, delay: 0.06 });
    },
    dialog: function () {
      tone({ freq: 520, type: 'triangle', dur: 0.045, vol: 0.08 });
    },
    portal: function () {
      var notes = [392, 523.25, 659.25, 783.99];
      for (var i = 0; i < notes.length; i++) {
        tone({ freq: notes[i], type: 'triangle', dur: 0.18, vol: 0.13, delay: i * 0.07 });
      }
      noise({ dur: 0.5, vol: 0.07, freq: 600, to: 2400, filter: 'bandpass', q: 2 });
    },
    hit: function () {
      noise({ dur: 0.1, vol: 0.2, freq: 1600, to: 400, filter: 'lowpass', q: 0.9 });
      tone({ freq: 190, to: 92, type: 'square', dur: 0.09, vol: 0.15 });
    },
    hurt: function () {
      tone({ freq: 260, to: 120, type: 'sawtooth', dur: 0.18, vol: 0.16 });
      noise({ dur: 0.16, vol: 0.12, freq: 900, to: 300, filter: 'lowpass' });
    },
    flee: function () {
      noise({ dur: 0.26, vol: 0.14, freq: 400, to: 1600, filter: 'bandpass', q: 1.5 });
      tone({ freq: 300, to: 700, type: 'triangle', dur: 0.2, vol: 0.1 });
    },
    win: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        tone({ freq: notes[i], type: 'square', dur: 0.16, vol: 0.13, delay: i * 0.1 });
      }
    },
    levelup: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (var i = 0; i < notes.length; i++) {
        tone({ freq: notes[i], type: 'triangle', dur: 0.24, vol: 0.15, delay: i * 0.09 });
        tone({ freq: notes[i] * 2, type: 'square', dur: 0.1, vol: 0.05, delay: i * 0.09 });
      }
    },
    fall: function () {
      var notes = [392, 329.63, 261.63, 196];
      for (var i = 0; i < notes.length; i++) {
        tone({ freq: notes[i], type: 'sawtooth', dur: 0.26, vol: 0.13, delay: i * 0.12 });
      }
    },
    error: function () {
      tone({ freq: 200, to: 150, type: 'square', dur: 0.12, vol: 0.13 });
    }
  };

  /**
   * 효과음 하나를 재생합니다. 이름은 SFX 표의 키이고,
   * 'skill'만 오러(element)를 함께 받습니다.
   */
  function sfx(name, arg) {
    if (!state.sfx) return false;
    var c = ensure();
    if (!c) return false;
    try {
      if (name === 'skill') {
        (ELEMENT_SFX[arg] || ELEMENT_SFX.earth)();
        return true;
      }
      var fn = SFX[name];
      if (fn) {
        fn();
        return true;
      }
    } catch (e) { /* 무시 */ }
    return false;
  }

  /* ───────── BGM ─────────
   * 8분음표 한 칸씩 베이스와 멜로디를 찍는 아주 작은 시퀀서입니다.
   * 소리 파일 없이 코드 진행만으로 '필드 / 전투' 두 분위기를 냅니다.
   */

  var TRACKS = {
    field: {
      bpm: 84,
      bass: [110, 0, 0, 0, 110, 0, 0, 0, 87.31, 0, 0, 0, 87.31, 0, 0, 0,
        130.81, 0, 0, 0, 130.81, 0, 0, 0, 98, 0, 0, 0, 98, 0, 0, 0],
      lead: [0, 659.25, 0, 523.25, 0, 0, 440, 0, 0, 523.25, 0, 440, 0, 0, 349.23, 0,
        0, 659.25, 0, 783.99, 0, 0, 523.25, 0, 0, 493.88, 0, 392, 0, 0, 329.63, 0],
      hat: 0
    },
    battle: {
      bpm: 150,
      bass: [110, 110, 110, 146.83, 110, 110, 164.81, 146.83,
        130.81, 130.81, 130.81, 164.81, 130.81, 196, 174.61, 146.83],
      lead: [0, 0, 440, 0, 523.25, 0, 392, 0, 0, 0, 523.25, 0, 587.33, 0, 523.25, 0],
      hat: 1
    }
  };

  function stopLoop() {
    if (timer) {
      try { clearInterval(timer); } catch (e) { /* 무시 */ }
      timer = null;
    }
    playing = null;
  }

  function scheduleStep(spec, i, at) {
    var c = ctx;
    if (!c || !bgmGain) return;
    var spb = 60 / spec.bpm / 2;
    var delay = Math.max(0, at - c.currentTime);
    var bass = spec.bass[i % spec.bass.length];
    if (bass) {
      tone({
        freq: bass, type: 'triangle', dur: spb * 3.1, vol: 0.14, delay: delay, dest: bgmGain
      });
      tone({
        freq: bass / 2, type: 'sine', dur: spb * 3.4, vol: 0.1, delay: delay, dest: bgmGain
      });
    }
    var lead = spec.lead[i % spec.lead.length];
    if (lead) {
      tone({
        freq: lead, type: 'square', dur: spb * 1.5, vol: 0.055, delay: delay, dest: bgmGain
      });
    }
    if (spec.hat && i % 2 === 1) {
      noise({ dur: 0.05, vol: 0.045, freq: 5200, filter: 'highpass', delay: delay, dest: bgmGain });
    }
  }

  function pump() {
    if (!ctx || !playing || !state.bgm) {
      stopLoop();
      return;
    }
    var spec = TRACKS[playing];
    if (!spec) {
      stopLoop();
      return;
    }
    var spb = 60 / spec.bpm / 2;
    try {
      while (nextAt < ctx.currentTime + 0.35) {
        scheduleStep(spec, step, nextAt);
        step = (step + 1) % 32;
        nextAt += spb;
      }
    } catch (e) {
      stopLoop();
    }
  }

  function startLoop(kind) {
    var c = ensure();
    if (!c || !TRACKS[kind]) return;
    if (playing === kind && timer) return;
    stopLoop();
    playing = kind;
    step = 0;
    nextAt = c.currentTime + 0.12;
    try {
      timer = setInterval(pump, 100);
    } catch (e) {
      timer = null;
      playing = null;
      return;
    }
    pump();
  }

  /** 지금 틀고 싶은 BGM을 실제로 시작합니다 (깨어난 뒤에만). */
  function startWanted() {
    if (!state.bgm || !want) {
      stopLoop();
      return;
    }
    var c = ensure();
    if (!c) return;
    if (c.state !== 'running') {
      stopLoop();
      return;
    }
    startLoop(want);
  }

  /**
   * BGM 전환 — 'field' | 'battle' | null(끔).
   * 같은 곡이 이미 돌고 있으면 끊지 않고 그대로 둡니다.
   */
  function bgm(kind) {
    want = (kind === 'field' || kind === 'battle') ? kind : null;
    startWanted();
    return want;
  }

  /* ───────── 첫 입력에서 깨우기 ───────── */

  function bindUnlock() {
    var doc = root.document;
    if (!doc || typeof doc.addEventListener !== 'function') return;
    var types = ['pointerdown', 'touchstart', 'keydown', 'click'];
    var handler = function () { unlock(); };
    for (var i = 0; i < types.length; i++) {
      try {
        doc.addEventListener(types[i], handler, { passive: true });
      } catch (e) {
        try { doc.addEventListener(types[i], handler); } catch (e2) { /* 무시 */ }
      }
    }
  }

  load();
  bindUnlock();

  root.SAudio = {
    KEY: KEY,
    DEFAULTS: DEFAULTS,
    supported: supported,
    unlock: unlock,
    get: get,
    set: set,
    toggle: toggle,
    sfx: sfx,
    bgm: bgm,
    /** 테스트·디버그용 상태 (소리 값이 아니라 '켜짐/꺼짐'만 봅니다) */
    status: function () {
      return {
        bgm: state.bgm,
        sfx: state.sfx,
        fx: state.fx,
        ctx: ensure() ? ctx.state : 'none',
        playing: playing,
        wants: want
      };
    }
  };
})();
