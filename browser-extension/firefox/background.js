chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'send-direct-media-to-membervault',
      title: 'Send direct media link to MemberVault',
      contexts: ['link']
    });
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== 'send-direct-media-to-membervault' || !info.linkUrl) return;
  // Launch from the context-menu user gesture. Firefox may block an external
  // protocol opened later from the asynchronous downloads event when the app
  // is not already running.
  openMemberVaultLink(info.linkUrl);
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

async function captureDirectLink(url) {
  try {
    const response = await fetch('http://127.0.0.1:43197/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    return response.status === 202 ? 'queued' : 'rejected';
  } catch {
    return 'unavailable';
  }
}

function openMemberVaultLink(url) {
  const target = `membervault://download?url=${encodeURIComponent(url)}`;
  void chrome.tabs.create({ url: target });
}

chrome.downloads.onCreated.addListener((item) => {
  if (item.state !== 'in_progress' || !isSupportedDirectMedia(item)) return;

  chrome.downloads.pause(item.id, () => {
    if (chrome.runtime.lastError) return;
    void captureDirectLink(item.url).then((result) => {
      if (result === 'queued') {
        chrome.downloads.cancel(item.id);
      } else {
        chrome.downloads.resume(item.id);
        if (result === 'unavailable') openMemberVaultLink(item.url);
      }
    });
  });
});
