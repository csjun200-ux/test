/*
 * 제스처 내비 — content script
 *   - 직접 그어서 제스처(기본) / 선택형 플로팅 버튼 / 길게 눌러 시작
 *   - shadow DOM 궤적 캔버스 + 방향·동작 이름 HUD
 *   - 페이지 이동 계열은 이 스크립트에서, 탭·영상·링크·웹페이지 열기는 background 에서 실행
 */
(() => {
  'use strict';
  if (window.top !== window) return;
  const G = globalThis.MyGesture;
  if (!G) return;

  const TAKEOVER = 'mygesture:takeover';
  const KEY = 'settings';
  const SLOP = 12;          // 이만큼 움직여도 제스처가 아니면 스크롤에 맡김 (CSS px)
  const DECIDE = 5;         // 방향을 판정하기 시작하는 거리 (브라우저 스크롤 슬롭보다 작게)
  const DECIDE_MAX = 8;     // 대각선일 때 여기까지는 기다렸다가 결정
  const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
  const NO_DIRECT_TAG = /^(INPUT|TEXTAREA|SELECT|OPTION|CANVAS|EMBED|OBJECT)$/;
  const LINK_IMAGE_SEL = 'a[href], area[href], img, picture';

  const previous = window.__myGestureInstance;
  if (previous && previous.alive && previous.alive()) return;
  if (previous && previous.shutdown) {
    try { previous.shutdown(); } catch (e) { /* ignore */ }
  }
  document.dispatchEvent(new CustomEvent(TAKEOVER));

  let dead = false;
  let instance = null;

  function isAlive() {
    if (dead) return false;
    try { return !!(chrome && chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- settings
  let S = G.normalizeSettings(null);

  function siteKey() {
    return (location.hostname || '').toLowerCase();
  }
  function isExcluded() {
    const h = siteKey().replace(/^www\./, '');
    if (!h) return false;
    const list = S.excludedDomains || [];
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (d && (h === d || h.endsWith('.' + d))) return true;
    }
    return false;
  }
  function isSiteOff() {
    const h = siteKey();
    return !!(h && S.siteOff && S.siteOff[h]);
  }
  function isGestureActive() {
    if (!isAlive()) return false;
    if (!S.enabled) return false;
    if (isSiteOff() || isExcluded()) return false;
    return true;
  }
  function directActive() { return isGestureActive() && S.direct; }
  function fabActive() { return isGestureActive() && S.fab; }

  // ---------------------------------------------------------------- viewport
  function vp() {
    const v = window.visualViewport;
    if (v) return { x: v.offsetLeft, y: v.offsetTop, w: v.width, h: v.height, scale: v.scale || 1 };
    return { x: 0, y: 0, w: window.innerWidth || 360, h: window.innerHeight || 640, scale: 1 };
  }

  // ---------------------------------------------------------------- UI (shadow DOM)
  const HOST_TAG = 'mygesture-root';
  let rootEl = null;
  let shadow = null;
  const ui = {};

  const UI_CSS = `
    * { box-sizing: border-box; }
    canvas#mg-trail { position: fixed; left: 0; top: 0; display: none; pointer-events: none; }
    #mg-hud { position: fixed; display: none; pointer-events: none; transform: translateX(-50%);
      max-width: 78vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      background: rgba(22, 22, 28, .92); color: #fff; border-radius: 14px; padding: 7px 14px;
      text-align: center; letter-spacing: 0; box-shadow: 0 4px 16px rgba(0,0,0,.35);
      font: 600 15px/1.3 system-ui, -apple-system, "Noto Sans KR", sans-serif; }
    #mg-hud .arrows { display: block; font-size: 1.5em; line-height: 1.15; letter-spacing: .06em; color: #ffb347; }
    #mg-hud .label { display: block; font-size: .82em; opacity: .92; }
    #mg-hud.msg .arrows { display: none; }
    #mg-hud.msg .label { font-size: 1em; }
    #mg-fab { position: fixed; display: none; border-radius: 50%; align-items: center; justify-content: center;
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
      cursor: pointer; pointer-events: auto; background: rgba(30, 32, 40, .72);
      border: 2px solid rgba(255, 255, 255, .75); box-shadow: 0 3px 10px rgba(0, 0, 0, .35); }
    #mg-fab svg { width: 60%; height: 60%; pointer-events: none; }
    #mg-pad { position: fixed; inset: 0; display: none; pointer-events: auto; touch-action: none;
      background: rgba(10, 12, 20, .22); -webkit-tap-highlight-color: transparent; }
    #mg-pad .hint { position: fixed; left: 50%; transform: translateX(-50%); pointer-events: none; color: #fff;
      background: rgba(20, 20, 24, .78); border-radius: 999px; padding: 6px 14px; white-space: nowrap;
      font: 500 13px/1.4 system-ui, -apple-system, "Noto Sans KR", sans-serif; }
    @media print { #mg-trail, #mg-hud, #mg-fab, #mg-pad { display: none !important; } }
  `;

  const FAB_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M5 17 L5 7 L12 7"/><path d="M9.5 4.5 L12 7 L9.5 9.5"/><path d="M12 17 L19 17"/><path d="M16.5 14.5 L19 17 L16.5 19.5"/></svg>';

  function ensureUI() {
    if (dead) return;
    if (rootEl && rootEl.isConnected) return;
    if (!rootEl) {
      rootEl = document.createElement(HOST_TAG);
      rootEl.style.cssText = 'all: initial; position: fixed !important; left: 0 !important; top: 0 !important;'
        + ' width: 0 !important; height: 0 !important; z-index: 2147483647 !important; display: block !important;';
      shadow = rootEl.attachShadow({ mode: 'closed' });
      shadow.innerHTML = `<style>${UI_CSS}</style>`
        + '<canvas id="mg-trail"></canvas>'
        + '<div id="mg-pad"><div class="hint">화면에 제스처를 그려 주세요 (빈 곳을 탭하면 닫기)</div></div>'
        + '<div id="mg-hud"><span class="arrows"></span><span class="label"></span></div>'
        + `<div id="mg-fab" role="button" aria-label="제스처 버튼">${FAB_SVG}</div>`;
      ui.canvas = shadow.querySelector('#mg-trail');
      ui.hud = shadow.querySelector('#mg-hud');
      ui.hudArrows = shadow.querySelector('#mg-hud .arrows');
      ui.hudLabel = shadow.querySelector('#mg-hud .label');
      ui.fab = shadow.querySelector('#mg-fab');
      ui.pad = shadow.querySelector('#mg-pad');
      ui.padHint = shadow.querySelector('#mg-pad .hint');
      bindFab();
      bindPad();
    }
    (document.documentElement || document).appendChild(rootEl);
  }

  // ---------------------------------------------------------------- trail canvas
  let canvasW = 0;
  let canvasH = 0;
  let canvasRatio = 0;
  let canvasOffX = 0;
  let canvasOffY = 0;
  let trailLast = null;

  function prepareCanvas() {
    ensureUI();
    const c = ui.canvas;
    const v = vp();
    const w = Math.max(1, Math.round(v.w));
    const h = Math.max(1, Math.round(v.h));
    const dpr = window.devicePixelRatio || 1;
    const ratio = Math.min(2.5, Math.max(1, dpr));
    c.style.left = v.x + 'px';
    c.style.top = v.y + 'px';
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    if (canvasW !== w || canvasH !== h || canvasRatio !== ratio || canvasOffX !== v.x || canvasOffY !== v.y) {
      canvasW = w;
      canvasH = h;
      canvasRatio = ratio;
      canvasOffX = v.x;
      canvasOffY = v.y;
      c.width = Math.max(1, Math.round(w * ratio));
      c.height = Math.max(1, Math.round(h * ratio));
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = S.trailColor || '#ff6a00';
    ctx.lineWidth = Math.max(2, S.trailWidth || 5) / (v.scale || 1);
    ctx.globalAlpha = 0.9;
    c.style.display = 'block';
    return ctx;
  }

  function trailStart(x, y) {
    if (!S.showTrail) return;
    const ctx = prepareCanvas();
    const v = vp();
    const s = v.scale || 1;
    const lx = x - canvasOffX;
    const ly = y - canvasOffY;
    trailLast = { x: lx, y: ly };
    ctx.beginPath();
    ctx.arc(lx, ly, 14 / s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(lx, ly);
  }
  function trailMove(x, y) {
    if (!S.showTrail || !trailLast) return;
    const ctx = ui.canvas && ui.canvas.getContext('2d');
    if (!ctx) return;
    const lx = x - canvasOffX;
    const ly = y - canvasOffY;
    ctx.beginPath();
    ctx.moveTo(trailLast.x, trailLast.y);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    trailLast = { x: lx, y: ly };
  }
  function trailEnd() {
    trailLast = null;
    if (!ui.canvas) return;
    const ctx = ui.canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ui.canvas.width, ui.canvas.height);
    }
    ui.canvas.style.display = 'none';
  }

  // ---------------------------------------------------------------- HUD
  let hudTimer = 0;

  function hudPlace() {
    const v = vp();
    const s = v.scale || 1;
    ui.hud.style.left = (v.x + v.w / 2) + 'px';
    ui.hud.style.top = (v.y + 46 / s) + 'px';
    ui.hud.style.fontSize = (15 / s) + 'px';
  }
  function hudGesture(g) {
    if (!S.showHud) return;
    ensureUI();
    clearTimeout(hudTimer);
    hudPlace();
    const b = G.findBinding(S, g);
    ui.hud.classList.remove('msg');
    ui.hudArrows.textContent = G.gestureToArrows(g) || '·';
    ui.hudLabel.textContent = g ? (b ? G.bindingLabel(b) : '할당 없음') : '방향을 그으세요';
    ui.hud.style.display = 'block';
  }
  function hudMessage(text, ms) {
    if (!S.showHud) return;
    ensureUI();
    clearTimeout(hudTimer);
    hudPlace();
    ui.hud.classList.add('msg');
    ui.hudLabel.textContent = text;
    ui.hud.style.display = 'block';
    hudTimer = setTimeout(hudHide, ms || 1200);
  }
  function hudHide() {
    clearTimeout(hudTimer);
    if (ui.hud) ui.hud.style.display = 'none';
  }

  // ---------------------------------------------------------------- sound / vibrate
  function canVibrate() {
    if (!navigator.vibrate) return false;
    const ua = navigator.userActivation;
    return !ua || ua.hasBeenActive;
  }
  function buzz(ms) {
    if (!S.vibrate || !canVibrate()) return;
    try { navigator.vibrate(ms || 10); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- gesture session
  const rec = new G.Recognizer({ minStroke: 28, maxStrokes: G.MAX_STROKES });
  let session = null;

  function startSession(source, x, y, link) {
    ensureUI();
    rec.minStroke = G.clampNum(S.minDistance, 14, 80, 28);
    rec.maxStrokes = G.MAX_STROKES;
    rec.start(x, y);
    session = { source: source, moved: false, link: link || null };
    trailStart(x, y);
    if (source === 'hold' || source === 'fab' || source === 'pad') hudGesture('');
  }
  function moveSession(x, y) {
    if (!session) return;
    const s = vp().scale || 1;
    const changed = rec.move(x, y, s);
    if (rec.travel > 6) session.moved = true;
    trailMove(x, y);
    if (changed) {
      hudGesture(rec.gesture);
      buzz(8);
    }
  }
  function endSession(execute) {
    if (!session) return;
    const sess = session;
    session = null;
    if (execute) rec.finish();
    const overflow = rec.overflow;
    const g = rec.gesture;
    trailEnd();
    if (!execute) {
      hudHide();
      return;
    }
    if (overflow) {
      hudMessage('제스처가 너무 길어요 (최대 3획)', 1300);
      return;
    }
    if (!g) {
      hudHide();
      return;
    }
    const b = G.findBinding(S, g);
    if (!b) {
      hudMessage('할당된 동작이 없어요', 1200);
      return;
    }
    if (b.action === 'none') {
      hudHide();
      return;
    }
    runAction(b, sess);
  }

  // ---------------------------------------------------------------- actions
  function sendToBg(payload) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (res) => {
        if (done) return;
        done = true;
        resolve(res || { ok: false, msg: '응답이 없습니다' });
      };
      try {
        chrome.runtime.sendMessage(Object.assign({ t: 'act' }, payload), (res) => {
          let err = null;
          try { err = chrome.runtime.lastError; } catch (e) { err = e; }
          if (err) {
            finish({ ok: false, msg: '확장 기능과 통신할 수 없습니다. 페이지를 새로고침해 주세요.' });
            return;
          }
          finish(res);
        });
      } catch (e) {
        finish({ ok: false, msg: '확장 기능과 통신할 수 없습니다. 페이지를 새로고침해 주세요.' });
      }
      setTimeout(() => finish({ ok: false, msg: '응답이 없습니다' }), 4000);
    });
  }

  function pageScroller() {
    return document.scrollingElement || document.documentElement;
  }
  function scrollToTop() {
    const sc = pageScroller();
    try { sc.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { sc.scrollTop = 0; }
  }
  function scrollToBottom() {
    const sc = pageScroller();
    try { sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' }); } catch (e) { sc.scrollTop = sc.scrollHeight; }
  }

  function runAction(b, sess) {
    const action = b.action;
    const link = sess ? sess.link : null;
    switch (action) {
      case 'back':
        hudMessage(G.actionLabel(action), 700);
        try { history.back(); } catch (e) { /* ignore */ }
        return;
      case 'forward':
        hudMessage(G.actionLabel(action), 700);
        try { history.forward(); } catch (e) { /* ignore */ }
        return;
      case 'reload':
        hudMessage(G.actionLabel(action), 600);
        try { location.reload(); } catch (e) { /* ignore */ }
        return;
      case 'scroll_top':
        hudMessage(G.actionLabel(action), 700);
        scrollToTop();
        return;
      case 'scroll_bottom':
        hudMessage(G.actionLabel(action), 700);
        scrollToBottom();
        return;
      case 'link_open': {
        if (!link) {
          hudMessage('링크 위에서 그어 주세요', 1400);
          return;
        }
        const mode = S.linkOpenMode || 'bg';
        if (mode === 'current') {
          hudMessage('현재 탭에서 열기', 600);
          location.href = link;
          return;
        }
        hudMessage(G.actionLabel(action), 700);
        sendToBg({ action: 'link_open', url: link, mode: mode }).then((res) => {
          if (res && res.msg) hudMessage(res.msg, 1400);
        });
        return;
      }
      case 'open_url': {
        const url = G.normalizeUrl(b.url);
        if (!url) {
          hudMessage('웹페이지 주소를 설정에서 지정해 주세요', 1600);
          return;
        }
        const label = G.urlLabel(url);
        const openMode = G.normalizeOpenMode(b.openMode);
        if (openMode === 'current') {
          hudMessage(label, 600);
          try { location.href = url; } catch (e) { /* ignore */ }
          return;
        }
        hudMessage(label, 800);
        sendToBg({ action: 'open_url', url: url, openMode: openMode }).then((res) => {
          if (!res) return;
          if (!res.ok) hudMessage(res.msg || '실행하지 못했습니다', 1600);
          else if (res.msg) hudMessage(res.msg, 1300);
        });
        return;
      }
      default:
        // 탭·영상 계열은 background 에서 실행
        hudMessage(G.bindingLabel(b) || G.actionLabel(action), 800);
        sendToBg({ action: action }).then((res) => {
          if (!res) return;
          if (!res.ok) {
            hudMessage(res.msg || '실행하지 못했습니다', 1600);
          } else if (res.msg) {
            hudMessage(res.msg, 1300);
          }
        });
    }
  }

  // ---------------------------------------------------------------- target helpers
  function linkFromTarget(el) {
    if (!el || el.nodeType !== 1) return null;
    try {
      const a = el.closest ? el.closest('a[href], area[href]') : null;
      if (!a) return null;
      let href = a.href;
      if (href && typeof href === 'object') {
        try { href = new URL(href.baseVal, location.href).href; } catch (e) { href = ''; }
      }
      if (!G.isSafeUrl(href)) return null;
      return href;
    } catch (e) {
      return null;
    }
  }
  function linkFromPoint(x, y) {
    try {
      if (!document.elementsFromPoint) return null;
      const list = document.elementsFromPoint(x, y) || [];
      for (const el of list) {
        if (el === rootEl || (rootEl && rootEl.contains(el))) continue;
        return linkFromTarget(el);
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    try { return !!(el.closest && el.closest(EDITABLE)); } catch (e) { return false; }
  }
  function isInsideLinkOrImage(el) {
    if (!el || el.nodeType !== 1) return false;
    try { return !!(el.closest && el.closest(LINK_IMAGE_SEL)); } catch (e) { return false; }
  }

  /** 가로로 바로 긋기를 막아야 하는 곳인가 (가로 스크롤 요소·슬라이더·캐러셀·입력 등) */
  function blockedHorizontal(startEl) {
    try {
      const doc = document.documentElement;
      if (doc && doc.scrollWidth > doc.clientWidth + 4) {
        const body = document.body;
        const cs = body ? getComputedStyle(body) : null;
        if (!cs || (cs.overflowX !== 'hidden' && cs.overflowX !== 'clip')) return true;
      }
    } catch (e) { /* ignore */ }
    let el = startEl;
    let depth = 0;
    while (el && el.nodeType === 1 && el !== document.documentElement && depth < 30) {
      depth++;
      if (NO_DIRECT_TAG.test(el.tagName) || el.isContentEditable) return true;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { cs = null; }
      if (cs) {
        const ta = cs.touchAction;
        if (ta && ta !== 'auto' && ta !== 'manipulation') {
          if (ta === 'none' || ta.indexOf('pan-') !== -1) return true;
        }
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) return true;
      }
      if (el.draggable === true && el.tagName !== 'A' && el.tagName !== 'IMG') return true;
      if (el === document.body) break;
      el = el.parentElement;
    }
    return false;
  }

  /** 세로로 바로 긋기를 막아야 하는 곳인가 */
  function blockedVertical(startEl) {
    let el = startEl;
    let depth = 0;
    while (el && el.nodeType === 1 && el !== document.documentElement && depth < 30) {
      depth++;
      if (NO_DIRECT_TAG.test(el.tagName) || el.isContentEditable) return true;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { cs = null; }
      if (cs) {
        const ta = cs.touchAction;
        if (ta && ta !== 'auto' && ta !== 'manipulation') {
          if (ta === 'none' || ta.indexOf('pan-x') !== -1 || ta.indexOf('pan-left') !== -1 || ta.indexOf('pan-right') !== -1) return true;
        }
      }
      if (el === document.body) break;
      el = el.parentElement;
    }
    return false;
  }

  /** 세로 스크롤을 담당하는 가장 가까운 요소 */
  function verticalScroller(startEl) {
    let el = startEl;
    let depth = 0;
    while (el && el.nodeType === 1 && el !== document.documentElement && depth < 30) {
      depth++;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { cs = null; }
      if (cs && (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2) return el;
      if (el === document.body) break;
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }
  /**
   * 손가락 방향(dir)으로 그었을 때 스크롤이 더 안 되는 끝인지
   *   dir > 0: 손가락이 아래로 → 내용이 위로 스크롤 → 맨 위(scrollTop 0)에서만 허용
   *   dir < 0: 손가락이 위로 → 내용이 아래로 스크롤 → 맨 아래에서만 허용
   */
  function atVerticalEdge(dir, startEl) {
    try {
      const c = verticalScroller(startEl);
      if (!c) return true;
      const max = c.scrollHeight - c.clientHeight;
      if (max <= 4) return true;
      if (dir > 0) return c.scrollTop <= 1;
      return c.scrollTop >= max - 1;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- touch handling
  let touch = null; // 현재 추적 중인 터치
  let holdTimer = 0;

  function inOurUI(e) {
    if (!rootEl) return false;
    try {
      if (e.composedPath) return e.composedPath().indexOf(rootEl) !== -1;
      return e.target === rootEl;
    } catch (err) {
      return false;
    }
  }
  function findTouch(list) {
    if (!touch || !list) return null;
    for (let i = 0; i < list.length; i++) if (list[i].identifier === touch.id) return list[i];
    return null;
  }

  function onTouchStart(e) {
    if (window.__myGestureInstance !== instance) return;
    if (!isAlive()) { shutdown(); return; }
    if (!isGestureActive()) return;
    if (e.touches.length !== 1) { cancelTouch(); return; }
    if (inOurUI(e)) return;
    if (session) return;
    clearTimeout(holdTimer);

    const t = e.touches[0];
    const path = e.composedPath ? e.composedPath() : null;
    const startEl = (path && path[0] && path[0].nodeType === 1) ? path[0] : e.target;

    touch = {
      id: t.identifier,
      x: t.clientX,
      y: t.clientY,
      lx: t.clientX,
      ly: t.clientY,
      startEl: startEl,
      link: linkFromTarget(startEl),
      editable: isEditableTarget(startEl),
      holdable: false,
      decided: false,
      ignore: false
    };

    if (touch.editable) {
      touch.ignore = true;
      return;
    }

    if (S.longPress && !(S.holdSkipLink && isInsideLinkOrImage(startEl))) {
      touch.holdable = true;
      holdTimer = setTimeout(onHoldTimer, G.clampNum(S.longPressMs, 150, 1000, 300));
    }
  }

  function onHoldTimer() {
    if (!touch || session || touch.ignore) return;
    touch.holdable = false;
    touch.decided = true;
    startSession('hold', touch.lx, touch.ly, touch.link);
    buzz(14);
  }

  function onTouchMove(e) {
    if (window.__myGestureInstance !== instance) return;
    if (!touch) return;
    if (e.touches.length > 1) { cancelTouch(); return; }
    const t = findTouch(e.changedTouches);
    if (!t) return;
    touch.lx = t.clientX;
    touch.ly = t.clientY;

    if (session) {
      if (e.cancelable) e.preventDefault();
      moveSession(t.clientX, t.clientY);
      return;
    }
    if (touch.ignore) return;

    const v = vp();
    const s = v.scale || 1;
    const dx = (t.clientX - touch.x) * s;
    const dy = (t.clientY - touch.y) * s;
    const dist = Math.hypot(dx, dy);

    // 움직이기 시작하면 길게 누르기는 취소
    if (touch.holdable && dist > 6) {
      touch.holdable = false;
      clearTimeout(holdTimer);
    }

    if (!directActive() || touch.decided) {
      if (dist > SLOP) touch.ignore = true; // 스크롤에 맡김
      return;
    }
    if (dist < DECIDE) return;

    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    let horiz;
    if (ax >= ay * 1.15) horiz = true;
    else if (ay >= ax * 1.15) horiz = false;
    else {
      if (dist < DECIDE_MAX) return; // 대각선은 조금 더 지켜봄
      horiz = ax >= ay;
    }
    touch.decided = true;

    if (horiz) {
      if (blockedHorizontal(touch.startEl)) {
        touch.ignore = true;
        return;
      }
    } else {
      if (!S.edgeVertical) { touch.ignore = true; return; }
      if (!atVerticalEdge(dy > 0 ? 1 : -1, touch.startEl) || blockedVertical(touch.startEl)) {
        touch.ignore = true;
        return;
      }
    }
    // 여기서부터 이 터치는 제스처로 가져간다 (스크롤 방지)
    if (e.cancelable) e.preventDefault();
    startSession('direct', touch.x, touch.y, touch.link);
    moveSession(t.clientX, t.clientY);
  }

  function onTouchEnd(e) {
    if (window.__myGestureInstance !== instance) return;
    if (!touch) return;
    const t = findTouch(e.changedTouches);
    if (!t) return;
    clearTimeout(holdTimer);
    const hadSession = !!session;
    touch = null;
    if (!hadSession) return;
    if (e.cancelable) e.preventDefault();
    suppressNextClick();
    endSession(true);
  }

  function onTouchCancel() {
    clearTimeout(holdTimer);
    touch = null;
    if (session && (session.source === 'direct' || session.source === 'hold')) endSession(false);
  }

  function cancelTouch() {
    clearTimeout(holdTimer);
    const had = !!touch;
    touch = null;
    if (had && session && (session.source === 'direct' || session.source === 'hold')) endSession(false);
  }

  // 제스처 직후의 phantom click 방지
  let clickSuppressUntil = 0;
  function suppressNextClick() {
    clickSuppressUntil = Date.now() + 500;
  }
  function onClickCapture(e) {
    if (window.__myGestureInstance !== instance) return;
    if (Date.now() < clickSuppressUntil) {
      clickSuppressUntil = 0;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
  }
  function onContextMenu(e) {
    if (window.__myGestureInstance !== instance) return;
    if (session) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function onSelectStart(e) {
    if (window.__myGestureInstance !== instance) return;
    if (session && session.moved) e.preventDefault();
  }

  window.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  window.addEventListener('touchend', onTouchEnd, { capture: true, passive: false });
  window.addEventListener('touchcancel', onTouchCancel, { capture: true, passive: true });
  window.addEventListener('contextmenu', onContextMenu, { capture: true });
  window.addEventListener('selectstart', onSelectStart, { capture: true });
  window.addEventListener('click', onClickCapture, { capture: true });

  // ---------------------------------------------------------------- floating button
  let padOpen = false;
  let fabState = null;
  let padPointer = null;

  function placeFab() {
    if (!ui.fab) return;
    if (!fabActive() || padOpen) {
      ui.fab.style.display = 'none';
      return;
    }
    const v = vp();
    const sc = v.scale || 1;
    const size = 48 / sc;
    const right = 14 / sc;
    const bottom = 132 / sc;
    ui.fab.style.display = 'flex';
    ui.fab.style.width = size + 'px';
    ui.fab.style.height = size + 'px';
    ui.fab.style.left = (v.x + v.w - right - size) + 'px';
    ui.fab.style.top = (v.y + v.h - bottom - size) + 'px';
  }

  function bindFab() {
    const fab = ui.fab;
    fab.addEventListener('pointerdown', (e) => {
      if (fabState) return;
      e.preventDefault();
      e.stopPropagation();
      try { fab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      fabState = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: 'press' };
    });
    fab.addEventListener('pointermove', (e) => {
      if (!fabState || e.pointerId !== fabState.id) return;
      e.preventDefault();
      if (fabState.mode === 'press') {
        if (Math.hypot(e.clientX - fabState.x, e.clientY - fabState.y) > 8) {
          fabState.mode = 'gesture';
          startSession('fab', fabState.x, fabState.y, linkFromPoint(fabState.x, fabState.y));
          moveSession(e.clientX, e.clientY);
        }
      } else if (fabState.mode === 'gesture') {
        moveSession(e.clientX, e.clientY);
      }
    });
    fab.addEventListener('pointerup', (e) => {
      if (!fabState || e.pointerId !== fabState.id) return;
      const st = fabState;
      fabState = null;
      if (st.mode === 'gesture') endSession(true);
      else if (st.mode === 'press') openPad();
    });
    fab.addEventListener('pointercancel', (e) => {
      if (!fabState || e.pointerId !== fabState.id) return;
      const st = fabState;
      fabState = null;
      if (st.mode === 'gesture') endSession(false);
    });
    fab.addEventListener('contextmenu', (e) => e.preventDefault());
    fab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
  }

  function openPad() {
    ensureUI();
    padOpen = true;
    const v = vp();
    const s = v.scale || 1;
    ui.padHint.style.left = (v.x + v.w / 2) + 'px';
    ui.padHint.style.top = (v.y + v.h - 96 / s) + 'px';
    ui.padHint.style.fontSize = (13 / s) + 'px';
    ui.pad.style.display = 'block';
    placeFab();
  }
  function closePad() {
    padOpen = false;
    padPointer = null;
    if (ui.pad) ui.pad.style.display = 'none';
    placeFab();
  }
  function bindPad() {
    const pad = ui.pad;
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (padPointer !== null) return;
      padPointer = e.pointerId;
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      startSession('pad', e.clientX, e.clientY, linkFromPoint(e.clientX, e.clientY));
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== padPointer) return;
      e.preventDefault();
      moveSession(e.clientX, e.clientY);
    });
    const finish = (e, cancelled) => {
      if (e.pointerId !== padPointer) return;
      padPointer = null;
      const moved = !!(session && session.moved);
      closePad();
      if (cancelled || !moved) endSession(false);
      else endSession(true);
    };
    pad.addEventListener('pointerup', (e) => finish(e, false));
    pad.addEventListener('pointercancel', (e) => finish(e, true));
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  let vpRaf = 0;
  function onViewport() {
    if (vpRaf) return;
    vpRaf = requestAnimationFrame(() => {
      vpRaf = 0;
      placeFab();
    });
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewport);
    window.visualViewport.addEventListener('scroll', onViewport);
  }
  window.addEventListener('resize', onViewport);
  window.addEventListener('orientationchange', onViewport);

  // ---------------------------------------------------------------- lifecycle
  function applySettings() {
    if (!isAlive()) { shutdown(); return; }
    if (!isGestureActive()) {
      cancelTouch();
      if (session) endSession(false);
      closePad();
      hudHide();
      if (ui.fab) ui.fab.style.display = 'none';
      if (ui.canvas) ui.canvas.style.display = 'none';
      return;
    }
    if (fabActive()) {
      ensureUI();
      placeFab();
    } else if (ui.fab) {
      ui.fab.style.display = 'none';
    }
  }

  function onStorageChanged(changes, area) {
    if (area !== 'local' || !changes || !changes[KEY]) return;
    S = G.normalizeSettings(changes[KEY].newValue);
    applySettings();
  }
  try { chrome.storage.onChanged.addListener(onStorageChanged); } catch (e) { /* ignore */ }

  function onTakeover() {
    shutdown();
  }
  document.addEventListener(TAKEOVER, onTakeover);

  // SPA 에서 우리 UI 가 지워지면 다시 붙임
  function onRootMutations() {
    if (!isGestureActive()) return;
    if (rootEl && !rootEl.isConnected && (S.direct || S.fab)) {
      ensureUI();
      if (fabActive()) placeFab();
    }
  }
  let keepAlive = null;
  try {
    keepAlive = new MutationObserver(onRootMutations);
    keepAlive.observe(document.documentElement, { childList: true });
  } catch (e) { /* ignore */ }

  function shutdown() {
    if (dead) return;
    dead = true;
    try { clearTimeout(holdTimer); clearTimeout(hudTimer); } catch (e) { /* ignore */ }
    try {
      window.removeEventListener('touchstart', onTouchStart, true);
      window.removeEventListener('touchmove', onTouchMove, true);
      window.removeEventListener('touchend', onTouchEnd, true);
      window.removeEventListener('touchcancel', onTouchCancel, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('selectstart', onSelectStart, true);
      window.removeEventListener('click', onClickCapture, true);
      document.removeEventListener(TAKEOVER, onTakeover);
      try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (e) { /* ignore */ }
      if (keepAlive) keepAlive.disconnect();
    } catch (e) { /* ignore */ }
    try { if (rootEl) rootEl.remove(); } catch (e) { /* ignore */ }
    if (window.__myGestureInstance === instance) window.__myGestureInstance = null;
  }

  instance = { alive: isAlive, shutdown: shutdown };
  window.__myGestureInstance = instance;

  // 설정 불러오기 (document_idle 에서 시작하므로 보통 즉시 끝남)
  try {
    chrome.storage.local.get(KEY, (r) => {
      let err = null;
      try { err = chrome.runtime.lastError; } catch (e) { err = e; }
      if (err) return;
      if (r && r[KEY] !== undefined) S = G.normalizeSettings(r[KEY]);
      else S = G.normalizeSettings(null);
      applySettings();
    });
  } catch (e) { /* ignore */ }
})();
