(function () {
  const aggregated = {};

  function getFilenameFromUrl(url) {
    try {
      const u = new URL(url, location.href);
      const path = u.pathname;
      const name = path.split('/').filter(Boolean).pop() || u.hostname;
      return decodeURIComponent(name);
    } catch (e) {
      return url;
    }
  }

  function gatherMedia() {
    const items = [];

    // video/audio tags
    const medias = Array.from(document.querySelectorAll('video, audio'));
    for (const m of medias) {
      const current = m.currentSrc || m.src || (m.querySelector('source') && m.querySelector('source').src);
      if (current && !aggregated[current]) {
        aggregated[current] = true;
        items.push({
          type: m.tagName.toLowerCase(),
          src: current,
          filename: getFilenameFromUrl(current),
          width: m.videoWidth || null,
          height: m.videoHeight || null,
          duration: isFinite(m.duration) ? m.duration : null
        });
      }
    }

    // anchors with media extensions
    const extensions = ['mp4','webm','mov','mkv','mp3','wav','ogg','ogv'];
    for (const a of Array.from(document.querySelectorAll('a[href]'))) {
      const href = a.href;
      const ext = href.split('?')[0].split('.').pop().toLowerCase();
      if (extensions.includes(ext) && !aggregated[href]) {
        aggregated[href] = true;
        items.push({
          type: 'link',
          src: href,
          filename: getFilenameFromUrl(href)
        });
      }
    }

    return items;
  }

  function sendResults() {
    const data = gatherMedia();
    if (data.length > 0) {
      chrome.runtime.sendMessage({ action: 'newMedia', data });
    }
  }

  // Initial scan
  sendResults();

  // Observe page for new nodes (dynamic/lazy-loaded videos)
  const observer = new MutationObserver(() => {
    sendResults();
  });

  observer.observe(document.body, { childList: true, subtree: true });

})();
