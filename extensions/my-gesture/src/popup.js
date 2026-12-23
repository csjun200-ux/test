/* 제스처 내비 — 팝업 (현재 사이트·전체 빠른 설정) */
(function () {
  'use strict';
  const G = window.MyGesture;
  const KEY = 'settings';
  const $ = (id) => document.getElementById(id);

  let S = G.normalizeSettings(null);
  let host = '';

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
  }
  init();
})();
