/*
 * 제스처 내비 — background (service worker)
 *   - 탭 동작: 닫기 / 새 탭 / 닫은 탭 다시 열기 / 다음·이전 탭 / 링크 열기 / 특정 웹페이지 열기(open_url)
 *   - 영상 재생·일시정지 (이전 v1.1.0 확장의 토글 로직: 음소거 해제 우선) — 제스처와 팝업 버튼 모두 여기로 온다
 *   - 닫은 탭 스택은 chrome.sessions API 없이 storage.local 에 직접 기록 (Android Vivaldi 호환)
 */
importScripts('shared.js');

const G = globalThis.MyGesture;
const KEY = 'settings';
const CLOSED_KEY = 'closedTabs';
const CLOSED_MAX = 25;
const TABMAP_KEY = 'tabMap';

// chrome.storage.session 은 SW 가 잠들었다 깨어도 유지된다 (브라우저를 끄면 비워짐)
let sessionArea = null;
try { sessionArea = chrome.storage.session || null; } catch (e) { sessionArea = null; }

// ---------------------------------------------------------------- 닫은 탭 스택
let stackLock = Promise.resolve();
function withLock(fn) {
  const p = stackLock.then(fn, fn);
  stackLock = p.then(() => {}, () => {});
  return p;
}
async function readClosed() {
  try {
    const r = await chrome.storage.local.get(CLOSED_KEY);
    return Array.isArray(r[CLOSED_KEY]) ? r[CLOSED_KEY] : [];
  } catch (e) {
    return [];
  }
}
function pushClosed(info) {
  return withLock(async () => {
    if (!G.isRestorableUrl(info && info.url)) return;
    const stack = await readClosed();
    const last = stack[stack.length - 1];
    if (last && last.url === info.url && Date.now() - (last.ts || 0) < 3000) return; // 중복 방지
    stack.push({ url: info.url, title: String(info.title || '').slice(0, 200), ts: Date.now() });
    while (stack.length > CLOSED_MAX) stack.shift();
    try { await chrome.storage.local.set({ [CLOSED_KEY]: stack }); } catch (e) { /* ignore */ }
  });
}
function popClosed() {
  return withLock(async () => {
    const stack = await readClosed();
    const item = stack.pop() || null;
    try { await chrome.storage.local.set({ [CLOSED_KEY]: stack }); } catch (e) { /* ignore */ }
    return item;
  });
}

// ---------------------------------------------------------------- 탭 정보 맵 (UI 로 닫힌 탭도 기억)
const tabMap = {};
let hydrated = null;
function persistTabMap() {
  if (!sessionArea) return;
  try { sessionArea.set({ [TABMAP_KEY]: tabMap }).catch(() => {}); } catch (e) { /* ignore */ }
}
function hydrateTabMap() {
  if (!hydrated) {
    hydrated = (async () => {
      try {
        if (sessionArea) {
          const r = await sessionArea.get(TABMAP_KEY);
          const saved = r && r[TABMAP_KEY];
          if (saved && typeof saved === 'object') {
            for (const k of Object.keys(saved)) if (!tabMap[k]) tabMap[k] = saved[k];
          }
        }
      } catch (e) { /* ignore */ }
      try {
        const tabs = await chrome.tabs.query({});
        for (const t of tabs) {
          if (t && t.id != null) tabMap[t.id] = { url: t.url || '', title: t.title || '' };
        }
      } catch (e) { /* ignore */ }
    })();
  }
  return hydrated;
}

const selfClosed = new Set();

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo) return;
  if (!('url' in changeInfo) && !('title' in changeInfo)) return;
  const prev = tabMap[tabId] || {};
  tabMap[tabId] = {
    url: (tab && tab.url) || prev.url || '',
    title: (tab && tab.title) || prev.title || ''
  };
  persistTabMap();
});
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab || tab.id == null) return;
  tabMap[tab.id] = { url: tab.url || '', title: tab.title || '' };
  persistTabMap();
});
chrome.tabs.onRemoved.addListener((tabId) => {
  if (selfClosed.has(tabId)) {
    selfClosed.delete(tabId);
    delete tabMap[tabId];
    persistTabMap();
    return;
  }
  hydrateTabMap().then(() => {
    const info = tabMap[tabId];
    delete tabMap[tabId];
    persistTabMap();
    if (info && info.url) pushClosed(info);
  }).catch(() => {});
});

