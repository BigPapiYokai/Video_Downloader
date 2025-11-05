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
  // Try to fetch the resource as same-origin or CORS-enabled. If blocked, fallback to opening in new tab.
  try {
    statusEl.textContent = 'Fetching...';
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);

    // Use chrome.downloads if available
    if (chrome && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download({ url: blobUrl, filename }, () => {
        // cleanup after some delay
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      });
    } else {
      // fallback: create anchor and click
      const a = document.createElement('a');
      a.href = blobUrl; a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    }
    statusEl.textContent = 'Done';
  } catch (err) {
    // CORS or other fetch error — fallback to opening the URL in a new tab for manual save
    statusEl.textContent = 'Couldn\'t fetch directly (CORS or protected). Opening in new tab...';
    window.open(url, '_blank');
    console.warn('Fetch/download failed:', err);
    setTimeout(() => statusEl.textContent = 'Ready', 1500);
  }
}

function makeCard(item) {
  const title = item.filename || (item.src && item.src.split('/').pop()) || 'media';
  const card = el('div', { class: 'media-card' },
    el('div', { class: 'media-info' },
      el('div', { class: 'media-title' }, title),
      el('div', { class: 'media-sub' }, `${item.type || 'media'} — ${item.src}`),
      item.note ? el('div', { class: 'warn' }, item.note) : null
    ),
    el('div', {},
      el('button', { class: 'btn download' }, 'Download'),
      el('button', { class: 'btn open' }, 'Open')
    )
  );

  const [dlBtn, openBtn] = card.querySelectorAll('button');
  dlBtn.addEventListener('click', async () => {
    const safeName = sanitizeFilename(title);
    await tryDownload(item.src, safeName);
  });
  openBtn.addEventListener('click', () => {
    window.open(item.src, '_blank');
  });

  return card;
}

async function scanActiveTab() {
  statusEl.textContent = 'Scanning page...';
  listEl.innerHTML = '';

  try {
    // Execute content script function in the page context
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      statusEl.textContent = 'No active tab.';
      return;
    }
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['contentScript.js']
    });
    // result is an array, last frame's return value is in results[0].result (or results[0].result)
    const data = results?.[0]?.result || [];
    if (!data || data.length === 0) {
      statusEl.textContent = 'No accessible media detected on this page.';
      return;
    }
    statusEl.textContent = `Found ${data.length} media item(s).`;
    for (const item of data) {
      const card = makeCard(item);
      listEl.appendChild(card);
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = 'Error scanning page. See console for details.';
    listEl.appendChild(el('div', { class: 'warn' }, String(err)));
  }
}

// Kick off scan when popup opens
scanActiveTab();
