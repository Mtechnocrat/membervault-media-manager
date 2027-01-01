browser.runtime.onInstalled.addListener(async () => {
  await browser.menus.removeAll();
  browser.menus.create({
    id: 'attach-provider',
    title: 'Use this tab for the current MemberVault download',
    contexts: ['page'],
    documentUrlPatterns: ['https://*/*']
  });
  browser.menus.create({
    id: 'send-direct-media-to-membervault',
    title: 'Send direct media link to MemberVault',
    contexts: ['link']
  });
});

browser.menus.onClicked.addListener((info) => {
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
        // Keep only the receipt in browser session storage.
        await browser.storage.session.set({ ['watch:' + browserId]: watchId });
      }
    }
    return 'rejected';
  } catch {
    return 'unavailable';
  }
}

function openMemberVaultLink(url) {
  const target = `membervault://download?url=${encodeURIComponent(url)}`;
  void browser.tabs.create({ url: target });
}

// Some signed links don't have a filename until the browser processes response headers.
const awaitingFilename = new Set();
// Follow browser redirects to the final media URL. Leave unrelated archives alone.
browser.downloads.onCreated.addListener((item) => {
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
  try {
    await browser.downloads.pause(item.id);
  } catch {
    // Firefox may have already completed a small transfer.
    return;
  }
  const result = await captureDirectLink(url, zip, item.id);
  if (result === 'queued') {
    await browser.downloads.cancel(item.id).catch(() => {});
    return;
  }
  try {
    await browser.downloads.resume(item.id);
  } catch {
    await reportFinished(item.id, 'interrupted');
  }
}

// Only report a completion when the desktop app explicitly returned a receipt.
async function reportFinished(id, state) {
  const key = 'watch:' + id;
  try {
    const watchId = (await browser.storage.session.get(key))[key];
    if (!watchId) return;
    await browser.storage.session.remove(key);
    await fetch('http://127.0.0.1:43197/finished', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watchId, state })
    });
  } catch {
    // The app may already be closed. Never interrupt a browser-owned download.
  }
}
browser.downloads.onChanged.addListener((change) => {
  const state = change.state?.current;
  if (state === 'complete' || state === 'interrupted') {
    awaitingFilename.delete(change.id);
    void reportFinished(change.id, state);
  } else if (change.filename?.current && awaitingFilename.delete(change.id)) {
    void browser.downloads
      .search({ id: change.id })
      .then(([item]) => {
        if (item) return captureDownload(item);
      })
      .catch(() => {});
  }
});

// A short, local availability check. This never includes browsing or download details.
async function checkMemberVault(showBadge = false) {
  let connected = false;
  let providerAccess = false;
  try {
    providerAccess = await browser.permissions.contains({ origins: ['https://*/*'] });
    const response = await fetch('http://127.0.0.1:43197/hello', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3500),
      body: JSON.stringify({ version: browser.runtime.getManifest().version, providerAccess })
    });
    connected = response.status === 204;
  } catch {
    // MemberVault is normally closed when the browser starts.
  }
  await browser.action.setTitle({
    title: connected
      ? providerAccess
        ? 'MemberVault connected'
        : 'Enable optional server selection'
      : 'Open MemberVault, then click to check again'
  });
  if (showBadge || connected)
    await browser.action.setBadgeText({ text: showBadge ? (connected ? 'OK' : '!') : '' });
}
function startChecks() {
  browser.alarms.create('check-membervault', { periodInMinutes: 1 });
  void checkMemberVault();
}
browser.runtime.onInstalled.addListener(startChecks);
browser.runtime.onStartup.addListener(startChecks);
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check-membervault') void checkMemberVault();
});
browser.action.onClicked.addListener(async () => {
  // The user may decline universal HTTPS access and keep basic capture.
  await browser.permissions
    .request({ origins: ['http://127.0.0.1/*', '<all_urls>'] })
    .catch(() => false);
  await checkMemberVault(true);
});

// Only bundled catalog scripts can request a pending task. The bridge receives
// no tab URL, page HTML or session state.
browser.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message?.type !== 'mv-catalog' ||
    sender.id !== browser.runtime.id ||
    sender.frameId !== 0 ||
    sender.tab?.incognito ||
    !sender.url
  )
    return false;
  const origin = new URL(sender.url).origin;
  if (!browser.runtime.getManifest().content_scripts[0].matches.includes(origin + '/*'))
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
