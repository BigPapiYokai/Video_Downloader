(function () {
  // Collect candidate media sources from the page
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

  function gatherFromMediaTags() {
    const items = [];
    // video and audio elements
    const medias = Array.from(document.querySelectorAll('video, audio'));
    for (const m of medias) {
      const current = m.currentSrc || m.src || (m.querySelector('source') && m.querySelector('source').src);
      if (current) {
        items.push({
          type: m.tagName.toLowerCase(),
          src: current,
          filename: getFilenameFromUrl(current),
          width: m.videoWidth || null,
          height: m.videoHeight || null,
          duration: isFinite(m.duration) ? m.duration : null,
          elementOuterHTML: m.outerHTML ? m.outerHTML.slice(0, 350) : ''
        });
      } else {
        // might be using MediaSource / blob or srcObject
        const srcs = Array.from(m.querySelectorAll('source')).map(s => s.src).filter(Boolean);
        for (const s of srcs) {
          items.push({
            type: m.tagName.toLowerCase(),
            src: s,
            filename: getFilenameFromUrl(s),
            width: m.videoWidth || null,
            height: m.videoHeight || null,
            duration: isFinite(m.duration) ? m.duration : null,
            elementOuterHTML: m.outerHTML ? m.outerHTML.slice(0, 350) : ''
          });
        }
      }
    }
    return items;
  }

  function gatherFromLinksAndMeta() {
    const items = [];
    // <a href="...mp4"> or other common extensions
    const extensions = ['mp4','webm','mkv','mov','mp3','wav','m4a','ogg','ogv','flv','m3u8','mpd'];
    const anchors = Array.from(document.querySelectorAll('a[href]'));
    for (const a of anchors) {
      try {
        const href = a.href;
        const ext = href.split('?')[0].split('.').pop().toLowerCase();
        if (extensions.includes(ext)) {
          items.push({
            type: 'link',
            src: href,
            filename: getFilenameFromUrl(href),
            text: a.innerText.trim().slice(0, 200)
          });
        }
      } catch (e) { /* ignore */ }
    }

    // Open Graph and twitter cards
    const metas = ['meta[property="og:video"]', 'meta[name="twitter:player:stream"]', 'meta[property="og:video:url"]'];
    for (const q of metas) {
      const node = document.querySelector(q);
      if (node && node.content) {
        items.push({
          type: 'meta',
          src: node.content,
          filename: getFilenameFromUrl(node.content),
          metaSelector: q
        });
      }
    }
    return items;
  }

  function gatherFromIframes() {
    const items = [];
    const iframes = Array.from(document.querySelectorAll('iframe[src]'));
    for (const f of iframes) {
      // only include iframe srcs that look like media players or direct links (best-effort)
      const src = f.src;
      if (!src) continue;
      // heuristics — youtube / vimeo / player domains we list but do not attempt to extract anything proprietary
      items.push({
        type: 'iframe',
        src: src,
        filename: getFilenameFromUrl(src),
        title: f.title || null
      });
    }
    return items;
  }

  // Aggregate unique by src
  const aggregated = {};
  for (const it of [...gatherFromMediaTags(), ...gatherFromLinksAndMeta(), ...gatherFromIframes()]) {
    if (!it.src) continue;
    const key = it.src;
    if (!aggregated[key]) aggregated[key] = it;
    else aggregated[key] = Object.assign({}, aggregated[key], it);
  }

  const results = Object.values(aggregated).map(r => {
    // add note for blob or data urls
    if (r.src.startsWith('blob:') || r.src.startsWith('data:')) {
      r.note = 'Blob or data URL — may not be directly fetchable. If the media is playing you may need to capture or use the network panel.';
    }
    return r;
  });

  // Return results
  return results;
})();
