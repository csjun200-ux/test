/* 제스처 내비 — 설정 화면 */
(function () {
  'use strict';
  const G = window.MyGesture;
  const KEY = 'settings';
  const $ = (id) => document.getElementById(id);

  let S = G.normalizeSettings(null);
  let saveTimer = 0;
  let savedTimer = 0;

  function flashSaved() {
    const el = $('saved');
    el.hidden = false;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { el.hidden = true; }, 1400);
  }
  function save() {
    S = G.normalizeSettings(S);
    try { chrome.storage.local.set({ [KEY]: S }); } catch (e) { /* ignore */ }
    flashSaved();
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 250);
  }

  // ---------------------------------------------------------------- form binding
  function fillForm() {
    $('enabled').checked = !!S.enabled;
    $('direct').checked = !!S.direct;
    $('fab').checked = !!S.fab;
    $('longPress').checked = !!S.longPress;
    $('longPressMs').value = S.longPressMs;
    $('longPressMsOut').textContent = S.longPressMs;
    $('edgeVertical').checked = !!S.edgeVertical;
    $('holdSkipLink').checked = !!S.holdSkipLink;
    $('minDistance').value = S.minDistance;
    $('minDistanceOut').textContent = S.minDistance;
    $('showTrail').checked = !!S.showTrail;
    $('trailColor').value = S.trailColor;
    $('trailWidth').value = S.trailWidth;
    $('trailWidthOut').textContent = S.trailWidth;
    $('showHud').checked = !!S.showHud;
    $('vibrate').checked = !!S.vibrate;
    $('linkOpenMode').value = S.linkOpenMode;
    $('excluded').value = (S.excludedDomains || []).join('\n');
  }

  function bindSwitch(id, prop) {
    $(id).addEventListener('change', (e) => {
      S[prop] = e.target.checked;
      save();
    });
  }

  function populateActionSelect(sel) {
    sel.innerHTML = '';
    for (const a of G.ACTIONS) {
      const o = document.createElement('option');
      o.value = a.id;
      o.textContent = (a.group ? a.group + ' · ' : '') + a.label;
      sel.appendChild(o);
    }
  }

  /** 특정 웹페이지 열기(open_url) 매핑용 주소 입력창 + 열기 방식 선택 */
  function makeOpenUrlControls(g) {
    const initial = S.bindings.find((x) => x.g === g) || {};
    const box = document.createElement('div');
    box.className = 'bind-extra';

    const url = document.createElement('input');
    url.type = 'text';
    url.className = 'url-input';
    url.inputMode = 'url';
    url.setAttribute('autocomplete', 'off');
    url.setAttribute('autocapitalize', 'off');
    url.spellcheck = false;
    url.placeholder = '예: m.youtube.com';
    url.value = initial.url || '';
    url.setAttribute('aria-label', '열 웹페이지 주소');

    const mode = document.createElement('select');
    mode.className = 'mode-select';
    for (const m of G.OPEN_MODES) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.label;
      mode.appendChild(o);
    }
    mode.value = G.normalizeOpenMode(initial.openMode);
    mode.setAttribute('aria-label', '열기 방식');

    const msg = document.createElement('p');
    msg.className = 'hint url-msg';
    msg.hidden = true;

    function find() {
      const b = S.bindings.find((x) => x.g === g);
      return b && b.action === 'open_url' ? b : null;
    }

    function commit(final) {
      const b = find();
      if (!b) return true;
      const raw = url.value.trim();
      if (!raw) {
        b.url = '';
        url.classList.remove('invalid');
        msg.hidden = true;
        msg.textContent = '';
        if (final) save(); else saveSoon();
        return true;
      }
      const norm = G.normalizeUrl(raw);
      if (!norm) {
        url.classList.add('invalid');
        msg.textContent = 'http:// 또는 https:// 주소만 열 수 있습니다. 예: m.youtube.com';
        msg.hidden = false;
        return false;
      }
      url.classList.remove('invalid');
      msg.hidden = true;
      msg.textContent = '';
      b.url = norm;
      if (final && url.value !== norm) url.value = norm;
      if (final) save(); else saveSoon();
      return true;
    }

    url.addEventListener('input', () => commit(false));
    url.addEventListener('change', () => commit(true));
    url.addEventListener('blur', () => commit(true));
    mode.addEventListener('change', () => {
      const b = find();
      if (!b) return;
      b.openMode = G.normalizeOpenMode(mode.value);
      save();
    });

    box.appendChild(url);
    box.appendChild(mode);
    box.appendChild(msg);
    return box;
  }

  function renderBindings() {
    const list = $('bindList');
    list.innerHTML = '';
    if (!S.bindings.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = '등록된 제스처가 없습니다. 아래에서 추가하세요.';
      list.appendChild(p);
      return;
    }
    S.bindings.forEach((b, idx) => {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = G.gestureToArrows(b.g);

      const code = document.createElement('code');
      code.textContent = b.g;

      const sel = document.createElement('select');
      populateActionSelect(sel);
      sel.value = b.action;
      sel.setAttribute('aria-label', '동작');
      sel.addEventListener('change', () => {
        const cur = S.bindings[idx];
        if (!cur) return;
        const next = sel.value;
        cur.action = next;
        if (next === 'open_url') cur.openMode = G.normalizeOpenMode(cur.openMode);
        save();
        renderBindings(); // open_url 이면 주소 입력칸을 바로 보여 준다
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.title = '삭제';
      del.textContent = '✕';
      del.addEventListener('click', () => {
        S.bindings.splice(idx, 1);
        save();
        renderBindings();
      });

      row.appendChild(badge);
      row.appendChild(code);
      row.appendChild(sel);
      row.appendChild(del);
      if (b.action === 'open_url') row.appendChild(makeOpenUrlControls(b.g));
      list.appendChild(row);
    });
  }

  // ---------------------------------------------------------------- capture pad
  const pad = $('padCanvas');
  let padCtx = null;
  let padDrawing = null;
  let padRec = null;
  let compose = '';

  function resizePad() {
    const rect = pad.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    pad.width = Math.round(rect.width * dpr);
    pad.height = Math.round(rect.height * dpr);
    padCtx = pad.getContext('2d');
    padCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    padCtx.lineCap = 'round';
    padCtx.lineJoin = 'round';
    padCtx.strokeStyle = S.trailColor || '#ff7a1a';
    padCtx.lineWidth = 4;
  }
  function padPoint(e) {
    const r = pad.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function updatePreview() {
    $('padArrows').textContent = compose ? G.gestureToArrows(compose) : '—';
    $('padCode').textContent = compose || '';
  }
  function setCompose(g) {
    compose = g;
    updatePreview();
  }

  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (padDrawing) return;
    try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (!padCtx) resizePad();
    const p = padPoint(e);
    padDrawing = { id: e.pointerId, x: p.x, y: p.y };
    padRec = new G.Recognizer({ minStroke: 24, maxStrokes: 3 });
    padRec.start(p.x, p.y);
    setCompose('');
    padCtx.clearRect(0, 0, pad.width, pad.height);
    padCtx.beginPath();
    padCtx.moveTo(p.x, p.y);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!padDrawing || e.pointerId !== padDrawing.id) return;
    e.preventDefault();
    const p = padPoint(e);
    padCtx.beginPath();
    padCtx.moveTo(padDrawing.x, padDrawing.y);
    padCtx.lineTo(p.x, p.y);
    padCtx.stroke();
    padDrawing.x = p.x;
    padDrawing.y = p.y;
    padRec.move(p.x, p.y, 1);
    const g = padRec.gesture;
    if (g) setCompose(g);
  });
  function endPadDraw(e, cancelled) {
    if (!padDrawing || e.pointerId !== padDrawing.id) return;
    padDrawing = null;
    if (padRec && !cancelled) {
      padRec.finish();
      if (padRec.overflow) {
        setCompose('');
        note('3획까지만 인식했습니다. 다시 그려 주세요.');
      } else if (padRec.gesture) {
        setCompose(padRec.gesture);
        note('');
      }
    }
  }
  pad.addEventListener('pointerup', (e) => endPadDraw(e, false));
  pad.addEventListener('pointercancel', (e) => endPadDraw(e, true));

  function note(text) {
    const el = $('addNote');
    el.textContent = text || '';
    el.hidden = !text;
  }

  document.querySelectorAll('.arrow-btn[data-dir]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = btn.getAttribute('data-dir');
      if (!d) return;
      if (compose.length >= 3) {
        note('제스처는 최대 3획까지입니다.');
        return;
      }
      const next = compose + d;
      // 같은 방향이 이어지면 의미가 없으므로 무시
      if (compose && compose[compose.length - 1] === d) return;
      setCompose(next);
      note('');
    });
  });
  $('btnClearCompose').addEventListener('click', () => {
    setCompose('');
    note('');
    if (padCtx) padCtx.clearRect(0, 0, pad.width, pad.height);
  });

  function syncNewActionUi() {
    const box = $('newOpenUrlBox');
    if (box) box.hidden = $('newAction').value !== 'open_url';
  }

  function addBinding() {
    if (!compose || !/^[UDLR]{1,3}$/.test(compose)) {
      note('먼저 패드에 제스처를 그리거나 방향 화살표를 눌러 제스처를 만드세요.');
      return;
    }
    const action = $('newAction').value;
    if (!G.ACTION_MAP[action]) return;
    let url = '';
    let openMode = G.DEFAULT_OPEN_MODE;
    if (action === 'open_url') {
      const raw = ($('newUrl').value || '').trim();
      if (!raw) {
        note('열 웹페이지 주소를 입력해 주세요. 예: m.youtube.com');
        try { $('newUrl').focus(); } catch (e) { /* ignore */ }
        return;
      }
      const norm = G.normalizeUrl(raw);
      if (!norm) {
        $('newUrl').classList.add('invalid');
        note('http:// 또는 https:// 주소만 열 수 있습니다. 예: m.youtube.com');
        try { $('newUrl').focus(); } catch (e) { /* ignore */ }
        return;
      }
      $('newUrl').classList.remove('invalid');
      url = norm;
      openMode = G.normalizeOpenMode($('newOpenMode').value);
    }
    const existing = S.bindings.find((b) => b.g === compose);
    if (existing) {
      existing.action = action;
      if (action === 'open_url') { existing.url = url; existing.openMode = openMode; }
      note('이미 있던 제스처 ' + G.gestureToArrows(compose) + ' → ' + G.bindingLabel(existing) + ' 로 바꿨습니다.');
    } else {
      const nb = { g: compose, action: action };
      if (action === 'open_url') { nb.url = url; nb.openMode = openMode; }
      S.bindings.push(nb);
      note('제스처 ' + G.gestureToArrows(compose) + ' → ' + G.bindingLabel(nb) + ' 추가됨');
    }
    save();
    renderBindings();
    if (action === 'open_url') $('newUrl').value = '';
    setCompose('');
    if (padCtx) padCtx.clearRect(0, 0, pad.width, pad.height);
  }
  $('btnAddBind').addEventListener('click', addBinding);

  $('btnResetBindings').addEventListener('click', () => {
    if (!confirm('제스처 매핑을 기본값으로 되돌릴까요?')) return;
    S.bindings = G.clone(G.DEFAULT_BINDINGS);
    save();
    renderBindings();
  });
  $('btnResetAll').addEventListener('click', () => {
    if (!confirm('모든 설정을 기본값으로 되돌릴까요?')) return;
    S = G.normalizeSettings(null);
    save();
    fillForm();
    renderBindings();
  });

  // ---------------------------------------------------------------- events
  function init() {
    populateActionSelect($('newAction'));
    $('newAction').value = 'tab_close';
    $('newOpenMode').value = G.DEFAULT_OPEN_MODE;
    syncNewActionUi();
    $('newAction').addEventListener('change', syncNewActionUi);

    chrome.storage.local.get(KEY, (r) => {
      S = G.normalizeSettings(r && r[KEY] !== undefined ? r[KEY] : null);
      fillForm();
      renderBindings();
      updatePreview();
      resizePad();
    });

    bindSwitch('enabled', 'enabled');
    bindSwitch('direct', 'direct');
    bindSwitch('fab', 'fab');
    bindSwitch('longPress', 'longPress');
    bindSwitch('edgeVertical', 'edgeVertical');
    bindSwitch('holdSkipLink', 'holdSkipLink');
    bindSwitch('showTrail', 'showTrail');
    bindSwitch('showHud', 'showHud');
    bindSwitch('vibrate', 'vibrate');

    $('longPressMs').addEventListener('input', (e) => {
      $('longPressMsOut').textContent = e.target.value;
      S.longPressMs = Number(e.target.value);
      saveSoon();
    });
    $('minDistance').addEventListener('input', (e) => {
      $('minDistanceOut').textContent = e.target.value;
      S.minDistance = Number(e.target.value);
      saveSoon();
    });
    $('trailWidth').addEventListener('input', (e) => {
      $('trailWidthOut').textContent = e.target.value;
      S.trailWidth = Number(e.target.value);
      saveSoon();
    });
    $('trailColor').addEventListener('input', (e) => {
      S.trailColor = e.target.value;
      saveSoon();
    });
    $('trailColor').addEventListener('change', () => save());
    $('linkOpenMode').addEventListener('change', (e) => {
      S.linkOpenMode = e.target.value;
      save();
    });
    $('excluded').addEventListener('input', (e) => {
      S.excludedDomains = e.target.value.split(/[\n,]+/);
      saveSoon();
    });
    $('excluded').addEventListener('change', () => {
      save();
      const clean = G.normalizeSettings(S).excludedDomains;
      S.excludedDomains = clean;
      $('excluded').value = clean.join('\n');
    });

    window.addEventListener('resize', () => {
      if (!padDrawing) resizePad();
    });
  }

  init();
})();