// ---------------------------------------------------------------- 영상 재생/일시정지
/*
 * 탭 안의 <video>/<audio> 를 음소거 해제 → 일시정지 → 재생 순으로 제어한다.
 * (이전에 만든 "현재 탭 재생/일시정지" v1.1.0 과 같은 함수 — MAIN world 에서 실행되어
 *  YouTube 내부 플레이어(movie_player.unMute) 상태까지 맞춘다.)
 */
function toggleMediaInFrame() {
  const media = [];
  const seen = new Set();

  function collectMedia(root) {
    if (!root || !root.querySelectorAll) return;
    const nodes = root.querySelectorAll('video, audio');
    for (const el of nodes) {
      if (!seen.has(el)) {
        seen.add(el);
        media.push(el);
      }
    }
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) collectMedia(el.shadowRoot);
    }
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function findUnmuteButton() {
    const patterns = [
      /음소거\s*해제/,
      /음소거를\s*해제/,
      /탭하여\s*음소거/,
      /\bunmute\b/i,
      /tap\s*to\s*unmute/i,
      /ミュート解除/,
      /ミュートを解除/
    ];
    const results = [];
    const seenEl = new Set();
    function scan(root) {
      if (!root || !root.querySelectorAll) return;
      const direct = root.querySelectorAll('.ytp-unmute, .ytp-unmute-inner, button, [role="button"], div, span');
      for (const el of direct) {
        if (seenEl.has(el)) continue;
        seenEl.add(el);
        if (el.classList && (el.classList.contains('ytp-unmute') || el.classList.contains('ytp-unmute-inner'))) {
          if (isVisible(el)) results.push(el);
          continue;
        }
        const label = (el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'))) || '';
        const text = (el.children && el.children.length === 0 ? (el.textContent || '') : '').trim();
        const combined = `${label} ${text}`.trim();
        if (!combined || combined.length > 60) continue;
        if (patterns.some((re) => re.test(combined)) && isVisible(el)) results.push(el);
      }
      const all = root.querySelectorAll('*');
      for (const el of all) {
        if (el.shadowRoot) scan(el.shadowRoot);
      }
    }
    scan(document);
    return results;
  }

  function tryUnmuteElement(el) {
    try {
      el.muted = false;
      if (el.volume === 0) el.volume = 1;
    } catch (_) {}
  }
  function tryClickUnmuteButtons() {
    const btns = findUnmuteButton();
    let clicked = false;
    for (const btn of btns) {
      try { btn.click(); clicked = true; } catch (_) {}
    }
    return clicked;
  }
  function tryYouTubePlayerUnmute() {
    try {
      const player = document.getElementById('movie_player');
      if (player) {
        let did = false;
        if (typeof player.isMuted === 'function' && player.isMuted()) {
          if (typeof player.unMute === 'function') { player.unMute(); did = true; }
          if (typeof player.setVolume === 'function') {
            try {
              const v = typeof player.getVolume === 'function' ? player.getVolume() : 100;
              if (!v || v <= 0) player.setVolume(100);
            } catch (_) {
              player.setVolume(100);
            }
          }
        }
        return did;
      }
    } catch (_) {}
    return false;
  }

  collectMedia(document);
  const unmuteBtns = findUnmuteButton();

  if (media.length === 0) {
    if (unmuteBtns.length > 0) {
      tryClickUnmuteButtons();
      return { found: true, action: 'unmuted_button_only' };
    }
    return { found: false };
  }

  const playing = media.filter((el) => !el.paused && !el.ended);
  if (playing.length > 0) {
    const hasMuted = playing.some((el) => el.muted || el.volume === 0);
    const ytMuted = tryYouTubePlayerUnmute();
    if (hasMuted || unmuteBtns.length > 0 || ytMuted) {
      tryClickUnmuteButtons();
      for (const el of playing) tryUnmuteElement(el);
      return { found: true, action: 'unmuted', count: playing.length };
    }
    for (const el of playing) el.pause();
    return { found: true, action: 'paused', count: playing.length };
  }

  function score(el) {
    const rect = el.getBoundingClientRect();
    const area = Math.max(0, rect.width) * Math.max(0, rect.height);
    const isVideo = el.tagName === 'VIDEO' ? 1 : 0;
    const hasSrc = (el.currentSrc || el.src || el.readyState > 0) ? 1 : 0;
    const inView = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 ? 1 : 0;
    return [isVideo, hasSrc, inView, area];
  }
  media.sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) {
      if (sb[i] !== sa[i]) return sb[i] - sa[i];
    }
    return 0;
  });

  const target = media[0];
  tryClickUnmuteButtons();
  tryYouTubePlayerUnmute();
  tryUnmuteElement(target);
  try {
    const res = target.play();
    if (res && typeof res.catch === 'function') res.catch(() => {});
    return { found: true, action: 'played', tag: target.tagName };
  } catch (e) {
    return { found: false, error: String(e) };
  }
}

