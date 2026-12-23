/* 제스처 내비 — 팝업 (현재 사이트·전체 빠른 설정 + 현재 탭 재생/일시정지 원탭 버튼) */
(function () {
  'use strict';
  const G = window.MyGesture;
  const KEY = 'settings';
  const $ = (id) => document.getElementById(id);

  let S = G.normalizeSettings(null);
  let host = '';
  let mediaBusy = false;

  function save() {
    S = G.normalizeSettings(S);
    chrome.storage.local.set({ [KEY]: S });
  }
  function isExcluded() {
    const h = host.replace(/^www\./, '');
    if (!h) return false;
    return (S.excludedDomains || []).some((d) => d && (h === d || h.endsWith('.' + d)));
  }
  function render() {
    $('enabled').checked = !!S.enabled;
    $('direct').checked = !!S.direct;
    $('fab').checked = !!S.fab;
    $('site-card').hidden = !host;
    if (!host) return;
    $('host').textContent = host;
    $('siteOn').checked = !S.siteOff[host];
    $('siteOn').disabled = isExcluded() || !S.enabled;
    $('excluded').hidden = !isExcluded();
  }

  // ---------------------------------------------------------------- 현재 탭 재생/일시정지 (음소거 해제)
  function showMediaResult(text, ok) {
    const el = $('mediaResult');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
    if (el.classList) {
      if (ok === false) el.classList.add('err');
      else el.classList.remove('err');
    }
  }

  function setMediaBusy(busy) {
    mediaBusy = busy;
    const btn = $('mediaToggle');
    if (!btn) return;
    btn.disabled = busy;
    if (btn.classList) {
      if (busy) btn.classList.add('busy');
      else btn.classList.remove('busy');
    }
  }

  /** 팝업의 원탭 버튼: 현재 탭 id 를 붙여 background 의 media_toggle 을 실행한다 */
  function toggleCurrentTabMedia() {
    if (mediaBusy) return;
    setMediaBusy(true);
    showMediaResult('제어하는 중…', true);

    let finished = false;
    let timer = 0;
    const finish = (text, ok) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      setMediaBusy(false);
      showMediaResult(text, ok);
    };

    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        if (!tab || tab.id == null) {
          finish('현재 탭을 찾을 수 없습니다', false);
          return;
        }
        timer = setTimeout(() => {
          finish('응답이 없습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.', false);
        }, 8000);
        try {
          chrome.runtime.sendMessage({ t: 'act', action: 'media_toggle', tabId: tab.id }, (res) => {
            let err = null;
            try { err = chrome.runtime.lastError; } catch (e) { err = e; }
            if (err) { finish('확장과 통신할 수 없습니다', false); return; }
            if (!res) { finish('응답이 없습니다', false); return; }
            if (!res.ok) { finish(res.msg || '제어하지 못했습니다', false); return; }
            finish(res.msg || '완료', true);
          });
        } catch (e) {
          finish('확장과 통신할 수 없습니다', false);
        }
      });
    } catch (e) {
      finish('확장과 통신할 수 없습니다', false);
    }
  }

  function init() {
    chrome.storage.local.get(KEY, (r) => {
      S = G.normalizeSettings(r && r[KEY] !== undefined ? r[KEY] : null);
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        try {
          const tab = tabs && tabs[0];
          const u = new URL(tab && tab.url);
          if (/^https?:$/.test(u.protocol)) host = u.hostname.toLowerCase();
        } catch (e) { /* ignore */ }
        $('nosite').hidden = !!host;
        render();
      });
    });

    $('enabled').addEventListener('change', (e) => {
      S.enabled = e.target.checked;
      save();
      render();
    });
    $('siteOn').addEventListener('change', (e) => {
      if (!host) return;
      if (e.target.checked) delete S.siteOff[host];
      else S.siteOff[host] = true;
      save();
      render();
    });
    $('direct').addEventListener('change', (e) => {
      S.direct = e.target.checked;
      save();
      render();
    });
    $('fab').addEventListener('change', (e) => {
      S.fab = e.target.checked;
      save();
      render();
    });
    $('openOptions').addEventListener('click', () => {
      try { chrome.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
      window.close();
    });
    const mediaBtn = $('mediaToggle');
    if (mediaBtn) mediaBtn.addEventListener('click', toggleCurrentTabMedia);
  }
  init();
})();
