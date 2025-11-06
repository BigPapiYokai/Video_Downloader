// background.js
// Listens to web requests and reports media-like URLs to the popup(s).
// Keeps an in-memory registry of seen network media so popups opened later can request them.

const seen = new Map(); // url -> { url, firstSeenAt, tabId, method, type, frameId, initiator }

function nowISO() {
  return new Date().toISOString();
}

function isLikelyMediaUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const u = url.split('?')[0].toLowerCase();
  // common media extensions and manifests/chunks
  const mediaExts = ['.mp4', '.webm', '.mkv', '.mov', '.flv', '.ts', '.m3u8', '.mpd', '.mp3', '.wav', '.m4a', '.ogg', '.ogv'];
  for (const ext of mediaExts) {
    if (u.endsWith(ext)) return true;
  }
  // include some heuristics: HLS manifests might be served without extension but contain "m3u8" in query or path
  if (u.includes('m3u8') || u.includes('manifest') || u.includes('dash') || u.includes('/seg-') || u.includes('/chunk')) return true;
  return false;
}

// Called when a web request completes (we could also use onBeforeRequest)
chrome.webRequest.onCompleted.addListener((details) => {
  try {
    const url = details.url;
    if (!isLikelyMediaUrl(url)) return;
    if (seen.has(url)) return;

    const entry = {
      url,
      firstSeenAt: nowISO(),
      tabId: details.tabId,
      method: details.method,
      type: details.type, // e.g., "xmlhttprequest", "media", "other"
      frameId: details.frameId,
      statusCode: details.statusCode,
      initiator: details.initiator || details.originUrl || null
    };
    seen.set(url, entry);
    // notify any open popups / listeners
    chrome.runtime.sendMessage({ action: 'networkMedia', data: entry });
  } catch (err) {
    console.error('background onCompleted error', err);
  }
}, { urls: ["<all_urls>"] });

// Provide seen entries to popup on request
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.action) return;
  if (msg.action === 'getSeenNetworkMedia') {
    const arr = Array.from(seen.values());
    sendResponse({ ok: true, data: arr });
    return true; // indicate async response possible (not necessary here, but safe)
  }
});
