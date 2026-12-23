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
      if (el.shadowRoot) {
        collectMedia(el.shadowRoot);
      }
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
        if (patterns.some((re) => re.test(combined)) && isVisible(el)) {
          results.push(el);
        }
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
      try {
        btn.click();
        clicked = true;
      } catch (_) {}
    }
    return clicked;
  }

  function tryYouTubePlayerUnmute() {
    // MAIN world에서 실행될 때만 작동 (YouTube 내부 플레이어 상태 동기화)
    try {
      const player = document.getElementById('movie_player');
      if (player) {
        let did = false;
        if (typeof player.isMuted === 'function' && player.isMuted()) {
          if (typeof player.unMute === 'function') {
            player.unMute();
            did = true;
          }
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

  // 0) 영상 요소가 아직 안 잡혔어도 음소거 해제 버튼이 떠 있으면 누르기
  if (media.length === 0) {
    if (unmuteBtns.length > 0) {
      tryClickUnmuteButtons();
      return { found: true, action: 'unmuted_button_only' };
    }
    return { found: false };
  }

  // 1) 재생 중인 미디어가 있을 때
  const playing = media.filter((el) => !el.paused && !el.ended);
  if (playing.length > 0) {
    const hasMuted = playing.some((el) => el.muted || el.volume === 0);
    const ytMuted = tryYouTubePlayerUnmute();

    // 재생 중인데 음소거 상태거나 '탭하여 음소거 해제' 안내가 떠 있으면 → 정지 대신 음소거 해제
    if (hasMuted || unmuteBtns.length > 0 || ytMuted) {
      tryClickUnmuteButtons();
      for (const el of playing) {
        tryUnmuteElement(el);
      }
      return { found: true, action: 'unmuted', count: playing.length };
    }

    // 소리가 나오며 재생 중이면 → 일시정지
    for (const el of playing) {
      el.pause();
    }
    return { found: true, action: 'paused', count: playing.length };
  }

  // 2) 일시정지 상태면 → 화면에 보이는 가장 큰 video(없으면 audio) 음소거 해제 + 재생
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
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
    return { found: true, action: 'played', tag: target.tagName };
  } catch (e) {
    return { found: false, error: String(e) };
  }
}

async function runInTab(tabId, allFrames) {
  // MAIN world로 먼저 실행해서 YouTube movie_player.unMute()까지 같이 처리
  try {
    const mainResults = await chrome.scripting.executeScript({
      target: { tabId, allFrames },
      world: 'MAIN',
      func: toggleMediaInFrame
    });
    if (Array.isArray(mainResults) && mainResults.some((r) => r && r.result && r.result.found)) {
      return true;
    }
  } catch (_) {
    // MAIN world 미지원 환경 대비 기본 world로 폴백
    const isoResults = await chrome.scripting.executeScript({
      target: { tabId, allFrames },
      func: toggleMediaInFrame
    });
    if (Array.isArray(isoResults) && isoResults.some((r) => r && r.result && r.result.found)) {
      return true;
    }
  }
  return false;
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  try {
    const handledTop = await runInTab(tab.id, false);
    if (handledTop) return;
    await runInTab(tab.id, true);
  } catch (_) {
    // chrome:// 등 스크립트 실행이 제한된 페이지에서는 조용히 무시
  }
});
