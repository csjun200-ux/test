/*
 * 제스처 내비 (My Gesture) 공통 정의
 *   content / popup / options / background 가 함께 쓴다.
 *   - 기본 설정, 동작 목록, 방향 제스처 인식기, URL/설정 도우미
 */
(function (root) {
  'use strict';

  const VERSION = 1;
  const MAX_STROKES = 3;

  /** 방향 기호 → 화살표 */
  const ARROWS = { U: '↑', D: '↓', L: '←', R: '→' };

  /** 동작 목록 (where: 'bg' = background(service worker)에서 실행) */
  const ACTIONS = [
    { id: 'back', label: '뒤로 가기', group: '탐색' },
    { id: 'forward', label: '앞으로 가기', group: '탐색' },
    { id: 'reload', label: '새로고침', group: '탐색' },
    { id: 'scroll_top', label: '맨 위로', group: '스크롤' },
    { id: 'scroll_bottom', label: '맨 아래로', group: '스크롤' },
    { id: 'tab_close', label: '현재 탭 닫기', group: '탭', where: 'bg' },
    { id: 'tab_new', label: '새 탭 열기', group: '탭', where: 'bg' },
    { id: 'tab_reopen', label: '닫은 탭 다시 열기', group: '탭', where: 'bg' },
    { id: 'tab_next', label: '다음 탭', group: '탭', where: 'bg' },
    { id: 'tab_prev', label: '이전 탭', group: '탭', where: 'bg' },
    { id: 'media_toggle', label: '영상 재생/일시정지', group: '영상', where: 'bg' },
    { id: 'link_open', label: '링크 열기', group: '링크', where: 'bg' },
    { id: 'none', label: '동작 없음', group: '기타' }
  ];
  const ACTION_MAP = {};
  for (const a of ACTIONS) ACTION_MAP[a.id] = a;

  /**
   * 기본 제스처 매핑
   *   가로로 시작하는 제스처(L, R, LR, LU, LD, RL, RU, RD)는 길게 누르지 않고 바로 그어도 된다.
   *   세로로 시작하는 제스처(U, D, DU, UR)는 페이지 끝에서 바로 긋거나, 화면을 잠깐 길게 누른 뒤 그으면 된다.
   */
  const DEFAULT_BINDINGS = [
    { g: 'L', action: 'back' },
    { g: 'R', action: 'forward' },
    { g: 'U', action: 'scroll_top' },
    { g: 'D', action: 'scroll_bottom' },
    { g: 'LR', action: 'reload' },
    { g: 'RD', action: 'tab_close' },
    { g: 'LD', action: 'tab_reopen' },
    { g: 'DU', action: 'tab_new' },
    { g: 'RU', action: 'tab_next' },
    { g: 'LU', action: 'tab_prev' },
    { g: 'RL', action: 'media_toggle' },
    { g: 'UR', action: 'link_open' }
  ];

  const BOOL_DEFAULTS = {
    enabled: true,      // 전체 사용
    direct: true,       // 직접 그어서 제스처
    fab: false,         // 플로팅 버튼 표시
    longPress: true,    // 길게 눌러 시작 (세로 시작 제스처용)
    edgeVertical: true, // 페이지 끝에서 세로 바로 긋기
    holdSkipLink: false, // true = 링크·이미지 위에서는 길게 눌러 시작하지 않음(브라우저 메뉴 보존)
    showTrail: true,
    showHud: true,
    vibrate: true
  };

  const DEFAULTS = {
    version: VERSION,
    enabled: true,
    direct: true,
    fab: false,
    longPress: true,
    longPressMs: 300,
    edgeVertical: true,
    holdSkipLink: false,
    minDistance: 28,
    showTrail: true,
    trailColor: '#ff6a00',
    trailWidth: 5,
    showHud: true,
    vibrate: true,
    linkOpenMode: 'bg', // bg = 새 탭(백그라운드) / new = 새 탭(활성) / current = 현재 탭
    excludedDomains: [],
    siteOff: {},
    bindings: DEFAULT_BINDINGS
  };

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }
  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }
  function deepMerge(base, over) {
    if (!isPlainObject(base)) return over === undefined ? base : over;
    const out = {};
    for (const k of Object.keys(base)) out[k] = base[k];
    if (!isPlainObject(over)) return out;
    for (const k of Object.keys(over)) {
      const b = base[k];
      const o = over[k];
      if (isPlainObject(b) && isPlainObject(o)) out[k] = deepMerge(b, o);
      else if (o !== undefined) out[k] = o;
    }
    return out;
  }
  function clampNum(v, lo, hi, def) {
    const n = Number(v);
    if (!isFinite(n)) return def;
    return Math.min(hi, Math.max(lo, Math.round(n)));
  }

  /** 도메인 문자열 정리: 프로토콜·경로·와일드카드·www 제거 */
  function cleanDomain(v) {
    let s = String(v || '').trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/^\*\./, '');
    s = s.split(/[/?#:]/)[0];
    if (!/^[a-z0-9.-]+$/.test(s) || s.length > 120) return '';
    if (s.indexOf('.') === -1) return '';
    return s;
  }

  function normalizeSettings(stored) {
    const s = deepMerge(clone(DEFAULTS), stored || {});
    for (const k of Object.keys(BOOL_DEFAULTS)) {
      if (typeof s[k] !== 'boolean') s[k] = BOOL_DEFAULTS[k];
    }
    s.longPressMs = clampNum(s.longPressMs, 150, 1000, 300);
    s.minDistance = clampNum(s.minDistance, 14, 80, 28);
    s.trailWidth = clampNum(s.trailWidth, 2, 12, 5);
    if (typeof s.trailColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(s.trailColor)) s.trailColor = '#ff6a00';
    if (['bg', 'new', 'current'].indexOf(s.linkOpenMode) === -1) s.linkOpenMode = 'bg';
    if (!Array.isArray(s.bindings)) s.bindings = clone(DEFAULT_BINDINGS);
    const seen = {};
    s.bindings = s.bindings
      .filter((b) => b && typeof b.g === 'string' && /^[UDLR]{1,3}$/.test(b.g) && ACTION_MAP[b.action])
      .map((b) => ({ g: b.g, action: b.action }))
      .filter((b) => (seen[b.g] ? false : (seen[b.g] = true)));
    if (!Array.isArray(s.excludedDomains)) s.excludedDomains = [];
    s.excludedDomains = s.excludedDomains.map(cleanDomain).filter((d, i, arr) => d && arr.indexOf(d) === i);
    if (!isPlainObject(s.siteOff)) s.siteOff = {};
    const off = {};
    for (const k of Object.keys(s.siteOff)) {
      if (s.siteOff[k]) off[String(k).toLowerCase()] = true;
    }
    s.siteOff = off;
    s.version = VERSION;
    return s;
  }

  /** 제스처 문자열에 연결된 동작 찾기 */
  function findBinding(settings, g) {
    if (!g || !settings || !Array.isArray(settings.bindings)) return null;
    for (const b of settings.bindings) if (b.g === g) return b;
    return null;
  }
  function actionLabel(id) {
    const a = ACTION_MAP[id];
    return a ? a.label : id;
  }
  function gestureToArrows(g) {
    return String(g || '').split('').map((c) => ARROWS[c] || c).join('');
  }

  /** 열어도 되는 URL (http/https만) */
  function isSafeUrl(u) {
    try {
      const url = new URL(u);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }
  /** 닫은 탭 스택에 다시 넣어도 되는 URL */
  function isRestorableUrl(u) {
    return typeof u === 'string' && /^(https?|ftp|file):/i.test(u);
  }

  // ---------------------------------------------------------------- 방향 제스처 인식기
  /**
   * 4방향 스트로크 인식기 (U/D/L/R 최대 maxStrokes 획)
   *   - 첫 방향: 시작점에서 minStroke 이상 움직였을 때 가로/세로 중 큰 쪽으로 결정
   *   - 방향 전환: 지금 방향으로 계속 나아가는 동안에는 pivot(꺾일 후보 지점)을 손끝 따라 옮기고,
   *               손끝이 꺾여 pivot에서 새 방향으로 turnMin 이상 나아가면 그 방향을 확정한다
   *   - 손을 뗄 때: 마지막 짧은 획도 endMin 이상이면 살려 준다
   *   - scale: visualViewport.scale (확대 상태에서도 기준 거리가 화면 기준으로 같게)
   */
  const STEP = 5;
  class Recognizer {
    constructor(opts) {
      const o = opts || {};
      this.minStroke = o.minStroke || 28;
      this.maxStrokes = o.maxStrokes || MAX_STROKES;
      this.reset();
    }
    reset() {
      this.dirs = [];
      this.anchor = null;
      this.pivot = null;
      this.stepFrom = null;
      this.last = null;
      this.lastScale = 1;
      this.overflow = false;
      this.travel = 0;
    }
    get turnMin() {
      return Math.min(26, Math.max(11, this.minStroke * 0.6));
    }
    get endMin() {
      return Math.min(22, Math.max(8, this.minStroke * 0.5));
    }
    start(x, y) {
      this.reset();
      this.anchor = { x: x, y: y };
      this.pivot = { x: x, y: y };
      this.stepFrom = { x: x, y: y };
      this.last = { x: x, y: y };
    }
    static quantize(dx, dy) {
      return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'R' : 'L') : (dy >= 0 ? 'D' : 'U');
    }
    get current() {
      return this.dirs[this.dirs.length - 1] || '';
    }
    push(dir) {
      if (this.current === dir) return false;
      if (this.dirs.length >= this.maxStrokes) {
        this.overflow = true;
        return false;
      }
      this.dirs.push(dir);
      return true;
    }
    /** @returns {boolean} 방향열이 바뀌면 true */
    move(x, y, scale) {
      if (!this.anchor) return false;
      const s = scale || 1;
      this.lastScale = s;
      this.travel += Math.hypot(x - this.last.x, y - this.last.y) * s;
      this.last = { x: x, y: y };
      const cur = this.current;
      if (!cur) {
        const dx = (x - this.anchor.x) * s;
        const dy = (y - this.anchor.y) * s;
        if (Math.hypot(dx, dy) < this.minStroke) return false;
        this.pivot = { x: x, y: y };
        this.stepFrom = { x: x, y: y };
        return this.push(Recognizer.quantize(dx, dy));
      }
      const sx = (x - this.stepFrom.x) * s;
      const sy = (y - this.stepFrom.y) * s;
      if (Math.hypot(sx, sy) >= STEP) {
        if (Recognizer.quantize(sx, sy) === cur) this.pivot = { x: x, y: y };
        this.stepFrom = { x: x, y: y };
      }
      return this.tryTurn(x, y, s, this.turnMin);
    }
    tryTurn(x, y, s, min) {
      const cur = this.current;
      if (!cur || !this.pivot) return false;
      const dx = (x - this.pivot.x) * s;
      const dy = (y - this.pivot.y) * s;
      const dir = Recognizer.quantize(dx, dy);
      if (dir === cur) return false;
      const main = dir === 'L' || dir === 'R' ? Math.abs(dx) : Math.abs(dy);
      if (main < min) return false;
      this.pivot = { x: x, y: y };
      this.stepFrom = { x: x, y: y };
      return this.push(dir);
    }
    finish() {
      if (!this.last) return false;
      return this.tryTurn(this.last.x, this.last.y, this.lastScale || 1, this.endMin);
    }
    get gesture() {
      return this.overflow ? '' : this.dirs.join('');
    }
  }

  const api = {
    VERSION: VERSION,
    MAX_STROKES: MAX_STROKES,
    ARROWS: ARROWS,
    ACTIONS: ACTIONS,
    ACTION_MAP: ACTION_MAP,
    DEFAULT_BINDINGS: DEFAULT_BINDINGS,
    DEFAULTS: DEFAULTS,
    clone: clone,
    deepMerge: deepMerge,
    clampNum: clampNum,
    cleanDomain: cleanDomain,
    normalizeSettings: normalizeSettings,
    findBinding: findBinding,
    actionLabel: actionLabel,
    gestureToArrows: gestureToArrows,
    isSafeUrl: isSafeUrl,
    isRestorableUrl: isRestorableUrl,
    Recognizer: Recognizer
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MyGesture = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
