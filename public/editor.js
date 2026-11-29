/* ------------------------------------------------------------------
 * 검술 아카데미 온라인 — 배치 에디터 (개발자 모드 전용)  2026-11-29
 *
 * 타이틀에서 개발자 모드(0209)로 들어오면 화면 위에 `🛠️ 배치 편집` 단추가 생깁니다.
 * 켜면 지금 맵(실내·야외 모두)의 가구·소품·건물·나무를 마우스로 집어 옮기고,
 * 팔레트에서 새로 놓거나 지우고 좌우로 뒤집을 수 있습니다. 바뀐 배치는
 * localStorage에 맵마다 저장되어 새로고침해도 그대로이고, JSON으로 복사해
 * 채팅에 붙여 넣을 수 있습니다.
 *
 *   ED.onScene(scene)   지역 장면이 만들어질 때 (개발자 모드면) 부릅니다
 *   ED.toggle(on)       편집 모드 켜기/끄기
 *   ED.active           편집 중인가 (장면의 클릭 이동이 이때 꺼집니다)
 * ------------------------------------------------------------------ */
'use strict';

const ED = (() => {
  const KEY = 'sword-academy:layout:';
  const DEV_KEY = 'sword-academy:dev';
  const state = {
    dev: false,
    active: false,
    scene: null,
    mapId: '',
    items: [],
    selected: -1,
    drag: null,
    dirty: false,
    applied: false
  };

  /* ── 개발자 모드 표시 ── */
  function isDev() {
    try {
      return localStorage.getItem(DEV_KEY) === '1';
    } catch (_) {
      return false;
    }
  }
  function setDev(on) {
    state.dev = !!on;
    try {
      if (on) localStorage.setItem(DEV_KEY, '1');
      else localStorage.removeItem(DEV_KEY);
    } catch (_) { /* localStorage를 못 쓰는 브라우저 */ }
    syncChrome();
  }

  function savedFor(mapId) {
    try {
      const raw = localStorage.getItem(KEY + mapId);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return Array.isArray(data && data.items) ? data.items : null;
    } catch (_) {
      return null;
    }
  }
  function save(mapId, items) {
    try {
      localStorage.setItem(KEY + mapId, JSON.stringify({ v: 1, mapId, at: Date.now(), items }));
      return true;
    } catch (_) {
      return false;
    }
  }
  function clearSaved(mapId) {
    try { localStorage.removeItem(KEY + mapId); } catch (_) { /* ignore */ }
  }

  /* ── 장면에서 지금 놓인 것들 모으기 ── */
  function collect(scene) {
    const items = [];
    const reg = scene.region;
    const world = scene.region.world || {};
    const propDefs = (world.props || []).filter((p) => p && p.look && !p.glow);
    (scene.props || []).forEach((sp) => {
      if (!sp) return;
      const def = sp.__edDef;
      if (!def) return;
      if (def.glow) return;
      items.push({
        kind: 'prop', look: def.look, x: def.x, y: def.y,
        s: def.s != null ? def.s : 1, w: def.w, h: def.h, flip: !!def.flip,
        flat: !!def.flat, post: def.post, z: def.z, ax: def.ax, ay: def.ay, alpha: def.alpha
      });
    });
    (scene.buildingSprites || []).forEach((sp) => {
      const b = sp.__edBuilding;
      if (!b) return;
      items.push({
        kind: 'building', art: b.art || b.kind, bkind: b.kind, roof: b.roof,
        x: b.x, y: b.y, w: b.w, h: b.h, flip: !!b.flip, artScale: b.artScale
      });
    });
    (scene.treeSprites || []).forEach((sp) => {
      const t = sp.__edTree;
      if (!t) return;
      items.push({ kind: 'tree', v: t.v, x: t.x, y: t.y, s: t.s });
    });
    return items;
  }

  /* ── 한 항목을 화면에 세우기 ── */
  function spawn(scene, it) {
    if (!it) return null;
    if (it.kind === 'tree') {
      const c = scene.view.center(it.x, it.y);
      const img = scene.add.image(c.x, c.y + 4, scene.treeKeys[it.v || 0])
        .setOrigin(0.5, 1)
        .setScale((it.s || 1) * 0.8)
        .setDepth(c.y + 4);
      img.__edItem = it;
      return img;
    }
    if (it.kind === 'building') {
      const key = makeBuildingTexture(scene, scene.world, {
        x: it.x, y: it.y, w: it.w, h: it.h, kind: it.bkind || 'side', roof: it.roof,
        art: it.art, artScale: it.artScale, flip: it.flip
      }, scene.buildingSprites ? scene.buildingSprites.length : 0);
      const bottom = scene.view.corner(it.x + it.w, it.y + it.h);
      const mid = scene.view.center(it.x + it.w / 2, it.y + it.h / 2);
      const src = scene.textures.get(key).getSourceImage();
      const footW = (it.w + it.h) * scene.view.A;
      const k = it.artScale != null ? it.artScale : 0.95;
      const img = scene.add.image(mid.x, bottom.y, key)
        .setOrigin(0.5, 1)
        .setScale((footW * k) / Math.max(1, src.width))
        .setDepth(bottom.y);
      if (it.flip) img.setFlipX(true);
      img.__edItem = it;
      return img;
    }
    // prop
    const key = makePropTexture(scene, it.look, it);
    if (!key) return null;
    const c = scene.view.center(it.x, it.y);
    const src = scene.textures.get(key).getSourceImage();
    let scale = it.s || 1;
    if (it.w != null && src.width) scale = it.w / src.width;
    else if (it.h != null && src.height) scale = it.h / src.height;
    const zc = it.z ? scene.view.center(it.x, it.y + it.z) : c;
    if (it.flat) {
      const floorDepth = (scene.region.world && scene.region.world.indoor) ? -9200 : zc.y - 6;
      const img = scene.add.image(c.x, c.y, key).setOrigin(0.5, 0.5).setScale(scale).setDepth(floorDepth);
      if (it.flip) img.setFlipX(true);
      if (it.alpha != null) img.setAlpha(it.alpha);
      img.__edItem = it;
      return img;
    }
    const lift = it.post || 0;
    if (lift) {
      const pole = scene.add.rectangle(c.x, c.y + 2 - lift / 2, 4, lift, 0x6b4c2c).setDepth(zc.y + 1);
      pole.__edPole = true;
    }
    const img = scene.add.image(c.x, c.y + 2 - lift, key)
      .setOrigin(it.ax != null ? it.ax : 0.5, it.ay != null ? it.ay : 1)
      .setScale(scale)
      .setDepth(zc.y + 2);
    if (it.flip) img.setFlipX(true);
    img.__edItem = it;
    return img;
  }

  /* ── 장면이 만들어졌을 때 ── */
  function onScene(scene) {
    if (!isDev() || !scene || !scene.region) return;
    if (state.scene === scene && state.applied) return;   // 이미 이 장면에 적용했습니다
    state.scene = scene;
    state.mapId = scene.region.key;
    state.dev = true;
    // 원래 그린 것들은 숨기고, 저장된 배치(없으면 기본 배치)로 다시 세웁니다
    // 편집 대상(__edDef·건물·나무)만 숨깁니다 — 횃불 빛무리(glow)는 그대로 둡니다
    const hide = (arr, tag) => (arr || []).forEach((sp) => {
      if (sp && (!tag || sp[tag])) sp.setVisible(false);
    });
    hide(scene.props, '__edDef');
    hide(scene.buildingSprites);
    hide(scene.treeSprites);
    (scene.children && scene.children.list ? scene.children.list : []).forEach((sp) => {
      if (sp && sp.__edPole) sp.setVisible(false);
    });
    let items = savedFor(state.mapId);
    if (!items) items = collect(scene);
    state.items = items.map((it) => Object.assign({}, it));
    state.sprites = [];
    state.selSprites = [];
    renderAll(scene);
    state.applied = true;
    syncChrome();
  }

  function renderAll(scene) {
    (state.sprites || []).forEach((sp) => { if (sp) sp.destroy(); });
    state.sprites = [];
    state.selRing = state.selRing || null;
    state.items.forEach((it) => {
      state.sprites.push(spawn(scene, it) || null);   // 실패해도 자리를 비워 둡니다(순서 유지)
    });
    if (state.selected >= 0 || state.selRing) drawSelection();
  }

  function drawSelection() {
    const scene = state.scene;
    if (!scene) return;
    if (state.selRing) { state.selRing.destroy(); state.selRing = null; }
    const i = state.selected;
    if (i < 0 || !state.sprites[i]) return;
    const sp = state.sprites[i];
    const b = sp.getBounds();
    const ring = scene.add.rectangle(b.centerX, b.centerY, Math.max(24, b.width + 8), Math.max(24, b.height + 8), 0xffd166, 0)
      .setStrokeStyle(2, 0xffd166, 0.95)
      .setDepth(9000000);
    state.selRing = ring;
  }

  /* ── 편집 모드 ── */
  function toggle(on) {
    const scene = state.scene || (window.__game && window.__game.scene.getScene(window.__regionSceneKey));
    if (!scene) return;
    state.scene = scene;
    state.active = on == null ? !state.active : !!on;
    if (state.active) {
      scene.input.on('pointerdown', onDown);
      scene.input.on('pointermove', onMove);
      scene.input.on('pointerup', onUp);
    } else {
      scene.input.off('pointerdown', onDown);
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      if (state.selRing) { state.selRing.destroy(); state.selRing = null; }
      state.selected = -1;
    }
    syncChrome();
  }

  function pointerTile(p) {
    const scene = state.scene;
    const wp = scene.cameras.main.getWorldPoint(p.x, p.y);
    const t = scene.view.toTile(wp.x, wp.y);
    return { x: Math.round(t.x * 10) / 10, y: Math.round(t.y * 10) / 10 };
  }

  function hitTest(p) {
    const scene = state.scene;
    const wp = scene.cameras.main.getWorldPoint(p.x, p.y);
    let best = -1;
    let bestDepth = -Infinity;
    state.sprites.forEach((sp, i) => {
      if (!sp || !sp.visible) return;
      const b = sp.getBounds();
      if (wp.x < b.x || wp.x > b.x + b.width || wp.y < b.y || wp.y > b.y + b.height) return;
      if (sp.depth >= bestDepth) { bestDepth = sp.depth; best = i; }
    });
    return best;
  }

  function onDown(p) {
    if (!state.active) return;
    const i = hitTest(p);
    state.selected = i;
    drawSelection();
    if (i >= 0) {
      const it = state.items[i];
      const t = pointerTile(p);
      state.drag = { i, dx: it.x - t.x, dy: it.y - t.y, moved: false };
      // 장면의 클릭 이동이 따라오지 않게
      if (state.scene.cancelClickMove) state.scene.cancelClickMove(true);
    }
    showInfo();
  }

  function onMove(p) {
    if (!state.active || !state.drag) return;
    const it = state.items[state.drag.i];
    const t = pointerTile(p);
    it.x = Math.round((t.x + state.drag.dx) * 10) / 10;
    it.y = Math.round((t.y + state.drag.dy) * 10) / 10;
    state.drag.moved = true;
    softRedraw(state.drag.i);
    showInfo();
  }

  function onUp() {
    if (!state.active || !state.drag) return;
    if (state.drag.moved) {
      save(state.mapId, state.items);
      showInfo('저장됨');
    }
    state.drag = null;
  }

  /** 한 항목만 다시 세워 위치·깊이를 즉시 반영합니다 */
  function softRedraw(i) {
    const scene = state.scene;
    const it = state.items[i];
    const old = state.sprites[i];
    const depth = old ? old.depth : 0;
    if (old) old.destroy();
    const sp = spawn(scene, it);
    state.sprites[i] = sp;
    if (state.selected === i) drawSelection();
  }

  function addItem(look) {
    const scene = state.scene;
    if (!scene || !look) return;
    const c = scene.cameras.main;
    const mid = scene.view.toTile(c.worldView.centerX, c.worldView.centerY);
    const it = { kind: 'prop', look, x: Math.round(mid.x * 10) / 10, y: Math.round(mid.y * 10) / 10, s: 1 };
    state.items.push(it);
    const sp = spawn(scene, it);
    state.sprites.push(sp || null);
    state.selected = state.items.length - 1;
    drawSelection();
    save(state.mapId, state.items);
    showInfo('추가됨');
  }

  function delItem() {
    const i = state.selected;
    if (i < 0 || !state.items[i]) return;
    state.items.splice(i, 1);
    if (state.sprites[i]) state.sprites[i].destroy();
    state.sprites.splice(i, 1);
    state.selected = -1;
    if (state.selRing) { state.selRing.destroy(); state.selRing = null; }
    save(state.mapId, state.items);
    showInfo('삭제됨');
  }

  function flipItem() {
    const i = state.selected;
    if (i < 0 || !state.items[i]) return;
    state.items[i].flip = !state.items[i].flip;
    softRedraw(i);
    save(state.mapId, state.items);
    showInfo(state.items[i].flip ? '뒤집음' : '되돌림');
  }

  function exportJson() {
    return JSON.stringify({ mapId: state.mapId, items: state.items }, null, 1);
  }

  async function copyJson() {
    const text = exportJson();
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (_) { copied = false; }
    const box = document.getElementById('ed-json');
    if (box) {
      box.textContent = text;
      box.classList.remove('hidden');
      box.style.display = 'block';
    }
    showInfo(copied ? '복사됨 · 아래에도 띄웠습니다' : '복사 실패 · 아래 JSON을 직접 긁어 주세요');
    return { text, copied };
  }

  function resetMap() {
    clearSaved(state.mapId);
    const scene = state.scene;
    if (!scene) return;
    (state.sprites || []).forEach((sp) => sp && sp.destroy());
    state.sprites = [];
    state.items = collect(scene).map((it) => Object.assign({}, it));
    // 원래 그린 것들을 다시 보이게
    const show = (arr) => (arr || []).forEach((sp) => sp && sp.setVisible(true));
    show(scene.props);
    show(scene.buildingSprites);
    show(scene.treeSprites);
    (scene.children && scene.children.list ? scene.children.list : []).forEach((sp) => {
      if (sp && sp.__edPole) sp.setVisible(true);
    });
    state.selected = -1;
    if (state.selRing) { state.selRing.destroy(); state.selRing = null; }
    showInfo('초기화 — 기본 배치로');
  }

  /* ── 화면(HTML) ── */
  function el(id) { return document.getElementById(id); }

  function syncChrome() {
    const btn = el('ed-toggle');
    const panel = el('ed-panel');
    if (btn) btn.classList.toggle('hidden', !isDev());
    if (!isDev() && panel) panel.classList.add('hidden');
    if (btn) btn.classList.toggle('on', state.active);
    if (btn) btn.textContent = state.active ? '🛠️ 배치 편집 중' : '🛠️ 배치 편집';
  }

  function showInfo(extra) {
    const scene = state.scene;
    const i = state.selected;
    const sel = el('ed-sel');
    const pos = el('ed-pos');
    const map = el('ed-map');
    if (map) map.textContent = (scene && scene.region ? scene.region.name : '') + ' · ' + state.items.length + '개';
    if (sel) {
      if (i >= 0 && state.items[i]) {
        const it = state.items[i];
        sel.textContent = (it.kind === 'prop' ? it.look : it.kind === 'tree' ? '나무 ' + (it.v + 1) : '건물 ' + (it.art || '')) + (it.flip ? ' (뒤집힘)' : '');
      } else sel.textContent = '없음';
    }
    if (pos && i >= 0 && state.items[i]) {
      pos.textContent = '타일 (' + state.items[i].x.toFixed(1) + ', ' + state.items[i].y.toFixed(1) + ')' + (extra ? ' · ' + extra : '');
    } else if (pos) pos.textContent = extra || '';
  }

  return {
    state,
    isDev, setDev, onScene, toggle, spawn, collect, renderAll,
    addItem, delItem, flipItem, exportJson, copyJson, resetMap, syncChrome, showInfo,
    softRedraw
  };
})();

if (typeof window !== 'undefined') window.ED = ED;
