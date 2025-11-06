const statusEl = document.getElementById('status');
const listEl = document.getElementById('list');

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'html') e.innerHTML = attrs[k];
    else e.setAttribute(k, attrs[k]);
  }
  children.forEach(c => {
    if (typeof c === 'string') e.appendChild(document.createTextNode(c));
    else if (c) e.appendChild(c);
  });
  return e;
}

function sanitizeFilename(name) {
  return name.replace(/[\/\\?%*:|"<>]/g, '_').slice(0, 160) || 'download';
}

async function tryDownload(url, filename) {
  try {
    statusEl.textContent = 'Fetching...';
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);

    if (chrome && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download({ url: blobUrl, filename }, () => {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      });
    } else {
      const a = document.createElement('a');
      a.href = blobUrl; a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    }
    statusEl.textContent = 'Done';
  } catch (err) {
    statusEl.textContent = 'Couldn\'t fetch directly (CORS or protected). Opening in new tab...';
    window.open(url, '_blank');
    console.warn('Fetch/download failed:', err);
    setTimeout(() => statusEl.textContent = 'Ready', 1500);
  }
}

function makeCard(item, source = 'dom') {
  // source: 'dom' or 'network'
  const title = item.filename || (item.src && item.src.split('/').pop()) || (item.url && item.url.split('/').pop()) || 'media';
  const src = item.src || item.url;
  const card = el('div', { class: 'media-card', 'data-src': src },
    el('div', { class: 'media-info' },
      el('div', { class: 'media-title' }, title),
      el('div', { class: 'media-sub' }, `${source === 'network' ? 'network' : (item.type || 'media')} — ${src}`),
      item.note ? el('div', { class: 'warn' }, item.note) : null,
      source === 'network' ? el('div', { class: 'media-sub' }, `seen at: ${item.firstSeenAt || ''} tab: ${item.tabId ?? 'N/A'} status: ${item.statusCode ?? ''}`) : null
    ),
    el('div', {},
      el('button', { class: 'btn download' }, 'Download'),
      el('button', { class: 'btn open' }, 'Open')
    )
  );

  const [dlBtn, openBtn] = card.querySelectorAll('button');
  dlBtn.addEventListener('click', async () => {
    const safeName = sanitizeFilename(title);
    await tryDownload(src, safeName);
  });
  openBtn.addEventListener('click', () => {
    window.open(src, '_blank');
  });

  return card;
}

function addIfNewAndRender(item, source = 'dom') {
  const src = item.src || item.url;
  if (!src) return false;
  // Avoid duplicates
  if (document.querySelector(`[data-src='${CSS.escape(src)}']`)) return false;
  const card = makeCard(item, source);
  listEl.appendChild(card);
  return true;
}

// Listen for live messages from content script (DOM media)
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.action) return;
  if (msg.action === 'newMedia') {
    const data = msg.data || [];
    let added = 0;
    for (const item of data) {
      if (addIfNewAndRender(item, 'dom')) added++;
    }
    const count = document.querySelectorAll('.media-card').length;
    if (count) statusEl.textContent = `Found ${count} media item(s).`;
    if (added && statusEl.textContent === 'Ready') statusEl.textContent = `Found ${count} media item(s).`;
  } else if (msg.action === 'networkMedia') {
    const item = msg.data;
    if (addIfNewAndRender(item, 'network')) {
      const count = document.querySelectorAll('.media-card').length;
      statusEl.textContent = `Found ${count} media item(s).`;
    }
  }
});

// Request already-seen network entries from background on load
function requestSeenNetwork() {
  chrome.runtime.sendMessage({ action: 'getSeenNetworkMedia' }, (resp) => {
    if (!resp || !resp.ok) return;
    const data = resp.data || [];
    let added = 0;
    for (const item of data) {
      if (addIfNewAndRender(item, 'network')) added++;
    }
    const count = document.querySelectorAll('.media-card').length;
    if (count) statusEl.textContent = `Found ${count} media item(s).`;
    else statusEl.textContent = 'Ready';
  });
}

// Kick off initial scan (inject content script) and request network log
(async () => {
  try {
    statusEl.textContent = 'Scanning page...';
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      statusEl.textContent = 'No active tab.';
      return;
    }
    // inject content script to scan DOM and wire MutationObserver
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['contentScript.js']
    });
    // request network history from background
    requestSeenNetwork();
  } catch (err) {
    console.error(err);
    statusEl.textContent = 'Error scanning page. See console.';
  }
})();