function pickMediaResult(results) {
  if (!Array.isArray(results)) return null;
  for (const r of results) {
    if (r && r.result && r.result.found) return r.result;
  }
  return null;
}

async function mediaToggle(tab) {
  const run = async (world, allFrames) => {
    const opts = { target: { tabId: tab.id, allFrames: !!allFrames }, func: toggleMediaInFrame };
    if (world) opts.world = world;
    return chrome.scripting.executeScript(opts);
  };
  let hit = null;
  try {
    hit = pickMediaResult(await run('MAIN', false));
  } catch (e) {
    try { hit = pickMediaResult(await run(null, false)); }
    catch (e2) { return { ok: false, msg: '이 페이지에서는 영상을 제어할 수 없습니다' }; }
  }
  if (!hit) {
    try {
      hit = pickMediaResult(await run('MAIN', true));
      if (!hit) hit = pickMediaResult(await run(null, true));
    } catch (e) { /* ignore */ }
  }
  if (!hit) return { ok: true, msg: '제어할 영상이 없습니다' };
  const map = {
    unmuted: '음소거 해제',
    unmuted_button_only: '음소거 해제',
    paused: '일시정지',
    played: '재생'
  };
  return { ok: true, msg: map[hit.action] || '영상 제어' };
}

// ---------------------------------------------------------------- action handling
async function handleAction(msg, tab) {
  switch (msg.action) {
    case 'tab_close': {
      await pushClosed({ url: tab.url || '', title: tab.title || '' });
      selfClosed.add(tab.id);
      try {
        await chrome.tabs.remove(tab.id);
      } catch (e) {
        selfClosed.delete(tab.id);
        return { ok: false, msg: '탭을 닫지 못했습니다' };
      }
      return { ok: true };
    }
    case 'tab_new': {
      try {
        await chrome.tabs.create({ active: true, openerTabId: tab.id });
      } catch (e) {
        try { await chrome.tabs.create({ active: true }); }
        catch (e2) { return { ok: false, msg: '새 탭을 열지 못했습니다' }; }
      }
      return { ok: true };
    }
    case 'tab_reopen': {
      const item = await popClosed();
      if (!item) return { ok: true, msg: '닫은 탭이 없습니다' };
      try {
        try {
          await chrome.tabs.create({ url: item.url, active: true, openerTabId: tab.id });
        } catch (e) {
          await chrome.tabs.create({ url: item.url, active: true });
        }
      } catch (e2) {
        await pushClosed(item);
        return { ok: false, msg: '닫은 탭을 열지 못했습니다' };
      }
      return { ok: true, msg: '닫은 탭 다시 열기' };
    }
    case 'tab_next':
    case 'tab_prev': {
      let tabs = [];
      try { tabs = await chrome.tabs.query({ windowId: tab.windowId }); }
      catch (e) { tabs = await chrome.tabs.query({ currentWindow: true }); }
      tabs = tabs.slice().sort((a, b) => a.index - b.index);
      if (tabs.length < 2) return { ok: true, msg: '다른 탭이 없습니다' };
      const i = tabs.findIndex((t) => t.id === tab.id);
      if (i < 0) return { ok: true };
      const d = msg.action === 'tab_next' ? 1 : -1;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      try { await chrome.tabs.update(next.id, { active: true }); }
      catch (e) { return { ok: false, msg: '탭을 바꾸지 못했습니다' }; }
      return { ok: true, msg: msg.action === 'tab_next' ? '다음 탭' : '이전 탭' };
    }
    case 'media_toggle':
      return mediaToggle(tab);
    case 'link_open': {
      const url = msg.url;
      if (!G.isSafeUrl(url)) return { ok: false, msg: '열 수 없는 링크입니다' };
      const active = msg.mode === 'new';
      try {
        try {
          await chrome.tabs.create({
            url: url,
            active: active,
            openerTabId: tab.id,
            index: typeof tab.index === 'number' ? tab.index + 1 : undefined
          });
        } catch (e) {
          await chrome.tabs.create({ url: url, active: active });
        }
      } catch (e2) {
        return { ok: false, msg: '링크를 열지 못했습니다' };
      }
      return { ok: true, msg: active ? '새 탭에서 열기' : '백그라운드 탭에서 열기' };
    }
    case 'open_url': {
      // 설정에서 정해 둔 특정 웹페이지로 바로 이동한다 (URL 유효성 재확인)
      const url = G.normalizeUrl(msg.url);
      if (!url) return { ok: false, msg: '열 수 없는 주소입니다' };
      const openMode = G.normalizeOpenMode(msg.openMode);
      const label = G.urlLabel(url);
      if (openMode === 'current') {
        try { await chrome.tabs.update(tab.id, { url: url }); }
        catch (e) { return { ok: false, msg: '웹페이지를 열지 못했습니다' }; }
        return { ok: true, msg: label };
      }
      const active = openMode === 'new_active';
      try {
        try {
          await chrome.tabs.create({
            url: url,
            active: active,
            openerTabId: tab.id,
            index: (!active && typeof tab.index === 'number') ? tab.index + 1 : undefined
          });
        } catch (e) {
          await chrome.tabs.create({ url: url, active: active });
        }
      } catch (e2) {
        return { ok: false, msg: '웹페이지를 열지 못했습니다' };
      }
      return { ok: true, msg: label };
    }
    default:
      return { ok: false, msg: '알 수 없는 동작입니다' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || msg.t !== 'act') return false;
  let tab = sender && sender.tab;
  if ((!tab || tab.id == null) && typeof msg.tabId === 'number' && isFinite(msg.tabId)) {
    // 확장 팝업(팝업의 재생/일시정지 버튼)은 sender.tab 이 없으므로 msg.tabId 로 탭을 지정한다
    tab = { id: msg.tabId };
  }
  if (!tab || tab.id == null) {
    sendResponse({ ok: false, msg: '탭 정보를 찾을 수 없습니다' });
    return false;
  }
  handleAction(msg, tab)
    .then((res) => { try { sendResponse(res); } catch (e) { /* ignore */ } })
    .catch((e) => { try { sendResponse({ ok: false, msg: '실행하지 못했습니다: ' + (e && e.message ? e.message : String(e)) }); } catch (e2) { /* ignore */ } });
  return true;
});

