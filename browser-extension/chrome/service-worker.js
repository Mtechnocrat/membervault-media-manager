chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'attach-provider',
      title: 'Use this tab for the current MemberVault download',
      contexts: ['page'],
      documentUrlPatterns: ['https://*/*']
    });
    chrome.contextMenus.create({
      id: 'send-direct-media-to-membervault',
      title: 'Send direct media link to MemberVault',
      contexts: ['link']
    });
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== 'send-direct-media-to-membervault' || !info.linkUrl) return;

  void captureDirectLink(info.linkUrl).then((result) => {
    if (result === 'unavailable') openMemberVaultLink(info.linkUrl);
  });
});

const supportedExtensions = new Set(['mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv', 'ogg']);

function isSupportedDirectMedia(item) {
  if (!/^https?:\/\//i.test(item.url)) return false;
  if (item.mime?.toLowerCase().startsWith('video/')) return true;

  try {
    const pathname = new URL(item.url).pathname;
    const extension = pathname.split('.').pop()?.toLowerCase();
    return extension ? supportedExtensions.has(extension) : false;
  } catch {
    return false;
  }
}

async function captureDirectLink(url, zip = false, browserId) {
  try {
    const response = await fetch('http://127.0.0.1:43197/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(22000),
      body: JSON.stringify({ url, zip, manual: browserId === undefined || undefined })
    });
    if (response.status === 202) return 'queued';
    if (response.status === 422 && browserId !== undefined) {
      const { watchId } = await response.json();
      if (typeof watchId === 'string') {
        // A session entry survives MV3 worker restarts. It contains no URL or local path.
        await chrome.storage.session.set({ ['watch:' + browserId]: watchId });
      }
    }
    return 'rejected';
  } catch {
    return 'unavailable';
  }
}

function openMemberVaultLink(url) {
  const target = `membervault://download?url=${encodeURIComponent(url)}`;
  void chrome.tabs.create({ url: target });
}

// Some signed links don't have a filename until the browser processes response headers.
const awaitingFilename = new Set();
// Follow browser redirects to the final media URL. Leave unrelated archives alone.
chrome.downloads.onCreated.addListener((item) => {
  void captureDownload(item);
});

async function captureDownload(item) {
  const url = item.finalUrl || item.url;
  if (item.state !== 'in_progress' || !/^https:\/\//i.test(url)) return;
  const zip =
    /\.zip$/i.test(new URL(url).pathname) ||
    /\.zip$/i.test(item.filename || '') ||
    ['application/zip', 'application/x-zip-compressed'].includes(item.mime);
  if (zip) {
    try {
      const response = await fetch('http://127.0.0.1:43197/zip', {
        method: 'POST',
        cache: 'no-store'
      });
      if (!response.ok) return;
    } catch {
      return;
    }
  } else if (
    !isSupportedDirectMedia({ ...item, url }) &&
    !supportedExtensions.has(item.filename?.split('.').pop()?.toLowerCase()) &&
    !isSupportedDirectMedia(item)
  ) {
    if (!item.filename) {
      if (awaitingFilename.size >= 128)
        awaitingFilename.delete(awaitingFilename.values().next().value);
      awaitingFilename.add(item.id);
    }
    return;
  }
  chrome.downloads.pause(item.id, () => {
    if (chrome.runtime.lastError) return;
    void captureDirectLink(url, zip, item.id).then((result) => {
      if (result === 'queued') chrome.downloads.cancel(item.id);
      else
        chrome.downloads.resume(item.id, () => {
          if (chrome.runtime.lastError) void reportFinished(item.id, 'interrupted');
        });
    });
  });
}

// Only report a completion when the desktop app explicitly returned a receipt.
async function reportFinished(id, state) {
  const key = 'watch:' + id;
  try {
    const watchId = (await chrome.storage.session.get(key))[key];
    if (!watchId) return;
    await chrome.storage.session.remove(key);
    await fetch('http://127.0.0.1:43197/finished', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watchId, state })
    });
  } catch {
    // The app may already be closed. Never interrupt a browser-owned download.
  }
}
chrome.downloads.onChanged.addListener((change) => {
  const state = change.state?.current;
  if (state === 'complete' || state === 'interrupted') {
    awaitingFilename.delete(change.id);
    void reportFinished(change.id, state);
  } else if (change.filename?.current && awaitingFilename.delete(change.id)) {
    chrome.downloads.search({ id: change.id }, (items) => {
      if (!chrome.runtime.lastError && items?.[0]) void captureDownload(items[0]);
    });
  }
});

// A short, local availability check. This never includes browsing or download details.
async function checkMemberVault(showBadge = false) {
  let connected = false;
  let providerAccess = false;
  try {
    providerAccess = await chrome.permissions.contains({ origins: ['https://*/*'] });
    const response = await fetch('http://127.0.0.1:43197/hello', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3500),
      body: JSON.stringify({
        version: chrome.runtime.getManifest().version,
        providerAccess,
        browser: globalThis.MEMBER_VAULT_BROWSER === 'brave' ? 'brave' : 'chrome'
      })
    });
    connected = response.status === 204;
  } catch {
    // MemberVault is normally closed when the browser starts.
  }
  await chrome.action.setTitle({
    title: connected
      ? providerAccess
        ? 'MemberVault connected'
        : 'Enable optional server selection'
      : 'Open MemberVault, then click to check again'
  });
  if (showBadge || connected)
    await chrome.action.setBadgeText({ text: showBadge ? (connected ? 'OK' : '!') : '' });
}
function startChecks() {
  chrome.alarms.create('check-membervault', { periodInMinutes: 1 });
  void checkMemberVault();
}
chrome.runtime.onInstalled.addListener(startChecks);
chrome.runtime.onStartup.addListener(startChecks);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check-membervault') void checkMemberVault();
});
chrome.action.onClicked.addListener(async () => {
  // The user may decline universal HTTPS access and keep basic capture.
  await chrome.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
  await checkMemberVault(true);
});

// Only bundled catalog scripts can request a pending task. The bridge receives
// no tab URL, page HTML or session state.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message?.type !== 'mv-catalog' ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.tab?.incognito ||
    !sender.url
  )
    return false;
  const origin = new URL(sender.url).origin;
  if (!chrome.runtime.getManifest().content_scripts[0].matches.includes(origin + '/*'))
    return false;
  const report = !!message.requestId;
  void fetch('http://127.0.0.1:43197/catalog', {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(3500),
    ...(report
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: message.requestId, links: message.links })
        }
      : {})
  })
    .then(async (response) => {
      if (report) return response.status === 202;
      return response.status === 200 ? response.json() : null;
    })
    .then(reply, () => reply(null));
  return true;
});

importScripts('provider.js');