// ---------------------------------------------------------------- install / update
async function reinjectContentScripts() {
  if (!chrome.scripting) return;
  let tabs = [];
  try { tabs = await chrome.tabs.query({}); } catch (e) { return; }
  for (const tab of tabs) {
    if (!tab || tab.id == null) continue;
    if (!/^https?:/i.test(tab.url || '') || tab.discarded) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['src/shared.js', 'src/content.js'] });
    } catch (e) { /* 스크립트를 넣을 수 없는 탭은 새로고침 때 적용 */ }
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  (async () => {
    try {
      const r = await chrome.storage.local.get(KEY);
      if (r[KEY] === undefined) {
        await chrome.storage.local.set({ [KEY]: G.normalizeSettings(null) });
      } else if (details && details.reason === 'update') {
        await chrome.storage.local.set({ [KEY]: G.normalizeSettings(r[KEY]) });
      }
    } catch (e) { /* ignore */ }
    if (details && (details.reason === 'install' || details.reason === 'update')) {
      reinjectContentScripts().catch(() => {});
    }
  })();
});

// 팝업을 지원하지 않는 브라우저에서는 아이콘 클릭 시 설정 화면을 연다
try {
  chrome.action.onClicked.addListener(() => {
    chrome.runtime.openOptionsPage().catch(() => {});
  });
} catch (e) { /* default_popup 이 있으면 호출되지 않음 */ }
